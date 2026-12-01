/**
 * "What if a rule broke?" for the Q-in-Q lesson (REQ-451): at a port-based
 * service interface, the provider edge assigns every frame received from the
 * customer's port to that customer's S-VLAN and carries it into the provider
 * network with an S-tag (TPID 0x88A8) outside the customer's own tag (IEEE
 * 802.1Q-2022 §15.3, port-based service interface; the S-tag of IEEE 802.1ad).
 * Without that push, the core forwards by the customers' own VLAN 10, which
 * both customers use, so they share one broadcast domain: in the model this is
 * `journey(customer, 'shared-vlan')`.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { CUSTOMER_VLAN, S_VLAN, USABLE_VIDS, journey, type CustomerId, type Tag } from './qinq';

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

/** The question asks about B1's broadcast. */
export const RULE_BREAK_CUSTOMER: CustomerId = 'B';

const tags = (list: readonly Tag[]) => list.map((tag) => `${tag.kind}-VLAN ${tag.vid}`).join(' + ');

export function qinqRuleBreak(): RuleBreakSpec {
  const c = RULE_BREAK_CUSTOMER;
  const on = journey(c, 'qinq');
  const off = journey(c, 'shared-vlan');
  const answer =
    off.deliveredTo.length === 0
      ? 'dropped'
      : off.deliveredTo.length > 1
        ? 'both'
        : off.deliveredTo[0] === `${c}2`
          ? 'own'
          : 'other';
  const onCore = on.hops[1]!;
  const offCore = off.hops[1]!;
  const other = off.deliveredTo.find((site) => site !== `${c}2`) ?? 'A2';
  return {
    id: 'qinq-s-tag',
    rule: {
      en: 'The provider edge puts every frame from a customer’s port into that customer’s S-VLAN, pushing an S-tag (TPID 0x88A8) outside the customer’s own tag before the frame enters the core (IEEE 802.1Q §15.3, port-based service).',
      ja: '事業者のエッジは、顧客のポートから来たフレームをすべてその顧客の S-VLAN に入れ、コアへ送る前に顧客のタグの外側へ S タグ（TPID 0x88A8）を付けます（IEEE 802.1Q §15.3、ポート単位のサービス）。',
    },
    question: {
      en: `Now ${c}1 sends a broadcast in its VLAN ${CUSTOMER_VLAN}. If PE1 forwarded ${c}’s frame into the core without pushing an S-tag, which sites would receive it?`,
      ja: `今度は ${c}1 が自社の VLAN ${CUSTOMER_VLAN} にブロードキャストを送ります。PE1 が S タグを付けずに ${c} 社のフレームをコアへ送ったら、受け取るのはどの拠点でしょう？`,
    },
    options: [
      {
        id: 'own',
        label: {
          en: `Only ${c}2: PE2 still knows which customer’s port the frame came from.`,
          ja: `${c}2 だけ。PE2 はフレームがどの顧客のポートから来たかを覚えているから。`,
        },
      },
      {
        id: 'both',
        label: {
          en: `${c}2 and ${other}.`,
          ja: `${c}2 と ${other} の両方。`,
        },
      },
      {
        id: 'dropped',
        label: {
          en: 'Neither: the core switches drop a frame that has no S-tag.',
          ja: 'どちらにも届かない。S タグのないフレームはコアのスイッチが捨てるから。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the S-tag, ${c}1’s broadcast crosses the core as ${tags(onCore.tags)} (${onCore.bytes.toLocaleString('en')} bytes) and reaches ${on.deliveredTo.join(' and ')} only.`,
      ja: `S タグがあると、${c}1 のブロードキャストは ${tags(onCore.tags)}（${onCore.bytes.toLocaleString('en')} バイト）としてコアを通り、${on.deliveredTo.join(' と ')} だけに届きます。`,
    },
    withoutRule: {
      en: `Without it, the frame crosses the core as ${tags(offCore.tags)} alone (${offCore.bytes.toLocaleString('en')} bytes). The other customer uses VLAN ${CUSTOMER_VLAN} too, so PE2 floods it to ${off.deliveredTo.join(' and ')}: ${c}’s broadcasts, ARP requests and frames to unknown addresses reach the other company’s site, and the other company’s reach ${c}’s.`,
      ja: `S タグがないと、フレームは ${tags(offCore.tags)} だけ（${offCore.bytes.toLocaleString('en')} バイト）でコアを通ります。もう一方の顧客も VLAN ${CUSTOMER_VLAN} を使っているので、PE2 は ${off.deliveredTo.join(' と ')} へ流します。${c} 社のブロードキャストや ARP 要求、宛先不明のフレームが他社の拠点に届き、他社のものも ${c} 社に届きます。`,
    },
    protects: {
      en: `The S-tag keeps customers apart whatever VLAN IDs they choose: both use VLAN ${CUSTOMER_VLAN}, yet in the core they are S-VLAN ${S_VLAN.A} and S-VLAN ${S_VLAN.B}. Without it, all customers would have to share one set of ${USABLE_VIDS.toLocaleString('en')} VLAN IDs and never pick the same one.`,
      ja: `S タグがあるから、顧客がどの VLAN ID を選んでも分けておけます。両社とも VLAN ${CUSTOMER_VLAN} を使っていても、コアでは S-VLAN ${S_VLAN.A} と S-VLAN ${S_VLAN.B} です。S タグがなければ、すべての顧客が ${USABLE_VIDS.toLocaleString('en')} 個の VLAN ID を分け合い、互いに重ならないように選ばなければなりません。`,
    },
  };
}
