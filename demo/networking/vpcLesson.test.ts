/** REQ-374 — the VPC's four connections, on the simulator, end as the lesson says (TC-1800). */
import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../../src/cli/runtime';
import { HookEngine } from '../../src/hooks/HookEngine';
import { MainThreadEngine } from '../../src/simulation/worker/MainThreadEngine';
import {
  VPC_CASES,
  VPC_START,
  readVpcTrace,
  sendVpcCase,
  vpcChallenges,
  vpcSyn,
  vpcTopology,
  type VpcCaseId,
  type VpcOutcome,
  type VpcSettings,
} from './vpcLesson';

async function run(id: string, settings: VpcSettings = VPC_START) {
  const engine = new MainThreadEngine(
    enrichTopology(vpcTopology('en', settings)),
    new HookEngine(),
  );
  const situation = VPC_CASES.find((candidate) => candidate.id === id)!;
  return readVpcTrace((await sendVpcCase(engine, situation))!);
}

describe('TC-1800: each connection ends as the lesson says', () => {
  it('web-in: the gateway maps the public address to web', async () => {
    expect(await run('web-in')).toMatchObject({
      arrived: true,
      endedAt: 'web',
      rewrites: ['internet GW: 198.51.100.1 → 10.0.1.10'],
    });
  });
  it('db-out: the NAT gateway, then the internet gateway, put their addresses on it', async () => {
    expect(await run('db-out')).toMatchObject({
      arrived: true,
      rewrites: ['NAT GW: 10.0.2.10 → 10.0.1.30', 'internet GW: 10.0.1.30 → 198.51.100.1'],
    });
  });
  it('db-in: nothing comes in to a private address', async () => {
    expect(await run('db-in')).toMatchObject({
      arrived: false,
      endedAt: 'internet GW',
      reason: 'no-nat-entry',
    });
  });
  it('ssh-in: the security group stops TCP 22', async () => {
    expect(await run('ssh-in')).toMatchObject({
      arrived: false,
      endedAt: 'internet GW',
      reason: 'acl-deny',
    });
  });
  it('the lesson says each one’s fate as the simulator gives it', async () => {
    for (const situation of VPC_CASES)
      expect((await run(situation.id)).fate, situation.id).toBe(situation.fate);
  });
});

/**
 * TC-2362 — the subnets' node labels are in the page's language and fit their
 * boxes. A switch box is 80 px wide with 8 px padding a side, its label 11 px
 * monospace: a Latin character takes 0.6 em, a full-width one 1 em.
 */
describe('TC-2362: the subnet labels are localized and fit their boxes', () => {
  const LABEL_ROOM_PX = 80 - 2 * 8;
  const widthPx = (label: string) =>
    [...label].reduce((sum, char) => sum + (char.charCodeAt(0) > 0xff ? 11 : 11 * 0.6), 0);
  const labelOf = (locale: 'en' | 'ja', id: string) =>
    String(vpcTopology(locale).nodes.find((node) => node.id === id)?.data.label);

  it('in English they read public and private', () => {
    expect(labelOf('en', 'sw-public')).toBe('public');
    expect(labelOf('en', 'sw-private')).toBe('private');
  });

  it('in Japanese they read 公開 and 非公開, as the lesson’s terms do', () => {
    expect(labelOf('ja', 'sw-public')).toBe('公開');
    expect(labelOf('ja', 'sw-private')).toBe('非公開');
  });

  it('in Japanese the user is 利用者; the gateways keep their short names, which fit', () => {
    expect(labelOf('ja', 'user')).toBe('利用者');
    expect(labelOf('en', 'user')).toBe('user');
    expect(labelOf('ja', 'igw')).toBe('internet GW');
    expect(labelOf('ja', 'natgw')).toBe('NAT GW');
  });

  it('each fits inside its box in both languages', () => {
    for (const locale of ['en', 'ja'] as const)
      for (const id of ['sw-public', 'sw-private'])
        expect(widthPx(labelOf(locale, id)), `${locale} ${id}`).toBeLessThanOrEqual(LABEL_ROOM_PX);
  });

  it('the simulator still runs the lesson with the Japanese labels', async () => {
    const engine = new MainThreadEngine(enrichTopology(vpcTopology('ja')), new HookEngine());
    const situation = VPC_CASES.find((candidate) => candidate.id === 'db-out')!;
    const packet = vpcSyn(situation);
    await engine.send(packet);
    const trace = engine.getState().traces.find((candidate) => candidate.packetId === packet.id)!;
    expect(readVpcTrace(trace).arrived).toBe(true);
  });
});

describe('TC-3623: each connection ends where the settings say', () => {
  it('the answer to db’s request comes in through a filter that remembers, with no rule for it', async () => {
    expect(await run('reply-in')).toMatchObject({ fate: 'arrives', endedAt: 'db' });
    expect(await run('reply-in', { ...VPC_START, inbound: [] })).toMatchObject({ fate: 'arrives' });
  });
  it('a filter that forgets stops the answer, though the request got out', async () => {
    const forgets = { ...VPC_START, remembers: false };
    expect(await run('db-out', forgets)).toMatchObject({ fate: 'arrives' });
    expect(await run('reply-in', forgets)).toMatchObject({
      fate: 'filter',
      endedAt: 'internet GW',
    });
  });
  it('without the private subnet’s default route db stops at the NAT gateway, and web still serves', async () => {
    const noRoute = { ...VPC_START, privateRoute: false };
    expect(await run('db-out', noRoute)).toMatchObject({ fate: 'no-route', endedAt: 'NAT GW' });
    expect(await run('web-in', noRoute)).toMatchObject({ fate: 'arrives' });
  });
  it('the inbound rules decide by port', async () => {
    const ssh = { ...VPC_START, inbound: [22] };
    expect(await run('ssh-in', ssh)).toMatchObject({ fate: 'arrives' });
    expect(await run('web-in', ssh)).toMatchObject({ fate: 'filter' });
  });
});

describe('TC-3624: the VPC challenges are reached only by their setting', () => {
  const reached = async (settings: VpcSettings) => {
    const runs: Partial<Record<VpcCaseId, VpcOutcome>> = {};
    for (const { id } of VPC_CASES) runs[id] = await run(id, settings);
    return vpcChallenges(settings, runs)
      .filter((challenge) => challenge.reached)
      .map((challenge) => challenge.id);
  };
  it('none by the network as it is built', async () => {
    expect(await reached(VPC_START)).toEqual([]);
  });
  it('each by its own setting', async () => {
    expect(await reached({ ...VPC_START, inbound: [22] })).toEqual(['ssh-not-http']);
    expect(await reached({ ...VPC_START, remembers: false })).toEqual(['answer-lost']);
    expect(await reached({ ...VPC_START, privateRoute: false })).toEqual(['db-offline']);
  });
  it('none before anything is sent', () => {
    expect(
      vpcChallenges({ ...VPC_START, inbound: [22] }, {}).some((challenge) => challenge.reached),
    ).toBe(false);
  });
});
