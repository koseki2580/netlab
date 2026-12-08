import type { TlsAnnotation } from '../../src/types/tls';

/**
 * The HTTPS lesson's Client | Server sequence: one arrow per message of the
 * handshake the simulator ran, named in words, with whether it travels
 * encrypted and whether it belongs to the first round trip.
 */

export interface Words {
  en: string;
  ja: string;
}

export interface HandshakeArrow {
  kind: TlsAnnotation['kind'];
  from: 'client' | 'server';
  name: Words;
  says: Words;
  encrypted: boolean;
  /** ClientHello and the server's answering flight: the 1-RTT round trip. */
  firstRoundTrip: boolean;
  /** The raw annotation code, for the raw section. */
  raw: string;
}

/** Which messages someone on the network can read: the three choices the lesson offers. */
export type EavesdropAnswer = 'none' | 'hellos' | 'all';

function arrowFor(annotation: TlsAnnotation): Omit<HandshakeArrow, 'raw' | 'kind'> {
  switch (annotation.kind) {
    case 'tls:client-hello': {
      const alpn = annotation.alpnList.join(', ');
      return {
        from: 'client',
        name: { en: 'ClientHello', ja: 'ClientHello' },
        says: {
          en: `The client's key share and the application protocols it can speak (ALPN: ${alpn}).`,
          ja: `クライアントの鍵の材料と、話せるアプリケーションプロトコルの一覧（ALPN：${alpn}）。`,
        },
        encrypted: false,
        firstRoundTrip: true,
      };
    }
    case 'tls:server-hello':
      return {
        from: 'server',
        name: { en: 'ServerHello', ja: 'ServerHello' },
        says: {
          en: "The server's key share, the TLS version and the cipher. From the two key shares both sides now derive the same keys.",
          ja: 'サーバの鍵の材料、TLS のバージョン、暗号の方式。2 つの鍵の材料から、両者が同じ鍵を作ります。',
        },
        encrypted: false,
        firstRoundTrip: true,
      };
    case 'tls:encrypted-extensions': {
      const chosen = annotation.selectedAlpn ?? '—';
      return {
        from: 'server',
        name: { en: 'EncryptedExtensions', ja: 'EncryptedExtensions' },
        says: {
          en: `The protocol the server chose from the client's list (ALPN: ${chosen}). The first encrypted message.`,
          ja: `サーバがクライアントの一覧から選んだプロトコル（ALPN：${chosen}）。最初の暗号化されたメッセージです。`,
        },
        encrypted: true,
        firstRoundTrip: true,
      };
    }
    case 'tls:certificate':
      return {
        from: 'server',
        name: { en: 'Certificate', ja: 'Certificate（証明書）' },
        says: {
          en: "The server's certificate: who it is, and its public key.",
          ja: 'サーバの証明書。サーバが誰か、その公開鍵は何か。',
        },
        encrypted: true,
        firstRoundTrip: true,
      };
    case 'tls:certificate-verify':
      return {
        from: 'server',
        name: { en: 'CertificateVerify', ja: 'CertificateVerify' },
        says: {
          en: "A signature over the handshake so far, proving the server holds the certificate's private key.",
          ja: 'ここまでのやり取りへの署名。サーバが証明書の秘密鍵を持っていることの証明です。',
        },
        encrypted: true,
        firstRoundTrip: true,
      };
    case 'tls:finished':
      return annotation.who === 'server'
        ? {
            from: 'server',
            name: { en: 'Finished (server)', ja: 'Finished（サーバ）' },
            says: {
              en: 'A check over every message so far: nothing was changed on the way. The server is done.',
              ja: 'ここまでの全メッセージの検査値。途中で書き換えられていないことを示します。サーバ側はここまで。',
            },
            encrypted: true,
            firstRoundTrip: true,
          }
        : {
            from: 'client',
            name: { en: 'Finished (client)', ja: 'Finished（クライアント）' },
            says: {
              en: "The client's own check over the handshake. It goes out with the request, with no extra wait.",
              ja: 'クライアント側の検査値。リクエストと一緒に、待たずに送られます。',
            },
            encrypted: true,
            firstRoundTrip: false,
          };
    case 'tls:application-data':
      return {
        from: 'client',
        name: {
          en: 'Application data: the HTTP request',
          ja: 'アプリケーションデータ：HTTP のリクエスト',
        },
        says: {
          en: `GET / HTTP/1.1 (${annotation.bytes} bytes), encrypted with the application keys.`,
          ja: `GET / HTTP/1.1（${annotation.bytes} バイト）。アプリケーション用の鍵で暗号化されます。`,
        },
        encrypted: true,
        firstRoundTrip: false,
      };
    case 'tls:alert':
      return {
        from: 'server',
        name: {
          en: `Alert: ${annotation.description}`,
          ja: `警告（Alert）：${annotation.description}`,
        },
        says: {
          en: 'None of the protocols the client offered is one the server speaks, so it ends the handshake. No keys exist yet, so the alert is not encrypted.',
          ja: 'クライアントが示したプロトコルの中に、サーバが話せるものがないので、ハンドシェイクを打ち切ります。まだ鍵がないので、この警告は暗号化されません。',
        },
        encrypted: false,
        firstRoundTrip: true,
      };
  }
}

export function handshakeArrows(annotations: readonly TlsAnnotation[]): HandshakeArrow[] {
  return annotations.map((annotation) => ({
    kind: annotation.kind,
    raw: annotation.kind,
    ...arrowFor(annotation),
  }));
}

/** The right answer to "which messages can someone on the network read?" for these arrows. */
export function readableByEavesdropper(arrows: readonly HandshakeArrow[]): EavesdropAnswer {
  if (arrows.every((arrow) => !arrow.encrypted)) return 'all';
  if (arrows.every((arrow) => arrow.encrypted)) return 'none';
  return 'hellos';
}
