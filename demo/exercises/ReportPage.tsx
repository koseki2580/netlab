import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { createReviewStore } from '../../src/learning/review';
import { safeStorage, useOptionalProgress, type SafeProgressStorage } from '../../src/progress';
import { useGalleryLocale, useT } from '../localeContext';
import { OFFERED_LEVELS, levelTemplates } from './exerciseSource';
import {
  PACKET_LEVEL_NAMES,
  PACKET_LEVELS,
  PACKET_SCOPE,
  packetLevelPath,
  packetSummary,
} from './packet/packetSource';
import { EXERCISE_FILE_VERSION, parseExerciseState, type AttemptStore } from './store/attemptStore';
import { estimatedLevel, explain, headline, levelSummary } from './store/estimate';
import { readCourseStep, recordExtras, recordFileJson, writeCourseStep } from './store/recordFile';
import { cycleReport, type CycleSetCount } from './store/studyCycle';
import { CeilingNote } from './ui/CeilingNote';
import { lessonTitle } from './ui/lessonTitle';
import { ExerciseShell, LEVEL_NAMES, MEASURE_FIRST } from './ui/pageParts';
import { CARD, COLUMN, LINK, MUTED, PAGE, SECONDARY } from './ui/styles';
import { StorageNotice, useExerciseStore } from './ui/useExerciseStore';

type Copied = 'idle' | 'copied' | 'failed';

/** How loading a saved record went. */
type Loaded =
  | {
      readonly ok: true;
      readonly attempts: number;
      readonly dropped: number;
      /** Whether the file also carried the course, the tests and the concept checks. */
      readonly everything: boolean;
    }
  | { readonly ok: false; readonly newer: boolean };

const TAP: CSSProperties = {
  ...LINK,
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 44,
  fontWeight: 700,
};

/**
 * The learner's record: each level in one sentence, every before/after cycle
 * as a comparison, and the record itself to take away or to clear.
 */
