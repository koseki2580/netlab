/**
 * The CGN lesson's "what if a rule broke?" (REQ-451): a per-subscriber port
 * limit. RFC 6888 REQ-4: a CGN MUST have a configurable limit on the number of
 * external ports given to each subscriber, so that one subscriber cannot take
 * the ports the others on the same address need. The scene is a household
 * whose infected PC opens a flood of flows; every number comes from
 * `heavySubscriber` in cgnat.ts, with the lesson's limit of one block and with
 * no limit.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { USABLE_PORTS, blocksPerAddress, heavySubscriber } from './cgnat';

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

/** The lesson's block size, ports. */
export const BLOCK = 1024;
/** The limit the lesson starts with: one block per subscriber. */
const LIMIT_BLOCKS = 1;
/** Concurrent flows an infected PC opens while it scans the internet. */
export const FLOOD_FLOWS = 50_000;
/** No per-subscriber limit: the CGN hands out as many blocks as are asked for. */
export const NO_LIMIT = Infinity;

const n = (value: number) => value.toLocaleString('en');

export function cgnatRuleBreak(): RuleBreakSpec {
  const total = blocksPerAddress(BLOCK).blocks;
  const kept = heavySubscriber(BLOCK, LIMIT_BLOCKS, FLOOD_FLOWS);
  const broken = heavySubscriber(BLOCK, NO_LIMIT, FLOOD_FLOWS);
  const pushedOut = kept.subscribersServed - broken.subscribersServed;

  // What the model says happens without the limit, against each prediction.
  const holds = {
    'household-only':
      broken.refusedFlows > 0 && broken.subscribersServed === kept.subscribersServed,
    'all-fine': broken.refusedFlows === 0 && broken.subscribersServed === kept.subscribersServed,
    'others-lose': broken.refusedFlows === 0 && broken.subscribersServed < kept.subscribersServed,
    'everyone-fails': broken.refusedFlows > 0 && broken.subscribersServed < kept.subscribersServed,
  } as const;
  const options = [
    {
      id: 'household-only',
      label: {
        en: 'Only that household is hurt: past its ports, its own flows still fail',
        ja: '困るのはその世帯だけ（ポートが尽きた先の自分の接続が失敗する）',
      },
    },
    {
      id: 'all-fine',
      label: {
        en: `Every flow gets a port and nobody notices: the address has ${n(USABLE_PORTS)} ports`,
        ja: `すべての接続にポートが付き、誰も困らない（アドレスには ${n(USABLE_PORTS)} ポートある）`,
      },
    },
    {
      id: 'others-lose',
      label: {
        en: 'Its flows all get ports, but other subscribers are left without a block on this address',
        ja: 'その世帯の接続はすべて通るが、ほかの加入者がこのアドレスのブロックをもらえなくなる',
      },
    },
    {
      id: 'everyone-fails',
      label: {
        en: 'The address runs dry and flows fail for everyone, that household included',
        ja: 'アドレスのポートが尽き、その世帯も含め全員の接続が失敗する',
      },
    },
  ] as const;
  const answer = options.find((option) => holds[option.id])!.id;

  return {
    id: 'cgnat',
    rule: {
      en: `The CGN limits how many ports one subscriber may hold: here at most ${LIMIT_BLOCKS} block of ${n(BLOCK)} ports.`,
      ja: `CGN は 1 人の加入者が持てるポートの数を制限します。ここでは ${n(BLOCK)} ポートのブロック ${LIMIT_BLOCKS} 個までです。`,
    },
    question: {
      en: `Blocks are ${n(BLOCK)} ports, so the address holds ${total}: one each for ${kept.subscribersServed} subscribers. The CGN hands a block to whoever asks first. A PC in one household is infected and, before most neighbours have asked, opens ${n(FLOOD_FLOWS)} flows at once, scanning the internet. Take the limit away, so the CGN gives it every block it asks for. What happens?`,
      ja: `ブロックは ${n(BLOCK)} ポートなので、アドレスには ${total} 個あり、${kept.subscribersServed} 人に 1 個ずつ配れます。CGN は先に求めた加入者からブロックを渡します。ある世帯の PC がマルウェアに感染し、近所の多くがまだブロックを求めないうちに、インターネットを走査して同時に ${n(FLOOD_FLOWS)} 本の接続を開きます。制限を外し、CGN が求められただけブロックを渡すようにします。どうなるでしょう？`,
    },
    options,
    answer,
    withRule: {
      en: `With the limit, the household gets ${kept.blocks} block (${n(kept.ports)} ports): flows from number ${n(kept.firstRefusedFlow ?? 0)} on are refused (${n(kept.refusedFlows)} flows), and the address still serves ${kept.subscribersServed} subscribers.`,
      ja: `制限があると、この世帯は ${kept.blocks} ブロック（${n(kept.ports)} ポート）を得て、${n(kept.firstRefusedFlow ?? 0)} 本目以降の ${n(kept.refusedFlows)} 本は拒否されます。アドレスは引き続き ${kept.subscribersServed} 人を収容します。`,
    },
    withoutRule: {
      en: `Without it, the household takes ${broken.blocks} of the ${total} blocks (${n(broken.ports)} ports) and every one of its ${n(FLOOD_FLOWS)} flows gets a port, but the address can now serve only ${broken.subscribersServed} subscribers: ${pushedOut} others who ask for a block later find none left on it.`,
      ja: `制限がないと、この世帯は ${total} 個のうち ${broken.blocks} ブロック（${n(broken.ports)} ポート）を取り、${n(FLOOD_FLOWS)} 本すべてにポートが付きます。しかしアドレスが収容できるのは ${broken.subscribersServed} 人だけになり、あとからブロックを求めるほかの ${pushedOut} 人には、このアドレスのブロックが残っていません。`,
    },
    protects: {
      en: `Subscribers sharing an address share one pool of ${n(USABLE_PORTS)} ports, so without a limit one misbehaving household spends the others’ ports. The limit keeps the damage inside the household that caused it: it loses ${n(kept.refusedFlows)} scanning flows, and the ${pushedOut} neighbours who would have been pushed off keep their blocks.`,
      ja: `アドレスを共有する加入者は ${n(USABLE_PORTS)} ポートという 1 つの資源を分け合っているので、制限がないと 1 つの世帯の異常がほかの人のポートを使い尽くします。制限は被害を原因の世帯の中にとどめます。その世帯は走査の ${n(kept.refusedFlows)} 本を失いますが、押し出されるはずだった ${pushedOut} 人はブロックを失いません。`,
    },
  };
}
