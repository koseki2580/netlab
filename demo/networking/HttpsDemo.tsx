import { useMemo, useState, type CSSProperties } from 'react';
import { TlsHandshakeView } from '../../src/components/simulation/TlsHandshakeView';
import { TlsOrchestrator, type TlsHandshakeRun } from '../../src/layers/l5-tls/TlsOrchestrator';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { LESSON_BUTTON_PLAIN, lessonChoice } from '../components/lessonStyles';
import {
  CLIENT_OFFERS,
  httpsChallenges,
  httpsHandshakeOptions,
  SERVER_H2_ONLY,
  SERVER_NORMAL,
  type ClientOffer,
  type HttpsObservation,
} from './httpsChallenges';

const PANEL_STYLE: CSSProperties = {
  background: 'var(--netlab-bg-panel)',
  border: '1px solid var(--netlab-border-subtle)',
  borderRadius: 8,
  color: 'var(--netlab-text-primary)',
  padding: 12,
};

export default function HttpsDemo() {
  return (
    <DemoShell
      title="HTTPS TLS 1.3"
      desc="Inspect the TLS handshake that runs before an HTTP/1.1 request over port 443."
    >
      <HttpsDemoInner />
    </DemoShell>
  );
}

function HttpsDemoInner() {
  const t = useT();
  const orchestrator = useMemo(() => new TlsOrchestrator(), []);
  const [run, setRun] = useState<TlsHandshakeRun | null>(null);
  const [offer, setOffer] = useState<ClientOffer>(CLIENT_OFFERS[0]);
  const [observation, setObservation] = useState<HttpsObservation | null>(null);

  const execute = async (serverAlpn: readonly string[]) => {
    const result = await orchestrator.runHandshake(httpsHandshakeOptions(offer, serverAlpn));
    setRun(result);
    setObservation({ clientAlpn: offer, serverAlpn, annotations: result.annotations });
  };

  return (
    <main
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 420px',
        gap: 14,
        minHeight: 520,
      }}
    >
      <section style={PANEL_STYLE} aria-label={t('HTTPS flow', 'HTTPS の流れ')}>
        <div
          data-testid="lesson-brief"
          style={{
            border: '1px solid var(--netlab-border-subtle)',
            borderRadius: 8,
            padding: '10px 12px',
            marginBottom: 12,
            fontSize: 12,
            lineHeight: 1.7,
          }}
        >
          <strong>{t('How TLS starts', 'TLS の始まり方')}</strong>
          <div>
            {t(
              'The client opens with a ClientHello: the key it offers, and through ALPN the application protocols it can speak (for example h2 or http/1.1). The server answers with a ServerHello carrying only its key, the TLS version and the cipher. Everything after that is encrypted: EncryptedExtensions names the ALPN protocol the server chose, then come its certificate and the proof that it owns the key. Only then does application data flow.',
              'クライアントは ClientHello から始めます。使う鍵の材料と、ALPN（使えるアプリケーションの種類の一覧。例：h2、http/1.1）を伝えます。サーバは ServerHello で答えます。入っているのは鍵の材料、TLS のバージョン、暗号の方式だけです。ここから先は暗号化されます。サーバが選んだ ALPN は EncryptedExtensions で伝えられ、続いて証明書と、鍵の持ち主であることの証明が届きます。アプリケーションのデータが流れるのはそのあとです。',
            )}
          </div>
          <div>
            {t(
              'In the normal run the server accepts http/1.1, which the client offers, so the two agree on it. "Force ALPN mismatch" makes the server accept only h2: none of the client’s choices fits, so the server ends the handshake at once with a no_application_protocol alert, before any certificate is sent.',
              'ふつうの実行では、サーバは http/1.1 を受け付けます。クライアントも http/1.1 を示すので、それに決まります。「ALPN をわざと食い違わせる」では、サーバが h2 だけを受け付けます。クライアントの ALPN の中に合うものがないので、サーバは証明書を送る前に、no_application_protocol の警告でハンドシェイクを打ち切ります。',
            )}
          </div>
        </div>
        <div
          role="group"
          aria-label={t('What the client offers by ALPN', 'クライアントが ALPN で示すもの')}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            marginBottom: 10,
          }}
        >
          <span style={{ fontSize: 12 }}>{t('Client offers:', 'クライアントが示す ALPN：')}</span>
          {CLIENT_OFFERS.map((choice) => (
            <button
              key={choice.join(',')}
              type="button"
              data-testid={`tls-client-offer-${choice.join('-').replace(/[^a-z0-9-]/g, '')}`}
              aria-pressed={choice === offer}
              onClick={() => setOffer(choice)}
              style={{ ...lessonChoice(choice === offer), width: 'auto' }}
            >
              {choice.join(', ')}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <button
            type="button"
            data-testid="tls-run-handshake"
            onClick={() => void execute(SERVER_NORMAL)}
            style={{
              ...LESSON_BUTTON_PLAIN,
              background: 'var(--netlab-accent-cyan)',
              color: 'var(--netlab-bg-primary)',
            }}
          >
            {t('Run HTTPS handshake', 'HTTPS のハンドシェイクを実行')}
          </button>
          <button
            type="button"
            data-testid="tls-force-alpn-mismatch"
            onClick={() => void execute(SERVER_H2_ONLY)}
            style={{
              ...LESSON_BUTTON_PLAIN,
              background: 'var(--netlab-bg-elevated)',
              color: 'var(--netlab-text-primary)',
            }}
          >
            {t('Force ALPN mismatch', 'ALPN をわざと食い違わせる')}
          </button>
        </div>
        <ol
          aria-label={t('TLS annotation sequence', 'TLS のやり取りの順序')}
          data-testid="demo-trace-log"
          style={{
            display: 'grid',
            gap: 6,
            fontFamily: 'monospace',
            fontSize: 13,
            margin: 0,
            paddingLeft: 22,
          }}
        >
          {(run?.annotations ?? []).map((annotation, index) => (
            <li key={`${annotation.kind}-${index}`}>
              {annotation.kind}
              {annotation.kind === 'tls:alert' ? ` (${annotation.description})` : ''}
            </li>
          ))}
        </ol>
        {observation !== null ? (
          <div style={{ marginTop: 14 }}>
            <LessonChallenges lessonId="https" challenges={httpsChallenges(observation)} />
          </div>
        ) : null}
      </section>
      <aside>
        <TlsHandshakeView
          annotations={run?.annotations ?? []}
          secrets={run?.secrets ?? []}
          providerId="fake-deterministic"
        />
      </aside>
    </main>
  );
}
