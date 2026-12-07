import type { InFlightPacket } from './packets';
import type { ForwardDecision } from './layers';
import type { RouteEntry } from './routing';
import type { Edit } from '../sandbox/edits';
import type { SandboxMode } from '../sandbox/types';
import type { AssessmentConstraint } from '../assessments/types';
import type { TcpCongestionEvent } from './tcp-congestion';

/**
 * A Koa-style hook handler. Handlers for a point run in registration order;
 * call `await next()` to run the remaining handlers, or return without calling
 * it to stop the chain. Calling `next` twice throws.
 */
export type HookFn<T> = (ctx: T, next: () => Promise<void>) => Promise<void>;

/**
 * Every hook point and the handler type it takes. Subscribe with
 * `useNetlabHooks().on(point, handler)`; the handler's first argument is the
 * context described on each point.
 */
export interface HookMap {
  /** Simulation playback stepped onto the hop where a packet is created at `sourceNodeId`. */
  'packet:create': HookFn<{
    packet: InFlightPacket;
    sourceNodeId: string;
  }>;
  /** Simulation playback stepped onto a hop where a packet moves from `fromNodeId` to `toNodeId`. */
  'packet:forward': HookFn<{
    packet: InFlightPacket;
    fromNodeId: string;
    toNodeId: string;
    decision: ForwardDecision;
  }>;
  /** Simulation playback stepped onto the hop where a packet reaches `destinationNodeId`. */
  'packet:deliver': HookFn<{
    packet: InFlightPacket;
    destinationNodeId: string;
  }>;
  /** Simulation playback stepped onto the hop where `nodeId` dropped a packet; `reason` is the drop reason, `'unknown'` if none was recorded. */
  'packet:drop': HookFn<{
    packet: InFlightPacket;
    nodeId: string;
    reason: string;
  }>;
  /** A switch learns that `mac` is reached through `port`. Reserved: the built-in simulation does not emit this point; it is only reached through your own `emit`. */
  'switch:learn': HookFn<{
    nodeId: string;
    mac: string;
    port: string;
  }>;
  /** A router looks up `destination`; `resolvedRoute` is `null` when no route matches. Reserved: the built-in simulation does not emit this point; it is only reached through your own `emit`. */
  'router:lookup': HookFn<{
    nodeId: string;
    destination: string;
    resolvedRoute: RouteEntry | null;
  }>;
  /** A TCP sender's congestion control reported `event` for connection `connId`. Reserved: the built-in simulation does not emit this point; it is only reached through your own `emit`. */
  'tcp:congestion': HookFn<{
    connId: string;
    event: TcpCongestionEvent;
  }>;
  /** An HTTP `request` is intercepted at `nodeId`. Reserved: the built-in simulation does not emit this point; it is only reached through your own `emit`. */
  'fetch:intercept': HookFn<{
    request: Request;
    nodeId: string;
    sessionId?: string;
  }>;
  /** A `response` is about to be returned for `request` at `nodeId`. Reserved: the built-in simulation does not emit this point; it is only reached through your own `emit`. */
  'fetch:respond': HookFn<{
    request: Request;
    response: Response;
    nodeId: string;
    sessionId?: string;
  }>;
  /** A sandbox edit was not applied; `reason` says why, and `constraint` is the assessment rule it broke, if any. */
  'sandbox:edit-rejected': HookFn<{
    edit: unknown;
    reason:
      | 'unknown-kind'
      | 'not-paused'
      | 'validation-failed'
      | 'plugin-error'
      | 'assessment-constraint-violated'
      | 'controlled-rejected'
      | 'controlled-timeout'
      | 'controlled-missing-callback';
    constraint?: AssessmentConstraint;
  }>;
  /** A proposed sandbox edit got no accept/reject within `sandboxProposalTimeoutMs` and was rejected. */
  'sandbox:proposal-timeout': HookFn<{
    edit: Edit;
  }>;
  /** A sandbox edit was accepted and appended to the session. */
  'sandbox:edit-applied': HookFn<{
    edit: Edit;
  }>;
  /** Undo moved the sandbox history back past `edit`; `head` is the new history position. */
  'sandbox:edit-undone': HookFn<{
    edit: Edit;
    head: number;
  }>;
  /** Redo re-applied `edit`; `head` is the new history position. */
  'sandbox:edit-redone': HookFn<{
    edit: Edit;
    head: number;
  }>;
  /** `edit` was removed from the sandbox history; `head` is the new history position. */
  'sandbox:edit-reverted': HookFn<{
    edit: Edit;
    head: number;
  }>;
  /** Undo was requested with nothing to undo (history start or undo boundary); `head` is the current history position. */
  'sandbox:undo-blocked': HookFn<{
    head: number;
  }>;
  /** Every sandbox edit was cleared; `count` is how many there were. */
  'sandbox:reset-all': HookFn<{
    count: number;
  }>;
  /** The sandbox history hit its size cap and dropped its `count` oldest edits. */
  'sandbox:history-evicted': HookFn<{
    count: number;
  }>;
  /** A named snapshot was refused because `name` is blank or too long. */
  'sandbox:snapshot-invalid-name': HookFn<{
    name: string;
  }>;
  /** A named snapshot was refused because `name` is reserved. */
  'sandbox:snapshot-reserved-name': HookFn<{
    name: string;
  }>;
  /** A named snapshot was refused because `name` is already used. */
  'sandbox:snapshot-duplicate-name': HookFn<{
    name: string;
  }>;
  /** A named snapshot was refused because `max` snapshots already exist. */
  'sandbox:snapshot-cap-exceeded': HookFn<{
    max: number;
  }>;
  /** The sandbox history moved to snapshot `id`; `head` is the new history position. */
  'sandbox:snapshot-reverted': HookFn<{
    id: string;
    head: number;
  }>;
  /** The sandbox switched to `mode`. */
  'sandbox:mode-changed': HookFn<{
    mode: SandboxMode;
  }>;
  /** A sandbox session JSON file for `scenarioId` was imported with `editCount` edits. */
  'sandbox:session-imported': HookFn<{
    scenarioId: string;
    editCount: number;
    head: number;
  }>;
  /** A sandbox session JSON download of `sizeBytes` bytes was created. */
  'sandbox:session-exported': HookFn<{
    sizeBytes: number;
    scenarioId: string;
  }>;
  /** The assessment `rubricId` was passed, after `hintsUsed` hints and `durationMs` milliseconds. */
  'sandbox:assessment-passed': HookFn<{
    rubricId: string;
    hintsUsed: number;
    durationMs: number;
  }>;
  /** The sandbox panel switched to the `axis` tab. */
  'sandbox:panel-tab-opened': HookFn<{
    axis: 'packet' | 'node' | 'parameters' | 'traffic' | 'edits' | 'assessment';
  }>;
  /** A PCAP download of `bytes` bytes was created for `branch`. */
  'sandbox:pcap-exported': HookFn<{
    branch: 'alpha' | 'baseline' | 'whatif' | 'combined';
    bytes: number;
  }>;
  /** The simulation worker failed (`reason`) and was replaced with a new one. */
  'sandbox:engine-respawned': HookFn<{
    reason: 'error' | 'messageerror';
  }>;
  /** `edit` was left out of the URL state because its annotation is longer than `limit` characters. */
  'sandbox:url-overflow': HookFn<{
    edit: Edit;
    reason: 'annotation-too-long';
    limit: number;
  }>;
}

/** Name of a hook point, e.g. `'packet:forward'`. */
export type HookPoint = keyof HookMap;
