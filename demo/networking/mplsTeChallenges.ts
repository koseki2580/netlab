/**
 * The MPLS-TE lesson's challenges (REQ-449, REQ-450): goals reached with the
 * lesson's own control, LSP 3's requested bandwidth. Every `reached` and
 * every number in `why` comes from CSPF in mplsTe.ts.
 *
 * Standards: the head end computes a path that satisfies the LSP's bandwidth
 * constraint on every link (CSPF over the TE database, RFC 3630 §2.5 for the
 * unreserved bandwidth sub-TLV) and RSVP-TE signals it as one LSP on one path
 * (RFC 3209 §2.2, §4.3); an LSP is not split across paths, so a request no
 * single path can hold is refused.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  EGRESS,
  INGRESS,
  LINKS,
  allPaths,
  cspfPlacement,
  lspRequests,
  unreservedGbps,
  type Path,
} from './mplsTe';

/** The LSP 3 slider, Gbit/s. */
export const LSP3_RANGE = { min: 1, max: 8, step: 1 } as const;
/** LSP 3's request as the lesson starts. */
export const START_LSP3_GBPS = 4;

const routeOf = (path: Path | null) => (path ? path.routers.join('→') : null);
const placedLsp3 = (gbps: number) => cspfPlacement(lspRequests(gbps)).placements[2]!.path;

/** The largest LSP 3 on the slider that CSPF still places: 6 Gbit/s. */
export const LARGEST_PLACED_GBPS = (() => {
  let largest = 0;
  for (let gbps = LSP3_RANGE.min; gbps <= LSP3_RANGE.max; gbps += LSP3_RANGE.step) {
    if (placedLsp3(gbps)) largest = gbps;
  }
  return largest;
})();

/** What LSP 1 and LSP 2 leave unreserved: each path's narrowest link, widest first. */
const leftOver = (() => {
  const before = cspfPlacement(lspRequests().slice(0, 2)).reservedGbps;
  return allPaths(INGRESS, EGRESS)
    .map((path) => ({
      route: routeOf(path)!,
      gbps: Math.min(
        ...path.linkIds.map((id) => unreservedGbps(LINKS.find((l) => l.id === id)!, before)),
      ),
    }))
    .sort((a, b) => b.gbps - a.gbps);
})();

