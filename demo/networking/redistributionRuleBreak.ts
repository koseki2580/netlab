/**
 * "What if a rule broke?" for the redistribution lesson (REQ-451): a border
 * router redistributes only the route it installed in its routing table, not
 * every route each protocol has heard. This is how router implementations
 * redistribute (they read from their own routing table, the RIB), not a MUST
 * of any RFC; the lesson's model already worked this way. With the rule off
 * and no fix,
 * R2 also puts the RIP route it still hears into OSPF, and each border router
 * then installs OSPF's route towards the other one: every router but RA loops.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  ROUTERS,
  forwardingPath,
  simulate,
  type Candidate,
  type Path,
  type RouterId,
} from './redistribution';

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

export interface InstalledOnlyResult {
  readonly pathFromR2: Path;
  /** Routers (other than RA) whose packets for 10.5.0.0/16 loop. */
  readonly looping: readonly RouterId[];
  /** Routers (other than RA) whose packets reach RA. */
  readonly reaching: readonly RouterId[];
  /** Border routers that put 10.5.0.0/16 into OSPF. */
  readonly intoOspf: readonly RouterId[];
}

/** No fix applied (the lesson's starting design). */
export function installedOnlyResult(installedOnly: boolean): InstalledOnlyResult {
  const outcome = simulate('none', { installedOnly });
  const rib = new Map<RouterId, Candidate | null>(
    ROUTERS.map((router) => [router, outcome.tables[router].installed]),
  );
  const others = ROUTERS.filter((router) => router !== 'RA');
  return {
    pathFromR2: outcome.pathFromR2,
    looping: others.filter((router) => forwardingPath(rib, router).loop),
    reaching: others.filter((router) => forwardingPath(rib, router).reached),
    intoOspf: outcome.ospfOrigins.map((origin) => origin.router),
  };
}

export function redistributionRuleBreak(): RuleBreakSpec {
  const on = installedOnlyResult(true);
  const off = installedOnlyResult(false);
  const answer =
    off.looping.length > 0 ? 'loop' : off.pathFromR2.hops < on.pathFromR2.hops ? 'short' : 'same';
  const offR2 = off.pathFromR2.routers.join(' → ');
  const onR2 = on.pathFromR2.routers.join(' → ');
  return {
    id: 'redistribution-installed-only',
    rule: {
      en: 'A border router redistributes from its own routing table: only the route it installed, not every route each protocol has heard. This is how routers are built, not a rule written in an RFC.',
      ja: '境界ルータは自分のルーティングテーブルから再配布します。渡すのは経路表に入れた経路だけで、各プロトコルが聞いた経路をすべて渡すわけではありません。RFC に書かれた規則ではなく、ルータの実装の仕組みです。',
    },
    question: {
      en: 'With no fix applied, R2 installs the OSPF route but still hears 10.5.0.0/16 from RA over RIP. If R1 and R2 redistributed every route they hear, what would happen to traffic for 10.5.0.0/16?',
      ja: '修正なしの状態で、R2 は OSPF の経路を入れていますが、RA からの RIP の 10.5.0.0/16 もまだ聞こえています。R1 と R2 が聞こえる経路をすべて再配布したら、10.5.0.0/16 行きの通信はどうなるでしょう？',
    },
    options: [
      {
        id: 'short',
        label: {
          en: 'It gets better: R2 also advertises the RIP route into OSPF, so R2 sends traffic straight to RA.',
          ja: '良くなる。R2 も RIP の経路を OSPF へ広告するので、R2 は RA へ直接送る。',
        },
      },
      {
        id: 'same',
        label: {
          en: 'Nothing changes: R2 still takes the long way through OSPF.',
          ja: '何も変わらない。R2 はやはり OSPF を通る遠回りをする。',
        },
      },
      {
        id: 'loop',
        label: {
          en: 'Each border router points into OSPF towards the other one, and packets loop without reaching RA.',
          ja: '境界ルータがそれぞれ OSPF の中の相手側を指し、パケットは RA に届かずにループする。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, only ${on.intoOspf.join(' and ')} puts the route into OSPF. R2’s packets take the long way, ${onR2} (${on.pathFromR2.hops} hops), but they arrive: ${on.reaching.length} of ${on.reaching.length + on.looping.length} routers reach RA.`,
      ja: `規則があると、OSPF へ経路を入れるのは ${on.intoOspf.join(' と ')} だけです。R2 のパケットは ${onR2}（${on.pathFromR2.hops} ホップ）と遠回りしますが、届きます。${on.reaching.length + on.looping.length} 台のうち ${on.reaching.length} 台が RA に届きます。`,
    },
    withoutRule: {
      en: `Without it, ${off.intoOspf.join(' and ')} both put the route into OSPF. OSPF’s distance (110) beats RIP’s (120), so each border router installs the OSPF route towards the other one, and R1 drops its own RIP route too. R2’s packets go ${offR2}: ${off.looping.length} routers (${off.looping.join(', ')}) loop and ${off.reaching.length} reaches RA.`,
      ja: `規則がないと、${off.intoOspf.join(' と ')} の両方が OSPF へ経路を入れます。OSPF のディスタンス（110）は RIP（120）より小さいので、どちらの境界ルータも相手側へ向かう OSPF の経路を入れ、R1 も自分の RIP の経路を手放します。R2 のパケットは ${offR2} と進みます。${off.looping.length} 台（${off.looping.join('、')}）がループし、RA に届くのは ${off.reaching.length} 台です。`,
    },
    protects: {
      en: `Redistributing only what is installed means a border router that already prefers the other protocol’s route does not advertise its own copy back. Here that is the difference between a ${on.pathFromR2.hops}-hop detour and ${off.looping.length} routers looping. It is not enough on its own, though: the detour stays, which is why the lesson’s tag or distance fix is still needed.`,
      ja: `入れた経路だけを再配布するので、すでにもう一方のプロトコルの経路を選んでいる境界ルータは、自分の分を送り返しません。この構成では、${on.pathFromR2.hops} ホップの遠回りで済むか、${off.looping.length} 台がループするかの違いになります。ただしこれだけでは足りません。遠回りは残るので、レッスンのタグやディスタンスの修正がやはり必要です。`,
    },
  };
}
