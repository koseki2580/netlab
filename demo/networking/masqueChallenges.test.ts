/** REQ-449 — the MASQUE lesson's challenge (TC-3108). */
import { describe, expect, it } from 'vitest';
import { masqueChallenges } from './masqueChallenges';

const first = (setup: Parameters<typeof masqueChallenges>[0]) => masqueChallenges(setup)[0]!;

describe('TC-3108: the MASQUE challenge is reached only by the setup the model says hides the site from the Wi-Fi yet lets one party link you', () => {
  it('is not reached with two relays, the lab’s initial setup: nobody links you', () => {
    expect(first('two-hop').reached).toBe(false);
  });

  it('is reached with one proxy: the Wi-Fi sees only the proxy, and the proxy knows both', () => {
    expect(first('one-proxy').reached).toBe(true);
    expect(first('one-proxy').why.en).toContain('192.0.2.10 → 203.0.113.9');
    expect(first('one-proxy').why.en).toContain('the proxy opens the CONNECT-UDP request');
    expect(first('one-proxy').why.ja).toContain('192.0.2.10 → 203.0.113.9');
  });

  it('near miss: direct is not reached — the Wi-Fi itself sees the site’s address', () => {
    expect(first('direct').reached).toBe(false);
  });
});
