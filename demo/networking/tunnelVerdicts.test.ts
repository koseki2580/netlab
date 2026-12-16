import { describe, expect, it } from 'vitest';
import { mplsTopology } from './MplsL3vpnDemo';
import { vxlanTopology } from './VxlanEvpnDemo';
import { mplsLessonActions, type MplsRouter } from './mplsL3vpnChallenges';
import { simHarness } from './simHarness';
import {
  mplsQuestion,
  mplsWhy,
  readMplsRun,
  readVxlanRun,
  vxlanQuestion,
  vxlanWhy,
} from './tunnelVerdicts';
import { vxlanLessonActions } from './vxlanEvpnChallenges';

async function mpls(php: boolean, cleared: MplsRouter | null) {
  const topology = mplsTopology(php, cleared);
  const run = readMplsRun(await mplsLessonActions(simHarness(topology).engine).send(), topology)!;
  const question = mplsQuestion(cleared, run);
  return { run, question, why: mplsWhy(run) };
}

describe('TC-3542: the MPLS lesson answers from the labels the simulator used (REQ-641)', () => {
  it('label 3 advertised: only the VPN label reaches PE2', async () => {
    const { question, why } = await mpls(true, null);
    expect(question.answer).toBe('24010');
    expect(question.options.map((option) => option.id)).toContain('24010');
    expect(why.en).toContain('P removed 16001');
    expect(why.ja).toContain('P は 16001 を外し');
  });

  it('label 16002 advertised: P puts it in place of 16001', async () => {
    const { question, why } = await mpls(false, null);
    expect(question.answer).toBe('16002-24010');
    expect(question.options.map((option) => option.id)).toContain('16002-24010');
    expect(why.en).toContain('two lookups');
    expect(why.ja).toContain('検索は 2 回');
  });

  it.each([
    ['p1', 'P received the ping with 16001 / 24010'],
    ['pe2', 'PE2 received the ping with 24010'],
  ] as const)('%s cleared: that router drops the ping', async (router, reason) => {
    const { question, why } = await mpls(true, router);
    expect(question.answer).toBe(router);
    expect(why.en).toContain(reason);
  });

  it('PE1 cleared: the ping arrives and the answer dies at PE1', async () => {
    const { question, why } = await mpls(true, 'pe1');
    expect(question.answer).toBe('pe1');
    expect(why.en).toContain('The ping reached CE2');
    expect(why.ja).toContain('ping は CE2 に届きました');
  });

  it('has no answer before the ping', () => {
    expect(mplsQuestion(null, null).answer).toBeUndefined();
    expect(mplsQuestion('p1', null).answer).toBeUndefined();
  });

  it('VXLAN: the same VNI delivers, another is dropped at Leaf2 with both numbers', async () => {
    const go = async (leaf2: number) =>
      readVxlanRun(
        await vxlanLessonActions(simHarness(vxlanTopology(leaf2)).engine).send(),
        leaf2,
      )!;
    const ok = await go(10000);
    expect(vxlanQuestion(10000, 10000, ok).answer).toBe('host-b');
    expect(vxlanWhy(ok).en).toContain('50 bytes');
    const lost = await go(20000);
    expect(vxlanQuestion(10000, 20000, lost).answer).toBe('leaf2');
    for (const text of [vxlanWhy(lost).en, vxlanWhy(lost).ja]) {
      expect(text).toContain('10000');
      expect(text).toContain('20000');
    }
  });
});
