/**
 * "What if a rule broke?" for the route-reflector lesson (REQ-451): the two
 * loop checks of RFC 4456 §8 — a router drops a route carrying its own router
 * ID as ORIGINATOR_ID, and a reflector drops a route whose CLUSTER_LIST holds
 * its own CLUSTER_ID. With both off, in the design with two reflectors that
 * share one cluster ID, the reflectors accept each other's reflections and
 * send A its own route back.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { SCENARIOS, propagate, type Propagation, type ScenarioId } from './routeReflector';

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

/** The design the rule break is asked about. */
export const RULE_BREAK_SCENARIO: ScenarioId = 'two-rr-same';

export interface LoopCheckResult {
  /** UPDATEs sent in all. */
  readonly updates: number;
  /** Copies of its own route that A, the router that brought it in, accepts back. */
  readonly backAtOrigin: number;
  /** Copies dropped by the two checks. */
  readonly dropped: number;
  /** Whether C ends up with the route. */
  readonly reachesC: boolean;
}

export function loopCheckResult(loopChecks: boolean): LoopCheckResult {
  const topology = SCENARIOS[RULE_BREAK_SCENARIO];
  const result: Propagation = propagate(topology, { loopChecks });
  return {
    updates: result.deliveries.length,
    backAtOrigin: result.deliveries.filter(
      (d) => d.to === topology.origin && d.verdict === 'accepted',
    ).length,
    dropped: result.deliveries.filter((d) => d.verdict !== 'accepted').length,
    reachesC: result.installed.has('C'),
  };
}

export function routeReflectorRuleBreak(): RuleBreakSpec {
  const on = loopCheckResult(true);
  const off = loopCheckResult(false);
  const answer = !off.reachesC ? 'c-loses' : off.backAtOrigin > 0 ? 'back-to-a' : 'nothing';
  return {
    id: 'route-reflector-loop-checks',
    rule: {
      en: 'A router drops a route carrying its own router ID as ORIGINATOR_ID, and a reflector drops a route whose CLUSTER_LIST already holds its own cluster ID (RFC 4456 §8).',
      ja: 'ルータは ORIGINATOR_ID が自分のルータ ID の経路を捨て、リフレクタは CLUSTER_LIST に自分のクラスタ ID がすでにある経路を捨てます（RFC 4456 §8）。',
    },
    question: {
      en: 'Take the design with two reflectors, RR1 and RR2, sharing one cluster ID, with A and C clients of both. If nobody made these two checks, what would go wrong?',
      ja: 'RR1 と RR2 の 2 台のリフレクタが同じクラスタ ID を持ち、A と C がその両方のクライアントである構成を考えます。この 2 つの確認を誰もしなかったら、何がおかしくなるでしょう？',
    },
    options: [
      {
        id: 'c-loses',
        label: {
          en: 'C never receives the route: the checks are what let it through.',
          ja: 'C に経路が届かなくなる。経路を通しているのはこの確認だから。',
        },
      },
      {
        id: 'back-to-a',
        label: {
          en: 'A, which brought the route into the AS, is sent its own route back and accepts it.',
          ja: '経路を AS に持ち込んだ A に、自分の経路が送り返され、A がそれを受け入れる。',
        },
      },
      {
        id: 'nothing',
        label: {
          en: 'Nothing: with only two reflectors there is nothing to loop.',
          ja: '何も起きない。リフレクタが 2 台だけならループする道がない。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the checks, ${on.updates} UPDATEs are sent and ${on.dropped} are dropped: each reflector refuses the other's copy because it already carries their shared cluster ID. A is sent its own route ${on.backAtOrigin} times, and C has the route.`,
      ja: `確認があると、UPDATE は ${on.updates} 回送られ、そのうち ${on.dropped} 回が捨てられます。どちらのリフレクタも、共通のクラスタ ID がすでに入った相手のコピーを断るからです。A に自分の経路が戻ることは ${on.backAtOrigin} 回で、C は経路を持っています。`,
    },
    withoutRule: {
      en: `Without them, ${off.updates} UPDATEs are sent and none is dropped. In this model every router passes on each copy it accepts, so RR1 and RR2 reflect each other's copies again, and A accepts ${off.backAtOrigin} copies of its own route back. C still has the route, so nothing looks wrong at C.`,
      ja: `確認がないと、UPDATE は ${off.updates} 回送られ、1 つも捨てられません。このモデルでは各ルータが受け入れたコピーをすべて渡すので、RR1 と RR2 は相手のコピーを再びリフレクトし、A は自分の経路のコピーを ${off.backAtOrigin} 本受け入れます。C は経路を持ったままなので、C から見ると異常はありません。`,
    },
    protects: {
      en: `The checks stop a reflected route from coming back to where it started: here they save ${off.updates - on.updates} UPDATEs and keep ${off.backAtOrigin} copies away from A. Without them each reflector also stores the other's copy as a backup, so when A withdraws the route, RR1 and RR2 can briefly fall back to each other's copies and re-advertise a route that no longer exists until the withdrawals catch up. Every check uses only attributes the route carries, so no router needs to see the whole topology.`,
      ja: `この確認は、リフレクトされた経路が出発点へ戻ってくるのを止めます。この構成では UPDATE を ${off.updates - on.updates} 回減らし、${off.backAtOrigin} 本のコピーを A に届かせません。確認がないと各リフレクタは相手のコピーも予備として持つので、A が経路を取り消したとき、RR1 と RR2 が一時的に互いのコピーへ切り替え、取り消しが行き渡るまで、もう存在しない経路を広告しかねません。どちらの確認も経路が運ぶ属性だけを使うので、どのルータもトポロジ全体を知る必要はありません。`,
    },
  };
}
