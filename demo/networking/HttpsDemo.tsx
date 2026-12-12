import { useMemo, useState, type CSSProperties } from 'react';
import { TlsHandshakeView } from '../../src/components/simulation/TlsHandshakeView';
import { TlsOrchestrator, type TlsHandshakeRun } from '../../src/layers/l5-tls/TlsOrchestrator';
import DemoShell from '../DemoShell';
import { useViewport } from '../../src/utils/useViewport';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  LESSON_BUTTON_PLAIN,
  LESSON_CARD,
  LESSON_LABEL,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import {
  CLIENT_OFFERS,
  httpsChallenges,
  httpsHandshakeOptions,
  SERVER_H2_ONLY,
  SERVER_NORMAL,
  type ClientOffer,
  type HttpsObservation,
} from './httpsChallenges';
import {
  handshakeArrows,
  readableByEavesdropper,
  type EavesdropAnswer,
  type HandshakeArrow,
} from './httpsSequence';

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

/** Read by a screen reader, not drawn: the arrow already shows the direction. */
const VISUALLY_HIDDEN: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};

const EAVESDROP_CHOICES: readonly EavesdropAnswer[] = ['none', 'hellos', 'all'];

/** A small padlock, for the messages that travel encrypted. */
function Lock({ label }: { label: string }) {
  return (
    <svg
      role="img"
      data-testid="https-lock"
      aria-label={label}
      width="12"
      height="14"
      viewBox="0 0 12 14"
      style={{ flex: '0 0 auto', color: 'var(--netlab-accent-cyan)' }}
    >
      <title>{label}</title>
      <rect x="1" y="6" width="10" height="8" rx="1.5" fill="currentColor" />
      <path d="M3.5 6V4a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function ArrowRow({
  arrow,
  index,
  observer,
}: {
  arrow: HandshakeArrow;
  index: number;
  /** The on-path observer view: an encrypted message's fields cannot be read. */
  observer: boolean;
}) {
  const t = useT();
  // On a phone the arrow is narrow: each field's name above its value.
  const { isNarrow } = useViewport();
  const toServer = arrow.from === 'client';
  const lockLabel = t('encrypted', '暗号化');
  return (
    <li
      data-testid="https-arrow"
      data-from={arrow.from}
      data-encrypted={String(arrow.encrypted)}
      style={{
        listStyle: 'none',
        display: 'grid',
        gridTemplateColumns: '64px minmax(0, 1fr) 64px',
      }}
    >
      <span style={{ borderRight: '2px solid var(--netlab-border-strong)' }} />
      <div style={{ padding: '6px 8px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            justifyContent: toServer ? 'flex-start' : 'flex-end',
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          <span style={{ color: 'var(--netlab-text-secondary)', fontWeight: 400 }}>
            {index + 1}.
          </span>
          {arrow.encrypted ? <Lock label={lockLabel} /> : null}
          <span data-testid="https-arrow-name">{t(arrow.name.en, arrow.name.ja)}</span>
        </div>
        <div
          aria-hidden="true"
          style={{
            display: 'flex',
            alignItems: 'center',
            color: arrow.encrypted ? 'var(--netlab-accent-cyan)' : 'var(--netlab-text-primary)',
            margin: '2px 0',
          }}
        >
          {toServer ? null : <span style={{ fontSize: 12, lineHeight: 1 }}>◀</span>}
          <span
            style={{
              flex: 1,
              borderTop: arrow.encrypted ? '2px solid currentColor' : '2px dashed currentColor',
            }}
          />
          {toServer ? <span style={{ fontSize: 12, lineHeight: 1 }}>▶</span> : null}
        </div>
        <div
          style={{
            fontSize: 12,
            lineHeight: 1.6,
            color: 'var(--netlab-text-secondary)',
            textAlign: toServer ? 'left' : 'right',
          }}
        >
          <span style={VISUALLY_HIDDEN}>
            {toServer
              ? t('Client to Server. ', 'クライアントからサーバへ。')
              : t('Server to Client. ', 'サーバからクライアントへ。')}
          </span>
          {t(arrow.says.en, arrow.says.ja)}
        </div>
        {observer && arrow.encrypted ? (
          <div
            data-testid="https-sealed"
            style={{
              fontFamily: 'monospace',
              fontSize: 12,
              color: 'var(--netlab-accent-cyan)',
              textAlign: toServer ? 'left' : 'right',
            }}
          >
            {t(
              'On the wire: a TLS record of type application_data (23). Its contents are unreadable bytes.',
              '通信路の上では：種類 application_data (23) の TLS レコード。中身は読めないバイト列です。',
            )}
          </div>
        ) : (
          <dl
            style={{
              display: 'grid',
              gridTemplateColumns: isNarrow ? 'minmax(0, 1fr)' : 'auto minmax(0, 1fr)',
              columnGap: 8,
              rowGap: 2,
              margin: '4px 0 0',
              fontFamily: 'monospace',
              fontSize: 12,
            }}
          >
            {arrow.fields.map((field) => (
              <div
                key={field.id}
                data-testid={`https-field-${field.id}`}
                data-key={field.key ? 'true' : undefined}
                style={{
                  display: 'contents',
                  color: field.key ? 'var(--netlab-accent-orange)' : 'var(--netlab-text-primary)',
                  fontWeight: field.key ? 700 : 400,
                }}
              >
                <dt style={{ color: 'inherit' }}>{t(field.name.en, field.name.ja)}</dt>
                <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>
                  {field.value}
                  {field.key
                    ? t(' — readable: it names the site', '：だれでも読める。行き先のサイト名')
                    : ''}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <span style={{ borderLeft: '2px solid var(--netlab-border-strong)' }} />
    </li>
  );
}

function HttpsDemoInner() {
  const t = useT();
  const orchestrator = useMemo(() => new TlsOrchestrator(), []);
  const [run, setRun] = useState<TlsHandshakeRun | null>(null);
  const [offer, setOffer] = useState<ClientOffer>(CLIENT_OFFERS[0]);
  const [observation, setObservation] = useState<HttpsObservation | null>(null);
  const [shown, setShown] = useState(0);
  const [guess, setGuess] = useState<EavesdropAnswer | null>(null);
  const [observer, setObserver] = useState(false);
  const { isNarrow } = useViewport();

  const execute = async (serverAlpn: readonly string[]) => {
    const result = await orchestrator.runHandshake(httpsHandshakeOptions(offer, serverAlpn));
    setRun(result);
    setShown(1);
    setObservation({ clientAlpn: offer, serverAlpn, annotations: result.annotations });
  };

  const serverName = httpsHandshakeOptions(offer, SERVER_NORMAL).hostname;
  const arrows = useMemo(
    () => handshakeArrows(run?.annotations ?? [], serverName === undefined ? {} : { serverName }),
    [run, serverName],
  );
  const visible = arrows.slice(0, shown);
  const allShown = arrows.length > 0 && shown >= arrows.length;
  const answer = allShown ? readableByEavesdropper(arrows) : undefined;
  // The observer view gives the answer away, so it waits for it (REQ-620).
  const observing = observer && answer !== undefined;
  const roundTrip = visible.filter((arrow) => arrow.firstRoundTrip);
  const afterRoundTrip = visible.filter((arrow) => !arrow.firstRoundTrip);

  const choiceLabel = (choice: EavesdropAnswer) =>
    choice === 'none'
      ? t('None: everything is encrypted', 'どれも読めない：すべて暗号化されている')
      : choice === 'hellos'
        ? t('Only ClientHello and ServerHello', 'ClientHello と ServerHello だけ')
        : t('All of them', 'すべて読める');

  return (
    <main
      style={{
        display: 'grid',
        // On a phone the 420px side column left the lesson a sliver one word
        // wide; there the prediction comes first, then the sequence.
        gridTemplateColumns: isNarrow ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 420px',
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
              'The client opens with a ClientHello: the name of the site it wants (server_name), the key it offers, and through ALPN the application protocols it can speak (for example h2 or http/1.1). The server answers with a ServerHello: its key, the TLS version and the cipher. Then EncryptedExtensions names the ALPN protocol the server chose, and its certificate and the proof that it owns the key follow. Only then does application data flow.',
              'クライアントは ClientHello から始めます。行きたいサイトの名前（server_name）、使う鍵の材料、ALPN（使えるアプリケーションの種類の一覧。例：h2、http/1.1）を伝えます。サーバは ServerHello で答えます。入っているのは鍵の材料、TLS のバージョン、暗号の方式です。続いて、サーバが選んだ ALPN が EncryptedExtensions で伝えられ、証明書と、鍵の持ち主であることの証明が届きます。アプリケーションのデータが流れるのはそのあとです。',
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
        <div data-testid="https-sequence" style={{ ...LESSON_CARD, marginBottom: 12 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '64px minmax(0, 1fr) 64px',
              fontWeight: 700,
              fontSize: 13,
              marginBottom: 4,
            }}
          >
            <span data-testid="https-seq-col-client" style={{ textAlign: 'center' }}>
              {t('Client', 'クライアント')}
            </span>
            <span />
            <span data-testid="https-seq-col-server" style={{ textAlign: 'center' }}>
              {t('Server', 'サーバ')}
            </span>
          </div>
          {arrows.length === 0 ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '64px minmax(0, 1fr) 64px',
                minHeight: 120,
              }}
            >
              <span style={{ borderRight: '2px solid var(--netlab-border-strong)' }} />
              <p
                data-testid="https-seq-empty"
                style={{
                  margin: 'auto',
                  padding: '0 10px',
                  fontSize: 12,
                  lineHeight: 1.7,
                  textAlign: 'center',
                  color: 'var(--netlab-text-secondary)',
                }}
              >
                {t(
                  'Press "Run HTTPS handshake": each message will cross between Client and Server here, one at a time.',
                  '「HTTPS のハンドシェイクを実行」を押すと、クライアントとサーバの間を行き来するメッセージが、ここに 1 つずつ現れます。',
                )}
              </p>
              <span style={{ borderLeft: '2px solid var(--netlab-border-strong)' }} />
            </div>
          ) : (
            <>
              <div
                data-testid="https-rtt"
                style={{
                  border: '1px dashed var(--netlab-accent-cyan)',
                  borderRadius: 6,
                  padding: '4px 0',
                }}
              >
                <div style={{ ...LESSON_LABEL, margin: '0 8px 2px' }}>
                  {t(
                    '1 round trip (1-RTT): the ClientHello out, the server’s whole answer back',
                    '1 往復（1-RTT）：ClientHello が行き、サーバの返事がまとめて戻る',
                  )}
                </div>
                <ol
                  aria-label={t('First round trip', '最初の往復')}
                  style={{ margin: 0, padding: 0 }}
                >
                  {roundTrip.map((arrow, index) => (
                    <ArrowRow
                      key={`${arrow.kind}-${index}`}
                      arrow={arrow}
                      index={index}
                      observer={observing}
                    />
                  ))}
                </ol>
              </div>
              {afterRoundTrip.length > 0 ? (
                <>
                  <p style={{ fontSize: 12, lineHeight: 1.6, margin: '6px 8px' }}>
                    {t(
                      'After that one round trip the client already has the keys: it sends its Finished and its request together.',
                      'この 1 往復で、クライアントはもう鍵を持っています。Finished とリクエストを続けて送ります。',
                    )}
                  </p>
                  <ol
                    start={roundTrip.length + 1}
                    aria-label={t('After the round trip', '往復のあと')}
                    style={{ margin: 0, padding: 0 }}
                  >
                    {afterRoundTrip.map((arrow, index) => (
                      <ArrowRow
                        key={`${arrow.kind}-after-${index}`}
                        arrow={arrow}
                        index={roundTrip.length + index}
                        observer={observing}
                      />
                    ))}
                  </ol>
                </>
              ) : null}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
                <span data-testid="https-step-count" style={{ fontSize: 12 }}>
                  {t(`${shown} of ${arrows.length} messages`, `${arrows.length} 通中 ${shown} 通`)}
                </span>
                <button
                  type="button"
                  data-testid="https-next"
                  disabled={allShown}
                  onClick={() => setShown((value) => Math.min(value + 1, arrows.length))}
                  style={LESSON_BUTTON_PLAIN}
                >
                  {t('Next message', '次のメッセージ')}
                </button>
                <button
                  type="button"
                  data-testid="https-show-all"
                  disabled={allShown}
                  onClick={() => setShown(arrows.length)}
                  style={LESSON_BUTTON_PLAIN}
                >
                  {t('Show all', 'すべて表示')}
                </button>
              </div>
            </>
          )}
          <div
            data-testid="https-lock-legend"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              alignItems: 'center',
              fontSize: 12,
              marginTop: 10,
              color: 'var(--netlab-text-secondary)',
            }}
          >
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <Lock label={t('encrypted', '暗号化')} />
              {t(
                'Encrypted: on the wire only random-looking bytes',
                '暗号化：通信路の上では意味の読めないバイト列',
              )}
            </span>
            <span>
              {t('No lock: anyone on the path can read it', '鍵マークなし：経路上の誰でも読める')}
            </span>
          </div>
        </div>
        {observation !== null ? (
          <div style={{ marginTop: 14 }}>
            <LessonChallenges lessonId="https" challenges={httpsChallenges(observation)} />
          </div>
        ) : null}
      </section>
      <aside style={{ display: 'grid', gap: 12, alignContent: 'start', order: isNarrow ? -1 : 0 }}>
        <div data-testid="https-eavesdrop" style={LESSON_CARD}>
          <div style={LESSON_LABEL}>{t('Predict first', 'まず予想')}</div>
          <p style={{ margin: '0 0 6px', fontSize: 13, lineHeight: 1.7 }}>
            {t(
              'Which messages can someone on the network read?',
              'ネットワークの途中にいる人が読めるのは、どのメッセージ？',
            )}
          </p>
          <div
            role="radiogroup"
            aria-label={t('Which messages can be read', '読めるメッセージ')}
            style={{ display: 'grid', gap: 6 }}
          >
            {EAVESDROP_CHOICES.map((choice) => (
              <button
                key={choice}
                type="button"
                role="radio"
                aria-checked={guess === choice}
                data-testid={`https-guess-${choice}`}
                disabled={answer !== undefined}
                onClick={() => setGuess(choice)}
                style={lessonChoice(guess === choice)}
              >
                {predictionMark(choice, guess, answer, answer !== undefined)}
                {choiceLabel(choice)}
              </button>
            ))}
          </div>
          {answer !== undefined ? (
            <p
              data-testid="https-eavesdrop-answer"
              data-right={guess === null ? 'none' : String(guess === answer)}
              role="status"
              style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.7 }}
            >
              {guess !== null ? (
                <strong>
                  {guess === answer ? t('Right. ', '正解。') : t('Not quite. ', '不正解。')}
                </strong>
              ) : null}
              {answer === 'hellos'
                ? t(
                    'Only ClientHello and ServerHello: they carry the key shares, the ALPN list the client offers and the cipher in the clear. From the two key shares both sides derive keys, so everything after them (the chosen ALPN, the certificate, both Finished and the HTTP request) is encrypted.',
                    'ClientHello と ServerHello だけです。鍵の材料、クライアントが示す ALPN の一覧、暗号の方式はそのまま読めます。2 つの鍵の材料から両者が鍵を作るので、そのあと（選ばれた ALPN、証明書、両方の Finished、HTTP のリクエスト）はすべて暗号化されます。',
                  )
                : answer === 'all'
                  ? t(
                      'All of them: the server refused before any keys existed, so the ClientHello and the alert both travel in the clear.',
                      'すべて読めます。サーバは鍵ができる前に断ったので、ClientHello も警告も暗号化されずに流れます。',
                    )
                  : t(
                      'None of them: every message was encrypted.',
                      'どれも読めません。すべて暗号化されていました。',
                    )}
            </p>
          ) : (
            <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--netlab-text-secondary)' }}>
              {t(
                'The answer appears once every message of a run is on screen.',
                '答えは、実行したメッセージがすべて表示されたときに出ます。',
              )}
            </p>
          )}
          {answer !== undefined ? (
            <label
              style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, fontSize: 13 }}
            >
              <input
                type="checkbox"
                data-testid="https-observer-toggle"
                checked={observer}
                onChange={(event) => setObserver(event.target.checked)}
              />
              {t(
                'On-path observer view: show only what someone on the network can read',
                '経路上から見る：ネットワークの途中にいる人が読めるものだけを表示',
              )}
            </label>
          ) : null}
        </div>
        <details data-testid="https-raw" style={LESSON_CARD}>
          <summary data-testid="https-raw-summary" style={{ cursor: 'pointer', fontSize: 13 }}>
            {t('Raw handshake fields', 'ハンドシェイクの生のフィールド')}
          </summary>
          <ol
            aria-label={t('TLS annotation sequence', 'TLS のやり取りの順序')}
            data-testid="demo-trace-log"
            style={{
              display: 'grid',
              gap: 6,
              fontFamily: 'monospace',
              fontSize: 13,
              margin: '10px 0',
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
          <TlsHandshakeView
            annotations={run?.annotations ?? []}
            secrets={run?.secrets ?? []}
            providerId="fake-deterministic"
          />
        </details>
      </aside>
    </main>
  );
}
