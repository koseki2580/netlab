/**
 * The DNS resolution lesson's reading of the simulator: each DNS message on
 * the wire, in order, as the packet capture holds it, said in words.
 */
import type { DnsMessage, DnsRecord, InFlightPacket } from '../../src/types/packets';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import type { PcapRecord } from '../../src/utils/pcapSerializer';

type T = (en: string, ja: string) => string;

export interface DnsStep {
  /** The trace that carried the message. */
  readonly packetId: string;
  readonly from: string;
  readonly to: string;
  readonly message: DnsMessage;
}

function dnsOf(record: PcapRecord | undefined): DnsMessage | null {
  const ip = record?.frame.payload;
  if (!ip || !('payload' in ip)) return null;
  const transport = (ip as InFlightPacket['frame']['payload']).payload;
  return 'payload' in transport && 'questions' in transport.payload ? transport.payload : null;
}

/** The DNS messages of `traces`, read from each trace's capture. */
export function dnsSteps(
  topology: NetworkTopology,
  traces: readonly PacketTrace[],
  capture: (packetId: string) => readonly PcapRecord[],
): DnsStep[] {
  const label = (id: string) => topology.nodes.find((node) => node.id === id)?.data.label ?? id;
  return traces.flatMap((trace) => {
    const message = dnsOf(capture(trace.packetId)[0]);
    return message
      ? [
          {
            packetId: trace.packetId,
            from: label(trace.srcNodeId),
            to: label(trace.dstNodeId),
            message,
          },
        ]
      : [];
  });
}

const recordText = (record: DnsRecord) =>
  record.type === 'MX'
    ? `${record.name} MX ${record.preference ?? 0} ${record.address}`
    : `${record.name} ${record.type} ${record.address}`;

/** One line for a step. */
export function describeStep(step: DnsStep, t: T): string {
  const { message } = step;
  const head = `${step.from} → ${step.to}: `;
  const question = message.questions[0];
  const asked = question ? `${question.name} ${question.type}` : '';
  if (!message.isResponse) {
    const rd = message.recursionDesired === false ? 0 : 1;
    return head + t(`query ${asked}? (RD ${rd})`, `問い合わせ ${asked}?（RD ${rd}）`);
  }
  if (message.rcode === 3) {
    const soa = message.authority?.[0];
    return (
      head +
      (soa
        ? t(
            `NXDOMAIN: no such name (SOA ${soa.name}, keep for ${soa.ttl} s)`,
            `NXDOMAIN：その名前はない（SOA ${soa.name}、${soa.ttl} 秒覚えておける）`,
          )
        : t('NXDOMAIN: no such name', 'NXDOMAIN：その名前はない'))
    );
  }
  if (message.answers.length > 0) {
    const records = message.answers
      .map((record) => `${recordText(record)} (TTL ${record.ttl})`)
      .join('; ');
    const who =
      message.authoritative === true
        ? t('authoritative answer', '権威ある回答')
        : t('answer', '回答');
    return `${head}${who}${t(': ', '：')}${records}`;
  }
  const ns = message.authority?.filter((record) => record.type === 'NS') ?? [];
  if (ns.length > 0) {
    const glue = (message.additional ?? []).map((record) => `${record.name} = ${record.address}`);
    return (
      head +
      t(
        `referral: ask ${ns[0]?.name} at ${ns.map((record) => record.address).join(', ')} (${glue.join(', ')})`,
        `委任：${ns[0]?.name} は ${ns.map((record) => record.address).join(', ')} に聞く（${glue.join(', ')}）`,
      )
    );
  }
  return head + t('no data of that type', 'その種類のデータはない');
}

/** A term the lesson explains beside the message where it first appears (REQ-599). */
export type DnsTerm = 'rd' | 'glue' | 'aa' | 'ttl' | 'nxdomain';

/** The terms one message shows, in the order they are read in its line. */
function termsOf(message: DnsMessage): DnsTerm[] {
  if (!message.isResponse) return ['rd'];
  if (message.rcode === 3) return ['nxdomain'];
  if (message.answers.length > 0) return message.authoritative === true ? ['aa', 'ttl'] : ['ttl'];
  const referral = message.authority?.some((record) => record.type === 'NS') ?? false;
  return referral && (message.additional ?? []).length > 0 ? ['glue'] : [];
}

/** For each step, the terms that appear in it for the first time in `steps`. */
export function stepTerms(steps: readonly DnsStep[]): DnsTerm[][] {
  const seen = new Set<DnsTerm>();
  return steps.map((step) =>
    termsOf(step.message).filter((term) => {
      if (seen.has(term)) return false;
      seen.add(term);
      return true;
    }),
  );
}

/** What a term means, said where it first appears (REQ-599). */
export function termText(term: DnsTerm, t: T): string {
  switch (term) {
    case 'rd':
      return t(
        'RD: "recursion desired". RD 1 asks "find it for me"; the resolver asks each server with RD 0, "just tell me what you know".',
        'RD：「再帰を希望」の印。RD 1 は「代わりに探して」、リゾルバが各サーバーに聞くときは RD 0「知っていることだけ教えて」です。',
      );
    case 'glue':
      return t(
        'glue: the address of the server it refers you to, sent with the referral, so the resolver can ask it straight away.',
        'グルー：回した先のサーバーのアドレス。委任といっしょに届くので、リゾルバはすぐそこへ聞けます。',
      );
    case 'aa':
      return t(
        'AA: "authoritative answer". This server holds the name\'s zone itself, so its answer is the source, not a copy.',
        'AA：「権威ある回答」の印。このサーバーがその名前のゾーンを自分で持っているので、写しではなく元の答えです。',
      );
    case 'ttl':
      return t(
        'TTL: how many seconds the answer may be kept. The resolver keeps it that long; an answer from its cache shows the seconds left.',
        'TTL：答えを覚えておいてよい秒数。リゾルバはその間覚えておき、キャッシュから答えるときは残りの秒数を示します。',
      );
    case 'nxdomain':
      return t(
        'NXDOMAIN: the name does not exist. SOA: the zone\'s record that says how long this "no" may be kept, too.',
        'NXDOMAIN：その名前は存在しない、という答え。SOA：その「ない」も覚えておいてよい時間を示すゾーンの記録です。',
      );
  }
}

/** What a server did in the current lookup, for the note on its box (REQ-600). */
export interface DnsServerNote {
  /** The server's label, as the steps name it. */
  readonly server: string;
  readonly kind: 'referral' | 'answer' | 'nxdomain';
  /** For a referral, the zone it sends the resolver on to. */
  readonly zone?: string;
}

/** The reply of each server that `steps` show answering the resolver. */
export function serverNotes(steps: readonly DnsStep[], resolver: string): DnsServerNote[] {
  return steps
    .filter((step) => step.message.isResponse && step.to === resolver)
    .map((step): DnsServerNote => {
      const { message } = step;
      if (message.rcode === 3) return { server: step.from, kind: 'nxdomain' };
      const ns = message.authority?.find((record) => record.type === 'NS');
      // An answer, or "that name has no data of that type": either way, it knew.
      if (message.answers.length > 0 || !ns) return { server: step.from, kind: 'answer' };
      return { server: step.from, kind: 'referral', zone: ns.name };
    });
}
