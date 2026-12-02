/**
 * Challenges for the PIM lesson (REQ-449): goals reached with the lesson's own
 * controls (where the RP sits, and the RPF check's router and incoming
 * neighbour), each checked by the PIM model.
 */
import type { Challenge } from '../components/LessonChallenges';
import { SOURCE_ROUTER, rpfCheck, viaSharedTree, viaSourceTree, type RouterId } from './pim';

/** The lesson's controls after the reveal. */
export interface PimChallengeState {
  readonly rp: RouterId;
  readonly rpfRouter: RouterId;
  readonly rpfFrom: RouterId;
}

/** How many receivers must already get their shortest-path delay on the shared tree. */
export const ALREADY_SHORTEST = 2;

const REACHING = {
  rp: { rp: 'R4', rpfRouter: 'R5', rpfFrom: 'R3' },
  rpf: { rp: 'R3', rpfRouter: 'R5', rpfFrom: 'R4' },
} as const satisfies Record<string, PimChallengeState>;

/** The receivers whose shared-tree delay already equals their source-tree delay. */
function alreadyShortest(rp: RouterId) {
  const before = viaSharedTree(rp);
  const after = viaSourceTree(rp);
  return before.deliveries.filter((d, i) => d.delayMs === after.deliveries[i]!.delayMs);
}

function rpOnTheWay(state: PimChallengeState): boolean {
  return alreadyShortest(state.rp).length >= ALREADY_SHORTEST;
}

function rpfChecks(state: PimChallengeState) {
  return {
    source: rpfCheck(state.rpfRouter, state.rpfFrom, { tree: 'source' }),
    shared: rpfCheck(state.rpfRouter, state.rpfFrom, { tree: 'shared', rp: state.rp }),
  };
}

/** The source-tree check accepts the packet and the shared-tree check rejects it (not on the RP itself). */
function rpfDiffers(state: PimChallengeState): boolean {
  if (state.rpfRouter === state.rp) return false;
  const { source, shared } = rpfChecks(state);
  return source.accepted && !shared.accepted;
}

export function pimChallenges(state: PimChallengeState): Challenge[] {
  const rpState = rpOnTheWay(state) ? state : REACHING.rp;
  const shortest = alreadyShortest(rpState.rp);
  const listed = shortest.map((d) => `${d.receiver} (${d.path.join(' → ')}, ${d.delayMs} ms)`);

  const rpfState = rpfDiffers(state) ? state : REACHING.rpf;
  const { source, shared } = rpfChecks(rpfState);

  return [
    {
      id: 'rp-on-the-way',
      goal: {
        en: `Place the RP so that at least ${ALREADY_SHORTEST} receivers already get their shortest-path delay on the shared tree, before any switch.`,
        ja: `切り替える前の共有ツリーのままで、少なくとも ${ALREADY_SHORTEST} 台の受信者が最短経路と同じ遅延になるように RP を置いてください。`,
      },
      hint: {
        en: 'On the shared tree every packet goes through the RP. When is going through the RP no detour at all?',
        ja: '共有ツリーでは、どのパケットも RP を通ります。RP を通ることが少しも回り道にならないのはどんなときでしょうか？',
      },
      reached: rpOnTheWay(state),
      // RFC 7761 §3: the (*,G) tree is rooted at the RP; traffic reaches the RP and is sent down it.
      why: {
        en: `With the RP on ${rpState.rp}, the RP lies on the source’s shortest path to ${shortest.map((d) => d.receiver).join(' and ')}: ${listed.join('; ')}. Their path through the RP is their shortest path, so switching to the source tree gains them nothing. A well-placed RP sits on the way from the sources to most receivers.`,
        ja: `RP を ${rpState.rp} に置くと、RP は送信元から ${shortest.map((d) => d.receiver).join(' と ')} への最短経路の上にあります（${listed.join('、')}）。RP を通る道がそのまま最短経路なので、送信元ツリーに切り替えても速くなりません。よい RP の場所は、送信元から多くの受信者への道の途中です。`,
      },
    },
    {
      id: 'rpf-differs',
      goal: {
        en: 'Find a router (not the RP) and a neighbour such that a packet from that neighbour passes the source-tree RPF check but fails the shared-tree one.',
        ja: 'ある近隣から届いたパケットが、送信元ツリーの RPF チェックには通るのに、共有ツリーの RPF チェックでは落とされる、そんなルータ（RP 以外）と近隣を見つけてください。',
      },
      hint: {
        en: 'Each check asks “is this the way back to …?”. Back to what, for each tree?',
        ja: 'どちらのチェックも「これは〜へ戻る道か？」を確かめます。それぞれのツリーでは、何へ戻る道でしょうか？',
      },
      reached: rpfDiffers(state),
      // RFC 7761 §4.2 (RPF towards the source for (S,G), towards the RP for (*,G)).
      why: {
        en: `${rpfState.rpfRouter} reaches the source ${SOURCE_ROUTER} through ${source.rpfNeighbour}, but the RP ${rpfState.rp} through ${shared.rpfNeighbour}. A packet from ${rpfState.rpfFrom} passes the (S,G) check and fails the (*,G) one. That is why the switch to the source tree needs a new (S,G) Join: until it exists, the router accepts the group only from ${shared.rpfNeighbour}.`,
        ja: `${rpfState.rpfRouter} から送信元 ${SOURCE_ROUTER} へは ${source.rpfNeighbour} 経由ですが、RP ${rpfState.rp} へは ${shared.rpfNeighbour} 経由です。${rpfState.rpfFrom} から届いたパケットは (S,G) のチェックには通り、(*,G) のチェックでは落とされます。だから送信元ツリーへの切り替えには新しい (S,G) の Join が要ります。それができるまで、ルータはこのグループを ${shared.rpfNeighbour} からしか受け取りません。`,
      },
    },
  ];
}
