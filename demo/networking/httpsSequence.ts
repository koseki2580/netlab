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

/** One field a message carries, as it is named on the wire. */
export interface HandshakeField {
  id: string;
  name: Words;
  value: string;
  /** The readable field that names the site the client asked for (SNI). */
  key?: boolean;
}

/** What the lesson knows of the run beyond the annotations: the name the client asked for. */
export interface HandshakeContext {
  serverName?: string;
}

const KEY_SHARE: HandshakeField = {
  id: 'key-share',
  name: { en: 'key_share', ja: 'key_share（鍵の材料）' },
  value: 'X25519',
};
const CIPHER: HandshakeField = {
  id: 'cipher',
  name: { en: 'cipher suite', ja: '暗号の方式' },
  value: 'TLS_AES_128_GCM_SHA256',
};
const VERSION: HandshakeField = {
  id: 'version',
  name: { en: 'supported_versions', ja: 'supported_versions（版）' },
  value: 'TLS 1.3',
};

function fieldsFor(annotation: TlsAnnotation, context: HandshakeContext): HandshakeField[] {
  switch (annotation.kind) {
    case 'tls:client-hello':
      return [
        ...(context.serverName
          ? [
              {
                id: 'sni',
                name: { en: 'server_name (SNI)', ja: 'server_name（SNI：行き先のサイト名）' },
                value: context.serverName,
                key: true,
              },
            ]
          : []),
        { id: 'alpn', name: { en: 'ALPN', ja: 'ALPN' }, value: annotation.alpnList.join(', ') },
        { ...KEY_SHARE, value: `X25519, ${annotation.keyShareLen} bytes` },
        { ...CIPHER, name: { en: 'cipher_suites', ja: '暗号の方式の候補' } },
        VERSION,
      ];
    case 'tls:server-hello':
      return [{ ...KEY_SHARE, value: `X25519, ${annotation.keyShareLen} bytes` }, CIPHER, VERSION];
    case 'tls:encrypted-extensions':
      return [
        { id: 'alpn', name: { en: 'ALPN', ja: 'ALPN' }, value: annotation.selectedAlpn ?? '—' },
      ];
    case 'tls:certificate':
      return [
        {
          id: 'certificate',
          name: { en: 'certificate', ja: '証明書' },
          value: `${annotation.certBytes} bytes`,
        },
      ];
    case 'tls:certificate-verify':
      // The only scheme the client offers in signature_algorithms (RFC 8446 §4.2.3).
      return [
        {
          id: 'signature-algorithm',
          name: { en: 'signature algorithm', ja: '署名の方式' },
          value: 'Ed25519 (0x0807)',
        },
        {
          id: 'signature',
          name: { en: 'signature', ja: '署名' },
          value: `${annotation.sigBytes} bytes`,
        },
      ];
    case 'tls:finished':
      return [
        {
          id: 'verify-data',
          name: { en: 'verify_data', ja: 'verify_data（検査値）' },
          value: '32 bytes',
        },
      ];
    case 'tls:application-data':
      return [
        {
          id: 'request',
          name: { en: 'HTTP request', ja: 'HTTP のリクエスト' },
          value: `GET / (${annotation.bytes} bytes)`,
        },
      ];
    case 'tls:alert':
      return [
        {
          id: 'alert',
          name: { en: 'alert', ja: '警告' },
          value: `${annotation.level} ${annotation.description}`,
        },
      ];
  }
}

export interface HandshakeArrow {
  kind: TlsAnnotation['kind'];
  /** The fields the message carries, read from the run. */
  fields: HandshakeField[];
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

function arrowFor(annotation: TlsAnnotation): Omit<HandshakeArrow, 'raw' | 'kind' | 'fields'> {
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

export function handshakeArrows(
  annotations: readonly TlsAnnotation[],
  context: HandshakeContext = {},
): HandshakeArrow[] {
  return annotations.map((annotation) => ({
    kind: annotation.kind,
    raw: annotation.kind,
    ...arrowFor(annotation),
    fields: fieldsFor(annotation, context),
  }));
}

/** The right answer to "which messages can someone on the network read?" for these arrows. */
export function readableByEavesdropper(arrows: readonly HandshakeArrow[]): EavesdropAnswer {
  if (arrows.every((arrow) => !arrow.encrypted)) return 'all';
  if (arrows.every((arrow) => arrow.encrypted)) return 'none';
  return 'hellos';
}
