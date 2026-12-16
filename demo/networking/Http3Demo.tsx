import { useState } from 'react';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { RuleBreak } from '../components/RuleBreak';
import {
  LESSON_BUTTON,
  LESSON_PANEL,
  LESSON_TEAL_BUTTON,
  lessonChoice,
} from '../components/lessonStyles';
import { HTTP3_DEFAULT_LOST, http3Challenges } from './http3Challenges';
import { RULE_BREAK_LOST, http3RuleBreak, http3RunWith } from './http3RuleBreak';
import { frameStepText, http2Comparison, http3Brief, http3FrameSteps } from './http3Transfer';

const CELL = { padding: '4px 6px', borderBottom: '1px solid var(--netlab-border-subtle)' };

export default function Http3Demo() {
  return (
    <DemoShell
      title="HTTP/3 over QUIC"
      desc="Compare QUIC per-stream progress with HTTP/2 TCP transport HOL."
    >
      <Http3DemoInner />
    </DemoShell>
  );
}

function Http3DemoInner() {
  const t = useT();
  /** The stream that loses a packet, or null for no loss. */
  const [lost, setLost] = useState<bigint | null>(null);
  // REQ-530: nothing is sent, and no outcome shown, until the learner presses Run;
  // choosing another loss puts the requests back to "not sent yet".
  const [ran, setRan] = useState(false);
  // The mechanism is explained once the learner has seen a loss (REQ-656).
  const [seenLoss, setSeenLoss] = useState(false);
  // REQ-451: the loss (and whether it had been run) the learner had before the
  // rule was turned off; undefined while it is on.
  const [beforeBreak, setBeforeBreak] = useState<
    { readonly lost: bigint | null; readonly ran: boolean } | undefined
  >(undefined);
  const broken = beforeBreak !== undefined;
  const ruleBreak = http3RuleBreak();
  const loss = lost !== null;
  const run = http3RunWith(lost, !broken);
  const shown = ran || broken;
  const comparison = http2Comparison(lost);
  const steps = http3FrameSteps(lost);
  const brief = http3Brief(lost, shown);
  const choose = (next: bigint | null) => {
    setLost(next);
    setRan(false);
  };
  // Turning the rule off shows the loss the question asks about; restoring it
  // returns the learner's own choice.
  const breakRule = (off: boolean) => {
    if (off) {
      setBeforeBreak({ lost, ran });
      setLost(RULE_BREAK_LOST);
    } else {
      setLost(beforeBreak?.lost ?? null);
      setRan(beforeBreak?.ran ?? false);
      setBeforeBreak(undefined);
    }
  };
  const waits = (status: 'complete' | 'stalled') =>
    status === 'stalled'
      ? t('stalled — waits for the resend', '停止中 — 再送を待つ')
      : t('complete', '完了');
  const h3Stalled = run.streams.filter((stream) => stream.status === 'stalled').length;
  const h2Stalled = comparison.filter((row) => row.h2 === 'stalled').length;
  const total = run.streams.length;
  // The challenges judge what the learner ran, never an unrun choice.
  const judged = broken ? (beforeBreak.ran ? beforeBreak.lost : null) : ran ? lost : null;

  return (
    <main
      data-lesson-grid=""
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: 16 }}
    >
      <section style={LESSON_PANEL} aria-label={t('HTTP/3 streams', 'HTTP/3 のストリーム')}>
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
          <strong>
            {t(
              'One packet is lost. Who waits under HTTP/3, and who under HTTP/2?',
              'パケットが 1 つ失われると、HTTP/3 では誰が待ち、HTTP/2 では誰が待つでしょう？',
            )}
          </strong>
          <div>
            {t(
              'HTTP/3 runs over QUIC, which runs over UDP instead of TCP. QUIC numbers the bytes of each stream separately; TCP numbers all the bytes of a connection in one sequence. The table below sends the same four requests both ways.',
              'HTTP/3 は TCP ではなく、UDP の上の QUIC で動きます。QUIC はストリームごとに別々の番号をバイトに付け、TCP は接続全体のバイトに 1 続きの番号を付けます。下の表では、同じ 4 つのリクエストを両方で送ります。',
            )}
            {seenLoss
              ? t(
                  ' So in QUIC a lost packet holds up only the stream whose data it carried, and the others are delivered at once. TCP hands on bytes only in order, so everything behind the gap waits.',
                  'だから QUIC では、失われたパケットが止めるのは、そのデータを運んでいたストリームだけで、ほかはすぐ渡されます。TCP は順番どおりにしか渡さないので、穴の後ろはすべて待ちます。',
                )
              : null}
          </div>
          <div data-testid="h3-brief-loss">{t(brief.en, brief.ja)}</div>
        </div>
        <button
          type="button"
          data-testid="h3-quic-loss-toggle"
          style={LESSON_BUTTON}
          disabled={broken}
          onClick={() => choose(loss ? null : HTTP3_DEFAULT_LOST)}
        >
          {loss
            ? t('Disable QUIC Stream Loss', 'QUIC ストリームのロスを止める')
            : t('Enable QUIC Stream Loss', 'QUIC ストリームのロスを起こす')}
        </button>
        <div
          role="group"
          aria-label={t('Which stream loses a packet', 'パケットを失うストリーム')}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 8 }}
        >
          <span style={{ fontSize: 12 }}>
            {t('Lose a packet of stream:', 'パケットを失うストリーム：')}
          </span>
          {run.streams.map((stream) => (
            <button
              key={String(stream.id)}
              type="button"
              data-testid={`h3-lose-stream-${stream.id}`}
              aria-pressed={lost === stream.id}
              disabled={broken}
              onClick={() => choose(stream.id)}
              style={{ ...lessonChoice(lost === stream.id), width: 'auto' }}
            >
              {String(stream.id)}
            </button>
          ))}
        </div>
        <button
          type="button"
          data-testid="h3-run"
          style={{ ...LESSON_TEAL_BUTTON, marginTop: 8 }}
          disabled={broken}
          onClick={() => {
            setRan(true);
            if (loss) setSeenLoss(true);
          }}
        >
          {ran
            ? t('Run again', 'もう一度実行')
            : t('Run: send the four requests', '実行：4 つのリクエストを送る')}
        </button>
        <div
          data-testid="h3-streams"
          data-broken={String(broken)}
          style={{ display: 'grid', gap: 8, marginTop: 12 }}
        >
          {broken ? (
            <p
              data-testid="h3-rule-off"
              style={{
                margin: 0,
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--netlab-accent-red)',
              }}
            >
              {t(
                `Rule off: data is handed on in one order for the whole connection, as over TCP. Stream ${String(RULE_BREAK_LOST)} lost a packet, and every stream sent after it waits too. The loss controls are locked until the rule is restored.`,
                `規則なし：TCP と同じように、接続全体で 1 つの順番でデータを渡します。ストリーム ${String(RULE_BREAK_LOST)} がパケットを失い、そのあとに送られたストリームもすべて待ちます。規則を元に戻すまでロスの設定は変えられません。`,
              )}
            </p>
          ) : null}
          <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%' }}>
            <thead>
              <tr>
                <th style={{ ...CELL, textAlign: 'left' }}>{t('Request', 'リクエスト')}</th>
                <th style={{ ...CELL, textAlign: 'left' }}>
                  {t('HTTP/3 over QUIC', 'HTTP/3（QUIC の上）')}
                </th>
                <th style={{ ...CELL, textAlign: 'left' }}>
                  {t('HTTP/2 over one TCP connection', 'HTTP/2（1 本の TCP 接続の上）')}
                </th>
              </tr>
            </thead>
            <tbody>
              {run.streams.map((stream, index) => {
                const row = comparison[index]!;
                return (
                  <tr key={String(stream.id)}>
                    <td style={CELL}>{stream.path}</td>
                    <td
                      style={CELL}
                      data-testid={`h3-stream-${stream.id}`}
                      data-status={shown ? stream.status : 'not-sent'}
                    >
                      {t('Stream', 'ストリーム')} {String(stream.id)} {stream.path}:{' '}
                      {shown ? waits(stream.status) : t('not sent yet', 'まだ送っていません')}
                    </td>
                    <td
                      style={CELL}
                      data-testid={`h2-request-${stream.path.slice(1)}`}
                      data-status={shown ? row.h2 : 'not-sent'}
                    >
                      {t('Stream', 'ストリーム')} {index * 2 + 1}:{' '}
                      {shown ? waits(row.h2) : t('not sent yet', 'まだ送っていません')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {shown && loss ? (
            <p
              data-testid="h3-compare-summary"
              style={{ margin: 0, fontSize: 12, lineHeight: 1.7 }}
            >
              {h2Stalled > h3Stalled || broken
                ? t(
                    `HTTP/3: ${h3Stalled} of ${total} ${h3Stalled === 1 ? 'waits' : 'wait'}. HTTP/2 over TCP: ${h2Stalled} of ${total} wait — TCP hands on bytes only in order, so every response sent after the lost segment is held back even though it arrived (head-of-line blocking).`,
                    `HTTP/3：待つのは ${total} 個中 ${h3Stalled} 個。HTTP/2（TCP）：${total} 個中 ${h2Stalled} 個が待ちます。TCP はバイトを順番どおりにしか渡さないので、失われたセグメントのあとに送られた応答は、届いていても渡されません（ヘッドオブラインブロッキング）。`,
                  )
                : t(
                    `Here the loss hit the last response sent, so under HTTP/2 too only ${h2Stalled} of ${total} waits. Lose a packet of an earlier stream to see TCP hold back the responses sent after it.`,
                    `ここでは最後に送った応答でロスが起きたので、HTTP/2 でも待つのは ${total} 個中 ${h2Stalled} 個だけです。もっと前のストリームのパケットを失わせると、TCP がそのあとの応答を止める様子が見えます。`,
                  )}{' '}
              {t(
                'HTTP/2 numbers its client streams 1, 3, 5, 7. Simplified: the responses go out one after another in stream order.',
                'HTTP/2 のクライアントのストリーム番号は 1・3・5・7 です。簡略化のため、応答はストリームの順に 1 つずつ送るとしています。',
              )}
            </p>
          ) : null}
        </div>
        {seenLoss || broken ? (
          <div style={{ marginTop: 12 }}>
            <RuleBreak
              id={ruleBreak.id}
              rule={ruleBreak.rule}
              question={ruleBreak.question}
              options={ruleBreak.options}
              answer={ruleBreak.answer}
              broken={broken}
              onBreak={breakRule}
              showTestId="h3-streams"
              withRule={ruleBreak.withRule}
              withoutRule={ruleBreak.withoutRule}
              protects={ruleBreak.protects}
            />
          </div>
        ) : null}
        {/* Shown from the start: the estimates must come before the loss is seen (REQ-450). */}
        <div style={{ marginTop: 12 }}>
          <LessonChallenges lessonId="http3" challenges={http3Challenges(judged)} />
        </div>
      </section>
      <aside
        style={LESSON_PANEL}
        aria-label={t('HTTP/3 frame order', 'HTTP/3 のフレームの順序')}
        data-testid="demo-trace-log"
      >
        <h3 style={{ marginTop: 0 }}>{t('Frame Order', 'フレームの順序')}</h3>
        {shown ? (
          <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.7 }}>
            {steps.map((step, index) => {
              const text = frameStepText(step);
              const marked = step.kind !== 'sent';
              return (
                <li
                  key={index}
                  data-testid={`h3-frame-${index}`}
                  data-kind={step.kind}
                  style={{
                    fontWeight: marked ? 700 : 400,
                    color:
                      step.kind === 'lost'
                        ? 'var(--netlab-accent-red)'
                        : step.kind === 'resent'
                          ? 'var(--netlab-accent-orange)'
                          : undefined,
                  }}
                >
                  {step.kind === 'lost' ? `${t('LOST', '損失')}: ` : null}
                  {step.kind === 'resent' ? `${t('RESENT', '再送')}: ` : null}
                  {t(text.en, text.ja)}
                </li>
              );
            })}
          </ol>
        ) : (
          <p data-testid="h3-frames-empty" style={{ margin: 0, fontSize: 13 }}>
            {t(
              'Nothing sent yet. Press Run to see the frames in the order they go out.',
              'まだ何も送っていません。「実行」を押すと、送られる順にフレームが並びます。',
            )}
          </p>
        )}
      </aside>
    </main>
  );
}
