/** REQ-449 — the MASQUE lesson's challenge, checked by its model (TC-3108). */
import type { Challenge } from '../components/LessonChallenges';
import { ADDRESS, SITE_NAME, anyoneLinks, knows, segments, type Party, type Setup } from './masque';

const PARTY_NAME: Readonly<Record<Party, { en: string; ja: string }>> = {
  wifi: { en: 'the café’s Wi-Fi', ja: 'カフェの Wi-Fi' },
  relay1: { en: 'the ingress relay', ja: '入口リレー' },
  relay2: { en: 'the proxy', ja: 'プロキシ' },
  site: { en: SITE_NAME, ja: SITE_NAME },
};

export function masqueChallenges(setup: Setup): Challenge[] {
  const wifi = knows(setup, 'wifi');
  const linker = anyoneLinks(setup);
  const firstHop = segments(setup)[0];
  const wifiSees = firstHop ? `${firstHop.srcIp} → ${firstHop.dstIp}` : '—';
  const linkerName = linker ? PARTY_NAME[linker] : { en: 'nobody', ja: '誰も' };

  return [
    {
      id: 'wifi-blind-one-company',
      goal: {
        en: `Pick a setup in which the café’s Wi-Fi cannot tell that you visit ${SITE_NAME}, yet one company on the path can still link you to it.`,
        ja: `カフェの Wi-Fi には ${SITE_NAME} を見ていることがわからないのに、経路上の 1 社だけはあなたとそのサイトを結びつけられる構成を選んでください。`,
      },
      hint: {
        en: 'The Wi-Fi reads only the addresses on the first stretch. Whoever opens the layer that names the site — whose address does it see?',
        ja: 'Wi-Fi に読めるのは最初の区間のアドレスだけです。サイト名が書かれた層を開ける相手には、誰のアドレスが見えていますか？',
      },
      reached: !wifi.site && linker !== null,
      // RFC 9298 §3: the proxy opens the CONNECT-UDP request and learns the
      // target; it sees the client's address as the request's source.
      why: {
        en: `On the first stretch the Wi-Fi sees only ${wifiSees}: your address ${ADDRESS.client} going to the proxy, not to ${SITE_NAME}. But ${linkerName.en} opens the CONNECT-UDP request, so it learns the site, and the packets reach it from ${ADDRESS.client} — it knows both who and where. That is why a relay like Private Relay chains two, run by different companies.`,
        ja: `最初の区間で Wi-Fi に見えるのは ${wifiSees} だけです。あなたのアドレス ${ADDRESS.client} がプロキシへ向かっているだけで、${SITE_NAME} は見えません。けれども${linkerName.ja}は CONNECT-UDP の依頼を開けるのでサイトを知り、パケットは ${ADDRESS.client} から届きます。「誰が」と「どこへ」の両方を知るのです。だから Private Relay のようなリレーは、別々の会社が運用する 2 台をつなぎます。`,
      },
    },
  ];
}