export function mplsTeChallenges(lsp3Gbps: number): Challenge[] {
  const te = cspfPlacement(lspRequests(lsp3Gbps));
  const [lsp1, lsp2, lsp3] = te.placements;
  const before = cspfPlacement(lspRequests().slice(0, 2)).reservedGbps;
  const left = (id: string) => unreservedGbps(LINKS.find((l) => l.id === id)!, before);
  const bigger = lsp3Gbps + LSP3_RANGE.step;
  const biggerPath = bigger <= LSP3_RANGE.max ? placedLsp3(bigger) : null;

  // 1. LSP 3 rides the same path as LSP 2.
  const shares = lsp3!.path !== null && routeOf(lsp3!.path) === routeOf(lsp2!.path);

  // 2. The largest LSP 3 that CSPF still places.
  const largest = lsp3!.path !== null && bigger <= LSP3_RANGE.max && biggerPath === null;

  const lsp1Links = lsp1!.path!.linkIds;
  const lsp2Links = lsp2!.path!.linkIds;
  const perPath = leftOver.map((p) => `${p.route}: ${p.gbps}`).join(', ');

  return [
    {
      id: 'share-lsp2',
      goal: {
        en: 'Change LSP 3’s request so CSPF puts it on the same path as LSP 2.',
        ja: 'LSP 3 の要求帯域を変えて、CSPF が LSP 2 と同じ経路に置くようにしてください。',
      },
      hint: {
        en: 'CSPF tries the shortest path first. How much do LSP 1 and LSP 2 leave unreserved on each path?',
        ja: 'CSPF はまず最短経路を試します。LSP 1 と LSP 2 が置かれたあと、各経路に未予約帯域はどれだけ残っていますか。',
      },
      reached: shares,
      why: {
        en: `LSP 1 left ${left(lsp1Links[0]!)} Gbit/s on ${routeOf(lsp1!.path)}, less than ${lsp3Gbps}, so CSPF pruned it. LSP 2 left ${left(lsp2Links[0]!)} Gbit/s on ${routeOf(lsp2!.path)}, enough for ${lsp3Gbps}, and it is the shortest of what is left (metric ${lsp3!.path?.metric}).`,
        ja: `LSP 1 のあと ${routeOf(lsp1!.path)} に残るのは ${left(lsp1Links[0]!)} Gbit/s で、${lsp3Gbps} に足りないので CSPF はこれを取り除きます。LSP 2 のあと ${routeOf(lsp2!.path)} には ${left(lsp2Links[0]!)} Gbit/s 残っていて ${lsp3Gbps} に足り、残った中で最短（メトリック ${lsp3!.path?.metric}）です。`,
      },
    },
    {
      id: 'largest-placed',
      goal: {
        en: 'Find the largest LSP 3 that CSPF still places somewhere.',
        ja: 'CSPF がまだどこかに置ける、最も大きい LSP 3 を見つけてください。',
      },
      hint: {
        en: 'An LSP needs its whole bandwidth on every link of one path. Which path has the most left on its narrowest link?',
        ja: 'LSP は、1 本の経路のすべてのリンクで要求帯域をまるごと必要とします。いちばん細いリンクに最も多く残っている経路はどれでしょう。',
      },
      reached: largest,
      why: {
        en: `${lsp3Gbps} Gbit/s fits on ${routeOf(lsp3!.path)}, a path whose narrowest link still has ${lsp3Gbps} Gbit/s unreserved. At ${bigger} Gbit/s every path has a link with less, so CSPF refuses LSP 3; it never splits one LSP over two paths.`,
        ja: `${lsp3Gbps} Gbit/s は ${routeOf(lsp3!.path)} に置けます。この経路は、いちばん細いリンクにも ${lsp3Gbps} Gbit/s の未予約帯域が残っています。${bigger} Gbit/s では、どの経路にもそれより少ないリンクがあるので、CSPF は LSP 3 を拒否します。1 本の LSP を 2 本の経路に分けることはしません。`,
      },
      // Tolerance 0: the slider moves in whole Gbit/s and the answer is
      // exact from the per-path leftovers; one step more is already refused.
      estimate: {
        unit: { en: 'Gbit/s', ja: 'Gbit/s' },
        value: LARGEST_PLACED_GBPS,
        tolerance: 0,
        question: {
          en: `First, estimate: after LSP 1 and LSP 2, what is the largest LSP 3, in Gbit/s, that CSPF still places? (The slider runs from ${LSP3_RANGE.min} to ${LSP3_RANGE.max} Gbit/s.)`,
          ja: `まず予想：LSP 1 と LSP 2 のあとで、CSPF がまだ置ける LSP 3 は最大何 Gbit/s？（スライダーは ${LSP3_RANGE.min}〜${LSP3_RANGE.max} Gbit/s）`,
        },
        gap: {
          en: `An LSP is one path, and its request must fit on that path’s narrowest link. What LSP 1 and LSP 2 leave, per path (narrowest link): ${perPath} Gbit/s. The largest is ${LARGEST_PLACED_GBPS}: adding up the spare bandwidth of several paths does not help, because CSPF places one LSP on one path.`,
          ja: `LSP は 1 本の経路で、要求帯域はその経路のいちばん細いリンクに収まる必要があります。LSP 1 と LSP 2 のあとに残る帯域は、経路ごと（いちばん細いリンク）に ${perPath} Gbit/s です。最大は ${LARGEST_PLACED_GBPS} です。CSPF は 1 本の LSP を 1 本の経路に置くので、いくつもの経路の空きを足し合わせても使えません。`,
        },
      },
    },
  ];
}
