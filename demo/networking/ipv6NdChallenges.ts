/**
 * Challenges for the IPv6 Neighbor Discovery lesson (REQ-449, REQ-450): goals
 * reached with the lesson's own controls (the NUD scenario and its step
 * slider, the MAC, and so whether node C already holds the address), each
 * checked by the ND model.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  DELAY_FIRST_PROBE_TIME_MS,
  MAX_UNICAST_SOLICIT,
  RETRANS_TIMER_MS,
  dadOnLink,
  eui64Steps,
  lessonScenario,
  nudTimeline,
  slaacAddress,
  type LinkNode,
} from './ipv6Nd';

/** The prefix the lesson's Router Advertisement carries. */
export const ND_PREFIX = '2001:db8:1::/64';
/** The MACs the learner can pick. */
export const ND_MACS = ['00:1a:2b:3c:4d:5e', '02:00:5e:10:00:01', '3c:22:fb:7a:01:9c'] as const;
export type NdMac = (typeof ND_MACS)[number];

/**
 * The node already on the link (REQ-535): given by hand the address the third
 * MAC builds, so picking that MAC makes the new host's DAD find a duplicate.
 */
export const ND_NODE_C: LinkNode = { name: 'C', address: slaacAddress(ND_PREFIX, ND_MACS[2])! };

/** The lesson's controls after the reveal. */
export interface Ipv6NdChallengeState {
  readonly bGone: boolean;
  /** The timeline slider's event index. */
  readonly step: number;
  readonly mac: NdMac;
}

/** The MAC whose address node C holds: the one the third challenge needs. */
const DAD_MAC: NdMac = ND_MACS[2];
const DAD_GROUP = dadOnLink(ND_NODE_C.address, [ND_NODE_C]).probe.destination;

const seconds = (ms: number) => ms / 1000;

function events(state: Ipv6NdChallengeState) {
  return nudTimeline(lessonScenario(state.bGone));
}

/** The B-gone timeline's deletion, the moment A gives up on B. */
const GONE_EVENTS = nudTimeline(lessonScenario(true));
const DELETED_INDEX = GONE_EVENTS.findIndex((e) => e.kind === 'deleted');
const DELETED_MS = GONE_EVENTS[DELETED_INDEX]!.atMs;
const SECOND_SEND_MS = GONE_EVENTS.filter((e) => e.kind === 'send')[1]!.atMs;
const B_GONE_MS = lessonScenario(true).bGoneAtMs!;

function atDeletion(state: Ipv6NdChallengeState): boolean {
  const list = events(state);
  return state.bGone && list[Math.min(state.step, list.length - 1)]!.kind === 'deleted';
}

function ulBitCleared(state: Ipv6NdChallengeState): boolean {
  const steps = eui64Steps(state.mac);
  return steps.firstByteAfter < steps.firstByteBefore;
}

function duplicateAtGroup(state: Ipv6NdChallengeState): boolean {
  const outcome = dadOnLink(slaacAddress(ND_PREFIX, state.mac)!, [ND_NODE_C]);
  return outcome.probe.destination === DAD_GROUP && !outcome.usable;
}

const hex2 = (byte: number) => byte.toString(16).padStart(2, '0');

