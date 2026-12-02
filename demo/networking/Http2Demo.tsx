import { useState } from 'react';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { LESSON_BUTTON, LESSON_PANEL } from '../components/lessonStyles';
import { http2Challenges, http2Run } from './http2Challenges';

export default function Http2Demo() {
  return (
    <DemoShell
      title="HTTP/2 Multiplexing"
      desc="Compare interleaved HTTP/2 DATA frames with TCP transport HOL."
    >
      <Http2DemoInner />
    </DemoShell>
  );
}

function Http2DemoInner() {
  const t = useT();
  const [loss, setLoss] = useState(false);
  const run = http2Run(loss);

  return (
    <main
      data-lesson-grid=""
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: 16 }}
    >
      <section style={LESSON_PANEL} aria-label={t('HTTP/2 streams', 'HTTP/2 のストリーム')}>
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
          <strong>{t('Why one loss stalls every stream', '1 つのロスで全部が止まる理由')}</strong>
          <div>
            {t(
              'HTTP/2 sends four requests as four streams over one TCP connection. TCP hands data to the application strictly in order, so when one packet is lost, everything behind it waits for the resend — every stream stalls, even those whose own data arrived. This is head-of-line blocking. Compare with HTTP/3, next.',
              'HTTP/2 は 4 つのリクエストを、1 本の TCP 接続の上の 4 つのストリームとして送ります。TCP はデータを必ず順番どおりにしか渡さないので、1 つのパケットが失われると、その後ろにあるものは再送を待つことになります。自分のデータが届いているストリームも含めて、全部が止まります。これが先頭ブロッキング（HOL ブロッキング）です。次の HTTP/3 と比べてください。',
            )}
          </div>
        </div>
        <button
          type="button"
          data-testid="h2-tcp-loss-toggle"
          style={LESSON_BUTTON}
          onClick={() => setLoss((value) => !value)}
        >
          {loss
            ? t('Disable TCP Loss', 'TCP のパケットロスを止める')
            : t('Enable TCP Loss', 'TCP のパケットロスを起こす')}
        </button>
        <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
          {run.streams.map((stream) => (
            <div key={stream.id} data-testid={`h2-stream-${stream.id}`}>
              {t('Stream', 'ストリーム')} {stream.id} {stream.path}:{' '}
              {stream.status === 'stalled' ? t('stalled', '停止中') : t('complete', '完了')}
            </div>
          ))}
        </div>
        {/* Shown from the start: the estimate must come before the loss is seen (REQ-450). */}
        <div style={{ marginTop: 12 }}>
          <LessonChallenges lessonId="http2" challenges={http2Challenges(loss)} />
        </div>
      </section>
      <aside style={LESSON_PANEL} aria-label={t('HTTP/2 frame order', 'HTTP/2 のフレームの順序')}>
        <h3 style={{ marginTop: 0 }}>{t('Frame Order', 'フレームの順序')}</h3>
        {run.frames
          .filter((frame) => frame.kind === 'DATA')
          .map((frame, index) => (
            <div key={`${frame.streamId}-${index}`} data-testid="h2-data-frame">
              h2:frame(DATA) stream={frame.streamId}
            </div>
          ))}
      </aside>
    </main>
  );
}
