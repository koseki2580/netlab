/**
 * The HTTP caching lesson's "what if a rule broke?" (REQ-451): revalidation
 * with validators. A cache keeps a response's ETag or Last-Modified and checks
 * a copy it may not use as it is with a conditional request (If-None-Match /
 * If-Modified-Since); the origin answers 304 Not Modified, with no body, while
 * the copy is still current (RFC 9111 §4.3.1, RFC 9110 §13.1). The scene is
 * the lesson's timeline of visits, with and without a deploy; every number
 * comes from `simulate` in httpCache.ts with `useValidators` on and off.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { DEPLOY_TIME, TIMELINE, simulate, type Resource, type Step } from './httpCache';

export interface RuleBreakSpec {
  readonly id: string;
  readonly rule: Bilingual;
  readonly question: Bilingual;
  readonly options: readonly { readonly id: string; readonly label: Bilingual }[];
  readonly answer: string;
  readonly withRule: Bilingual;
  readonly withoutRule: Bilingual;
  readonly protects: Bilingual;
}

const kb = (bytes: number) =>
  bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(2)} MB` : `${(bytes / 1000).toFixed(0)} kB`;

/** Totals over the visits after the first, when both caches already hold copies. */
const later = (steps: readonly Step[]) => {
  const rest = steps.slice(1);
  const rows = rest.flatMap((step) => step.rows);
  return {
    browserBytes: rest.reduce((sum, step) => sum + step.browserBytes, 0),
    originBytes: rest.reduce((sum, step) => sum + step.originBytes, 0),
    notModified: rows.filter((row) => row.status === 304).length,
    fresh: rows.filter((row) => row.browser === 'fresh').length,
  };
};

/** The versions the page uses at each visit, after a deploy. */
const versions = (steps: readonly Step[]) =>
  steps.map((step) => step.rows.map((row) => row.version).join(','));

/** One visit of the rule-break's scene: what the browser receives without validators beyond what it receives with them. */
export interface ExtraAtVisit {
  readonly time: number;
  readonly extraBytes: number;
  readonly rows: Readonly<Record<Resource['id'], number>>;
}

/** The rule-break's scene (the timeline, no deploy), visit by visit and file by file. */
export function extraWithoutValidators(): ExtraAtVisit[] {
  const kept = simulate(TIMELINE);
  const broken = simulate(TIMELINE, null, false);
  return broken.map((step, i) => {
    const withRule = kept[i]!;
    const rows = Object.fromEntries(
      step.rows.map((row) => [
        row.resource.id,
        row.browserBytes -
          withRule.rows.find((r) => r.resource.id === row.resource.id)!.browserBytes,
      ]),
    ) as Record<Resource['id'], number>;
    return { time: step.time, extraBytes: step.browserBytes - withRule.browserBytes, rows };
  });
}

/** The visit the lesson shows when the rule is turned off: the one whose bodies differ most. */
export const BIGGEST_DIFFERENCE_VISIT = (() => {
  const extra = extraWithoutValidators();
  return extra.reduce(
    (best, visit, i) => (visit.extraBytes > extra[best]!.extraBytes ? i : best),
    0,
  );
})();

