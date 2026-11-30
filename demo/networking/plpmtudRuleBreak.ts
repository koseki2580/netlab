/**
 * "What if a rule broke?" for the PLPMTUD lesson (REQ-451): a probe size is
 * given up only after MAX_PROBES (3) probes of it go unacknowledged
 * (RFC 8899 §5.1.2). A lost probe may have been dropped by a full queue, not
 * for its size; with the rule off, one such loss rules out a size that fits,
 * and the search settles smaller than it should.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { ASKED_PATH_MTU, BASE_PLPMTU, MAX_PROBES, search, type Search } from './plpmtud';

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

/** The lesson's asked path, with one congestion loss on the first probe that fits. */
export function congestedSearch(maxProbes: number): Search {
  return search(ASKED_PATH_MTU, { maxProbes, congestionLoss: true });
}

export function plpmtudRuleBreak(): RuleBreakSpec {
  const clean = search(ASKED_PATH_MTU);
  const on = congestedSearch(MAX_PROBES);
  const off = congestedSearch(1);
  const hit = on.probes.find((probe) => probe.sent === 2)!;
  const claims: Record<string, number> = {
    same: clean.plpmtu,
    smaller: off.plpmtu,
    base: BASE_PLPMTU,
  };
  // "smaller" is the option for any size below the clean result other than the floor.
  const answer =
    off.plpmtu === clean.plpmtu
      ? 'same'
      : off.plpmtu === BASE_PLPMTU
        ? 'base'
        : off.plpmtu < clean.plpmtu
          ? 'smaller'
          : 'none';
  return {
    id: 'plpmtud-max-probes',
    rule: {
      en: `A probe size is given up only after ${MAX_PROBES} probes of it go unacknowledged (MAX_PROBES, RFC 8899 §5.1.2).`,
      ja: `あるサイズをあきらめるのは、そのサイズのプローブが ${MAX_PROBES} 回続けて確認されなかったときだけです（MAX_PROBES、RFC 8899 §5.1.2）。`,
    },
    question: {
      en: `The same ${ASKED_PATH_MTU}-byte path, but a full queue drops one probe of ${hit.size} bytes, a size that fits. If the sender gave up on a size after a single lost probe, where would the search settle?`,
      ja: `同じ ${ASKED_PATH_MTU} バイトの経路ですが、混んだキューが ${hit.size} バイトのプローブを 1 つ捨てます。このサイズは本当は通ります。送信側が 1 回失われただけでそのサイズをあきらめたら、探索はどこに落ち着くでしょう？`,
    },
    options: [
      {
        id: 'same',
        label: {
          en: `At ${claims.same} bytes, as without the loss: one lost packet changes nothing.`,
          ja: `ロスがないときと同じ ${claims.same} バイト。1 つ失われても何も変わらない。`,
        },
      },
      {
        id: 'smaller',
        label: {
          en: `At ${claims.smaller} bytes: the search never goes above the lost size again.`,
          ja: `${claims.smaller} バイト。失われたサイズより上を二度と探さない。`,
        },
      },
      {
        id: 'base',
        label: {
          en: `Back at BASE_PLPMTU, ${claims.base} bytes.`,
          ja: `BASE_PLPMTU の ${claims.base} バイトまで戻る。`,
        },
      },
    ],
    answer,
    withRule: {
      en: `With MAX_PROBES = ${MAX_PROBES}, the lost ${hit.size}-byte probe is sent again and acknowledged (${hit.sent} packets at that size). The search goes on above it and settles at ${on.plpmtu} bytes, as with no loss, for ${on.datagrams} probe packets.`,
      ja: `MAX_PROBES = ${MAX_PROBES} なら、失われた ${hit.size} バイトのプローブはもう一度送られて確認されます（そのサイズで ${hit.sent} 個）。探索はその上へ進み、ロスがないときと同じ ${on.plpmtu} バイトに落ち着きます。プローブは ${on.datagrams} 個です。`,
    },
    withoutRule: {
      en: `Giving up after one loss, the sender takes ${hit.size} bytes as too big, searches only below it and settles at ${off.plpmtu} bytes: ${on.plpmtu - off.plpmtu} bytes smaller than it could be, in every packet, until the next search.`,
      ja: `1 回のロスであきらめると、送信側は ${hit.size} バイトを大きすぎると判断し、それより下だけを探して ${off.plpmtu} バイトに落ち着きます。本来より ${on.plpmtu - off.plpmtu} バイト小さいサイズが、次の探索まですべてのパケットで使われます。`,
    },
    protects: {
      en: `Without ICMP the only sign that a size is too big is a probe that is never acknowledged, and congestion produces the same sign. Trying ${MAX_PROBES} times costs ${on.datagrams - clean.datagrams} extra packet here but keeps one dropped packet from shrinking the path to ${off.plpmtu} bytes.`,
      ja: `ICMP がないと、サイズが大きすぎることを示すのは「確認応答が返らない」ことだけで、混雑でも同じことが起きます。${MAX_PROBES} 回試すと、ここでは ${on.datagrams - clean.datagrams} 個よけいにパケットを使いますが、1 つ捨てられただけで経路が ${off.plpmtu} バイトに縮むことを防げます。`,
    },
  };
}
