import { describe, expect, it } from 'vitest';
import { fragmentWorking, traceNotesSoFar } from './MtuFragmentationDemo';
import { mtuLessonActions, mtuLessonTopology } from './mtuFragmentationChallenges';
import { simHarness } from './simHarness';

const en = (english: string) => english;
const ja = (_english: string, japanese: string) => japanese;

// TC-283 — the notes gave the fragment count but not the sum behind it.
describe('the working behind the MTU lesson fragment count', () => {
  it('shows the sum at tunnel MTU 300, where there are 5 fragments', () => {
    expect(fragmentWorking(1200, 300, 5, en)).toBe(
      '1208 bytes to carry (1200 data + 8 ICMP header); each fragment carries 280 (MTU 300 − 20 IP header, rounded down to a multiple of 8); 1208 = 4 × 280 + 88, so 5 fragments',
    );
    expect(fragmentWorking(1200, 300, 5, ja)).toBe(
      '運ぶのは 1208 バイト (データ 1200 + ICMP ヘッダ 8)。断片 1 つが運べるのは 280 バイト (MTU 300 − IP ヘッダ 20 を 8 の倍数に切り捨て)。1208 = 4 × 280 + 88 なので、断片は 5 個',
    );
  });

  it('shows the sum at 604 (3 fragments) and at 628 (2 fragments)', () => {
    expect(fragmentWorking(1200, 604, 3, en)).toContain(
      'each fragment carries 584 (MTU 604 − 20 IP header, rounded down to a multiple of 8); 1208 = 2 × 584 + 40, so 3 fragments',
    );
    expect(fragmentWorking(1200, 628, 2, en)).toContain(
      'each fragment carries 608 (MTU 628 − 20 IP header, rounded down to a multiple of 8); 1208 = 1 × 608 + 600, so 2 fragments',
    );
    expect(fragmentWorking(1200, 628, 2, ja)).toContain('1208 = 1 × 608 + 600 なので、断片は 2 個');
  });

  it('rounds the fragment size down to a multiple of 8, and has no remainder term when it divides', () => {
    // MTU 626 leaves 606 bytes, which is not a multiple of 8.
    expect(fragmentWorking(1200, 626, 3, en)).toContain(
      'each fragment carries 600 (MTU 626 − 20 IP header, rounded down to a multiple of 8); 1208 = 2 × 600 + 8, so 3 fragments',
    );
    expect(fragmentWorking(1192, 620, 2, en)).toContain('1200 = 2 × 600, so 2 fragments');
  });

  // TC-284 — nothing was fragmented, so there is no sum to show.
  it('shows no working when nothing was fragmented', () => {
    expect(fragmentWorking(1200, 1228, 0, en)).toBeNull();
    expect(fragmentWorking(1200, undefined, 0, en)).toBeNull();
  });

  it('shows no working rather than a sum that disagrees with the trace', () => {
    expect(fragmentWorking(1200, 300, 4, en)).toBeNull();
  });
});

// TC-3223 (REQ-496): the notes count only the hops played so far.
describe('TC-3223: the MTU notes follow the trace as it plays', () => {
  async function traceOf(df: boolean) {
    const harness = simHarness(mtuLessonTopology(604));
    await mtuLessonActions(harness.engine, harness.topology, harness.sendPacket).ping(df);
    return harness.state().traces.slice(-1)[0]!;
  }

  it('a 1200-byte ping: fragments as R1 sends them, pending until Host B reassembles', async () => {
    const trace = await traceOf(false);
    const firstFragment = trace.hops.findIndex((hop) => hop.action === 'fragment');
    const reassembly = trace.hops.findIndex((hop) => hop.action === 'reassembly-complete');

    expect(traceNotesSoFar(trace, 0)).toEqual({
      fragments: 0,
      fragmentTotal: null,
      arrived: 0,
      reassembled: null,
      fragNeededMtu: null,
      finished: false,
    });
    expect(traceNotesSoFar(trace, firstFragment + 1)).toMatchObject({
      fragments: 1,
      fragmentTotal: 3,
      arrived: 0,
      reassembled: null,
    });
    const firstArrival = trace.hops.findIndex((hop) => hop.action === 'reassembly-pending');
    expect(traceNotesSoFar(trace, firstArrival + 1)).toMatchObject({
      arrived: 1,
      reassembled: null,
    });
    expect(traceNotesSoFar(trace, reassembly)).toMatchObject({ fragments: 3, reassembled: null });
    expect(traceNotesSoFar(trace, reassembly + 1)).toEqual({
      fragments: 3,
      fragmentTotal: 3,
      arrived: 3,
      reassembled: 3,
      fragNeededMtu: null,
      finished: true,
    });
  });

  it('a DF ping: fragmentation needed only from R1 drop', async () => {
    const trace = await traceOf(true);
    const drop = trace.hops.findIndex((hop) => hop.reason === 'fragmentation-needed');
    expect(traceNotesSoFar(trace, drop).fragNeededMtu).toBeNull();
    expect(traceNotesSoFar(trace, drop + 1).fragNeededMtu).toBe(604);
    expect(traceNotesSoFar(trace, trace.hops.length).finished).toBe(true);
  });
});
