import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../../src/cli/runtime';
import { HookEngine } from '../../src/hooks/HookEngine';
import { PortChannel } from '../../src/layers/l2-datalink/PortChannel';
import { MainThreadEngine } from '../../src/simulation/worker/MainThreadEngine';
import type { PacketTrace } from '../../src/types/simulation';
import { haTopology } from './HighAvailabilityDemo';
import { R2_DEFAULT_PRIORITY } from './haChallenges';
import {
  LACP_FLOWS,
  lacpBundle,
  lacpFailAnswer,
  lacpFlowPacket,
  lacpFailWhy,
  lacpHashAnswers,
  lacpHashWhy,
} from './haLacp';

/** REQ-771: the bundle's members and the member each flow uses. */
describe('the HA lesson’s LACP bundle', () => {
  it('TC-3817: with both members up the two flows use different members; with fa0/1 down both use fa0/2 and only flow A moved', () => {
    const before = lacpBundle(false);
    expect(before.members).toEqual([
      { id: 'fa0/1', up: true },
      { id: 'fa0/2', up: true },
    ]);
    expect(before.flows).toEqual([
      { id: 'A', member: 'fa0/1' },
      { id: 'B', member: 'fa0/2' },
    ]);

    const after = lacpBundle(true);
    expect(after.members).toEqual([
      { id: 'fa0/1', up: false },
      { id: 'fa0/2', up: true },
    ]);
    expect(after.flows).toEqual([
      { id: 'A', member: 'fa0/2' },
      { id: 'B', member: 'fa0/2' },
    ]);
  });
});

/** REQ-794: what the learner is asked, answered by the bundle's own hash. */
describe('the HA lesson’s LACP questions', () => {
  const picked = (down: readonly string[], dstPort: number) =>
    new PortChannel({
      id: 'po1',
      activeMemberPortIds: ['fa0/1', 'fa0/2'].filter((member) => !down.includes(member)),
    })
      .selectMember({ ...LACP_FLOWS[0]!.key, dstPort })
      .memberPortId.replace('/', '-');

  it('TC-3870: flow A’s answer is fa0/1 and B’s fa0/2, as PortChannel picks them; with fa0/1 down A’s is fa0/2', () => {
    expect(lacpHashAnswers()).toEqual({ A: 'fa0-1', B: 'fa0-2' });
    expect(lacpHashAnswers()).toEqual({ A: picked([], 51514), B: picked([], 51516) });
    expect(lacpFailAnswer()).toBe('fa0-2');
    expect(lacpFailAnswer()).toBe(picked(['fa0/1'], 51514));
  });

  it('TC-3871: the reasons name the client ports and members, then say A moved, B did not, and po1 stayed up', () => {
    const hash = lacpHashWhy();
    expect(hash.en).toContain('51514');
    expect(hash.en).toContain('51516');
    expect(hash.en).toContain('flow A on fa0/1');
    expect(hash.en).toContain('flow B on fa0/2');
    expect(hash.ja).toContain('通信 A は fa0/1');
    expect(hash.ja).toContain('通信 B は fa0/2');

    const fail = lacpFailWhy();
    expect(fail.en).toContain('Flow A moved to fa0/2');
    expect(fail.en).toContain('flow B was on fa0/2 already and did not move');
    expect(fail.en).toContain('po1 stays up');
    expect(fail.ja).toContain('通信 A は fa0/2 へ移り');
    expect(fail.ja).toContain('po1 はつながったまま');
  });
});

/** REQ-800: the lesson's own segments, sent through the engine on the lesson's diagram. */
describe('the HA lesson’s flows through the simulation engine', () => {
  const linksOf = (trace: PacketTrace) => [
    ...new Set(
      trace.hops
        .filter((hop) => hop.activeEdgeId?.startsWith('po1-') && !hop.event.startsWith('arp'))
        .map((hop) => hop.activeEdgeId),
    ),
  ];
  const sendAll = async (fa01Down: boolean, flows: ('A' | 'B')[]) => {
    const engine = new MainThreadEngine(
      enrichTopology(haTopology(false, R2_DEFAULT_PRIORITY, 'r1', fa01Down)),
      new HookEngine(),
    );
    const traces: PacketTrace[] = [];
    for (const [index, flow] of flows.entries()) {
      const before = engine.getState().traces.length;
      await engine.send(lacpFlowPacket(flow, 'r1', index));
      traces.push(engine.getState().traces[before]!);
    }
    engine.dispose();
    return traces;
  };

  it('TC-3894: flow A crosses fa0/1 and B fa0/2, the lesson’s answers; with fa0/1 down A crosses fa0/2', async () => {
    const [a, b] = await sendAll(false, ['A', 'B']);
    expect(a!.status).toBe('delivered');
    expect(b!.status).toBe('delivered');
    expect(linksOf(a!)).toEqual([`po1-${lacpHashAnswers().A}`]);
    expect(linksOf(b!)).toEqual([`po1-${lacpHashAnswers().B}`]);
    const [moved] = await sendAll(true, ['A']);
    expect(moved!.status).toBe('delivered');
    expect(linksOf(moved!)).toEqual([`po1-${lacpFailAnswer()}`]);
  });
});
