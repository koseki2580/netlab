/**
 * "What if a rule broke?" for the 5G mobile-core lesson (REQ-451): after an
 * Xn handover the target gNB sends the core a path switch with its own
 * downlink tunnel end, and the SMF tells the UPF to send there (3GPP TS 23.502
 * §4.9.1.2.2, N2 Path Switch Request and N4 Session Modification). With that
 * rule off the UPF is never told: uplink still arrives — gNB2 sends to the
 * UPF's unchanged uplink end — but downlink packets keep going to gNB1, which
 * no longer serves the UE.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { GNBS, SESSION, handover, type Session } from './mobileCore';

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

/** The gNB the UE moves to in the question. */
export const RULE_BREAK_TARGET = 'gnb2' as const;

export interface PathSwitchResult {
  readonly session: Session;
  /** Whether the UE kept its IP address. */
  readonly ipKept: boolean;
  /** Whether the UPF's downlink packets go to the gNB now serving the UE. */
  readonly downlinkReachesUe: boolean;
  /** Whether the serving gNB's uplink packets reach the UPF's uplink end. */
  readonly uplinkReachesUpf: boolean;
}

export function pathSwitchResult(pathSwitch: boolean): PathSwitchResult {
  const session = handover(SESSION, RULE_BREAK_TARGET, { pathSwitch });
  return {
    session,
    ipKept: session.ueIp === SESSION.ueIp,
    downlinkReachesUe: session.downlink.node === GNBS[RULE_BREAK_TARGET].node,
    uplinkReachesUpf: session.uplink.node === session.anchor,
  };
}

const endText = (end: Session['downlink']) => `${end.node} ${end.address} TEID ${end.teid}`;

export function mobileCoreRuleBreak(): RuleBreakSpec {
  const on = pathSwitchResult(true);
  const off = pathSwitchResult(false);
  const target = GNBS[RULE_BREAK_TARGET].node;
  const answer = !off.ipKept
    ? 'new-ip'
    : !off.downlinkReachesUe && off.uplinkReachesUpf
      ? 'downlink-lost'
      : !off.downlinkReachesUe
        ? 'both-lost'
        : 'nothing';
  return {
    id: 'mobile-core-path-switch',
    rule: {
      en: 'After a handover, the new gNB tells the core where it wants downlink packets (its address and a TEID), and the SMF has the UPF send there: the path switch (3GPP TS 23.502 §4.9.1.2).',
      ja: 'ハンドオーバーのあと、新しい gNB は下りパケットの送り先（自分のアドレスと TEID）をコアに伝え、SMF が UPF にそこへ送らせます。これがパススイッチです（3GPP TS 23.502 §4.9.1.2）。',
    },
    question: {
      en: `The UE, downloading over TCP, moves from gNB1 to ${target}. Suppose the path switch never happened: the UPF is not told. What goes wrong?`,
      ja: `TCP でダウンロード中の UE が gNB1 から ${target} へ移ります。パススイッチが行われず、UPF に何も伝わらなかったとします。何がおかしくなるでしょう？`,
    },
    options: [
      {
        id: 'new-ip',
        label: {
          en: `The UE gets a new IP address through ${target}, and the TCP connection has to start again.`,
          ja: `UE が ${target} 経由で新しい IP アドレスを受け取り、TCP の接続をやり直すことになる。`,
        },
      },
      {
        id: 'downlink-lost',
        label: {
          en: 'The UE’s packets still reach the internet, but the replies still go to gNB1, which no longer serves the UE: the download stalls.',
          ja: 'UE のパケットはインターネットへ届くが、返事は今も gNB1 へ送られ、gNB1 はもう UE を受け持っていないので、ダウンロードが止まる。',
        },
      },
      {
        id: 'both-lost',
        label: {
          en: 'Both directions stop: without the path switch the UE is cut off from the UPF.',
          ja: '上りも下りも止まる。パススイッチがなければ UE は UPF から切り離される。',
        },
      },
      {
        id: 'nothing',
        label: {
          en: `Nothing: the UPF finds the UE by its IP address, ${SESSION.ueIp}, wherever it is.`,
          ja: `何も起きない。UPF は UE を IP アドレス ${SESSION.ueIp} で見つけるので、どこにいても届く。`,
        },
      },
    ],
    answer,
    withRule: {
      en: `With the path switch, the UPF sends downlink to ${endText(on.session.downlink)}, the gNB the UE is on. Uplink goes to ${endText(on.session.uplink)} as before, and the UE keeps ${on.session.ueIp}.`,
      ja: `パススイッチがあると、UPF は下りを UE がいる ${endText(on.session.downlink)} へ送ります。上りは今までどおり ${endText(on.session.uplink)} へ届き、UE は ${on.session.ueIp} のままです。`,
    },
    withoutRule: {
      en: `Without it, the UE still has ${off.session.ueIp} and ${target} still sends uplink to ${endText(off.session.uplink)}, so the UE’s requests and ACKs reach the internet. But the UPF still sends downlink to ${endText(off.session.downlink)}. The UE has left gNB1, so once gNB1 releases it, those packets have nowhere to go: the data the UE is waiting for is lost, and TCP times out and resends into the same dead end.`,
      ja: `パススイッチがないと、UE は ${off.session.ueIp} のままで、${target} は上りを ${endText(off.session.uplink)} へ送るので、UE のリクエストや ACK はインターネットへ届きます。ところが UPF は下りを今も ${endText(off.session.downlink)} へ送ります。UE は gNB1 を離れたので、gNB1 が UE の情報を解放すると、そのパケットの行き場はありません。UE が待つデータは失われ、TCP はタイムアウトして、同じ行き止まりへ再送します。`,
    },
    protects: {
      en: `The UPF does not route the UE by its IP address: it puts each downlink packet into the tunnel it was told about, and only the path switch moves that tunnel. It is the single change a handover makes — the downlink end, from ${endText(SESSION.downlink)} to ${endText(on.session.downlink)} — and without it the UE keeps its address and loses its downlink. That is why the core, not the UE, has to learn of every move.`,
      ja: `UPF は UE を IP アドレスで探して届けるのではなく、教えられたトンネルに下りパケットを入れるだけです。そのトンネルを動かせるのはパススイッチだけです。ハンドオーバーが変えるのはこの 1 か所、下り側の端（${endText(SESSION.downlink)} から ${endText(on.session.downlink)} へ）だけで、これがないと UE はアドレスを保ったまま下りを失います。だから移動のたびに、UE ではなくコアが知らされる必要があるのです。`,
    },
  };
}
