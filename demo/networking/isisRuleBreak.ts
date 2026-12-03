/**
 * "What if a rule broke?" for the IS-IS lesson (REQ-451): the attached (ATT)
 * bit. ISO/IEC 10589 (§7.2.9.2 and §7.2.12 in the 2002 edition; RFC 1195 for
 * IP): an L1/L2 router that reaches other areas over Level 2 sets ATT in its
 * Level 1 LSP, and a Level 1-only router sends traffic for anything outside
 * its area to the nearest router setting it. With ATT never set, the Level 1
 * routers R1 and R5 have no way out of their areas.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  BASE_NETWORK,
  DEFAULT_PREFIX,
  ROUTER_IDS,
  nearestAttached,
  routes,
  trace,
  type Trace,
} from './isis';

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

export interface AttachedResult {
  /** R1 → R5's LAN. */
  readonly r1ToR5: Trace;
  /** How many of the five routers' LANs R1 reaches (its own included). */
  readonly lansReachedFromR1: number;
  /** The router R1's default route points to, or null when it has none. */
  readonly defaultVia: string | null;
  /** Number of routes in R1's table. */
  readonly r1Routes: number;
}

export function attachedResult(attachedBit: boolean): AttachedResult {
  const network = BASE_NETWORK;
  const options = { attachedBit };
  const table = routes(network, 'R1', options);
  return {
    r1ToR5: trace(network, 'R1', 'R5', options),
    lansReachedFromR1: ROUTER_IDS.filter((id) => trace(network, 'R1', id, options).reached).length,
    defaultVia: table.some((route) => route.prefix === DEFAULT_PREFIX)
      ? (nearestAttached(network, 'R1', options)?.to ?? null)
      : null,
    r1Routes: table.length,
  };
}

export function isisRuleBreak(): RuleBreakSpec {
  const on = attachedResult(true);
  const off = attachedResult(false);
  const stopAt = off.r1ToR5.hops[off.r1ToR5.hops.length - 1];
  const answer = !off.r1ToR5.reached
    ? 'stuck'
    : off.r1ToR5.hops.join() === 'R1,R5'
      ? 'direct'
      : 'same';
  const total = ROUTER_IDS.length;
  return {
    id: 'isis-attached-bit',
    rule: {
      en: 'An L1/L2 router whose Level 2 SPF reaches another area sets the attached (ATT) bit in its Level 1 LSP, and a Level 1-only router installs a default route to the nearest router setting it (ISO/IEC 10589; RFC 1195 for IP).',
      ja: 'レベル 2 の SPF でほかのエリアに届く L1/L2 ルータは、レベル 1 の LSP に attached（ATT）ビットを立てます。レベル 1 だけのルータは、それを立てたいちばん近いルータへのデフォルトルートを入れます（ISO/IEC 10589、IP は RFC 1195）。',
    },
    question: {
      en: 'Back to the starting levels: R1 and R5 are Level 1 routers in different areas. If no L1/L2 router ever set ATT, what would happen to R1’s packet for R5’s LAN?',
      ja: '最初のレベルに戻します。R1 と R5 はエリアがちがうレベル 1 のルータです。どの L1/L2 ルータも ATT を立てなかったら、R1 から R5 の LAN へのパケットはどうなるでしょう？',
    },
    options: [
      {
        id: 'same',
        label: {
          en: 'Nothing changes: R2 still carries Level 2 routes down to R1, so R1 knows R5’s LAN.',
          ja: '何も変わらない。R2 がレベル 2 の経路を R1 へ降ろすので、R1 は R5 の LAN を知っている。',
        },
      },
      {
        id: 'direct',
        label: {
          en: 'R1 uses its direct link to R5 instead, the shorter way.',
          ja: 'R1 は代わりに R5 との直結リンクを使い、近道になる。',
        },
      },
      {
        id: 'stuck',
        label: {
          en: 'The packet never leaves R1: it has no route to R5’s LAN.',
          ja: 'パケットは R1 から出られない。R5 の LAN への経路がない。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With ATT, R1 has a default route to ${on.defaultVia} and the packet goes ${on.r1ToR5.hops.join(' → ')} (metric ${on.r1ToR5.metric}). R1 reaches ${on.lansReachedFromR1} of the ${total} LANs.`,
      ja: `ATT があると、R1 は ${on.defaultVia} へのデフォルトルートを持ち、パケットは ${on.r1ToR5.hops.join(' → ')}（メトリック ${on.r1ToR5.metric}）と進みます。R1 は ${total} つの LAN のうち ${on.lansReachedFromR1} つに届きます。`,
    },
    withoutRule: {
      en: `Without it, R1’s table has only its own area (${off.r1Routes} routes, no default), so the packet stops at ${stopAt}. R1 reaches ${off.lansReachedFromR1} of the ${total} LANs, even though R2 and R3 are right there with Level 2 routes to every area. The direct link to R5 still carries no IS-IS, because the two are Level 1 routers in different areas.`,
      ja: `ATT がないと、R1 のテーブルには自分のエリアだけ（経路 ${off.r1Routes} 本、デフォルトなし）なので、パケットは ${stopAt} で止まります。R1 が届くのは ${total} つの LAN のうち ${off.lansReachedFromR1} つだけです。すぐ隣の R2 と R3 はすべてのエリアへのレベル 2 の経路を持っているのにです。R5 との直結リンクには、エリアのちがうレベル 1 同士なので、やはり IS-IS が流れません。`,
    },
    protects: {
      en: `Level 1 routers deliberately know only their own area, which keeps their databases and SPF runs small. ATT is the one bit that tells them where the way out is: here it gives R1 ${on.lansReachedFromR1 - off.lansReachedFromR1} more LANs with a single default route, instead of carrying every other area’s prefixes.`,
      ja: `レベル 1 のルータはあえて自分のエリアしか知らず、それでデータベースと SPF を小さく保っています。ATT は、出口がどこにあるかを伝えるたった 1 ビットです。この構成では、ほかのエリアのプレフィックスを全部持たなくても、デフォルトルート 1 本で R1 が届く LAN が ${on.lansReachedFromR1 - off.lansReachedFromR1} つ増えます。`,
    },
  };
}
