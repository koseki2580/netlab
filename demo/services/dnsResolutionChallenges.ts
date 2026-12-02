/**
 * Challenges for the DNS resolution lesson (REQ-449): goals reached with the
 * lesson's four lookup buttons, each checked against the DNS messages the
 * simulation engine put on the wire on the learner's last lookup (read from
 * its packet capture), not against a model of the buttons.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { DnsMessage } from '../../src/types/packets';
import type { NetworkTopology } from '../../src/types/topology';
import { labelOf, simChallenge } from '../networking/simChallengeKit';
import { dnsSteps, type DnsStep } from './dnsResolutionLesson';

const RESOLVER = 'resolver';

/**
 * The lesson's lookup buttons, called by the page and by the tests alike: each
 * keeps the resolver's cache (only the traces are cleared, so the steps show
 * this lookup alone) and asks the resolver for one name from one PC.
 */
export function dnsResolutionLessonActions(
  engine: Pick<SimulationEngine, 'clearTraces'>,
  simulateDns: (clientNodeId: string, hostname: string) => Promise<string | null>,
) {
  return {
    lookup: async (clientNodeId: string, hostname: string): Promise<void> => {
      engine.clearTraces();
      await simulateDns(clientNodeId, hostname);
    },
  };
}

/** What the engine put on the wire on the last lookup, and the resolver's name. */
export interface DnsResolutionObservation {
  readonly steps: readonly DnsStep[];
  readonly resolver: string;
}

/** The engine's last lookup as the lesson reads it: its DNS messages, from the capture. */
export function dnsResolutionObservation(
  engine: Pick<SimulationEngine, 'getTopology' | 'getState' | 'exportPcapRecords'>,
): DnsResolutionObservation {
  const topology: NetworkTopology = engine.getTopology();
  return {
    steps: dnsSteps(topology, engine.getState().traces, (id) => engine.exportPcapRecords(id)),
    resolver: labelOf(topology, RESOLVER),
  };
}

interface LookupFacts {
  readonly name: string;
  readonly pc: string;
  /** The servers the resolver queried, in order. */
  readonly asked: readonly string[];
  readonly reply: DnsMessage;
}

/** The last lookup, if it finished with the resolver's reply to the PC. */
function lastLookup(o: DnsResolutionObservation): LookupFacts | null {
  const first = o.steps[0];
  const last = o.steps[o.steps.length - 1];
  if (!first || !last || first.to !== o.resolver || first.message.isResponse) return null;
  if (last.from !== o.resolver || last.to !== first.from || !last.message.isResponse) return null;
  return {
    name: first.message.questions[0]?.name ?? '',
    pc: first.from,
    asked: o.steps
      .filter((step) => step.from === o.resolver && !step.message.isResponse)
      .map((step) => step.to),
    reply: last.message,
  };
}

/** The resolver's reply in words: its records, or NXDOMAIN. */
function replyText(reply: DnsMessage): { en: string; ja: string } {
  if (reply.rcode === 3) return { en: 'NXDOMAIN', ja: 'NXDOMAIN' };
  const records = reply.answers.map((record) => `${record.name} ${record.type} ${record.address}`);
  return { en: records.join('; '), ja: records.join('、') };
}

export function dnsResolutionChallenges(o: DnsResolutionObservation): Challenge[] {
  const lookup = lastLookup(o);
  return [
    simChallenge({
      id: 'one-server',
      goal: {
        en: 'Get a name answered that the resolver has not looked up before, with the resolver asking only one server.',
        ja: 'リゾルバがまだ調べたことのない名前の答えを、リゾルバがサーバーに 1 回だけ聞いて得られるようにしてください。',
      },
      hint: {
        en: 'A new name has to start at the root — unless the resolver already knows a server closer to it. What else did it keep from an earlier walk besides the final answer?',
        ja: '新しい名前はルートから探すしかありません。ただし、リゾルバがもっと近いサーバーをもう知っていれば別です。前に探したとき、リゾルバは最後の答えのほかに何を覚えたでしょうか？',
      },
      placeholder: {
        en: 'A resolver keeps the referrals too (the NS records and their glue addresses), and starts the next walk at the closest servers it knows.',
        ja: 'リゾルバは委任の情報（NS レコードとグルーのアドレス）も覚えていて、次に探すときは知っている中でいちばん近いサーバーから始めます。',
      },
      // RFC 1034 §5.3.3 step 2: the resolver starts from the closest
      // delegation it has in its cache, not always from the root.
      facts: lookup && lookup.asked.length === 1 ? lookup : null,
      why: (f) => {
        const reply = replyText(f.reply);
        return {
          en: `The resolver asked only ${f.asked[0]} for ${f.name}: from the earlier walk it had kept the referral to that zone’s server (its NS record and glue address), so it skipped the root and the com server. Its one answer was ${reply.en}, passed on to ${f.pc}. With nothing cached, the same name would have taken three servers.`,
          ja: `リゾルバは ${f.name} を ${f.asked[0]} にだけ聞きました。前に探したときに、そのゾーンのサーバーへの委任（NS レコードとグルーのアドレス）を覚えていたので、ルートと com のサーバーを飛ばしたのです。1 回で得た答えは ${reply.ja} で、それを ${f.pc} に返しました。何も覚えていなければ、同じ名前に 3 台のサーバーが必要でした。`,
        };
      },
    }),
    simChallenge({
      id: 'nx-from-cache',
      goal: {
        en: 'Get NXDOMAIN for nope.example.com without the resolver asking any server.',
        ja: 'リゾルバがどのサーバーにも聞かずに、nope.example.com に NXDOMAIN が返るようにしてください。',
      },
      hint: {
        en: 'Does a resolver remember only names that exist?',
        ja: 'リゾルバが覚えておくのは、存在する名前だけでしょうか？',
      },
      placeholder: {
        en: 'A “no such name” answer is cached too, for as long as the zone’s SOA allows (negative caching).',
        ja: '「その名前はない」という答えも、ゾーンの SOA が許す時間だけキャッシュされます（ネガティブキャッシュ）。',
      },
      // RFC 2308 §5: NXDOMAIN is cached for min(SOA TTL, SOA MINIMUM).
      facts:
        lookup &&
        lookup.asked.length === 0 &&
        lookup.reply.rcode === 3 &&
        lookup.name === 'nope.example.com'
          ? lookup
          : null,
      why: (f) => {
        const soa = f.reply.authority?.find((record) => record.type === 'SOA');
        const left = soa ? soa.ttl : null;
        return {
          en: `The resolver sent no query at all: an earlier lookup had already learned that ${f.name} does not exist, and it kept that NXDOMAIN like any other answer${left !== null ? ` — ${left} s were left of the time the SOA of ${soa?.name} allows` : ''}. ${f.pc} got NXDOMAIN in ${o.steps.length} messages. Until that time runs out, nobody in the example.com zone is asked again about the name.`,
          ja: `リゾルバは問い合わせを 1 通も送っていません。前の問い合わせで ${f.name} が存在しないことを知り、その NXDOMAIN をほかの答えと同じように覚えていたからです${left !== null ? `（${soa?.name} の SOA が許す時間の残りは ${left} 秒）` : ''}。${f.pc} には ${o.steps.length} 通のメッセージで NXDOMAIN が届きました。その時間が切れるまで、この名前について example.com のサーバーに聞き直すことはありません。`,
        };
      },
    }),
  ];
}
