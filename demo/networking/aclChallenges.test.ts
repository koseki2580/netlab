/**
 * TC-2872: the firewall lesson's challenges (REQ-449) are reached only by what
 * the simulation engine did on the learner's sends: the ACL decision on the
 * trace and the firewall's connection table. The engine runs headless here,
 * driven the way the lesson drives it.
 */
import { describe, expect, it } from 'vitest';
import { ACL_DEMO_TOPOLOGY } from '../simulation/AclDemo';
import { aclChallenges, aclLessonActions, aclObservation } from './aclChallenges';
import { simHarness } from './simHarness';

/** The lesson with its four buttons: the page's own actions. */
function lesson() {
  const harness = simHarness(ACL_DEMO_TOPOLOGY);
  const challenges = () => aclChallenges(aclObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return { challenges, byId, harness, ...aclLessonActions(harness.sendPacket) };
}

describe('TC-2872: the firewall challenges are reached only by what the engine did on the learner’s sends', () => {
  it('none is reached before anything is sent', () => {
    expect(
      lesson()
        .challenges()
        .map((c) => [c.id, c.reached]),
    ).toEqual([
      ['return-through', false],
      ['default-deny', false],
    ]);
  });

  it('return-through: after HTTP, the return comes in through eth1 on the tracked connection', async () => {
    const scene = lesson();
    await scene.sendHttp();
    expect(scene.byId('return-through').reached).toBe(false);
    await scene.sendReturn('http');
    const reached = scene.byId('return-through');
    expect(reached.reached).toBe(true);
    // The engine's connection table and the rule eth1 holds.
    expect(reached.why.en).toContain('10.0.1.10:40000 → 203.0.113.50:80');
    expect(reached.why.en).toContain('marked established');
    expect(reached.why.en).toContain('deny-all (deny)');
    expect(reached.why.en).toContain('eth1');
    expect(reached.why.ja).toContain('10.0.1.10:40000 → 203.0.113.50:80');
    expect(reached.why.ja).toContain('いま established（conntrack の ESTABLISHED 状態）');
  });

  it('return-through is not reached by a return with no connection, sent first or after SSH', async () => {
    const first = lesson();
    await first.sendReturn('http');
    expect(first.byId('return-through').reached).toBe(false);

    const afterSsh = lesson();
    await afterSsh.sendSsh();
    await afterSsh.sendReturn('ssh');
    expect(afterSsh.byId('return-through').reached).toBe(false);
  });

  it('default-deny: SSH matches no rule on eth0 and the default policy refuses it', async () => {
    const scene = lesson();
    await scene.sendSsh();
    const reached = scene.byId('default-deny');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('port 22');
    expect(reached.why.en).toContain(
      'allow-http (permit, port 80), allow-https (permit, port 443)',
    );
    expect(reached.why.ja).toContain('ポート 22');
  });

  it('default-deny is not reached by HTTP (permitted) nor by a return a deny rule refuses', async () => {
    const http = lesson();
    await http.sendHttp();
    expect(http.byId('default-deny').reached).toBe(false);

    const explicit = lesson();
    await explicit.sendReturn('http');
    expect(explicit.byId('default-deny').reached).toBe(false);
  });
});

describe('TC-3053: the Server’s return is a SYN-ACK, and the connection is established only once it has passed', () => {
  it('the return is sent as a TCP SYN-ACK from the server port to the client port', async () => {
    const scene = lesson();
    await scene.sendHttp();
    expect(scene.harness.state().connTrackTables[0]!.entries[0]!.state).toBe('new');
    await scene.sendReturn('http');
    const trace = scene.harness.state().traces.slice(-1)[0]!;
    expect(trace.label).toBe('TCP SYN-ACK');
    expect(trace.hops[0]).toMatchObject({ srcPort: 80, dstPort: 40000 });
    expect(scene.harness.state().connTrackTables[0]!.entries[0]!.state).toBe('established');
  });
});

describe('TC-3054: only the reply on a connection that was let out gets in', () => {
  it('SSH then its SYN-ACK: both refused; HTTP then the SSH SYN-ACK: refused; HTTP then its SYN-ACK: reached', async () => {
    const ssh = lesson();
    await ssh.sendSsh();
    await ssh.sendReturn('ssh');
    expect(ssh.harness.state().traces.slice(-1)[0]!.status).toBe('dropped');
    expect(ssh.byId('return-through').reached).toBe(false);

    const crossed = lesson();
    await crossed.sendHttp();
    await crossed.sendReturn('ssh');
    expect(crossed.harness.state().traces.slice(-1)[0]!.status).toBe('dropped');
    expect(crossed.byId('return-through').reached).toBe(false);
    await crossed.sendReturn('http');
    expect(crossed.byId('return-through').reached).toBe(true);
  });
});

describe('TC-3055: the firewall goals read naturally in Japanese', () => {
  it('default-deny says no rule names the packet; the why has no space before しかない', async () => {
    const scene = lesson();
    expect(scene.byId('default-deny').goal.ja).toBe(
      'このパケットを名指しで拒否するルールはないのに、R-FW がそのパケットを拒否するようにしてください。',
    );
    await scene.sendHttp();
    await scene.sendReturn('http');
    expect(scene.byId('return-through').why.ja).toContain('deny-all（deny）しかないのに');
  });
});
