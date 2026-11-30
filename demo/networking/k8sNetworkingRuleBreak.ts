/**
 * "What if a rule broke?" for the Kubernetes networking lesson (REQ-451):
 * conntrack rewrites the reply of a DNATed connection back to the address the
 * client asked (a NAT must translate a session's replies too: RFC 2663 §2.3,
 * RFC 3022 §2). With that rule off, the reply to a ClusterIP request comes
 * from the backend Pod's own address, which matches no connection the client
 * opened, so TCP answers it with a reset (RFC 9293 §3.10.7.1) and the
 * connection never opens.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { BACKEND_POD, SERVICE, trace, type Packet, type Trace } from './k8sNetworking';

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

const endpoint = (ip: string, port: number) => `${ip}:${port}`;

/** Whether the reply comes from the address and port the client sent to: only then does it match the client's connection. */
export function replyMatches(result: Trace): boolean {
  const sent: Packet = result.hops[0]!.packet;
  return (
    result.reply !== null && result.reply.src === sent.dst && result.reply.srcPort === sent.dstPort
  );
}

/** The lesson's first question: the client Pod curls the ClusterIP. */
export function viaClusterIp(reverseNat: boolean): Trace {
  return trace('cluster-ip', 'node-a', 'Cluster', reverseNat);
}

export function k8sNetworkingRuleBreak(): RuleBreakSpec {
  const on = viaClusterIp(true);
  const off = viaClusterIp(false);
  const asked = endpoint(SERVICE.clusterIp, SERVICE.port);
  const offFrom = off.reply ? endpoint(off.reply.src, off.reply.srcPort) : '';
  const onFrom = on.reply ? endpoint(on.reply.src, on.reply.srcPort) : '';
  const answer = !off.delivered
    ? 'never-arrives'
    : replyMatches(off)
      ? 'works'
      : off.reply?.src === BACKEND_POD.ip
        ? 'rejected'
        : 'other';
  return {
    id: 'k8s-reverse-nat',
    rule: {
      en: 'conntrack undoes the DNAT on the reply of a connection it translated.',
      ja: 'conntrack は、自分が DNAT した接続の返りのパケットで、その書き換えを元に戻します。',
    },
    question: {
      en: `The client Pod runs curl http://${SERVICE.clusterIp}/ as above, and kube-proxy rewrites the request to the backend Pod. If node-a did not rewrite the reply on its way back, what would happen to the request?`,
      ja: `上と同じく、クライアント Pod が curl http://${SERVICE.clusterIp}/ を実行し、kube-proxy が要求をバックエンド Pod へ書き換えます。帰りのパケットを node-a が書き換えなかったら、この要求はどうなるでしょう？`,
    },
    options: [
      {
        id: 'works',
        label: {
          en: 'It works the same: the client just sees the backend Pod’s real address.',
          ja: '同じように動く。クライアントにはバックエンド Pod の本当のアドレスが見えるだけ。',
        },
      },
      {
        id: 'rejected',
        label: {
          en: 'The client rejects the reply and the connection never opens.',
          ja: 'クライアントが返事を受け付けず、接続が開かない。',
        },
      },
      {
        id: 'never-arrives',
        label: {
          en: 'The request never reaches the backend Pod.',
          ja: '要求がバックエンド Pod に届かない。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, the reply leaves the backend Pod from ${endpoint(BACKEND_POD.ip, BACKEND_POD.port)}, node-a rewrites it, and it reaches the client from ${onFrom}, the address it sent to: the reply belongs to the client’s connection.`,
      ja: `規則があると、返事はバックエンド Pod から ${endpoint(BACKEND_POD.ip, BACKEND_POD.port)} を送信元として出て、node-a が書き換え、クライアントには宛先にしたアドレス ${onFrom} から届きます。返事はクライアントの接続のものだとわかります。`,
    },
    withoutRule: {
      en: `Without it, the request still reaches the backend, but the reply reaches the client from ${offFrom}. The client’s connection is to ${asked}; a reply from ${offFrom} matches no connection it opened, so its TCP answers with a reset and curl’s connection never opens.`,
      ja: `規則がないと、要求はバックエンドに届きますが、返事はクライアントに ${offFrom} から届きます。クライアントの接続の相手は ${asked} なので、${offFrom} からの返事はどの接続にも当てはまらず、TCP はリセットを返します。curl の接続は開きません。`,
    },
    protects: {
      en: `A connection is identified by both ends’ addresses and ports. The client only knows ${asked}; reversing the DNAT keeps the reply coming from ${onFrom}, so the virtual address works end to end even though nothing holds it.`,
      ja: `接続は両端のアドレスとポートで見分けられます。クライアントが知っているのは ${asked} だけです。DNAT を元に戻すことで返事は ${onFrom} から来るので、だれも持っていない仮想アドレスでも最初から最後まで通信できます。`,
    },
  };
}
