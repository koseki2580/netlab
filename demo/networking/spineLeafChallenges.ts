/** REQ-449/450 — the spine-leaf lesson's challenges, checked by its model (TC-3100, TC-3101). */
import type { Challenge } from '../components/LessonChallenges';
import {
  HOST_GBPS,
  HOST_PORTS,
  UPLINK_GBPS,
  capacityLeftPct,
  leafToLeafPaths,
  oversubscription,
  uplinkGbps,
  type Fabric,
} from './spineLeaf';

/** The page's spine slider. */
export const SPINE_RANGE = { min: 2, max: 6 } as const;

/** Challenge 1: one spine down, every leaf at 3 : 1 or better. */
const RATIO_ONE_DOWN = 3;
/** Challenge 2: the fabric of six spines, every leaf at 4 : 1 or better. */
const BIG_SPINES = 6;
const RATIO_MANY_DOWN = 4;

const within = (fabric: Fabric, limit: number) => {
  const ratio = oversubscription(fabric);
  return ratio !== null && ratio <= limit;
};

const ratioText = (fabric: Fabric) => {
  const ratio = oversubscription(fabric);
  return ratio === null ? '—' : `${Math.round(ratio * 10) / 10} : 1`;
};

const DOWN_GBPS = HOST_PORTS * HOST_GBPS;

/** The fewest spines that keep a leaf at RATIO_ONE_DOWN with one of them down (the model, searched). */
export function fewestSpinesOneDown(leaves: number): number {
  for (let spines = SPINE_RANGE.min; spines <= SPINE_RANGE.max; spines++) {
    if (within({ leaves, spines, failed: 1 }, RATIO_ONE_DOWN)) return spines;
  }
  return SPINE_RANGE.max + 1;
}

/** The most of BIG_SPINES spines that can fail with a leaf still at RATIO_MANY_DOWN (the model, searched). */
export function mostFailuresOfSix(leaves: number): number {
  let most = -1;
  for (let failed = 0; failed <= BIG_SPINES; failed++) {
    if (within({ leaves, spines: BIG_SPINES, failed }, RATIO_MANY_DOWN)) most = failed;
  }
  return most;
}

