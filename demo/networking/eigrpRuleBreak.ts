/**
 * "What if a rule broke?" for the EIGRP lesson (REQ-451): DUAL's feasibility
 * condition (RFC 7868 §5.3.3, "Feasibility Condition" in §2.1.3) — a
 * neighbour is kept as a backup only if its reported distance is strictly less
 * than the router's feasible distance. With it off, in the network without a
 * feasible successor, R1 switches at once to the next-lowest total, X, whose
 * own path runs back through R1.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { NO_FS, failSuccessor, loopsBack, pathFrom, type Failover } from './eigrp';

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

export interface FeasibilityResult {
  readonly failover: Failover;
  /** Where traffic for N goes from R1 once the new successor is in use. */
  readonly path: readonly string[];
  /** Whether that traffic comes back to R1 instead of reaching N. */
  readonly loops: boolean;
}

/** The successor's link fails in the network without a feasible successor. */
export function feasibilityResult(feasibilityCondition: boolean): FeasibilityResult {
  const failover = failSuccessor(NO_FS, { feasibilityCondition });
  const next = failover.newSuccessor;
  return {
    failover,
    path: next ? pathFrom(NO_FS, next) : [],
    loops: next ? loopsBack(NO_FS, next) : false,
  };
}

export function eigrpRuleBreak(): RuleBreakSpec {
  const on = feasibilityResult(true);
  const off = feasibilityResult(false);
  const answer =
    off.failover.newSuccessor === null
      ? 'lost'
      : off.failover.state === 'active'
        ? 'same'
        : off.loops
          ? 'loop'
          : 'faster';
  const offPath = off.path.join(' → ');
  const onPath = on.path.join(' → ');
  return {
    id: 'eigrp-feasibility',
    rule: {
      en: 'A neighbour becomes a backup (feasible successor) only if its reported distance is strictly less than R1’s feasible distance (RFC 7868 §5.3.3).',
      ja: 'ネイバーが予備（フィージブルサクセサ）になれるのは、その報告距離が R1 のフィージブルディスタンスより厳密に小さいときだけです（RFC 7868 §5.3.3）。',
    },
    question: {
      en: 'Take the network without a feasible successor: R1 uses A, and C, X and Y are its other neighbours. If R1 kept any neighbour with a finite distance as a backup and A’s link failed, what would happen?',
      ja: 'フィージブルサクセサがないネットワークを考えます。R1 は A を使い、ほかのネイバーは C・X・Y です。R1 が距離が有限のネイバーなら何でも予備にしていて、A へのリンクが切れたら、どうなるでしょう？',
    },
    options: [
      {
        id: 'faster',
        label: {
          en: 'R1 switches to a backup at once without any queries, and traffic reaches N sooner: the rule only slows things down.',
          ja: 'R1 はクエリなしですぐ予備に切り替え、通信は早く N に届く。この規則は遅くするだけ。',
        },
      },
      {
        id: 'loop',
        label: {
          en: 'R1 switches at once to the neighbour with the next-lowest total, and the traffic comes back to R1.',
          ja: 'R1 は合計が次に小さいネイバーへすぐ切り替え、通信が R1 へ戻ってくる。',
        },
      },
      {
        id: 'same',
        label: {
          en: 'Nothing changes: R1 still goes active and asks its neighbours before choosing.',
          ja: '何も変わらない。R1 はやはりアクティブになり、ネイバーに問い合わせてから選ぶ。',
        },
      },
      {
        id: 'lost',
        label: {
          en: 'R1 loses N altogether: with no feasible successor there is nothing left to use.',
          ja: 'R1 は N への経路を完全に失う。フィージブルサクセサがなければ使えるものがない。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the condition, no neighbour qualifies, so the route goes active: R1 queries ${on.failover.queried.length} neighbours (${on.failover.queried.join(', ')}), waits for every reply, and picks ${on.failover.newSuccessor} at distance ${on.failover.newDistance}. Traffic goes ${onPath}.`,
      ja: `条件があると、予備になれるネイバーがないので経路はアクティブになります。R1 は ${on.failover.queried.length} 台のネイバー（${on.failover.queried.join('、')}）に問い合わせ、全員の返事を待ってから ${on.failover.newSuccessor}（距離 ${on.failover.newDistance}）を選びます。通信は ${onPath} と進みます。`,
    },
    withoutRule: {
      en: `Without it, R1 already counts ${off.failover.newSuccessor} as a backup, so it sends no queries and switches at once to ${off.failover.newSuccessor}, the lowest remaining total (${off.failover.newDistance}). But ${off.failover.newSuccessor}’s own path runs back through R1: traffic goes ${offPath}, a loop, and never reaches N.`,
      ja: `条件がないと、R1 は ${off.failover.newSuccessor} をすでに予備として数えているので、クエリを送らずに、残りで合計がいちばん小さい ${off.failover.newSuccessor}（${off.failover.newDistance}）へすぐ切り替えます。しかし ${off.failover.newSuccessor} 自身の経路は R1 を通って戻ってきます。通信は ${offPath} と進んでループし、N には届きません。`,
    },
    protects: {
      en: `The condition is what makes an instant switch safe. Any path through R1 costs at least R1’s own distance, so a neighbour reporting less cannot be using R1. Here it costs ${on.failover.queried.length} queries and a short wait, and in exchange traffic reaches N through ${on.failover.newSuccessor} (${on.failover.newDistance}) instead of looping through ${off.path.slice(1, -1).join(' and ')}, even though ${off.failover.newSuccessor}’s total (${off.failover.newDistance}) looked better.`,
      ja: `この条件があるから、即座の切り替えが安全になります。R1 を通る経路は少なくとも R1 自身の距離はかかるので、それより小さい距離を報告するネイバーは R1 を使っているはずがありません。ここでは ${on.failover.queried.length} 回のクエリと少しの待ち時間がかかりますが、その代わりに通信は ${off.path.slice(1, -1).join(' と ')} を回るループにならず、${on.failover.newSuccessor}（${on.failover.newDistance}）を通って N に届きます。${off.failover.newSuccessor} の合計（${off.failover.newDistance}）のほうが良く見えたとしてもです。`,
    },
  };
}