export function ipv6NdChallenges(state: Ipv6NdChallengeState): Challenge[] {
  const ulMac = ulBitCleared(state) ? state.mac : ND_MACS[1];
  const ul = eui64Steps(ulMac);
  const dadAddress = slaacAddress(ND_PREFIX, DAD_MAC)!;
  const lowBytes = DAD_MAC.split(':').slice(3).join(':');
  const probes = MAX_UNICAST_SOLICIT;
  const found = seconds(DELETED_MS);
  const naive = seconds(B_GONE_MS);

  return [
    {
      id: 'when-given-up',
      goal: {
        en: `With B unplugged at ${naive} s, move the timeline to the moment A deletes its entry for B.`,
        ja: `B が ${naive} 秒に抜かれる場合で、A が B のエントリを消す瞬間までタイムラインを進めてください。`,
      },
      hint: {
        en: 'A checks on B only when it has something to send. When is that, and what does it wait for after that?',
        ja: 'A が B を確かめるのは、送るものがあるときだけです。それはいつで、そのあと何を待つでしょうか？',
      },
      reached: atDeletion(state),
      // RFC 4861 §7.3.3: STALE → DELAY on a send, PROBE after DELAY_FIRST_PROBE_TIME,
      // MAX_UNICAST_SOLICIT probes RetransTimer apart, then the entry is deleted.
      why: {
        en: `Nothing happens at ${naive} s: A does not watch B. At ${seconds(SECOND_SEND_MS)} s A sends to the STALE entry, which turns DELAY; ${seconds(DELAY_FIRST_PROBE_TIME_MS)} s later it turns PROBE and sends ${probes} unicast probes ${seconds(RETRANS_TIMER_MS)} s apart. With none answered, the entry goes at ${seconds(SECOND_SEND_MS)} + ${seconds(DELAY_FIRST_PROBE_TIME_MS)} + ${probes} × ${seconds(RETRANS_TIMER_MS)} = ${found} s.`,
        ja: `${naive} 秒には何も起きません。A は B を見張っていないからです。${seconds(SECOND_SEND_MS)} 秒に A が STALE のエントリへ送ると DELAY になり、${seconds(DELAY_FIRST_PROBE_TIME_MS)} 秒後に PROBE になってユニキャストの確認を ${seconds(RETRANS_TIMER_MS)} 秒おきに ${probes} 回送ります。どれにも答えがないので、エントリは ${seconds(SECOND_SEND_MS)} ＋ ${seconds(DELAY_FIRST_PROBE_TIME_MS)} ＋ ${probes} × ${seconds(RETRANS_TIMER_MS)} = ${found} 秒に消えます。`,
      },
      // REQ-450. Tolerance: one RetransTimer (1 s), the gap between two probes —
      // an estimate that counts the mechanism but miscounts the probes by one is close;
      // 35 s or 40 s (B leaving, or the send) is not.
      estimate: {
        unit: { en: 's', ja: '秒' },
        value: found,
        tolerance: seconds(RETRANS_TIMER_MS),
        question: {
          en: `First, estimate: B is unplugged at ${naive} s. At what time, in seconds, does A delete its entry for B?`,
          ja: `まず予想：B は ${naive} 秒に抜かれます。A が B のエントリを消すのは何秒でしょうか？`,
        },
        gapLow: {
          en: `Too early: A learns nothing when B leaves at ${naive} s. Only A’s next packet, at ${seconds(SECOND_SEND_MS)} s, starts a check, and the check takes ${seconds(DELAY_FIRST_PROBE_TIME_MS)} s of DELAY plus ${probes} probes ${seconds(RETRANS_TIMER_MS)} s apart: ${found} s.`,
          ja: `早すぎます。B が ${naive} 秒にいなくなっても A には何もわかりません。確認が始まるのは A の次のパケット（${seconds(SECOND_SEND_MS)} 秒）からで、DELAY の ${seconds(DELAY_FIRST_PROBE_TIME_MS)} 秒と、${seconds(RETRANS_TIMER_MS)} 秒おきの ${probes} 回の確認がかかるので ${found} 秒です。`,
        },
        gapHigh: {
          en: `Too late: after the ${seconds(DELAY_FIRST_PROBE_TIME_MS)} s DELAY, A sends only ${probes} unicast probes ${seconds(RETRANS_TIMER_MS)} s apart and then deletes the entry: ${seconds(SECOND_SEND_MS)} + ${seconds(DELAY_FIRST_PROBE_TIME_MS)} + ${probes} = ${found} s. It does not wait out another ReachableTime.`,
          ja: `遅すぎます。${seconds(DELAY_FIRST_PROBE_TIME_MS)} 秒の DELAY のあと、A は ${seconds(RETRANS_TIMER_MS)} 秒おきに ${probes} 回だけユニキャストで確かめ、すぐエントリを消します。${seconds(SECOND_SEND_MS)} ＋ ${seconds(DELAY_FIRST_PROBE_TIME_MS)} ＋ ${probes} = ${found} 秒です。ReachableTime をもう一度待つことはありません。`,
        },
        gap: {
          en: `A checks B only when it sends (${seconds(SECOND_SEND_MS)} s), then waits ${seconds(DELAY_FIRST_PROBE_TIME_MS)} s of DELAY and ${probes} probes ${seconds(RETRANS_TIMER_MS)} s apart: ${found} s.`,
          ja: `A が B を確かめるのは送るとき（${seconds(SECOND_SEND_MS)} 秒）だけで、そのあと DELAY の ${seconds(DELAY_FIRST_PROBE_TIME_MS)} 秒と、${seconds(RETRANS_TIMER_MS)} 秒おきの ${probes} 回の確認を待つので ${found} 秒です。`,
        },
      },
    },
    {
      id: 'ul-bit-cleared',
      goal: {
        en: 'Pick a MAC whose interface ID starts with a smaller first byte than the MAC itself.',
        ja: 'インタフェース ID の先頭バイトが、MAC の先頭バイトより小さくなる MAC を選んでください。',
      },
      hint: {
        en: 'EUI-64 changes exactly one bit of the first byte. Which way does it go when that bit is already set?',
        ja: 'EUI-64 は先頭バイトのビットを 1 つだけ変えます。そのビットがもともと 1 なら、どちらに変わるでしょうか？',
      },
      reached: ulBitCleared(state),
      // RFC 4291 Appendix A: the U/L bit (0x02) is inverted when forming a modified EUI-64.
      why: {
        en: `${ulMac} starts with 0x${hex2(ul.firstByteBefore)}: its U/L bit (0x02) is set, marking a locally administered MAC. EUI-64 inverts that bit, so 0x${hex2(ul.firstByteBefore)} becomes 0x${hex2(ul.firstByteAfter)} and the interface ID is ${ul.interfaceId}. A burned-in (universal) MAC has the bit clear, so its ID gains 0x02 instead.`,
        ja: `${ulMac} の先頭は 0x${hex2(ul.firstByteBefore)} で、U/L ビット（0x02）が立っています。ローカルに割り当てた MAC という印です。EUI-64 はこのビットを反転するので、0x${hex2(ul.firstByteBefore)} は 0x${hex2(ul.firstByteAfter)} になり、インタフェース ID は ${ul.interfaceId} です。製造時に焼き込まれた（ユニバーサルな）MAC ではこのビットが 0 なので、逆に 0x02 が加わります。`,
      },
    },
    {
      id: 'duplicate-at-group',
      goal: {
        en: `Pick a MAC that makes the new host’s duplicate check fail: node C, already on the link, must answer its probe.`,
        ja: `新しいホストの重複チェックが失敗する MAC を選んでください。リンクにすでにいるノード C が問い合わせに答える必要があります。`,
      },
      hint: {
        en: `C answers only for its own address, ${ND_NODE_C.address}. Which MAC builds that interface ID?`,
        ja: `C が答えるのは自分のアドレス ${ND_NODE_C.address} についてだけです。そのインタフェース ID になる MAC はどれでしょうか？`,
      },
      reached: duplicateAtGroup(state),
      // RFC 4291 §2.7.1 (solicited-node group: ff02::1:ff + low 24 bits); RFC 4862 §5.4.3–5.4.5.
      why: {
        en: `The solicited-node group is ff02::1:ff followed by the low 24 bits of the address. ${dadAddress} ends in the MAC’s last three bytes, ${lowBytes}, so the probe goes to ${DAD_GROUP}, a group only nodes with that ending listen to. Node C is one of them, and it holds ${dadAddress}, so it answers with a Neighbor Advertisement to ff02::1. The new host’s address is marked duplicate and never used.`,
        ja: `要請ノードマルチキャストのグループは、ff02::1:ff にアドレスの下位 24 ビットを付けたものです。${dadAddress} の末尾は MAC の最後の 3 バイト ${lowBytes} なので、問い合わせは ${DAD_GROUP} へ行きます。このグループを聞いているのは、末尾が同じノードだけです。ノード C もその 1 つで、${dadAddress} を持っているので ff02::1 宛ての近隣広告で答えます。新しいホストのアドレスは重複とされ、使われません。`,
      },
    },
  ];
}
