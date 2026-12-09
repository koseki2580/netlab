import type { ArpCacheMode } from '../types';
import type { SimulationEnginePort } from '../enginePort';
import { HookEngine } from '../../hooks/HookEngine';
import type { MulticastTableEntry } from '../../layers/l2-datalink/MulticastTable';
import type {
  TcpHandshakeResult,
  TcpTeardownResult,
} from '../../layers/l4-transport/TcpOrchestrator';
import { EMPTY_FAILURE_STATE, type FailureState } from '../../types/failure';
import type { InFlightPacket } from '../../types/packets';
import type { DhcpLeaseState, DnsCache } from '../../types/services';
import type { HighlightMode, PacketTrace, SimulationState } from '../../types/simulation';
import type { NetworkTopology } from '../../types/topology';
import type { TransferMessage } from '../../types/transfer';
import type { UdpBindings } from '../../types/udp';
import type { TcpConnection } from '../../types/tcp';
import { buildPcap, type PcapRecord } from '../../utils/pcapSerializer';
import type { DataTransferController, DataTransferOptions } from '../DataTransferController';
import type { TraceDetailLevel } from '../TraceRecorder';
import { PathMtuCache } from '../PathMtuCache';
import {
  isSimulationWorkerEvent,
  makeRequestId,
  type SimulationRuntimeSnapshot,
  type SimulationWorkerEvent,
  type SimulationWorkerResult,
} from './protocol';
import { INITIAL_SIMULATION_STATE } from './initialState';
import { createDeferredWorker } from './deferredWorker';
import { createInProcessWorker } from './inProcessWorker';

export interface WorkerLike {
  onmessage: ((event: MessageEvent<SimulationWorkerEvent>) => void) | null;
  onerror: ((event: Event) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}

export interface WorkerEngineOptions {
  readonly initialState?: SimulationState;
  readonly playIntervalMs?: number;
  readonly traceDetailLevel?: TraceDetailLevel;
  /** How long what devices learn by ARP is kept. Default `'persist'`. */
  readonly arpCache?: ArpCacheMode;
  readonly timeoutMs?: number;
  readonly createWorker?: () => WorkerLike;
}

interface PendingRequest {
  readonly resolve: (value: SimulationWorkerResult) => void;
  readonly reject: (reason: Error) => void;
  readonly timeout: ReturnType<typeof setTimeout>;
  readonly resolveOn: 'ready' | 'result' | 'disposed';
}

interface CommandBody extends Record<string, unknown> {
  readonly type: string;
}

const EMPTY_RUNTIME: SimulationRuntimeSnapshot = {
  runtimeNodeIps: {},
  dhcpLeaseStates: {},
  dnsCaches: {},
  udpBindings: {},
  tcpConnections: [],
  joinedGroups: {},
  multicastTables: {},
  igmpMemberships: {},
};

// Numbers resent packets, so two resends in one millisecond get different ids.
let resendSequence = 0;

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * The worker's code is loaded on first use: in the library it is inlined in its own chunk (REQ-540),
 * which the package entry does not load.
 */
function createDefaultWorker(): WorkerLike {
  return createDeferredWorker(async () => {
    const { startSimulationWorker } = await import('./startSimulationWorker');
    return startSimulationWorker() as unknown as WorkerLike;
  });
}

/** How many times a worker that fails before it is ready is started again (REQ-542). */
const MAX_RESPAWNS = 3;
/** The first respawn's delay; each next one waits twice as long. */
const RESPAWN_DELAY_MS = 100;

function resultError(message: string): Error {
  return new Error(`[netlab] simulation worker ${message}`);
}

/** A failure the engine recovers from by starting another worker; it never fails readiness. */
class WorkerCrashError extends Error {}

/** A request the worker did not answer in time. */
class WorkerTimeoutError extends Error {}

interface Readiness {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
  settled: boolean;
}

function createReadiness(): Readiness {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  // Nobody may be waiting yet; a failed start must not surface as an unhandled rejection.
  promise.catch(() => undefined);
  const readiness: Readiness = {
    promise,
    resolve: () => {
      readiness.settled = true;
      resolve();
    },
    reject: (error) => {
      readiness.settled = true;
      reject(error);
    },
    settled: false,
  };
  return readiness;
}

function failureMessage(event: Event | undefined): string | null {
  const message = (event as ErrorEvent | undefined)?.message;
  return typeof message === 'string' && message.length > 0 ? message : null;
}

function formatWorkerErrorDetail(detail: unknown): string {
  if (detail instanceof Error) {
    return `${detail.name}: ${detail.message}`;
  }
  if (typeof detail === 'object' && detail !== null) {
    try {
      return JSON.stringify(detail);
    } catch {
      return String(detail);
    }
  }
  return String(detail);
}

export class WorkerEngine implements SimulationEnginePort {
  private worker: WorkerLike;
  private state: SimulationState;
  private runtime: SimulationRuntimeSnapshot = EMPTY_RUNTIME;
  private readonly topology: NetworkTopology;
  private readonly timeoutMs: number;
  private createWorker: () => WorkerLike;
  private readonly pending = new Map<string, PendingRequest>();
  private readonly listeners = new Set<(state: SimulationState) => void>();
  private playIntervalMs: number;
  private pcapRecords: PcapRecord[] = [];
  private lastPacket: InFlightPacket | null = null;
  private readonly traceDetailLevel: TraceDetailLevel;
  private readonly arpCache: ArpCacheMode | undefined;
  private disposed = false;
  private readiness: Readiness = createReadiness();
  /** Failures since a worker was last ready (REQ-542). */
  private failuresSinceReady = 0;
  private onMainThread = false;
  private respawnTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    topology: NetworkTopology,
    private readonly hookEngine: HookEngine,
    opts: WorkerEngineOptions = {},
  ) {
    this.topology = clone(topology);
    this.state = clone(opts.initialState ?? INITIAL_SIMULATION_STATE);
    this.playIntervalMs = opts.playIntervalMs ?? 500;
    this.traceDetailLevel = opts.traceDetailLevel ?? 'full';
    this.arpCache = opts.arpCache;
    this.timeoutMs = opts.timeoutMs ?? 5000;
    this.createWorker = opts.createWorker ?? createDefaultWorker;
    this.worker = this.createAndWireWorker();
    this.seedWorker();
  }

