import { describe, expect, it } from 'vitest';
import { wifi as en } from '../../src/i18n/locales/en/concept/decks/wifi';
import { wifi as ja } from '../../src/i18n/locales/ja/concept/decks/wifi';

/**
 * REQ-776: the Wi-Fi deck says the join in 802.11's order: authentication,
 * then association, then the keys from the 4-way handshake.
 */
describe('the Wi-Fi deck’s join order', () => {
  it('TC-3824: authenticate comes before associate, and the 4-way handshake after both, in English and Japanese', () => {
    expect(en['learning.concept.wifi.q3.c']).toMatch(/^Authenticate and associate/);
    const why = en['learning.concept.wifi.q3.why']!;
    expect(why.indexOf('authentication')).toBeLessThan(why.indexOf('associates'));
    expect(why.indexOf('associates')).toBeLessThan(why.indexOf('4-way handshake'));

    expect(ja['learning.concept.wifi.q3.c']).toMatch(/認証.*結合/);
    const whyJa = ja['learning.concept.wifi.q3.why']!;
    expect(whyJa.indexOf('認証')).toBeLessThan(whyJa.indexOf('結合'));
    expect(whyJa.indexOf('結合')).toBeLessThan(whyJa.indexOf('4 ウェイハンドシェイク'));
  });
});