export function httpCacheRuleBreak(): RuleBreakSpec {
  const kept = later(simulate(TIMELINE));
  const broken = later(simulate(TIMELINE, null, false));
  const sameVersions =
    versions(simulate(TIMELINE, DEPLOY_TIME)).join(';') ===
    versions(simulate(TIMELINE, DEPLOY_TIME, false)).join(';');
  const extra = broken.browserBytes - kept.browserBytes;
  const extraOrigin = broken.originBytes - kept.originBytes;

  // What the model says happens without validators, against each prediction.
  const holds = {
    same: extra === 0,
    stale: !sameVersions,
    'full-downloads': extra > 0 && sameVersions && broken.fresh === kept.fresh,
    'nothing-cached': broken.fresh === 0,
  } as const;
  const options = [
    {
      id: 'same',
      label: {
        en: 'Nothing changes: the caches decide by max-age and no-cache, not by the ETag',
        ja: '何も変わらない（キャッシュは ETag ではなく max-age と no-cache で判断する）',
      },
    },
    {
      id: 'stale',
      label: {
        en: 'After a deploy the page can show an old file, since no cache can ask whether its copy changed',
        ja: '公開後に古いファイルが表示されることがある（コピーが変わったか確かめられないから）',
      },
    },
    {
      id: 'full-downloads',
      label: {
        en: 'The page is the same, but every check of a stored copy downloads the whole file again',
        ja: 'ページは同じだが、保存したコピーを確かめるたびにファイル全体をダウンロードし直す',
      },
    },
    {
      id: 'nothing-cached',
      label: {
        en: 'Nothing can be cached at all: every visit downloads every file',
        ja: 'まったくキャッシュできなくなり、毎回すべてのファイルをダウンロードする',
      },
    },
  ] as const;
  const answer = options.find((option) => holds[option.id])!.id;

  return {
    id: 'http-cache',
    rule: {
      en: 'A cache keeps each response’s validator (ETag or Last-Modified) and, before using a copy it may not use as it is (no longer fresh, or marked no-cache), asks the origin with it whether the copy changed: “304 Not Modified” comes back with no body.',
      ja: 'キャッシュは応答ごとの検証子（ETag か Last-Modified）を保存し、そのままでは使えないコピー（新鮮でなくなったもの、または no-cache のもの）を使う前に、それを添えて「変わったか」をオリジンに尋ねます。変わっていなければ本文なしの「304 Not Modified」が返ります。',
    },
    question: {
      en: 'The page is opened at the same times as in the timeline, but neither the browser nor the CDN keeps validators: they still store responses and still honour max-age, s-maxage, no-cache, private and no-store. What happens?',
      ja: 'タイムラインと同じ時刻にページを開きますが、ブラウザも CDN も検証子を保存しません。応答の保存や max-age、s-maxage、no-cache、private、no-store の扱いはこれまでどおりです。どうなるでしょう？',
    },
    options,
    answer,
    withRule: {
      en: `With validators, the ${TIMELINE.length - 1} visits after the first get ${kept.notModified} answers of 304 Not Modified, ${kept.fresh} files come straight from the browser’s fresh copies, and the browser receives ${kb(kept.browserBytes)} of bodies (all of it the no-store download).`,
      ja: `検証子があると、最初の後の ${TIMELINE.length - 1} 回の訪問で 304 Not Modified が ${kept.notModified} 回返り、${kept.fresh} 件はブラウザの新鮮なコピーからそのまま使われます。ブラウザが受け取る本文は ${kb(kept.browserBytes)}（すべて no-store のダウンロード）です。`,
    },
    withoutRule: {
      en: `Without them, there are ${broken.notModified} answers of 304: the same ${broken.fresh} fresh copies are still used, but each of the other checks downloads the file whole, so the browser receives ${kb(broken.browserBytes)}, ${kb(extra)} more, and the origin sends ${kb(extraOrigin)} more. After a deploy the page shows the same versions as before.`,
      ja: `検証子がないと 304 は ${broken.notModified} 回です。新鮮なコピー ${broken.fresh} 件は今までどおり使われますが、ほかの確認はどれもファイル全体のダウンロードになり、ブラウザが受け取るのは ${kb(broken.browserBytes)}（${kb(extra)} 増）、オリジンが送る量も ${kb(extraOrigin)} 増えます。公開後に表示される版は変わりません。`,
    },
    protects: {
      en: `Freshness decides when a cache must check; validators decide what the check costs. Without them “has it changed?” can only be answered by sending the file again: ${kb(extra)} extra over these visits, for files that had not changed at all. With them, each unchanged file costs a 304 with an empty body.`,
      ja: `いつ確認するかは新鮮さが決め、確認にいくらかかるかは検証子が決めます。検証子がなければ「変わったか」にはファイルを送り直すことでしか答えられず、少しも変わっていないファイルのために、この訪問だけで ${kb(extra)} 余分にかかります。検証子があれば、変わっていないファイルは本文の空の 304 だけで済みます。`,
    },
  };
}