  ready(): Promise<void> {
    return this.readiness.promise;
  }

  getState(): SimulationState {
    return clone(this.state);
  }

  getTopology(): NetworkTopology {
    return clone(this.topology);
  }

  setState(state: SimulationState): void {
    this.state = clone(state);
    this.notify();
    this.fireAndForget({ type: 'setState', state });
  }

  subscribe(listener: (state: SimulationState) => void): () => void {
    if (this.disposed) {
      return () => undefined;
    }

    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async precompute(
    packet: InFlightPacket,
    failureState: FailureState = EMPTY_FAILURE_STATE,
  ): Promise<PacketTrace> {
    return (await this.request({ type: 'precompute', packet, failureState })) as PacketTrace;
  }

  async ping(srcNodeId: string, dstIp: string, options?: { ttl?: number }): Promise<PacketTrace> {
    const result = await this.request({ type: 'ping', srcNodeId, dstIp, options });
    await this.refreshPcapRecords();
    return result as PacketTrace;
  }

  async traceroute(srcNodeId: string, dstIp: string, maxHops = 30): Promise<PacketTrace[]> {
    const result = await this.request({ type: 'traceroute', srcNodeId, dstIp, maxHops });
    await this.refreshPcapRecords();
    return result as PacketTrace[];
  }

  async simulateDhcp(
    clientNodeId: string,
    failureState: FailureState = EMPTY_FAILURE_STATE,
    sessionId: string = crypto.randomUUID(),
  ): Promise<boolean> {
    const result = await this.request({
      type: 'simulateDhcp',
      clientNodeId,
      failureState,
      sessionId,
    });
    await this.refreshPcapRecords();
    return Boolean(result);
  }

  async simulateDns(
    clientNodeId: string,
    hostname: string,
    failureState: FailureState = EMPTY_FAILURE_STATE,
    sessionId: string = crypto.randomUUID(),
  ): Promise<string | null> {
    const result = await this.request({
      type: 'simulateDns',
      clientNodeId,
      hostname,
      failureState,
      sessionId,
    });
    await this.refreshPcapRecords();
    return typeof result === 'string' ? result : null;
  }

  async tcpConnect(
    clientNodeId: string,
    serverNodeId: string,
    srcPort: number,
    dstPort: number,
    failureState: FailureState = EMPTY_FAILURE_STATE,
    sessionId: string = crypto.randomUUID(),
  ): Promise<TcpHandshakeResult> {
    const result = await this.request({
      type: 'tcpConnect',
      clientNodeId,
      serverNodeId,
      srcPort,
      dstPort,
      failureState,
      sessionId,
    });
    await this.refreshPcapRecords();
    return result as TcpHandshakeResult;
  }

  async tcpDisconnect(
    connectionId: string,
    failureState: FailureState = EMPTY_FAILURE_STATE,
  ): Promise<TcpTeardownResult> {
    const result = await this.request({ type: 'tcpDisconnect', connectionId, failureState });
    await this.refreshPcapRecords();
    return result as TcpTeardownResult;
  }

  async sendTransfer(
    srcNodeId: string,
    dstNodeId: string,
    payload: string,
    options?: DataTransferOptions,
  ): Promise<TransferMessage> {
    const result = await this.request({
      type: 'sendTransfer',
      srcNodeId,
      dstNodeId,
      payload,
      options,
    });
    await this.refreshPcapRecords();
    return result as TransferMessage;
  }

  async send(
    packet: InFlightPacket,
    failureState: FailureState = EMPTY_FAILURE_STATE,
  ): Promise<void> {
    this.lastPacket = packet;
    await this.request({ type: 'send', packet, failureState });
    await this.refreshPcapRecords();
  }

  async resend(failureState?: FailureState): Promise<void> {
    const packet = this.lastPacket;
    if (!packet) return;
    const timestamp = Date.now();
    await this.send(
      { ...packet, id: `pkt-${timestamp}-${++resendSequence}`, timestamp },
      failureState ?? EMPTY_FAILURE_STATE,
    );
  }

  getLastPacket(): InFlightPacket | null {
    return this.lastPacket;
  }

  getTransferController(): DataTransferController | null {
    return null;
  }

  getPathMtuCache(_nodeId: string): PathMtuCache {
    return new PathMtuCache();
  }

  clearPathMtuCaches(): void {
    this.fireAndForget({ type: 'clearPathMtuCaches' });
  }

  pmtuLookup(_srcNodeId: string, _dstIp: string): number {
    return Number.POSITIVE_INFINITY;
  }

  exportPcap(traceId?: string): Uint8Array {
    return buildPcap(this.exportPcapRecords(traceId));
  }

  exportPcapRecords(_traceId?: string): PcapRecord[] {
    return clone(this.pcapRecords);
  }

  step(): void {
    this.fireAndForget({ type: 'step' });
  }

  setPlayInterval(ms: number): void {
    this.playIntervalMs = Math.max(50, Math.min(5000, ms));
    this.fireAndForget({ type: 'setPlayInterval', ms: this.playIntervalMs });
  }

  getPlayInterval(): number {
    return this.playIntervalMs;
  }

  setHighlightMode(mode: HighlightMode): void {
    this.state = { ...this.state, highlightMode: mode };
    this.notify();
    this.fireAndForget({ type: 'setHighlightMode', mode });
  }

  // The timer lives with the engine in the worker. Marking the mirror
  // "running" without telling the worker left the trace at its first hop.
  play(ms?: number): void {
    this.fireAndForget(ms === undefined ? { type: 'play' } : { type: 'play', ms });
  }

  pause(): void {
    this.fireAndForget({ type: 'pause' });
  }

  reset(): void {
    this.fireAndForget({ type: 'reset' });
  }

  clear(): void {
    this.state = clone(INITIAL_SIMULATION_STATE);
    this.pcapRecords = [];
    this.lastPacket = null;
    this.notify();
    this.fireAndForget({ type: 'clear' });
  }

  clearTraces(): void {
    this.pcapRecords = [];
    this.lastPacket = null;
    this.fireAndForget({ type: 'clearTraces' });
  }

  selectTrace(packetId: string): void {
    this.fireAndForget({ type: 'selectTrace', packetId });
  }

  selectHop(step: number): void {
    this.fireAndForget({ type: 'selectHop', step });
  }

  getRuntimeNodeIp(nodeId: string): string | null {
    return this.runtime.runtimeNodeIps[nodeId] ?? null;
  }

  getDhcpLeaseState(nodeId: string): DhcpLeaseState | null {
    return this.runtime.dhcpLeaseStates[nodeId] ?? null;
  }

  getDnsCache(nodeId: string): DnsCache | null {
    return this.runtime.dnsCaches[nodeId] ?? null;
  }

  getUdpBindings(nodeId: string): UdpBindings | null {
    return this.runtime.udpBindings[nodeId] ?? null;
  }

  getTcpConnections(): TcpConnection[] {
    return clone([...this.runtime.tcpConnections]);
  }

  getTcpConnectionsForNode(nodeId: string): TcpConnection[] {
    return this.getTcpConnections().filter(
      (connection) => connection.srcNodeId === nodeId || connection.dstNodeId === nodeId,
    );
  }

  getMulticastTableSnapshot(switchId: string): MulticastTableEntry[] {
    return this.runtime.multicastTables[switchId] ?? [];
  }

  getIgmpMembershipSnapshot(routerId: string): { interfaceId: string; group: string }[] {
    return this.runtime.igmpMemberships[routerId] ?? [];
  }

  getJoinedGroups(nodeId: string): string[] {
    return this.runtime.joinedGroups[nodeId] ?? [];
  }

  addMulticastMembership(
    switchId: string,
    vlanId: number,
    multicastMac: string,
    portId: string,
  ): void {
    this.ignoreFailure({
      type: 'multicastMembership',
      switchId,
      vlanId,
      multicastMac,
      portId,
      join: true,
    });
  }

  removeMulticastMembership(
    switchId: string,
    vlanId: number,
    multicastMac: string,
    portId: string,
  ): void {
    this.ignoreFailure({
      type: 'multicastMembership',
      switchId,
      vlanId,
      multicastMac,
      portId,
      join: false,
    });
  }

  addJoinedGroup(nodeId: string, group: string): void {
    this.ignoreFailure({ type: 'joinGroup', nodeId, group, join: true });
  }

  removeJoinedGroup(nodeId: string, group: string): void {
    this.ignoreFailure({ type: 'joinGroup', nodeId, group, join: false });
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    if (this.respawnTimer !== null) clearTimeout(this.respawnTimer);
    this.pending.forEach((pending) => {
      clearTimeout(pending.timeout);
      pending.reject(resultError('was disposed'));
    });
    this.pending.clear();
    this.listeners.clear();
    this.worker.postMessage({ type: 'dispose', id: makeRequestId() });
    this.worker.terminate();
  }

  private createAndWireWorker(): WorkerLike {
    const worker = this.createWorker();
    worker.onmessage = (event) => {
      if (this.worker === worker) this.handleEvent(event.data);
    };
    worker.onerror = (event) => {
      if (this.worker === worker) this.handleCrash('error', event);
    };
    worker.onmessageerror = () => {
      if (this.worker === worker) this.handleCrash('messageerror');
    };
    return worker;
  }

  private seedWorker(): void {
    const readiness = this.readiness;
    this.postCommand(
      {
        type: 'seed',
        topology: this.topology,
        state: this.state,
        playIntervalMs: this.playIntervalMs,
        traceDetailLevel: this.traceDetailLevel,
        ...(this.arpCache !== undefined ? { arpCache: this.arpCache } : {}),
      },
      'ready',
    ).then(
      () => {
        this.failuresSinceReady = 0;
        readiness.resolve();
      },
      (error: Error) => {
        // A crash is followed by another worker, whose seed settles readiness.
        if (error instanceof WorkerCrashError) return;
        // A worker that never answers its seed has failed before it was ready, as one that
        // crashed has: start another, then the main thread (REQ-542).
        if (error instanceof WorkerTimeoutError && !this.onMainThread && !this.disposed) {
          this.handleCrash('error', {
            message: `the worker did not answer within ${this.timeoutMs} ms`,
          } as ErrorEvent);
          return;
        }
        readiness.reject(error);
      },
    );
  }

  private async request(command: CommandBody): Promise<SimulationWorkerResult> {
    await this.readiness.promise;
    return this.postCommand(command, 'result');
  }

  /** A command nobody awaits: its failure is not an unhandled rejection. */
  private ignoreFailure(command: CommandBody): void {
    this.request(command).catch(() => undefined);
  }

  private postCommand(
    command: CommandBody,
    resolveOn: PendingRequest['resolveOn'],
  ): Promise<SimulationWorkerResult> {
    if (this.disposed) {
      return Promise.reject(resultError('is disposed'));
    }

    const id = makeRequestId();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new WorkerTimeoutError(resultError(`request ${id} timed out`).message));
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timeout, resolveOn });
      this.worker.postMessage({ ...command, id });
    });
  }

  private fireAndForget(command: CommandBody): void {
    this.request(command)
      .then(() => this.refreshPcapRecords())
      .catch(() => undefined);
  }

  private handleEvent(rawEvent: unknown): void {
    if (!isSimulationWorkerEvent(rawEvent)) {
      return;
    }

    switch (rawEvent.type) {
      case 'ready':
        this.resolvePending(rawEvent.id, null, 'ready');
        break;
      case 'state':
        this.state = clone(rawEvent.state);
        this.runtime = clone(rawEvent.runtime);
        this.notify();
        break;
      case 'result':
        this.resolvePending(rawEvent.id, rawEvent.result, 'result');
        break;
      case 'hook':
        void this.hookEngine.emit(rawEvent.point, rawEvent.context as never);
        break;
      case 'error':
        this.rejectPending(
          rawEvent.id,
          resultError(`${rawEvent.code}: ${formatWorkerErrorDetail(rawEvent.detail)}`),
        );
        break;
      case 'disposed':
        this.resolvePending(rawEvent.id, null, 'disposed');
        break;
    }
  }

  private resolvePending(
    id: string,
    result: SimulationWorkerResult,
    kind: PendingRequest['resolveOn'],
  ): void {
    const pending = this.pending.get(id);
    if (!pending || pending.resolveOn !== kind) {
      return;
    }

    clearTimeout(pending.timeout);
    this.pending.delete(id);
    pending.resolve(result);
  }

  private rejectPending(id: string, error: Error): void {
    const pending = this.pending.get(id);
    if (!pending) {
      return;
    }

    clearTimeout(pending.timeout);
    this.pending.delete(id);
    pending.reject(error);
  }

  /**
   * Starts another worker, after a delay that doubles with each failure since a worker was last
   * ready. A fourth failure in a row runs the worker's runtime on the main thread instead (REQ-542).
   */
  private handleCrash(reason: 'error' | 'messageerror', event?: Event): void {
    if (this.disposed) {
      return;
    }

    const detail = failureMessage(event);
    this.pending.forEach((pending) => {
      clearTimeout(pending.timeout);
      pending.reject(
        new WorkerCrashError(
          `[netlab] simulation worker crashed: ${reason}${detail ? ` (${detail})` : ''}`,
        ),
      );
    });
    this.pending.clear();
    this.worker.terminate();
    if (this.readiness.settled) {
      this.readiness = createReadiness();
    }

    this.failuresSinceReady += 1;
    if (this.onMainThread) {
      this.readiness.reject(
        resultError(`could not run on the main thread${detail ? `: ${detail}` : ''}`),
      );
      return;
    }
    if (this.failuresSinceReady > MAX_RESPAWNS) {
      this.onMainThread = true;
      console.warn(
        `[netlab] the simulation worker could not start (${this.failuresSinceReady} attempts` +
          `${detail ? `; last error: ${detail}` : ''}). The simulation now runs on the main thread. ` +
          'Pass `useMainThread` to <SimulationProvider>, <TopologyEditor> or <NetlabApp> to skip the ' +
          'worker, e.g. where a Content-Security-Policy blocks blob: workers.',
      );
      this.createWorker = createInProcessWorker;
      this.respawn();
      return;
    }

    const delay = RESPAWN_DELAY_MS * 2 ** (this.failuresSinceReady - 1);
    this.respawnTimer = setTimeout(() => {
      this.respawnTimer = null;
      this.respawn();
    }, delay);
    void this.hookEngine.emit('sandbox:engine-respawned', { reason }).catch(() => undefined);
  }

  private respawn(): void {
    if (this.disposed) return;
    this.worker = this.createAndWireWorker();
    this.seedWorker();
  }

  private async refreshPcapRecords(): Promise<void> {
    const result = await this.request({ type: 'exportPcapRecords' });
    this.pcapRecords = (Array.isArray(result) ? result : []) as PcapRecord[];
  }

  private notify(): void {
    const state = this.getState();
    this.listeners.forEach((listener) => listener(state));
  }
}
