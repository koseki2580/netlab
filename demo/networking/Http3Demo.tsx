import { useState } from 'react';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { RuleBreak } from '../components/RuleBreak';
import { LESSON_BUTTON, LESSON_PANEL, lessonChoice } from '../components/lessonStyles';
import { HTTP3_DEFAULT_LOST, http3Challenges } from './http3Challenges';
import { RULE_BREAK_LOST, http3RuleBreak, http3RunWith } from './http3RuleBreak';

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
  // REQ-451: the loss the learner had chosen before the rule was turned off; undefined while it is on.
  const [beforeBreak, setBeforeBreak] = useState<bigint | null | undefined>(undefined);
  const broken = beforeBreak !== undefined;
  const ruleBreak = http3RuleBreak();
  const loss = lost !== null;
  const run = http3RunWith(lost, !broken);
  // Turning the rule off shows the loss the question asks about; restoring it
  // returns the learner's own choice.
  const breakRule = (off: boolean) => {
    if (off) {
      setBeforeBreak(lost);
      setLost(RULE_BREAK_LOST);
    } else {
      setLost(beforeBreak ?? null);
      setBeforeBreak(undefined);
    }
  };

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
            {t('Why a loss here stalls only one stream', 'ここではロスが 1 本だけを止める理由')}
          </strong>
          <div>
            {t(
              'HTTP/3 runs over QUIC, which runs over UDP instead of TCP. QUIC numbers and recovers each stream on its own, so a lost packet holds up only the stream whose data it carried; the others are delivered at once. Compare the HTTP/2 lesson, where one TCP connection stalls every stream.',
              'HTTP/3 は TCP ではなく、UDP の上の QUIC で動きます。QUIC はストリームごとに番号を付けて別々に回復するので、失われたパケットが止めるのは、そのデータを運んでいたストリームだけです。ほかのストリームはすぐ届きます。1 本の TCP 接続で全ストリームが止まる HTTP/2 のレッスンと比べてみてください。',
            )}
          </div>
          <div>
            {t(
              'The four requests use stream IDs 0, 4, 8 and 12: streams the client opens for a request and its response take IDs whose last two bits are 00, so they count up in fours. The loss here hits stream 4; it waits for the lost data to be sent again while 0, 8 and 12 complete.',
              '4 つのリクエストのストリーム ID は 0・4・8・12 です。クライアントが開く「リクエストと応答用」のストリームは ID の下位 2 ビットが 00 と決まっているため、4 ずつ増えます。ここでのロスはストリーム 4 に当たり、4 は失われたデータの再送を待ちますが、0・8・12 は完了します。',
            )}
          </div>
        </div>
        <button
          type="button"
          data-testid="h3-quic-loss-toggle"
          style={LESSON_BUTTON}
          disabled={broken}
          onClick={() => setLost((value) => (value === null ? HTTP3_DEFAULT_LOST : null))}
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
              onClick={() => setLost(stream.id)}
              style={{ ...lessonChoice(lost === stream.id), width: 'auto' }}
            >
              {String(stream.id)}
            </button>
          ))}
        </div>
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
          {run.streams.map((stream) => (
            <div
              key={String(stream.id)}
              data-testid={`h3-stream-${stream.id}`}
              data-status={stream.status}
            >
              {t('Stream', 'ストリーム')} {String(stream.id)} {stream.path}:{' '}
              {stream.status === 'stalled' ? t('stalled', '停止中') : t('complete', '完了')}
            </div>
          ))}
        </div>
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
        {/* Shown from the start: the estimates must come before the loss is seen (REQ-450). */}
        <div style={{ marginTop: 12 }}>
          <LessonChallenges
            lessonId="http3"
            challenges={http3Challenges(broken ? (beforeBreak ?? null) : lost)}
          />
        </div>
      </section>
      <aside
        style={LESSON_PANEL}
        aria-label={t('HTTP/3 frame order', 'HTTP/3 のフレームの順序')}
        data-testid="demo-trace-log"
      >
        <h3 style={{ marginTop: 0 }}>{t('Frame Order', 'フレームの順序')}</h3>
        {run.annotations.map((annotation, index) => (
          <div key={`${annotation}-${index}`}>{annotation}</div>
        ))}
      </aside>
    </main>
  );
}
