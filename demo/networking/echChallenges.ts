/**
 * The ECH lesson's challenges (REQ-449): goals reached with the byte view's
 * tabs (without / with ECH) and the provider's "open the sealed hello"
 * button. Every `reached` and every byte count in `why` comes from the
 * first flights built in ech.ts and what `readable` finds in them.
 *
 * RFC 6066 §3: the ClientHello's server_name names the site in clear text.
 * TLS Encrypted Client Hello (draft-ietf-tls-esni): the outer ClientHello
 * carries the provider's public_name, and the real (inner) ClientHello is
 * sealed with HPKE (RFC 9180) to the key in the site's DNS HTTPS record
 * (RFC 9460), with the outer hello as associated data; only the holder of the
 * matching private key — the provider — opens it.
 */
import type { Challenge } from '../components/LessonChallenges';
import { PUBLIC_NAME, SITE, readable, type FirstFlight } from './ech';

export interface EchExplore {
  /** Which first flight the byte view shows. */
  readonly shown: 'plain' | 'ech';
  /** Both first flights, once built (null while the crypto runs). */
  readonly flights: { readonly plain: FirstFlight; readonly ech: FirstFlight } | null;
  /** What the provider reads in the sealed hello once it opened it, or null. */
  readonly providerReads: readonly string[] | null;
}

export function echChallenges(state: EchExplore): Challenge[] {
  const flights = state.flights;
  const seen = flights ? readable(flights[state.shown].onTheWire) : [];
  const plainBytes = flights?.plain.onTheWire.length ?? 0;
  const echBytes = flights?.ech.onTheWire.length ?? 0;
  const sealedBytes = flights?.ech.sealed?.length ?? 0;
  // The inner hello is the plain hello; AES-GCM adds its 16-byte tag.
  const tagBytes = sealedBytes - plainBytes;
  const outerBytes = echBytes - sealedBytes;
  const onlyPublic =
    flights !== null &&
    state.shown === 'ech' &&
    seen.includes(PUBLIC_NAME) &&
    !seen.some((run) => run.includes(SITE));
  const providerFound =
    flights !== null && state.shown === 'ech' && (state.providerReads ?? []).includes(SITE);

  return [
    {
      id: 'only-public-name',
      goal: {
        en: `Show first bytes in which someone on the café’s Wi-Fi can read a name, but not “${SITE}”.`,
        ja: `カフェの Wi-Fi にいる人が名前を読めるのに、「${SITE}」は読めない最初のバイト列を表示してください。`,
      },
      hint: {
        en: 'The server still needs a name in the clear to pick who handles the connection. Whose name can be shown to everyone without giving the site away?',
        ja: 'サーバー側は、だれが接続を受け持つかを決めるために、平文の名前をやはり必要とします。サイトを明かさずに、だれにでも見せてよいのはだれの名前でしょうか？',
      },
      reached: onlyPublic,
      why: {
        en: `The observer reads only “${seen.join(', ')}”. The ${outerBytes}-byte outer ClientHello names ${PUBLIC_NAME}, the provider’s public name shared by every site it hosts; the real ClientHello (${plainBytes} bytes, naming ${SITE}) rides along sealed in ${sealedBytes} bytes — ${tagBytes} more, the AES-GCM tag that lets the provider detect any change. ${echBytes} bytes in all, against ${plainBytes} without ECH.`,
        ja: `見ている人が読めるのは「${seen.join(', ')}」だけです。${outerBytes} バイトの外側の ClientHello に書かれているのは、事業者が載せている全サイトで共通の公開名 ${PUBLIC_NAME} です。本物の ClientHello（${plainBytes} バイト、${SITE} と書かれたもの）は ${sealedBytes} バイトに封をして運ばれます。${tagBytes} バイト増えているのは、書き換えを事業者が見抜くための AES-GCM のタグです。合計 ${echBytes} バイトで、ECH なしなら ${plainBytes} バイトです。`,
      },
    },
    {
      id: 'who-reads-the-site',
      goal: {
        en: `With ECH on, find the one party that still reads “${SITE}”, and make the page show it read out of the sealed bytes.`,
        ja: `ECH ありで、それでも「${SITE}」を読める唯一の相手を見つけ、封をしたバイト列から読み出したところをページに表示させてください。`,
      },
      hint: {
        en: 'The seal was made with a public key the site published in DNS. Who holds the private key that matches it?',
        ja: '封は、サイトが DNS で公開した公開鍵で作られています。それに対応する秘密鍵を持っているのはだれでしょうか？',
      },
      reached: providerFound,
      why: {
        en: `The provider opened the ${sealedBytes} sealed bytes with its private key and reads “${(state.providerReads ?? []).join(', ')}”: it has to, to know which site’s certificate to show. The café’s Wi-Fi has no such key and reads only ${PUBLIC_NAME}. ECH hides the name from everyone on the path, not from the provider; the DNS resolver sees it too, unless DNS is encrypted as well.`,
        ja: `事業者は封をした ${sealedBytes} バイトを自分の秘密鍵で開け、「${(state.providerReads ?? []).join(', ')}」を読みます。どのサイトの証明書を出すか決めるには、そうする必要があるからです。カフェの Wi-Fi はこの鍵を持たないので、読めるのは ${PUBLIC_NAME} だけです。ECH が名前を隠す相手は経路上の人たちで、事業者からは隠しません。DNS も暗号化しない限り、DNS のリゾルバにも見えます。`,
      },
    },
  ];
}
