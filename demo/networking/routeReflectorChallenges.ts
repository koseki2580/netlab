import type { Challenge } from '../components/LessonChallenges';
import {
  SCENARIOS,
  fullMeshSessions,
  oneRrScenario,
  propagate,
  type ScenarioId,
} from './routeReflector';

/** REQ-449 — the route-reflector lesson's challenges, checked by its model. */

export interface RouteReflectorChallengeState {
  /** Routers in the AS (the session-count slider). */
  readonly n: number;
  /** The design shown in the propagation table. */
  readonly scenario: ScenarioId;
  /** Which of A and C are B's clients in the one-reflector design. */
  readonly clients: readonly ('A' | 'C')[];
}

const MESH_LIMIT = 100;
/** The session-count slider's range, as on the lesson page. */
const ROUTERS_RANGE = { min: 3, max: 60 } as const;

/** Whether n routers are the fewest whose full mesh needs more than MESH_LIMIT sessions. */
const isFewestOverLimit = (n: number) =>
  fullMeshSessions(n) > MESH_LIMIT && fullMeshSessions(n - 1) <= MESH_LIMIT;
/** Challenge 1's answer, the router-count slider searched with the session count. */
const FEWEST_OVER_LIMIT = (() => {
  for (let n = ROUTERS_RANGE.min; n <= ROUTERS_RANGE.max; n += 1)
    if (isFewestOverLimit(n)) return n;
  throw new Error('the slider cannot reach the mesh challenge');
})();
/** Where counting n × (n − 1), forgetting that a session joins two routers, would stop. */
const UNHALVED = (() => {
  let n = ROUTERS_RANGE.min;
  while (n * (n - 1) <= MESH_LIMIT) n += 1;
  return n;
})();

