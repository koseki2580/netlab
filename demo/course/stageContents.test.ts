import { describe, expect, it } from 'vitest';
import { examLevel } from './examLevels';
import { STAGES } from './stages';

/**
 * TC-3499 — what stage 2 (LAN) holds, and that its trunk questions agree with
 * the VLAN lesson (REQ-625). The lesson's run is pinned in
 * `demo/networking/VlanDemo.engine.test.ts` (TC-1460): with the trunk cut, a
 * host's ARP question for its gateway is heard only in its own VLAN, nobody
 * answers, and nothing is sent.
 */
const stage = (number: number) => STAGES.find((entry) => entry.number === number)!;
const testsOf = (number: number) =>
  stage(number).checkpoints.flatMap((checkpoint) =>
    checkpoint.kind === 'exam' ? [examLevel(checkpoint.level)!] : [],
  );
const questionsOf = (number: number) =>
  testsOf(number).flatMap((level) => level.slots?.flat() ?? level.questions);
const right = (q: { options: readonly { en: string }[]; answer: number }) =>
  q.options[q.answer]!.en;

describe('stage 2 and the optical and PON lessons (TC-3499)', () => {
  it('stage 2 lists no optical or PON lesson; stage 6 does', () => {
    for (const path of ['/networking/optical', '/networking/pon']) {
      expect(stage(2).lessons as readonly string[]).not.toContain(path);
      expect(stage(6).lessons as readonly string[]).toContain(path);
    }
  });

  it('the optical question is asked in stage 6’s second test, not in stage 2’s', () => {
    expect(questionsOf(2).some((q) => q.taughtBy === 'optical')).toBe(false);
    expect(testsOf(2).some((level) => level.path.some((stop) => stop.id === 'optical'))).toBe(
      false,
    );
    const second = testsOf(6)[1]!;
    const optical = second.slots!.flat().find((q) => q.id === 's2-optical-margin');
    expect(optical?.taughtBy).toBe('optical');
    expect(second.path.find((stop) => stop.id === 'optical')?.path).toBe('/networking/optical');
  });

  it('every trunk-cut question agrees with the VLAN lesson: the ARP for the gateway goes unanswered', () => {
    const cut = questionsOf(2).filter((q) => /trunk .*cut/i.test(q.prompt.en));
    expect(cut.length).toBeGreaterThanOrEqual(3);
    for (const q of cut) {
      // No answer or explanation says the frame is stopped at the switch.
      expect(`${right(q)} ${q.explanation.en}`, q.id).not.toMatch(
        /stop(s|ped)? at SW1|drop at SW1/,
      );
      expect(q.explanation.ja, q.id).not.toMatch(/SW1 で止ま/);
    }
    const arp = cut.find((q) => q.id === 's2-vlan-trunk-cut-b')!;
    expect(arp.prompt.en).toMatch(/ARP/);
    expect(right(arp)).toBe('Nobody answers; B1 sends nothing');
    expect(arp.options[arp.answer]!.ja).toBe('だれも答えず、B1 は何も送らない');
  });
});
