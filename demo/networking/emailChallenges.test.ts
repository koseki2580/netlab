/** REQ-449 — the email lesson's challenges, checked by the MX and DMARC model (TC-3116). */
import { describe, expect, it } from 'vitest';
import { emailChallenges, type EmailExplore } from './emailChallenges';

/** The page's initial settings: both MX hosts up, example.com at p=reject. */
const START: EmailExplore = { down: new Set(), policy: 'reject' };
const byId = (state: EmailExplore, id: string) => emailChallenges(state).find((c) => c.id === id)!;

describe('TC-3116: the email challenges are reached only by the settings the MX and DMARC model accept', () => {
  it('none is reached in the initial state', () => {
    expect(emailChallenges(START).map((c) => c.reached)).toEqual([false, false]);
  });

  it('backup-mx: mx1 down delivers to mx2 on the second attempt; mx2 down, or both down, does not', () => {
    const reached = byId({ ...START, down: new Set(['mx1.example.org']) }, 'backup-mx');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('mx1.example.org has preference 10');
    expect(reached.why.en).toContain('after 2 attempts');
    expect(reached.why.ja).toContain('2 回目の試行');
    expect(byId({ ...START, down: new Set(['mx2.example.org']) }, 'backup-mx').reached).toBe(false);
    expect(
      byId({ ...START, down: new Set(['mx1.example.org', 'mx2.example.org']) }, 'backup-mx')
        .reached,
    ).toBe(false);
  });

  it('list-to-spam: p=quarantine reaches it; p=reject (550) and p=none (inbox) do not', () => {
    const reached = byId({ ...START, policy: 'quarantine' }, 'list-to-spam');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('SPF gives “pass”, but for lists.example.net');
    expect(reached.why.en).toContain('DKIM d=mail.example.com gives “fail”');
    expect(reached.why.en).toContain('DMARC is “fail”, and p=quarantine');
    expect(byId({ ...START, policy: 'none' }, 'list-to-spam').reached).toBe(false);
  });
});