export function routeReflectorChallenges(state: RouteReflectorChallengeState): Challenge[] {
  const { n, scenario, clients } = state;
  const full = fullMeshSessions(n);
  const fullBefore = fullMeshSessions(n - 1);

  const topology = scenario === 'one-rr' ? oneRrScenario(clients) : SCENARIOS[scenario];
  const result = propagate(topology);
  const origin = topology.origin;
  const back = result.deliveries.filter(
    (delivery) => delivery.to === origin && delivery.verdict === 'originator-id',
  );
  const firstBack = back[0];

  return [
    {
      id: 'mesh-over-100',
      goal: {
        en: `Find the fewest routers whose full iBGP mesh needs more than ${MESH_LIMIT} sessions.`,
        ja: `フルメッシュの iBGP セッションが ${MESH_LIMIT} を超える、いちばん少ないルータ台数を見つけてください。`,
      },
      hint: {
        en: 'A new router needs a session to every router already there. How many does each added router add?',
        ja: '1 台足すと、すでにいる全ルータとのセッションが要ります。1 台足すごとに何本増えるでしょう。',
      },
      reached: isFewestOverLimit(n),
      why: {
        en: `${n} routers need ${n} × ${n - 1} / 2 = ${full} sessions; ${n - 1} routers need ${fullBefore}. The ${n}th router alone adds ${n - 1}, because it must peer with every router already in the AS.`,
        ja: `${n} 台なら ${n} × ${n - 1} ÷ 2 = ${full} セッション、${n - 1} 台なら ${fullBefore} です。${n} 台目はすでにいる全ルータと張るので、それだけで ${n - 1} 本増えます。`,
      },
      estimate: {
        unit: { en: 'routers', ja: '台' },
        value: FEWEST_OVER_LIMIT,
        // A whole number that n(n − 1)/2 gives exactly; there is no measurement error to allow.
        tolerance: 0,
        question: {
          en: `First, estimate: what is the fewest routers whose full iBGP mesh needs more than ${MESH_LIMIT} sessions?`,
          ja: `まず予想：フルメッシュの iBGP セッションが ${MESH_LIMIT} を超える、いちばん少ないルータ台数は何台？`,
        },
        // Too low: one router short of the limit, or n × (n − 1) without halving.
        gapLow: {
          en: `${FEWEST_OVER_LIMIT - 1} routers have ${fullMeshSessions(FEWEST_OVER_LIMIT - 1)} sessions, still not over ${MESH_LIMIT}. Each router peers with the n − 1 others, but one session joins two routers, so the count is n(n − 1)/2; counting n × (n − 1) without halving goes over ${MESH_LIMIT} already at ${UNHALVED} routers (${UNHALVED * (UNHALVED - 1)}), too early. ${FEWEST_OVER_LIMIT} routers make ${fullMeshSessions(FEWEST_OVER_LIMIT)}.`,
          ja: `${FEWEST_OVER_LIMIT - 1} 台は ${fullMeshSessions(FEWEST_OVER_LIMIT - 1)} 本で、まだ ${MESH_LIMIT} を超えません。各ルータはほかの n − 1 台と張りますが、1 本のセッションは 2 台をつなぐので、本数は n(n − 1) を 2 で割った数です。2 で割らずに n × (n − 1) で数えると ${UNHALVED} 台（${UNHALVED * (UNHALVED - 1)}）で超えてしまい、早すぎます。${FEWEST_OVER_LIMIT} 台で ${fullMeshSessions(FEWEST_OVER_LIMIT)} 本です。`,
        },
        // Too high: past the first router count that crosses the limit.
        gapHigh: {
          en: `${FEWEST_OVER_LIMIT + 1} routers have ${fullMeshSessions(FEWEST_OVER_LIMIT + 1)} sessions, but ${FEWEST_OVER_LIMIT} already have ${fullMeshSessions(FEWEST_OVER_LIMIT)}: the ${FEWEST_OVER_LIMIT}th router alone adds ${FEWEST_OVER_LIMIT - 1} sessions to the ${fullMeshSessions(FEWEST_OVER_LIMIT - 1)} of ${FEWEST_OVER_LIMIT - 1} routers, which is what crosses ${MESH_LIMIT}.`,
          ja: `${FEWEST_OVER_LIMIT + 1} 台なら ${fullMeshSessions(FEWEST_OVER_LIMIT + 1)} 本ですが、${FEWEST_OVER_LIMIT} 台ですでに ${fullMeshSessions(FEWEST_OVER_LIMIT)} 本です。${FEWEST_OVER_LIMIT - 1} 台の ${fullMeshSessions(FEWEST_OVER_LIMIT - 1)} 本に、${FEWEST_OVER_LIMIT} 台目だけで ${FEWEST_OVER_LIMIT - 1} 本加わり、${MESH_LIMIT} を超えます。`,
        },
        gap: {
          en: `Each router peers with the n − 1 others, but one session joins two routers, so the count is n(n − 1)/2: ${FEWEST_OVER_LIMIT - 1} routers have ${fullMeshSessions(FEWEST_OVER_LIMIT - 1)} sessions and ${FEWEST_OVER_LIMIT} have ${fullMeshSessions(FEWEST_OVER_LIMIT)}. Counting n × (n − 1) without halving stops at ${UNHALVED} routers, too early.`,
          ja: `各ルータはほかの n − 1 台と張りますが、1 本のセッションは 2 台をつなぐので、本数は n(n − 1) を 2 で割った数です。${FEWEST_OVER_LIMIT - 1} 台なら ${fullMeshSessions(FEWEST_OVER_LIMIT - 1)} 本、${FEWEST_OVER_LIMIT} 台なら ${fullMeshSessions(FEWEST_OVER_LIMIT)} 本です。2 で割らずに n × (n − 1) で数えると ${UNHALVED} 台で止まってしまい、早すぎます。`,
        },
      },
    },
    {
      id: 'non-client-stops',
      goal: {
        en: 'Keep B a route reflector, and change only which routers are its clients so that C never hears A’s route.',
        ja: 'B はルートリフレクタのまま、どのルータをクライアントにするかだけを変えて、C に A の経路が届かないようにしてください。',
      },
      hint: {
        en: 'A reflector passes a client’s route to every peer, and a non-client’s route to the clients only. Which combination leaves B nobody to pass it to?',
        ja: 'リフレクタは、クライアントからの経路はすべての相手へ、非クライアントからの経路はクライアントだけへ渡します。B が誰にも渡せなくなるのはどの組み合わせですか？',
      },
      reached: scenario === 'one-rr' && !result.installed.has('C'),
      why: {
        en: 'Neither A nor C is a client. The route reaches B from non-client A, so B passes it to its clients only, and C is not one: B keeps it, just like a plain iBGP router. Make A a client and the route goes to every peer; make C a client and a non-client’s route goes to it. Either one is enough.',
        ja: 'A も C もクライアントではありません。経路は非クライアントの A から B に届くので、B はクライアントにしか渡しませんが、C もクライアントではありません。だから B は普通の iBGP ルータと同じく経路を止めます。A をクライアントにすればすべての相手へ渡り、C をクライアントにすれば非クライアントからの経路も C へ渡ります。どちらか一方で足ります。',
      },
    },
    {
      id: 'route-comes-back',
      goal: {
        en: `Pick a design in which a copy of ${origin}’s own route comes back to ${origin}.`,
        ja: `${origin} 自身の経路のコピーが ${origin} に戻ってくる構成を選んでください。`,
      },
      hint: {
        en: 'A copy can only come back if one reflector accepts another reflector’s reflection. What makes a reflector refuse one?',
        ja: 'コピーが戻るのは、あるリフレクタが別のリフレクタのリフレクトを受け入れたときだけです。リフレクタは何を見て受け取りを断るでしょう。',
      },
      reached: firstBack !== undefined,
      why: {
        en: firstBack
          ? `${back.length} copies come back to ${origin}, from ${back.map((d) => d.copy.from).join(' and ')}, with CLUSTER_LIST ${firstBack.copy.clusterList.join(' ')}: the reflectors have different cluster IDs, so each accepted the other’s reflection. ${origin} drops them because ORIGINATOR_ID ${firstBack.copy.originatorId} is its own router ID.`
          : '',
        ja: firstBack
          ? `${origin} には ${back.map((d) => d.copy.from).join(' と ')} から ${back.length} 個のコピーが、CLUSTER_LIST ${firstBack.copy.clusterList.join(' ')} 付きで戻ってきます。リフレクタのクラスタ ID が別々なので、互いのリフレクトを受け入れたからです。${origin} は ORIGINATOR_ID ${firstBack.copy.originatorId} が自分のルータ ID なので、それを捨てます。`
          : '',
      },
    },
  ];
}
