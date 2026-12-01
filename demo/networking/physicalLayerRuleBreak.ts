/**
 * "What if a rule broke?" for the physical-layer lesson (REQ-451): LLDP
 * frames are sent to the nearest-bridge group address 01-80-C2-00-00-0E
 * (IEEE 802.1AB-2016 §7.1), which a bridge shall not relay (IEEE 802.1Q-2018
 * §8.6.3, Table 8-1, reserved addresses). That filtering is what makes each
 * port's neighbour table name only the device at the other end of its cable.
 * If the switches forwarded LLDP frames like any other multicast, a port
 * would also list every device beyond its neighbour.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { LLDP_CABLES, LLDP_DEVICES, lldpTable } from './physicalLayer';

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

/** The device the question asks about: one cable, to core-1. */
export const RULE_BREAK_DEVICE = 'access-1';

const ANSWER_BY_COUNT: Record<number, string> = { 1: 'one', 2: 'two', 3: 'all-three' };

export function physicalLayerRuleBreak(): RuleBreakSpec {
  const on = lldpTable(RULE_BREAK_DEVICE, LLDP_DEVICES, LLDP_CABLES);
  const off = lldpTable(RULE_BREAK_DEVICE, LLDP_DEVICES, LLDP_CABLES, true);
  const port = on[0]!.localPort;
  const answer = ANSWER_BY_COUNT[off.length];
  if (!answer) throw new Error(`no option for ${off.length} neighbours`);
  const offNames = off.map((row) => row.systemName);
  const unit = (n: number, en: string) => `${n} ${n === 1 ? en : `${en}s`}`;
  return {
    id: 'physical-lldp-filter',
    rule: {
      en: 'LLDP frames are sent to 01-80-C2-00-00-0E, an address a switch must not forward: each one stops at the device at the other end of the cable (IEEE 802.1AB, IEEE 802.1Q Table 8-1).',
      ja: 'LLDP フレームの宛先は 01-80-C2-00-00-0E で、スイッチはこのアドレスを転送してはいけません。フレームはケーブルの反対側の機器で止まります（IEEE 802.1AB、IEEE 802.1Q 表 8-1）。',
    },
    question: {
      en: `${RULE_BREAK_DEVICE} has one cable, ${port}, to core-1. Suppose the switches forwarded LLDP frames like any other multicast. How many neighbours would ${RULE_BREAK_DEVICE} list on ${port}?`,
      ja: `${RULE_BREAK_DEVICE} のケーブルは ${port} の 1 本だけで、core-1 につながっています。もしスイッチが LLDP フレームをほかのマルチキャストと同じように転送したら、${RULE_BREAK_DEVICE} の ${port} には隣接機器が何台並ぶでしょう？`,
    },
    options: [
      {
        id: 'one',
        label: {
          en: 'Still 1: every device sends LLDP only to the device it is cabled to.',
          ja: '1 台のまま。どの機器も LLDP はつながっている相手にしか送らないから。',
        },
      },
      {
        id: 'two',
        label: {
          en: '2: core-1, and the devices cabled to core-1, one switch further.',
          ja: '2 台。core-1 と、その 1 つ先の core-1 につながる機器。',
        },
      },
      {
        id: 'all-three',
        label: {
          en: '3: every other device in the network, all on that one port.',
          ja: '3 台。ネットワークのほかの機器すべてが、その 1 つのポートに並ぶ。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, ${RULE_BREAK_DEVICE} lists ${unit(on.length, 'neighbour')} on ${port}: ${on.map((row) => `${row.systemName} ${row.portId}`).join(', ')}, the device at the other end of its cable.`,
      ja: `規則があると、${RULE_BREAK_DEVICE} の ${port} に並ぶ隣接機器は ${on.length} 台、${on.map((row) => `${row.systemName} の ${row.portId}`).join('、')}だけです。ケーブルの反対側にいる機器です。`,
    },
    withoutRule: {
      en: `Without it, ${RULE_BREAK_DEVICE} lists ${unit(off.length, 'neighbour')} on ${port}: ${offNames.join(', ')}. core-1 floods each frame on, and access-2 floods ap-3f's further still, so devices two and three cables away look as if they were plugged in here.`,
      ja: `規則がないと、${RULE_BREAK_DEVICE} の ${port} に ${off.length} 台（${offNames.join('、')}）が並びます。core-1 がフレームをさらに転送し、ap-3f のフレームは access-2 がもう一段先へ送るので、ケーブル 2 本先、3 本先の機器まで、ここに挿さっているように見えます。`,
    },
    protects: {
      en: `Because the frames stop at the first switch, each port's table names exactly the device on the other end of that cable, which is what lets you check cabling against a diagram. Forwarded, one port would list ${off.length} devices and you could not tell which one is cabled there.`,
      ja:
        'フレームが最初のスイッチで止まるから、ポートごとの表にはそのケーブルの反対側の機器だけが載り、配線を図面と照らし合わせられます。' +
        `転送されると 1 つのポートに ${off.length} 台が並び、どれがそこにつながっているのか分からなくなります。`,
    },
  };
}