export function spineLeafChallenges(fabric: Fabric): Challenge[] {
  const fewest = fewestSpinesOneDown(fabric.leaves);
  const fewestFabric: Fabric = { leaves: fabric.leaves, spines: fewest, failed: 1 };
  const tooFew: Fabric = { leaves: fabric.leaves, spines: fewest - 1, failed: 1 };
  const most = mostFailuresOfSix(fabric.leaves);
  const mostFabric: Fabric = { leaves: fabric.leaves, spines: BIG_SPINES, failed: most };
  const oneMore: Fabric = { ...mostFabric, failed: most + 1 };
  const neededUp = (limit: number) => DOWN_GBPS / limit;

  return [
    {
      id: 'one-down-3-to-1',
      goal: {
        en: `With one spine down, get every leaf to ${RATIO_ONE_DOWN} : 1 oversubscription or better — with the fewest spines that can do it.`,
        ja: `スパインを 1 台故障させたまま、どのリーフのオーバーサブスクリプションも ${RATIO_ONE_DOWN} : 1 以下にしてください。スパインはできるだけ少なくします。`,
      },
      hint: {
        en: 'Which number sets a leaf’s uplink: the leaves, or the spines that still work?',
        ja: 'リーフの上りの容量を決めるのは、リーフの数ですか、それとも動いているスパインの数ですか？',
      },
      reached: fabric.failed === 1 && fabric.spines === fewest && within(fabric, RATIO_ONE_DOWN),
      why: {
        en: `A leaf takes in up to ${HOST_PORTS} × ${HOST_GBPS} = ${DOWN_GBPS} Gbit/s from its servers, and sends up ${UPLINK_GBPS} Gbit/s per working spine. With ${fewest} spines and one down, ${leafToLeafPaths(fewestFabric)} work: ${uplinkGbps(fewestFabric)} Gbit/s up, ${ratioText(fewestFabric)}. With ${fewest - 1}, only ${leafToLeafPaths(tooFew)} work: ${ratioText(tooFew)}. The number of leaves (now ${fabric.leaves}) does not enter it: every leaf has its own link to every spine.`,
        ja: `リーフはサーバから最大 ${HOST_PORTS} × ${HOST_GBPS} = ${DOWN_GBPS} Gbit/s を受け取り、動いているスパイン 1 台につき ${UPLINK_GBPS} Gbit/s を上へ送ります。スパイン ${fewest} 台で 1 台故障なら ${leafToLeafPaths(fewestFabric)} 台が動き、上りは ${uplinkGbps(fewestFabric)} Gbit/s、${ratioText(fewestFabric)} です。${fewest - 1} 台なら動くのは ${leafToLeafPaths(tooFew)} 台で ${ratioText(tooFew)} です。リーフの数（いまは ${fabric.leaves} 台）は関係しません。どのリーフもすべてのスパインと自分専用のリンクでつながっているからです。`,
      },
      // A count of spines: an estimate from the rule (uplink ≥ downlink / 3, plus
      // the spine that is down) is exact, so any gap is a missed term.
      estimate: {
        unit: { en: 'spines', ja: '台' },
        value: fewest,
        tolerance: 0,
        question: {
          en: `First, estimate: with one spine down, how many spines in all keep a leaf at ${RATIO_ONE_DOWN} : 1? (The slider runs from ${SPINE_RANGE.min} to ${SPINE_RANGE.max}.)`,
          ja: `まず予想：スパインが 1 台故障しても ${RATIO_ONE_DOWN} : 1 に収まるのは、スパインが全部で何台のとき？（スライダーは ${SPINE_RANGE.min}〜${SPINE_RANGE.max} 台）`,
        },
        gapLow: {
          en: `Too few: ${DOWN_GBPS} / ${RATIO_ONE_DOWN} = ${neededUp(RATIO_ONE_DOWN)} Gbit/s must go up, which is ${neededUp(RATIO_ONE_DOWN) / UPLINK_GBPS} working spines — and one more is down, so the fabric needs ${fewest}.`,
          ja: `少なすぎます。${DOWN_GBPS} / ${RATIO_ONE_DOWN} = ${neededUp(RATIO_ONE_DOWN)} Gbit/s を上へ送る必要があり、動くスパインが ${neededUp(RATIO_ONE_DOWN) / UPLINK_GBPS} 台要ります。さらに 1 台が故障しているので、全部で ${fewest} 台です。`,
        },
        gapHigh: {
          en: `More than needed: ${fewest} spines with one down already give ${uplinkGbps(fewestFabric)} Gbit/s up, ${ratioText(fewestFabric)}. Each spine more adds ${UPLINK_GBPS} Gbit/s to every leaf, but the goal asks for the fewest.`,
          ja: `必要より多い値です。スパイン ${fewest} 台で 1 台故障でも上りは ${uplinkGbps(fewestFabric)} Gbit/s、${ratioText(fewestFabric)} です。スパインを 1 台足すごとにどのリーフも ${UPLINK_GBPS} Gbit/s 増えますが、目標は最も少ない台数です。`,
        },
        gap: {
          en: `${DOWN_GBPS} / ${RATIO_ONE_DOWN} = ${neededUp(RATIO_ONE_DOWN)} Gbit/s must go up: ${neededUp(RATIO_ONE_DOWN) / UPLINK_GBPS} working spines of ${UPLINK_GBPS} Gbit/s, plus the one that is down — ${fewest}.`,
          ja: `${DOWN_GBPS} / ${RATIO_ONE_DOWN} = ${neededUp(RATIO_ONE_DOWN)} Gbit/s を上へ送るには、${UPLINK_GBPS} Gbit/s のスパインが ${neededUp(RATIO_ONE_DOWN) / UPLINK_GBPS} 台動いている必要があり、故障中の 1 台を足して ${fewest} 台です。`,
        },
      },
    },
    {
      id: 'six-spines-most-down',
      goal: {
        en: `With ${BIG_SPINES} spines, fail as many as you can while every leaf stays at ${RATIO_MANY_DOWN} : 1 or better.`,
        ja: `スパインを ${BIG_SPINES} 台にして、どのリーフも ${RATIO_MANY_DOWN} : 1 以下に保ったまま、できるだけ多くのスパインを故障させてください。`,
      },
      hint: {
        en: `How much uplink does ${RATIO_MANY_DOWN} : 1 ask of a leaf, and how much does each spine give?`,
        ja: `${RATIO_MANY_DOWN} : 1 にはリーフの上りがどれだけ要り、スパイン 1 台はどれだけ受け持ちますか？`,
      },
      reached:
        fabric.spines === BIG_SPINES && fabric.failed === most && within(fabric, RATIO_MANY_DOWN),
      why: {
        en: `${BIG_SPINES} spines with ${most} down leave ${leafToLeafPaths(mostFabric)} paths: ${uplinkGbps(mostFabric)} Gbit/s up (${capacityLeftPct(mostFabric)} % of the capacity), ${ratioText(mostFabric)}. One more down leaves ${uplinkGbps(oneMore)} Gbit/s, ${ratioText(oneMore)}. Every leaf still reaches every other through three switches the whole time: a failed spine costs capacity, never reachability, until the last one goes.`,
        ja: `スパイン ${BIG_SPINES} 台のうち ${most} 台が故障しても経路は ${leafToLeafPaths(mostFabric)} 本残り、上りは ${uplinkGbps(mostFabric)} Gbit/s（容量の ${capacityLeftPct(mostFabric)} %）、${ratioText(mostFabric)} です。もう 1 台故障すると ${uplinkGbps(oneMore)} Gbit/s、${ratioText(oneMore)} になります。その間もどのリーフからもほかのリーフへスイッチ 3 台で届きます。スパインの故障で失われるのは容量で、最後の 1 台が止まるまで到達性は失われません。`,
      },
      // A count of spines: the rule (uplink ≥ downlink / 4) gives it exactly.
      estimate: {
        unit: { en: 'spines down', ja: '台故障' },
        value: most,
        tolerance: 0,
        question: {
          en: `First, estimate: of ${BIG_SPINES} spines, how many can fail with every leaf still at ${RATIO_MANY_DOWN} : 1?`,
          ja: `まず予想：スパイン ${BIG_SPINES} 台のうち、どのリーフも ${RATIO_MANY_DOWN} : 1 に収まるのは、何台まで故障したとき？`,
        },
        gap: {
          en: `${RATIO_MANY_DOWN} : 1 needs ${DOWN_GBPS} / ${RATIO_MANY_DOWN} = ${neededUp(RATIO_MANY_DOWN)} Gbit/s up, which is ${neededUp(RATIO_MANY_DOWN) / UPLINK_GBPS} working spines of ${UPLINK_GBPS} Gbit/s; the other ${most} of ${BIG_SPINES} may fail.`,
          ja: `${RATIO_MANY_DOWN} : 1 には ${DOWN_GBPS} / ${RATIO_MANY_DOWN} = ${neededUp(RATIO_MANY_DOWN)} Gbit/s の上りが要り、${UPLINK_GBPS} Gbit/s のスパインが ${neededUp(RATIO_MANY_DOWN) / UPLINK_GBPS} 台動いていれば足ります。${BIG_SPINES} 台のうち残りの ${most} 台は故障してもかまいません。`,
        },
      },
    },
  ];
}
