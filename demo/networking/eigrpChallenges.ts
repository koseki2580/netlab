/**
 * The EIGRP lesson's challenges (REQ-449, REQ-450): goals reached with the
 * lesson's one what-if control, the cost of C's own link to N. Every `reached`
 * and every number in `why` comes from the DUAL model in eigrp.ts.
 *
 * The feasibility condition (RFC 7868 §5.3.3, also §2.1.3 "Feasibility
 * Condition"): a neighbour is a feasible successor only if its reported
 * distance is strictly less than the router's feasible distance. Split
 * horizon with poison reverse (RFC 7868 §5.3.2): a router whose best path runs
 * through R1 advertises the route back to R1 as unreachable.
 */
import type { Challenge } from '../components/LessonChallenges';
import { select, topologyTable, withCtoN, type NeighbourRow } from './eigrp';

/** The what-if slider: the cost of C's link to N. */
export const C_COST_RANGE = { min: 20, max: 40, start: 30 } as const;

const rowsAt = (cost: number) => topologyTable(withCtoN(cost));
const rowOf = (rows: readonly NeighbourRow[], id: string) => rows.find((row) => row.id === id)!;
const isBackup = (cost: number) => {
  const selection = select(rowsAt(cost));
  return (
    selection.successor.id !== 'C' && selection.feasibleSuccessors.some((row) => row.id === 'C')
  );
};

/** The highest C cost at which C is a feasible successor but not the successor (REQ-450): 29. */
export const HIGHEST_BACKUP_COST = (() => {
  for (let cost = C_COST_RANGE.max; cost >= C_COST_RANGE.min; cost -= 1) {
    if (isBackup(cost)) return cost;
  }
  return C_COST_RANGE.min;
})();

const metric = (value: number) => (Number.isFinite(value) ? String(value) : '∞');

