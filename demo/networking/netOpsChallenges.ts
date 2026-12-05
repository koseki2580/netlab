/**
 * The network-operations lesson's challenges (REQ-449, REQ-450): goals reached
 * with the per-device NTP toggles and the flap-length slider. Every `reached`
 * and every number in `why` comes from the model in netOps.ts.
 *
 * RFC 5424 §6.2.3: a syslog TIMESTAMP is the originator's own clock, so the
 * collector's sort is only as good as the clocks. RFC 2863 (IF-MIB): a poller
 * sees ifOperStatus only at the moment it reads it; the linkDown notification
 * is sent when the interface goes down.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  EVENTS,
  LAST_POLL_BEFORE_SEC,
  POLL_INTERVAL_SEC,
  pollDetection,
  sortedWithNtpOn,
  trueOrder,
  type DeviceId,
  type IncidentEvent,
} from './netOps';

/** The flap-length slider. */
export const FLAP_RANGE = { min: 10, max: 600, step: 10 } as const;

export interface NetOpsChallengeState {
  /** The devices whose clock NTP syncs. */
  readonly synced: readonly DeviceId[];
  readonly flapSec: number;
}

const NEXT_POLL_SEC = POLL_INTERVAL_SEC - LAST_POLL_BEFORE_SEC;
const seen = (flapSec: number) =>
  pollDetection(flapSec, POLL_INTERVAL_SEC, LAST_POLL_BEFORE_SEC).learnsAfterSec !== null;

const FLAPS: number[] = [];
for (let s = FLAP_RANGE.min; s <= FLAP_RANGE.max; s += FLAP_RANGE.step) FLAPS.push(s);

/** The shortest offered outage the 5-minute poll still sees (REQ-450). */
export const SHORTEST_SEEN_FLAP_SEC = FLAPS.find(seen)!;

const TRUE_ORDER = trueOrder().map((e) => e.device);
const inTrueOrder = (synced: readonly DeviceId[]) =>
  sortedWithNtpOn(synced).every((e, i) => e.device === TRUE_ORDER[i]);

/** Every set of devices, smallest first. */
const SUBSETS: DeviceId[][] = Array.from({ length: 1 << EVENTS.length }, (_, mask) =>
  EVENTS.filter((_, i) => mask & (1 << i)).map((e) => e.device),
).sort((a, b) => a.length - b.length);

/** The fewest devices that need NTP for the sort to show the true order (REQ-450). */
export const FEWEST_NTP_DEVICES = SUBSETS.find(inTrueOrder)!.length;

/** The one device whose clock is right without NTP. */
const ALREADY_RIGHT = EVENTS.filter((e) => e.offsetNoNtpSec === 0);

const seconds = (event: IncidentEvent, synced: readonly DeviceId[]) => {
  const offset = synced.includes(event.device) ? event.offsetNtpSec : event.offsetNoNtpSec;
  return Math.round((event.trueSec + offset) * 10) / 10;
};
const offsetText = (sec: number) => `${sec > 0 ? '+' : sec < 0 ? '−' : '±'}${Math.abs(sec)}`;