export function ReportPageBody({
  store: injected,
  reviewStore: injectedReview,
  storage: injectedStorage,
}: {
  store?: AttemptStore;
  reviewStore?: ReturnType<typeof createReviewStore>;
  /** The browser storage the course step is kept in (REQ-791). */
  storage?: SafeProgressStorage;
}) {
  const t = useT();
  const locale = useGalleryLocale();
  const { store, state } = useExerciseStore(injected);
  const progress = useOptionalProgress();
  const reviewStore = useMemo(() => injectedReview ?? createReviewStore(), [injectedReview]);
  const storage = useMemo(() => injectedStorage ?? safeStorage(), [injectedStorage]);
  /** The whole record as one file: the exercises, the course and tests, and the reviews (REQ-757). */
  const fileJson = () =>
    recordFileJson(store.getState(), {
      progress: progress.enabled ? progress.exportJson() : null,
      review: reviewStore.load(),
      courseStep: readCourseStep(storage),
    });
  const [copied, setCopied] = useState<Copied>('idle');
  const [confirming, setConfirming] = useState(false);
  const packet = useExerciseStore(injected, 'packet');
  // The file holds both tracks, so the count beside it does too.
  const recorded = state.attempts.length + packet.state.attempts.length;
  const fileRef = useRef<HTMLInputElement>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  /** A readable record waiting for a yes, because it replaces what is here. */
  const [waiting, setWaiting] = useState<{ text: string; attempts: number } | null>(null);
  const estimate = estimatedLevel(state.attempts, state.placement);

  const count = (set: CycleSetCount) =>
    t(`${set.solved} of ${set.total}`, `${set.total} 問中 ${set.solved} 問`);

  const download = () => {
    const url = URL.createObjectURL(new Blob([fileJson()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'netlab-exercises.json';
    link.click();
    URL.revokeObjectURL(url);
  };
  const load = (text: string) => {
    setWaiting(null);
    const result = store.importJson(text);
    if (!result.ok) {
      setLoaded({ ok: false, newer: result.reason === 'future-version' });
      return;
    }
    // A file saved before version 2 holds the exercises alone: the rest stays as it is.
    const extras = recordExtras(text);
    if (extras.progress && progress.enabled) {
      progress.importJson(extras.progress, { forceLearnerId: true });
    }
    if (extras.review) reviewStore.save(extras.review);
    if (extras.courseStep !== null) writeCourseStep(storage, extras.courseStep);
    setLoaded({ ...result, everything: extras.progress !== null || extras.review !== null });
  };
  /** A file that cannot be read changes nothing; one that can asks before it replaces a record. */
  const choose = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result);
      const parsed = parseExerciseState(text, EXERCISE_FILE_VERSION);
      setLoaded(null);
      if (parsed.kind === 'ok' && recorded > 0)
        setWaiting({ text, attempts: parsed.state.attempts.length });
      else load(text);
    };
    reader.onerror = () => setLoaded({ ok: false, newer: false });
    reader.readAsText(file);
  };
  const copy = () => {
    navigator.clipboard.writeText(fileJson()).then(
      () => setCopied('copied'),
      () => setCopied('failed'),
    );
  };

  return (
    <div style={PAGE}>
      <div style={COLUMN}>
        <Link
          to="/exercises"
          style={{ ...LINK, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}
        >
          {t('← All levels', '← レベルの一覧へ')}
        </Link>

        <StorageNotice store={store} />

        <section data-testid="report-levels" style={{ ...CARD, display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>{t('My record', '自分の記録')}</h2>
          <p
            data-testid="report-estimate"
            data-level={estimate}
            style={{ margin: 0, fontWeight: 700 }}
          >
            {estimate === 0
              ? t('No level is cleared yet.', '達成したレベルは、まだありません。')
              : t(`Cleared up to level ${estimate}.`, `レベル ${estimate} まで達成しています。`)}
          </p>
          {OFFERED_LEVELS.map((level) => (
            <div key={level} data-testid={`report-level-${level}`}>
              <Link
                to={`/exercises/level/${level}`}
                data-testid={`report-level-link-${level}`}
                style={TAP}
              >
                {t(`Level ${level}`, `レベル ${level}`)} — {LEVEL_NAMES[level][locale]} →
              </Link>
              <p style={{ margin: '2px 0 0', fontWeight: 700 }}>
                {headline(levelSummary(state.attempts, level), locale)}
              </p>
              <p style={{ ...MUTED, margin: '2px 0 0', fontSize: 14 }}>
                {explain(levelSummary(state.attempts, level), locale)}
              </p>
            </div>
          ))}
        </section>

        <section data-testid="report-packet-levels" style={{ ...CARD, display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{t('Packet exercises', 'パケットの実習')}</h2>
          {PACKET_LEVELS.map((level) => {
            const summary = packetSummary(packet.state.attempts, level);
            return (
              <div key={level} data-testid={`report-packet-${level}`}>
                <Link
                  to={packetLevelPath(level)}
                  data-testid={`report-packet-link-${level}`}
                  style={TAP}
                >
                  {t(`Packet level ${level}`, `パケット レベル ${level}`)} —{' '}
                  {PACKET_LEVEL_NAMES[level][locale]} →
                </Link>
                <p style={{ margin: '2px 0 0', fontWeight: 700 }}>{headline(summary, locale)}</p>
                <p style={{ ...MUTED, margin: '2px 0 0', fontSize: 14 }}>
                  {explain(summary, locale, PACKET_SCOPE)}
                </p>
              </div>
            );
          })}
        </section>

        <section data-testid="report-cycles" style={{ ...CARD, display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>
            {t('Before and after studying', '学ぶ前と、学んだあと')}
          </h2>
          {state.cycles.length === 0 ? (
            <p style={{ margin: 0 }}>
              {t(
                `Nothing measured yet. On a level’s page, “${MEASURE_FIRST.en}” starts a comparison.`,
                `まだ測っていません。レベルのページの「${MEASURE_FIRST.ja}」から始められます。`,
              )}
            </p>
          ) : (
            <p style={{ ...MUTED, margin: 0, fontSize: 14 }}>
              {t(
                'A comparison of the same kinds of task on different exercises, counted as solved without help. The sets are small, so read it as a comparison, not as proof of what the lessons did.',
                '同じ種類の、別の問題で比べた結果です（ヒントなしで解けた数）。問題数が少ないので、レッスンの効果の証明ではなく、比べた結果として見てください。',
              )}
            </p>
          )}
          {[...state.cycles].reverse().map((cycle) => {
            const report = cycleReport(cycle, state.attempts);
            const titles = levelTemplates(cycle.level);
            return (
              <div
                key={cycle.id}
                data-testid={`report-cycle-${cycle.id}`}
                style={{ display: 'grid', gap: 6 }}
              >
                <strong>
                  {t(`Level ${cycle.level}`, `レベル ${cycle.level}`)} —{' '}
                  {new Date(cycle.startedAt).toLocaleDateString(locale)}
                </strong>
                <p data-testid={`report-cycle-total-${cycle.id}`} style={{ margin: 0 }}>
                  {report.after.attempted === 0
                    ? // Nothing done yet is not "0 of 4": that reads as getting worse.
                      t(
                        `Before: ${count(report.before)} → after: not measured yet.`,
                        `学ぶ前：${count(report.before)} → 学んだあと：まだ測っていません。`,
                      )
                    : t(
                        `Before: ${count(report.before)} → after: ${count(report.after)}.`,
                        `学ぶ前：${count(report.before)} → 学んだあと：${count(report.after)}。`,
                      )}
                  {report.afterComplete || report.after.attempted === 0
                    ? ''
                    : t(
                        ' (The “after” set is not finished.)',
                        '（学んだあとの確認は、まだ途中です。）',
                      )}
                </p>
                <CeilingNote report={report} />
                <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 2 }}>
                  {report.templates.map((entry) => (
                    <li key={entry.templateId} data-testid={`report-cycle-row-${entry.templateId}`}>
                      {titles.find((template) => template.id === entry.templateId)?.title[locale] ??
                        entry.templateId}
                      {entry.after.attempted === 0
                        ? t(
                            `: before ${entry.before.solved}/${entry.before.total} → after: not measured yet (hints opened before: ${entry.before.hintsUsed})`,
                            `：学ぶ前 ${entry.before.solved}/${entry.before.total} → 学んだあと：まだ（開いたヒント：前 ${entry.before.hintsUsed}）`,
                          )
                        : t(
                            `: before ${entry.before.solved}/${entry.before.total} → after ${entry.after.solved}/${entry.after.total} (hints opened: ${entry.before.hintsUsed} before, ${entry.after.hintsUsed} after)`,
                            `：学ぶ前 ${entry.before.solved}/${entry.before.total} → 学んだあと ${entry.after.solved}/${entry.after.total}（開いたヒント：前 ${entry.before.hintsUsed}、あと ${entry.after.hintsUsed}）`,
                          )}
                    </li>
                  ))}
                </ul>
                {report.lessonsOpenedBetween.length > 0 ? (
                  <p style={{ margin: 0 }}>
                    {t('Lessons opened in between: ', 'あいだに開いたレッスン：')}
                    {report.lessonsOpenedBetween
                      .map((path) => lessonTitle(path)[locale])
                      .join(t(', ', '、'))}
                  </p>
                ) : null}
              </div>
            );
          })}
        </section>

        <section data-testid="report-export" style={{ ...CARD, display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>
            {t('Keep or clear the record', '記録を保存する・消す')}
          </h2>
          <p style={{ margin: 0 }}>
            {t(
              `${recorded} ${recorded === 1 ? 'attempt is' : 'attempts are'} recorded in this browser. One file holds everything: the hands-on and packet exercises, the course and the tests, and the concept-check reviews.`,
              `このブラウザに、${recorded} 回分の記録があります。ファイル 1 つにすべて入ります：実習問題とパケットの実習、入門コースとテスト、理解度チェックの復習の記録です。`,
            )}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="report-download"
              onClick={download}
              style={SECONDARY}
            >
              {t('Download as a file', 'ファイルに保存する')}
            </button>
            <button type="button" data-testid="report-copy" onClick={copy} style={SECONDARY}>
              {t('Copy', 'コピーする')}
            </button>
            <button
              type="button"
              data-testid="report-load"
              onClick={() => fileRef.current?.click()}
              style={SECONDARY}
            >
              {t('Load a saved file', '保存したファイルを読み込む')}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              data-testid="report-load-file"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) choose(file);
                // The same file can then be chosen again.
                event.target.value = '';
              }}
            />
            {confirming ? null : (
              <button
                type="button"
                data-testid="report-clear"
                onClick={() => setConfirming(true)}
                style={SECONDARY}
              >
                {t('Clear the record…', '記録を消す…')}
              </button>
            )}
          </div>
          <p data-testid="report-copy-status" role="status" style={{ margin: 0, minHeight: 24 }}>
            {copied === 'copied'
              ? t('✓ Copied.', '✓ コピーしました。')
              : copied === 'failed'
                ? t(
                    'This browser did not allow copying. Use “Download as a file” instead.',
                    'このブラウザではコピーできませんでした。「ファイルに保存する」を使ってください。',
                  )
                : ''}
          </p>
          <p data-testid="report-load-status" role="status" style={{ margin: 0 }}>
            {loaded === null
              ? ''
              : loaded.ok
                ? t(
                    `✓ Loaded: ${loaded.attempts} ${loaded.attempts === 1 ? 'attempt' : 'attempts'}.`,
                    `✓ ${loaded.attempts} 回分の記録を読み込みました。`,
                  ) +
                  (loaded.everything
                    ? t(
                        ' The course, the tests and the concept-check reviews were loaded too.',
                        '入門コース、テスト、理解度チェックの復習の記録も読み込みました。',
                      )
                    : '') +
                  (loaded.dropped > 0
                    ? t(
                        ` ${loaded.dropped} more could not be read.`,
                        `ほかの ${loaded.dropped} 件は読めませんでした。`,
                      )
                    : '')
                : loaded.newer
                  ? t(
                      'This file was saved by a newer version of this app. Nothing was changed.',
                      'このファイルは、新しい版のアプリで保存されたものです。いまの記録は変えていません。',
                    )
                  : t(
                      'This is not a record file saved on this page. Nothing was changed.',
                      'このページで保存した記録のファイルではありません。いまの記録は変えていません。',
                    )}
          </p>
          {waiting ? (
            <div
              data-testid="report-load-confirm"
              role="group"
              aria-label={t('Replace the record?', '記録を入れかえますか？')}
              style={{ display: 'grid', gap: 8 }}
            >
              <p style={{ margin: 0 }}>
                {t(
                  `The file holds ${waiting.attempts} attempts. Loading it replaces the ${recorded} recorded in this browser.`,
                  `ファイルには ${waiting.attempts} 回分の記録があります。読み込むと、このブラウザの ${recorded} 回分の記録と入れかわります。`,
                )}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-testid="report-load-yes"
                  onClick={() => load(waiting.text)}
                  style={{ ...SECONDARY, borderColor: 'var(--netlab-accent-orange)' }}
                >
                  {t('Yes, replace it', 'はい、入れかえる')}
                </button>
                <button
                  type="button"
                  data-testid="report-load-no"
                  onClick={() => setWaiting(null)}
                  style={SECONDARY}
                >
                  {t('No, keep what is here', 'いいえ、いまの記録を残す')}
                </button>
              </div>
            </div>
          ) : null}
          {confirming ? (
            <div
              data-testid="report-clear-confirm"
              role="group"
              aria-label={t('Clear the record?', '記録を消しますか？')}
              style={{ display: 'grid', gap: 8 }}
            >
              <p style={{ margin: 0 }}>
                {t(
                  'This removes every attempt, every comparison and your level check from this browser. It cannot be undone.',
                  'このブラウザから、すべての記録・比べた結果・レベル判定を消します。元には戻せません。',
                )}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-testid="report-clear-yes"
                  onClick={() => {
                    store.clear();
                    setConfirming(false);
                  }}
                  style={{ ...SECONDARY, borderColor: 'var(--netlab-accent-orange)' }}
                >
                  {t('Yes, clear everything', 'はい、すべて消す')}
                </button>
                <button
                  type="button"
                  data-testid="report-clear-no"
                  onClick={() => setConfirming(false)}
                  style={SECONDARY}
                >
                  {t('No, keep it', 'いいえ、残す')}
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

export default function ReportPage() {
  return (
    <ExerciseShell
      title={{ en: 'Hands-on exercises: my record', ja: '実習問題：自分の記録' }}
      desc={{
        en: 'Each level in a sentence, before and after studying, and your record to keep.',
        ja: 'レベルごとの状況、学ぶ前後の比較、記録の保存。',
      }}
    >
      <ReportPageBody />
    </ExerciseShell>
  );
}