export function eigrpChallenges(cToN: number): Challenge[] {
  const rows = rowsAt(cToN);
  const selection = select(rows);
  const fd = selection.feasibleDistance;
  const c = rowOf(rows, 'C');
  const fsIds = selection.feasibleSuccessors.map((row) => row.id);
  const next = cToN + 1 <= C_COST_RANGE.max ? rowsAt(cToN + 1) : null;
  const nextSelection = next ? select(next) : null;

  // 1. C is a backup (not the successor), at the highest cost that still qualifies.
  const highestBackup = isBackup(cToN) && (cToN === C_COST_RANGE.max || !isBackup(cToN + 1));

  // 2. C is the successor, and every other neighbour is still a feasible successor.
  const others = rows.filter((row) => row.id !== selection.successor.id);
  const everyoneBacksUp =
    selection.successor.id === 'C' && others.every((row) => fsIds.includes(row.id));

  // 3. C advertises N to R1 as unreachable (poison reverse).
  const poisoned = !Number.isFinite(c.rd);

  // The via-R1 distance C would use instead of its own link (for the poison why).
  const a = rowOf(rows, 'A');
  const cLink = c.link;
  const viaR1 = cLink + a.fd;

  const backupFd = select(rowsAt(HIGHEST_BACKUP_COST)).feasibleDistance;
  const backupTotal = rowOf(rowsAt(HIGHEST_BACKUP_COST), 'C').fd;

  return [
    {
      id: 'highest-backup',
      goal: {
        en: `Make C a feasible successor (a ready backup, not the route R1 uses) with the highest cost on C’s own link to N that still works.`,
        ja: `C をフィージブルサクセサ（R1 が使う経路ではなく、すぐ使える予備）にしてください。C から N へのリンクのコストは、条件を満たす範囲でできるだけ大きくします。`,
      },
      hint: {
        en: 'Which of C’s numbers does the feasibility condition compare, and with what?',
        ja: 'フィージブル条件が比べるのは C のどの数で、何と比べるのでしょう。',
      },
      reached: highestBackup,
      why: {
        en: `C now reports ${metric(c.rd)}, below R1’s feasible distance ${fd} (through ${selection.successor.id}), so C qualifies even though its total is ${metric(c.fd)}.${nextSelection && next ? ` At ${cToN + 1}, C would report ${metric(rowOf(next, 'C').rd)}, which is not below ${nextSelection.feasibleDistance}.` : ''}`,
        ja: `C の報告は ${metric(c.rd)} で、R1 のフィージブルディスタンス ${fd}（${selection.successor.id} 経由）より小さいので、C の合計が ${metric(c.fd)} でも予備になれます。${nextSelection && next ? `${cToN + 1} にすると C の報告は ${metric(rowOf(next, 'C').rd)} になり、${nextSelection.feasibleDistance} より小さくありません。` : ''}`,
      },
      // Tolerance 0: costs are whole numbers and the condition is strict, so
      // one off is either "equal to the FD" (fails) or not the highest.
      estimate: {
        unit: { en: 'cost', ja: 'コスト' },
        value: HIGHEST_BACKUP_COST,
        tolerance: 0,
        question: {
          en: `First, estimate: what is the highest cost of C’s link to N at which C is a feasible successor? (The slider runs from ${C_COST_RANGE.min} to ${C_COST_RANGE.max}.)`,
          ja: `まず予想：C がフィージブルサクセサになる、C から N へのリンクのコストの最大値はいくつ？（スライダーは ${C_COST_RANGE.min}〜${C_COST_RANGE.max}）`,
        },
        gap: {
          en: `The condition compares C’s reported distance, its own cost to N, with the FD ${backupFd}; R1’s link to C (${cLink}) is not part of it. C qualifies while its own cost is below ${backupFd}: ${HIGHEST_BACKUP_COST}, even though R1’s total through C is then ${backupTotal}. Comparing the total (${cLink} + cost) with ${backupFd} gives a value ${cLink} too low.`,
          ja: `条件が比べるのは C の報告距離、つまり C 自身から N までのコストと、FD ${backupFd} です。R1 から C へのリンク（${cLink}）は入りません。C 自身のコストが ${backupFd} より小さければ予備になれるので、${HIGHEST_BACKUP_COST} です。このとき R1 から C 経由の合計は ${backupTotal} です。合計（${cLink} + コスト）を ${backupFd} と比べると、${cLink} だけ小さい値になってしまいます。`,
        },
      },
    },
    {
      id: 'everyone-backs-up',
      goal: {
        en: 'Make C the successor, while every other neighbour (A, B and D) is still a feasible successor.',
        ja: 'C をサクセサにしてください。そのうえで、ほかのネイバー（A、B、D）がすべてフィージブルサクセサのままにします。',
      },
      hint: {
        en: 'When C becomes the successor, the feasible distance becomes C’s total. Which neighbour’s reported distance is closest to that bar?',
        ja: 'C がサクセサになると、フィージブルディスタンスは C の合計になります。その基準にいちばん近い報告距離を持つのはどのネイバーでしょう。',
      },
      reached: everyoneBacksUp,
      why: {
        en: `C is the successor at ${selection.successor.fd}, so the FD is ${fd}. ${others.map((row) => `${row.id} reports ${metric(row.rd)} < ${fd}`).join(', ')}: all qualify.${nextSelection && next && nextSelection.successor.id !== 'C' ? ` At ${cToN + 1}, C’s total ${rowOf(next, 'C').fd} no longer beats A’s ${rowOf(next, 'A').fd}.` : ''} Lower the cost and the FD drops below B’s ${metric(rowOf(rows, 'B').rd)}.`,
        ja: `C が合計 ${selection.successor.fd} でサクセサになり、FD は ${fd} です。${others.map((row) => `${row.id} の報告は ${metric(row.rd)} < ${fd}`).join('、')}なので、すべて合格です。${nextSelection && next && nextSelection.successor.id !== 'C' ? `${cToN + 1} にすると、C の合計 ${rowOf(next, 'C').fd} は A の ${rowOf(next, 'A').fd} に勝てません。` : ''}コストを下げると FD が B の報告 ${metric(rowOf(rows, 'B').rd)} を下回ります。`,
      },
    },
    {
      id: 'poisoned',
      goal: {
        en: 'Make C advertise N to R1 as unreachable (∞).',
        ja: 'C が R1 へ、N を到達不能（∞）として広告するようにしてください。',
      },
      hint: {
        en: 'When would C’s own best way to N run through R1? What does a router tell the neighbour it uses?',
        ja: 'C 自身にとって N への最良の道が R1 を通るのは、どんなときでしょう。ルータは、自分が使っているネイバーに何と伝えますか。',
      },
      reached: poisoned,
      why: {
        en: `C’s own link costs ${cToN}, but going back through R1 and A costs ${cLink} + ${a.fd} = ${viaR1}, no more. C’s best path now runs through R1, so C advertises N to R1 as ∞ (split horizon with poison reverse), and R1 cannot count on C at all.`,
        ja: `C 自身のリンクは ${cToN} ですが、R1 と A を通って戻ると ${cLink} + ${a.fd} = ${viaR1} で、それ以下です。C の最良経路が R1 を通るようになったので、C は R1 へ N を ∞ として広告します（ポイズンリバース付きのスプリットホライズン）。R1 は C をまったく当てにできません。`,
      },
    },
  ];
}