export function netOpsChallenges(state: NetOpsChallengeState): Challenge[] {
  const pollReached = seen(state.flapSec) && state.flapSec === SHORTEST_SEEN_FLAP_SEC;
  const ordered = inTrueOrder(state.synced);
  const ntpReached = ordered && state.synced.length === FEWEST_NTP_DEVICES;
  const unsynced = EVENTS.filter((e) => !state.synced.includes(e.device));
  const stamped = sortedWithNtpOn(state.synced)
    .map((e) => `${e.hostname} +${seconds(e, state.synced)} s`)
    .join(', ');
  const before = SHORTEST_SEEN_FLAP_SEC - FLAP_RANGE.step;

  const router = EVENTS.find((e) => e.device === 'router')!;
  const firewall = EVENTS.find((e) => e.device === 'firewall')!;
  const server = EVENTS.find((e) => e.device === 'server')!;

  return [
    {
      id: 'poll-sees-flap',
      goal: {
        en: 'Find the shortest outage that the 5-minute SNMP poll still sees.',
        ja: '5 分ごとの SNMP ポーリングでも気づける、いちばん短いダウン時間を見つけてください。',
      },
      hint: {
        en: `The poller sees the link only at the moment it polls. When, after the link goes down, does the next poll land?`,
        ja: 'ポーリングが状態を見るのは、問い合わせたその瞬間だけです。リンクが落ちてから、次の問い合わせはいつ来るでしょう？',
      },
      reached: pollReached,
      why: pollReached
        ? {
            en: `The last poll was ${LAST_POLL_BEFORE_SEC} s before the link went down, so the next one lands ${NEXT_POLL_SEC} s in. A ${state.flapSec} s outage is still down then: the poller learns at +${NEXT_POLL_SEC} s. A ${before} s outage is over by the time it polls, and it never learns. The trap reports either at +0 s.`,
            ja: `最後の問い合わせはリンクが落ちる ${LAST_POLL_BEFORE_SEC} 秒前だったので、次の問い合わせは落ちてから ${NEXT_POLL_SEC} 秒後です。${state.flapSec} 秒のダウンならそのときまだ落ちていて、+${NEXT_POLL_SEC} 秒で気づきます。${before} 秒のダウンは問い合わせの時点で終わっていて、ずっと気づきません。トラップならどちらも +0 秒で知らせます。`,
          }
        : {
            en: 'Not yet: the poll misses this outage, or a shorter one is still seen.',
            ja: 'まだです。このダウンはポーリングで見逃されるか、もっと短いダウンでも気づけます。',
          },
      // Tolerance one slider step (10 s): an estimate of 60 s uses the right
      // mechanism (the next poll at +60 s) and only misses that the link must
      // still be down when that poll lands.
      estimate: {
        unit: { en: 's', ja: '秒' },
        value: SHORTEST_SEEN_FLAP_SEC,
        tolerance: FLAP_RANGE.step,
        question: {
          en: 'First, estimate: the shortest outage the 5-minute poll still sees, in seconds?',
          ja: 'まず予想：5 分ごとのポーリングでも気づける、いちばん短いダウン時間は何秒？',
        },
        gap: {
          en: `What matters is not the ${POLL_INTERVAL_SEC} s interval but when the next poll lands: the last one was ${LAST_POLL_BEFORE_SEC} s before the link went down, so the next is ${NEXT_POLL_SEC} s in, and the link must still be down then. In ${FLAP_RANGE.step} s steps that is ${SHORTEST_SEEN_FLAP_SEC} s.`,
          ja: `効くのは ${POLL_INTERVAL_SEC} 秒という間隔ではなく、次の問い合わせがいつ来るかです。最後の問い合わせはリンクが落ちる ${LAST_POLL_BEFORE_SEC} 秒前なので、次は落ちてから ${NEXT_POLL_SEC} 秒後で、そのときまだ落ちている必要があります。${FLAP_RANGE.step} 秒刻みでは ${SHORTEST_SEEN_FLAP_SEC} 秒です。`,
        },
      },
    },
    {
      id: 'fewest-ntp',
      goal: {
        en: 'Make the collector’s timestamp sort show the true order, with NTP on as few devices as possible.',
        ja: 'NTP を入れる機器をできるだけ少なくして、コレクタの時刻順が本当の順番になるようにしてください。',
      },
      hint: {
        en: 'Sorting needs every clock’s error to be small next to the gaps between the events. Is any clock already right without NTP?',
        ja: '時刻順が正しくなるには、どの時計のずれもできごとの間隔より小さければ足ります。NTP がなくてもすでに合っている時計はないでしょうか？',
      },
      reached: ntpReached,
      why: ntpReached
        ? {
            en: `The sort now reads ${stamped}, which is the true order. ${unsynced.map((e) => `${e.hostname}’s clock is ${offsetText(e.offsetNoNtpSec)} s off`).join('; ')} without NTP, so it needs none. Without NTP the router (${offsetText(router.offsetNoNtpSec)} s) sorts before everything, and the firewall (${offsetText(firewall.offsetNoNtpSec)} s) lands after the server’s ${server.trueSec} s. In practice every device runs NTP, since an unsynced clock also drifts.`,
            ja: `時刻順は ${stamped} となり、本当の順番です。${unsynced.map((e) => `${e.hostname} の時計は NTP なしでずれが ${offsetText(e.offsetNoNtpSec)} 秒`).join('、')}なので、NTP は要りません。NTP がないと、ルータ（${offsetText(router.offsetNoNtpSec)} 秒）はどれよりも前に並び、ファイアウォール（${offsetText(firewall.offsetNoNtpSec)} 秒）はサーバの ${server.trueSec} 秒より後ろに来ます。実際には、NTP のない時計はずれが広がっていくので、全機器で NTP を使います。`,
          }
        : {
            en: 'Not yet: the sort is not the true order, or fewer devices with NTP would do.',
            ja: 'まだです。時刻順が本当の順番になっていないか、もっと少ない台数の NTP で足ります。',
          },
      // Tolerance 0: a count of devices; 4 (all) and 2 are exactly the two
      // estimates that miss a term of the mechanism.
      estimate: {
        unit: { en: 'devices', ja: '台' },
        value: FEWEST_NTP_DEVICES,
        tolerance: 0,
        question: {
          en: 'First, estimate: how many devices need NTP for the sort to show the true order?',
          ja: 'まず予想：時刻順が本当の順番になるには、何台に NTP が必要？',
        },
        gapHigh: {
          en: `Not every clock is wrong: ${ALREADY_RIGHT.map((e) => e.hostname).join(', ')} is ${offsetText(ALREADY_RIGHT[0]?.offsetNoNtpSec ?? 0)} s off without NTP, so the sort is right with NTP on the other ${FEWEST_NTP_DEVICES}.`,
          ja: `すべての時計がずれているわけではありません。${ALREADY_RIGHT.map((e) => e.hostname).join('、')} は NTP なしでもずれが ${offsetText(ALREADY_RIGHT[0]?.offsetNoNtpSec ?? 0)} 秒なので、残りの ${FEWEST_NTP_DEVICES} 台に NTP を入れれば時刻順は正しくなります。`,
        },
        gapLow: {
          en: `Fixing the cause’s clock is not enough: the router’s ${offsetText(router.offsetNoNtpSec)} s still sorts it first, and the firewall’s ${offsetText(firewall.offsetNoNtpSec)} s puts it at ${seconds(firewall, [])} s, after the server’s ${server.trueSec} s. The switch, the router and the firewall all need NTP: ${FEWEST_NTP_DEVICES}.`,
          ja: `原因の機器の時計だけ直しても足りません。ルータは ${offsetText(router.offsetNoNtpSec)} 秒ずれていてやはり最初に並び、ファイアウォールは ${offsetText(firewall.offsetNoNtpSec)} 秒ずれて ${seconds(firewall, [])} 秒となり、サーバの ${server.trueSec} 秒より後ろに来ます。スイッチ、ルータ、ファイアウォールの ${FEWEST_NTP_DEVICES} 台に NTP が必要です。`,
        },
        gap: {
          en: `Only clocks whose error would swap two events need NTP: the switch (${offsetText(EVENTS[0]!.offsetNoNtpSec)} s), the router (${offsetText(router.offsetNoNtpSec)} s) and the firewall (${offsetText(firewall.offsetNoNtpSec)} s). The server’s clock is ${offsetText(server.offsetNoNtpSec)} s off already: ${FEWEST_NTP_DEVICES} devices.`,
          ja: `NTP が必要なのは、ずれのせいで順番が入れかわる時計だけです。スイッチ（${offsetText(EVENTS[0]!.offsetNoNtpSec)} 秒）、ルータ（${offsetText(router.offsetNoNtpSec)} 秒）、ファイアウォール（${offsetText(firewall.offsetNoNtpSec)} 秒）です。サーバの時計はもともとずれが ${offsetText(server.offsetNoNtpSec)} 秒なので、${FEWEST_NTP_DEVICES} 台です。`,
        },
      },
    },
  ];
}
