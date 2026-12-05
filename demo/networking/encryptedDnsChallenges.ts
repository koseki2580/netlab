/**
 * The encrypted-DNS lesson's challenges (REQ-449): goals reached by choosing
 * the method the device uses for its lookups. Every `reached` and every port
 * and RFC in `why` comes from `TRANSPORT` and `networkCan` in encryptedDns.ts.
 *
 * RFC 7858 §3.1: DNS over TLS uses TCP port 853. RFC 9250 §4.1.1: DNS over
 * QUIC uses UDP port 853. RFC 8484 §1: DNS over HTTPS uses an ordinary HTTPS
 * URI, so it shares port 443 with the web.
 */
import type { Challenge } from '../components/LessonChallenges';
import { QUERY, TRANSPORT, networkCan, type Method } from './encryptedDns';

export interface EncryptedDnsExplore {
  /** The method the device uses for its lookups. */
  readonly used: Method;
}

const where = (method: Method) =>
  `${TRANSPORT[method].proto.toUpperCase()} ${TRANSPORT[method].port}`;

export function encryptedDnsChallenges(state: EncryptedDnsExplore): Challenge[] {
  const used = TRANSPORT[state.used];
  const can = networkCan(state.used);
  const privateName = !can.readName && !can.forgeAnswer;
  const plain = TRANSPORT.do53;

  return [
    {
      id: 'private-over-udp',
      goal: {
        en: `Make the device look up ${QUERY} so that the café cannot read the name, while the lookup still travels over UDP like classic DNS.`,
        ja: `カフェに名前を読まれないように ${QUERY} を引かせてください。ただし、従来の DNS と同じく UDP で運ばれるようにします。`,
      },
      hint: {
        en: 'TLS needs a reliable stream underneath it. Which newer transport brings its own TLS 1.3 handshake and still runs on UDP?',
        ja: 'TLS はその下に信頼できるストリームを必要とします。TLS 1.3 のハンドシェイクを自分で持ち、しかも UDP の上で動く新しいトランスポートはどれでしょうか？',
      },
      reached: privateName && used.proto === 'udp',
      why: {
        en: `Over ${where(state.used)} (RFC ${used.rfc}), QUIC carries its own TLS 1.3 handshake on top of UDP, so the question and the answer are encrypted, as with TCP-based methods, yet without a TCP connection underneath. Classic DNS used ${where('do53')} in plain text (RFC ${plain.rfc}). ${can.blockByPortAlone ? `Port ${used.port} is a port of its own, though, so one port rule can still stop it.` : ''}`,
        ja: `${where(state.used)}（RFC ${used.rfc}）では、QUIC が UDP の上で自分の TLS 1.3 ハンドシェイクを行うので、TCP の方式と同じく質問も答えも暗号化されますが、下に TCP の接続はありません。従来の DNS は ${where('do53')} で平文でした（RFC ${plain.rfc}）。${can.blockByPortAlone ? `ただしポート ${used.port} は専用のポートなので、ポートの規則 1 つで止められてしまいます。` : ''}`,
      },
    },
    {
      id: 'private-like-the-web',
      goal: {
        en: `Make the device look up ${QUERY} so that the café can neither read the name nor stop the lookups by port number without also stopping ordinary web pages.`,
        ja: `カフェが名前を読めず、しかも普通の Web ページまで止めない限りポート番号では問い合わせを止められないように、${QUERY} を引かせてください。`,
      },
      hint: {
        en: 'A port rule can only tell traffic apart by its port. Which encrypted method uses the same port as every HTTPS page?',
        ja: 'ポートの規則が見分けられるのはポート番号だけです。どの HTTPS のページとも同じポートを使う暗号化の方式はどれでしょうか？',
      },
      reached: privateName && !can.blockByPortAlone,
      why: {
        en: `The lookup goes inside ordinary HTTPS on ${where(state.used)} (RFC ${used.rfc}), the port every HTTPS page uses. The name is encrypted, and a rule that blocks ${where(state.used)} blocks the web too; DNS over TLS on ${where('dot')} and DNS over QUIC on ${where('doq')} have a port of their own, so one rule stops them. To stop this one, the network has to know the resolver’s address.`,
        ja: `問い合わせは、どの HTTPS のページとも同じ ${where(state.used)} の普通の HTTPS の中を通ります（RFC ${used.rfc}）。名前は暗号化され、${where(state.used)} を止める規則は Web まで止めてしまいます。${where('dot')} の DNS over TLS と ${where('doq')} の DNS over QUIC は専用のポートを持つので、規則 1 つで止められます。この方式を止めるには、ネットワークがリゾルバのアドレスを知っている必要があります。`,
      },
    },
  ];
}
