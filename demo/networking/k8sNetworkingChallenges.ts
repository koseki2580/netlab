/**
 * The Kubernetes networking lesson's challenges (REQ-449): goals reached with
 * the explore card's controls (request, entry node, externalTrafficPolicy).
 * Every `reached` and every address in `why` comes from the model in
 * k8sNetworking.ts.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  BACKEND_POD,
  healthCheck,
  trace,
  type NodeId,
  type Policy,
  type Target,
} from './k8sNetworking';

export interface ExploreState {
  readonly target: Target;
  readonly entry: NodeId;
  readonly policy: Policy;
  /**
   * The source address the learner predicted, and locked, for this NodePort
   * path before its trace was shown (REQ-736); null before that.
   */
  readonly sourceGuess: string | null;
}

const endpoint = (address: string, port: number) => `${address}:${port}`;

export function k8sNetworkingChallenges(state: ExploreState): Challenge[] {
  const result = trace(state.target, state.entry, state.policy);
  const nodePort = state.target === 'node-port';
  const health = nodePort ? healthCheck(state.entry, state.policy) : null;
  const backendReply = result.hops.find((hop) => hop.change === 'reply')?.packet;
  const undone = result.hops.find((hop) => hop.change === 'reverse');
  const sender = result.hops[0]?.packet.src;

  // 1. Cluster, delivered, no extra hop, and the learner names the source the backend sees.
  const clusterNoHop =
    nodePort &&
    state.policy === 'Cluster' &&
    result.delivered &&
    result.extraHops === 0 &&
    state.sourceGuess === result.backendSees;

  // 2. A health check that takes a node out of the load balancer.
  const healthDown = health === 503;

  // 3. A node other than the backend's undoes the reply, and the backend still sees the sender.
  const undoneElsewhere =
    undone !== undefined && undone.at !== BACKEND_POD.node && result.backendSees === sender;

  return [
    {
      id: 'cluster-no-hop',
      goal: {
        en: 'Keep externalTrafficPolicy: Cluster and get a NodePort request to the backend with no extra node-to-node hop. Before you send it, predict the source address the backend sees on that path: each path takes one prediction, and only a right one counts.',
        ja: 'externalTrafficPolicy: Cluster のまま、NodePort への要求を余分なノード間ホップなしでバックエンドへ届けてください。送る前に、その経路でバックエンドに見える送信元のアドレスを予想します。予想は経路ごとに 1 回で、正しく予想したときだけ達成です。',
      },
      hint: {
        en: 'The extra hop is the trip from the node the request entered to the node that runs the backend.',
        ja: '余分なホップは、要求が入ったノードからバックエンドが動くノードまでの移動です。',
      },
      reached: clusterNoHop,
      why: {
        en: `Entering ${state.entry}, where the backend runs, the request needs ${result.extraHops} extra hops, yet the backend still sees ${result.backendSees}: under Cluster the entry node always rewrites the source to itself, because it cannot know in advance that the reply will not need to come back through it.`,
        ja: `バックエンドが動く ${state.entry} から入れば余分なホップは ${result.extraHops} ですが、それでもバックエンドに見える送信元は ${result.backendSees} です。Cluster では、入口のノードは返信が自分を通る必要があるかどうかに関係なく、いつも送信元を自分のアドレスに書き換えるからです。`,
      },
    },
    {
      id: 'health-503',
      goal: {
        en: 'Make the load balancer’s health check take a node out of service (a 503 answer).',
        ja: 'ロードバランサのヘルスチェックで、あるノードが外されるようにしてください（503 の応答）。',
      },
      hint: {
        en: 'Under which policy does a node refuse to send NodePort traffic to another node, and which node has nothing of its own to send to?',
        ja: 'どちらのポリシーで、ノードは NodePort の通信をほかのノードへ送らなくなりますか。自分の上に送り先がないのはどのノードでしょう。',
      },
      reached: healthDown,
      why: {
        en: `Under ${state.policy}, ${state.entry} runs no backend (the only one is on ${BACKEND_POD.node}), so a request entering it is ${result.delivered ? 'delivered' : 'dropped'} and its health-check port answers ${health}. The load balancer then sends only to ${BACKEND_POD.node}, which answers ${healthCheck(BACKEND_POD.node, state.policy)}.`,
        ja: `${state.policy} では ${state.entry} にバックエンドがない（唯一のバックエンドは ${BACKEND_POD.node}）ので、そこへ入った要求は${result.delivered ? '届き' : '破棄され'}、ヘルスチェック用のポートは ${health} を返します。ロードバランサは ${healthCheck(BACKEND_POD.node, state.policy)} を返す ${BACKEND_POD.node} にだけ送ります。`,
      },
    },
    {
      id: 'undone-elsewhere',
      goal: {
        en: 'The backend must log the real sender’s address, and the rewrite on the reply must be undone on a node other than the one the backend runs on. Find the request (and, for a NodePort, the node and policy) that does both.',
        ja: 'バックエンドが本当の送信元のアドレスを記録でき、しかも返信の書き換えを戻すのがバックエンドの動くノード以外のノードになるようにしてください。両方を満たす要求（NodePort ならノードとポリシーも）を見つけてください。',
      },
      hint: {
        en: 'conntrack undoes a rewrite on the node that made it. Which rewrite hides the sender, and on which path is the rewrite made on the sender’s side?',
        ja: 'conntrack は、書き換えをしたノードでそれを戻します。送信元を隠してしまうのはどの書き換えで、書き換えを送信側でするのはどの経路でしょう。',
      },
      reached: undoneElsewhere,
      why: {
        en: `The backend sees ${result.backendSees}, the sender itself: the only rewrite is the DNAT to ${backendReply ? endpoint(backendReply.src, backendReply.srcPort) : ''}, made by the kube-proxy rules on ${undone?.at ?? ''}, the sender’s own node. So conntrack on ${undone?.at ?? ''} undoes it, putting back ${result.reply ? endpoint(result.reply.src, result.reply.srcPort) : ''} as the reply’s source. A NodePort under Local keeps the sender too, but the rewrite is made and undone on ${BACKEND_POD.node}; under Cluster on another node, that node also SNATs and the sender is lost.`,
        ja: `バックエンドに見えるのは送信元そのものの ${result.backendSees} です。書き換えは ${backendReply ? endpoint(backendReply.src, backendReply.srcPort) : ''} への DNAT だけで、送信側のノード ${undone?.at ?? ''} の kube-proxy のルールが行います。そのため ${undone?.at ?? ''} の conntrack がそれを戻し、返信の送信元を ${result.reply ? endpoint(result.reply.src, result.reply.srcPort) : ''} にします。Local の NodePort でも送信元は残りますが、書き換えをして戻すのは ${BACKEND_POD.node} です。Cluster でほかのノードから入ると、そのノードが SNAT もするので送信元は失われます。`,
      },
    },
  ];
}
