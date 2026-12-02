/**
 * Challenges for the HTTPS lesson (REQ-449): goals reached with the lesson's
 * controls — what the client offers by ALPN and which server run is pressed —
 * each checked against the handshake the TLS model actually ran.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { TlsHandshakeOptions } from '../../src/layers/l5-tls/TlsOrchestrator';
import type { TlsAnnotation } from '../../src/types/tls';

/** What the client can offer by ALPN, in its order of preference. */
export const CLIENT_OFFERS = [['http/1.1'], ['h2'], ['h2', 'http/1.1']] as const;
export type ClientOffer = (typeof CLIENT_OFFERS)[number];

/** The page's two runs: the server accepts http/1.1, or (forced mismatch) only h2. */
export const SERVER_NORMAL = ['http/1.1'] as const;
export const SERVER_H2_ONLY = ['h2'] as const;

/** The handshake the page runs, for the page and the tests alike. */
export function httpsHandshakeOptions(
  clientAlpn: readonly string[],
  serverAlpn: readonly string[],
): TlsHandshakeOptions {
  return {
    clientNodeId: 'client-1',
    serverNodeId: 'server-1',
    clientIp: '10.0.0.10',
    serverIp: '203.0.113.10',
    clientAlpn,
    hostname: 'www.example.test',
    server: { enabled: true, alpnProtocols: serverAlpn, hostname: 'www.example.test' },
  };
}

/** The last run: what each side accepted, and the messages the model sent. */
export interface HttpsObservation {
  readonly clientAlpn: readonly string[];
  readonly serverAlpn: readonly string[];
  readonly annotations: readonly TlsAnnotation[];
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

const selectedAlpn = (annotations: readonly TlsAnnotation[]) => {
  const ee = annotations.find((a) => a.kind === 'tls:encrypted-extensions');
  return ee?.kind === 'tls:encrypted-extensions' ? ee.selectedAlpn : undefined;
};

const finished = (annotations: readonly TlsAnnotation[]) =>
  annotations.some((a) => a.kind === 'tls:finished' && a.who === 'client');

const alertOf = (annotations: readonly TlsAnnotation[]) => {
  const alert = annotations.find((a) => a.kind === 'tls:alert');
  return alert?.kind === 'tls:alert' ? alert.description : undefined;
};

const offerText = (list: readonly string[]) => list.join(', ');

export function httpsChallenges(o: HttpsObservation | null): Challenge[] {
  // RFC 7301 §3.2: the server picks a protocol from the client's list that it
  // supports and names it in EncryptedExtensions (RFC 8446 §4.3.1).
  const agreedOnH2 =
    o !== null &&
    sameList(o.serverAlpn, SERVER_H2_ONLY) &&
    selectedAlpn(o.annotations) === 'h2' &&
    finished(o.annotations);
  // RFC 7301 §3.2: with no protocol in common the server "MUST respond with a
  // fatal no_application_protocol alert".
  const refusedNormal =
    o !== null &&
    sameList(o.serverAlpn, SERVER_NORMAL) &&
    alertOf(o.annotations) === 'no_application_protocol';

  const messages = (o?.annotations ?? []).map((a) => a.kind);

  return [
    {
      id: 'agree-h2',
      goal: {
        en: 'Complete the handshake against the server that accepts only h2 (the “Force ALPN mismatch” run).',
        ja: 'h2 だけを受け付けるサーバー（「ALPN をわざと食い違わせる」の実行）を相手に、ハンドシェイクを最後まで終えてください。',
      },
      hint: {
        en: 'The server can only pick from the list the client sends. What must be on that list?',
        ja: 'サーバーは、クライアントが送った一覧の中からしか選べません。一覧に何が入っている必要があるでしょうか？',
      },
      reached: agreedOnH2,
      why:
        agreedOnH2 && o
          ? {
              en: `The client offered ${offerText(o.clientAlpn)} in its ClientHello and the server accepts ${offerText(o.serverAlpn)}, so the server found h2 on the client’s list and named it in EncryptedExtensions. The run then went through all ${messages.length} messages, up to application data: ${messages.join(' → ')}. The server never offers a protocol of its own; it only chooses from the client’s list.`,
              ja: `クライアントは ClientHello で ${offerText(o.clientAlpn)} を示し、サーバーは ${offerText(o.serverAlpn)} を受け付けます。サーバーはクライアントの一覧に h2 を見つけ、それを EncryptedExtensions で伝えました。そのあと、アプリケーションのデータまで ${messages.length} 通のメッセージがすべて流れました（${messages.join(' → ')}）。サーバーが自分から種類を出すことはなく、クライアントの一覧から選ぶだけです。`,
            }
          : {
              en: 'The server chooses a protocol only from the list in the ClientHello.',
              ja: 'サーバーは、ClientHello の一覧の中からしか種類を選びません。',
            },
    },
    {
      id: 'refuse-normal',
      goal: {
        en: 'Make the normal run (a server that accepts http/1.1) end with a no_application_protocol alert.',
        ja: 'ふつうの実行（http/1.1 を受け付けるサーバー）が、no_application_protocol の警告で終わるようにしてください。',
      },
      hint: {
        en: 'The server here would be happy with http/1.1. When would it still find nothing it can use?',
        ja: 'このサーバーは http/1.1 なら受け付けます。それでも使えるものが見つからないのは、どんなときでしょうか？',
      },
      reached: refusedNormal,
      why:
        refusedNormal && o
          ? {
              en: `The client offered only ${offerText(o.clientAlpn)}, and the server accepts only ${offerText(o.serverAlpn)}: no protocol in common, so the server answered the ClientHello at once with a fatal no_application_protocol alert. The run had ${messages.length} messages — no ServerHello and no certificate were ever sent.`,
              ja: `クライアントが示したのは ${offerText(o.clientAlpn)} だけで、サーバーが受け付けるのは ${offerText(o.serverAlpn)} だけです。共通の種類がないので、サーバーは ClientHello にすぐ no_application_protocol の致命的な警告で答えました。メッセージは ${messages.length} 通だけで、ServerHello も証明書も送られていません。`,
            }
          : {
              en: 'With no protocol in common, the server ends the handshake before sending anything of its own.',
              ja: '共通の種類がなければ、サーバーは自分のメッセージを何も送らずにハンドシェイクを終えます。',
            },
    },
  ];
}
