/**
 * The IS-IS lesson's challenges (REQ-449): goals reached with the lesson's
 * level controls for R1 and R5. Every `reached` and every name and metric in
 * `why` comes from the model in isis.ts.
 *
 * ISO/IEC 10589 (IS-IS; RFC 1195 for IP): a Level 1 adjacency needs both
 * routers in Level 1 and a shared area address; a Level 2 adjacency forms
 * between Level 2 routers whatever their areas. A Level 1-only router reaches
 * other areas by a default route to the nearest L1/L2 router setting the
 * attached (ATT) bit in its Level 1 LSP; a router with Level 2 uses its own
 * Level 2 routes and ignores ATT.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  BASE_NETWORK,
  DEFAULT_PREFIX,
  adjacency,
  nearestAttached,
  routes,
  trace,
  withLevels,
  type Level,
} from './isis';

export interface IsisLevels {
  readonly r1: Level;
  readonly r5: Level;
}

export const START_LEVELS: IsisLevels = { r1: 'L1', r5: 'L1' };

const LEVEL_NAME: Record<Level, string> = { L1: 'L1', L2: 'L2', L1L2: 'L1/L2' };

export function isisChallenges(levels: IsisLevels): Challenge[] {
  const network = withLevels(BASE_NETWORK, { R1: levels.r1, R5: levels.r5 });
  const live = trace(network, 'R1', 'R5');
  const adj = adjacency(network, 'R1', 'R5');
  const r1Routes = routes(network, 'R1');
  const hasDefault = r1Routes.some((route) => route.prefix === DEFAULT_PREFIX);
  const r5Route = r1Routes.find((route) => route.prefix === '10.0.5.0/24');
  const base = trace(BASE_NETWORK, 'R1', 'R5');
  const baseExit = nearestAttached(BASE_NETWORK, 'R1');
  const hops = live.hops.join(' → ');

  const direct = live.reached && live.hops.length === 2;
  const noDefault = levels.r5 === START_LEVELS.r5 && live.reached && !hasDefault;

  return [
    {
      id: 'direct-link',
      goal: {
        en: `Make R1’s packet to R5’s LAN take the direct R1–R5 link (metric ${base.metric} today, by ${base.hops.join(' → ')}).`,
        ja: `R1 から R5 の LAN へのパケットが、直結の R1–R5 リンクを通るようにしてください（いまは ${base.hops.join(' → ')} でメトリック ${base.metric}）。`,
      },
      hint: {
        en: 'R1 and R5 are in different areas. Which level can form an adjacency across areas, and what must both ends run for it?',
        ja: 'R1 と R5 はエリアがちがいます。エリアをまたいで隣接を作れるのはどのレベルで、そのためには両端が何を動かしている必要があるでしょう。',
      },
      reached: direct,
      why: {
        en: `R1 is ${LEVEL_NAME[levels.r1]} and R5 is ${LEVEL_NAME[levels.r5]}: both run Level 2, so the R1–R5 link forms a Level 2 adjacency even across areas (adjacency: ${adj}). R1’s Level 2 SPF reaches R5 directly: ${hops}, metric ${live.metric}.`,
        ja: `R1 は ${LEVEL_NAME[levels.r1]}、R5 は ${LEVEL_NAME[levels.r5]} で、両方がレベル 2 を動かしているので、エリアがちがっても R1–R5 のリンクにレベル 2 の隣接ができます（隣接：${adj}）。R1 のレベル 2 の SPF は R5 へ直接届きます。${hops}、メトリック ${live.metric} です。`,
      },
    },
    {
      id: 'no-default',
      goal: {
        en: 'Leaving R5 at L1, make R1 reach R5’s LAN with no default route in its table.',
        ja: 'R5 は L1 のまま、R1 がルーティングテーブルにデフォルトルートを持たずに R5 の LAN へ届くようにしてください。',
      },
      hint: {
        en: 'Which routers install the default route toward an ATT router, and which ignore ATT?',
        ja: 'ATT ルータへのデフォルトルートを入れるのはどのルータで、ATT を見ないのはどのルータでしょう。',
      },
      reached: noDefault,
      why: {
        en: `R1 is now ${LEVEL_NAME[levels.r1]}, so it is no longer a Level 1-only router: it ignores ATT and installs no default (before, it defaulted to ${baseExit?.to ?? '—'}). It learns 10.0.5.0/24 over Level 2${r5Route ? ` (metric ${r5Route.metric}, next hop ${r5Route.nextHop})` : ''}, carried up by R4 from its area. The packet goes ${hops}, metric ${live.metric}; R5 stays L1, so the direct link still carries no adjacency.`,
        ja: `R1 は ${LEVEL_NAME[levels.r1]} になったので、もうレベル 1 だけのルータではありません。ATT を見ず、デフォルトルートも入れません（以前は ${baseExit?.to ?? '—'} へのデフォルトでした）。10.0.5.0/24 はレベル 2 で学びます${r5Route ? `（メトリック ${r5Route.metric}、ネクストホップ ${r5Route.nextHop}）` : ''}。R4 が自分のエリアの経路をレベル 2 へ運んでいるからです。パケットは ${hops}、メトリック ${live.metric} です。R5 は L1 のままなので、直結のリンクには隣接がありません。`,
      },
    },
  ];
}
