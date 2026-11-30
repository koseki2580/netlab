/** REQ-449 — the optical lesson's challenges, checked by the budget model (TC-2630). */
import { describe, expect, it } from 'vitest';
import { ASKED_LINK, budget, type Link } from './optical';
import { opticalChallenges } from './opticalChallenges';

const challenge = (link: Link, id: string) => {
  const found = opticalChallenges(link).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2630: the optical challenges are reached by the link the model says reaches them', () => {
  it('none is reached on the asked link', () => {
    expect(opticalChallenges(ASKED_LINK).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('fibre-only: with 4 connectors at 30 km, 1550 nm keeps 4 dB; 1310 nm, 2 connectors or a longer link do not', () => {
    const at1550: Link = { ...ASKED_LINK, fibre: 'smf-1550', connectors: 4 };
    const reached = challenge(at1550, 'fibre-only');
    expect(reached.reached).toBe(true);
    expect(budget(at1550).marginDb).toBe(4);
    expect(reached.why.en).toContain('7.5 dB');
    expect(reached.why.en).toContain('margin is 4 dB');
    expect(reached.why.ja).toContain('余裕は 4 dB');
    // The text above the challenges states 1550 nm with 2 connectors; that is not the goal.
    expect(challenge({ ...at1550, connectors: 2 }, 'fibre-only').reached).toBe(false);
    expect(challenge({ ...at1550, fibre: 'smf-1310' }, 'fibre-only').reached).toBe(false);
    expect(challenge({ ...at1550, km: 30.1 }, 'fibre-only').reached).toBe(false);
  });

  it('longest-comfortable: 27.1 km keeps 3.01 dB; 27.2 km falls to 2.98 dB; 27 km is not the longest', () => {
    const reached = challenge({ ...ASKED_LINK, km: 27.1 }, 'longest-comfortable');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('3.01 dB');
    expect(reached.why.en).toContain('2.98 dB');
    expect(challenge({ ...ASKED_LINK, km: 27.2 }, 'longest-comfortable').reached).toBe(false);
    expect(challenge({ ...ASKED_LINK, km: 27 }, 'longest-comfortable').reached).toBe(false);
    expect(
      challenge({ ...ASKED_LINK, fibre: 'smf-1550', km: 27.1 }, 'longest-comfortable').reached,
    ).toBe(false);
  });

  it('down-with-light: 500 m of multimode has margin but exceeds the 300 m reach; 300 m comes up', () => {
    const mmf: Link = { fibre: 'mmf-850', km: 0.5, connectors: 2 };
    const reached = challenge(mmf, 'down-with-light');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(`${budget(mmf).marginDb} dB`);
    expect(reached.why.en).toContain('300 m');
    expect(challenge({ ...mmf, km: 0.3 }, 'down-with-light').reached).toBe(false);
    // Down on loss, not reach: 2 km and 8 connectors.
    expect(challenge({ fibre: 'mmf-850', km: 2, connectors: 8 }, 'down-with-light').reached).toBe(
      false,
    );
    expect(challenge({ ...ASKED_LINK, km: 40 }, 'down-with-light').reached).toBe(false);
  });
});

describe('TC-2720: the longest-comfortable challenge asks for an estimate in km, valued by the budget model', () => {
  it('its value is the 27.1 km that reaches it; the patch-panel and multimode goals ask for none', () => {
    const [fibreOnly, longest, downWithLight] = opticalChallenges(ASKED_LINK);
    expect(longest!.estimate).toMatchObject({ unit: { en: 'km', ja: 'km' }, value: 27.1 });
    expect(
      challenge({ ...ASKED_LINK, km: longest!.estimate!.value }, 'longest-comfortable').reached,
    ).toBe(true);
    // Splices are the term a fibre-only estimate (10 dB / 0.35 dB/km = 28.5 km) leaves out.
    expect(longest!.estimate!.gap.en).toContain('splices');
    expect(longest!.estimate!.gap.ja).toContain('融着');
    expect(fibreOnly!.estimate).toBeUndefined();
    expect(downWithLight!.estimate).toBeUndefined();
  });
});

describe('TC-2818: the longest-comfortable estimate asks for km and explains a low and a high miss', () => {
  const estimate = challenge(ASKED_LINK, 'longest-comfortable').estimate!;
  it('asks for the km, to 0.1 km', () => {
    expect(estimate.question?.ja).toBe(
      'まず予想：1310 nm・コネクタ 2 個で、3 dB の余裕を残せる最長のリンクは何 km？（0.1 km 単位）',
    );
  });
  it('high: the splices were left out (28.5 km); low: 27.1 km still keeps 3.01 dB, 27.2 km only 2.98 dB', () => {
    expect(estimate.gapHigh?.en).toContain('28.5 km');
    expect(estimate.gapHigh?.ja).toContain('融着');
    expect(estimate.gapLow?.en).toContain('3.01 dB');
    expect(estimate.gapLow?.en).toContain('2.98 dB');
    expect(estimate.gapLow?.ja).toContain('22.2 km');
  });
});
