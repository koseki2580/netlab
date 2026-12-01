/**
 * "What if a rule broke?" for the TCP options lesson (REQ-451): RFC 7323 §2.2
 * — "both sides MUST send Window Scale options in their <SYN> segments to
 * enable window scaling in either direction", and the option MAY be sent in
 * the <SYN,ACK> only if it was received in the <SYN>; §2.3 — without the
 * option a TCP MUST set both Snd.Wind.Shift and Rcv.Wind.Shift to zero.
 *
 * The broken rule: the client scales its own receive window although the
 * option was stripped from its SYN, so the server never agreed. The client
 * writes window >> shift into the 16-bit field; the server, which thinks
 * scaling is off, reads that number as bytes.
 *
 * Simplified: the client's receive buffer is the path's bandwidth-delay
 * product and it advertises all of it (the lesson's receiver offers the shift
 * that fills the path); the download direction only, no loss.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  FAR_RTT_MS,
  LINK_BPS,
  MAX_UNSCALED_WINDOW,
  bdpBytes,
  minShift,
  throughputBps,
} from './tcpOptions';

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

export interface StrippedDownload {
  /** The shift the client applies to its own window field. */
  readonly shift: number;
  /** The number the client writes into the 16-bit window field. */
  readonly fieldValue: number;
  /** The window the server reads from that field, bytes (it applies no shift). */
  readonly windowServerSees: number;
  /** The download's top speed, bit/s. */
  readonly throughputBps: number;
}

/** A download whose SYN lost the Window Scale option on the way, at `rttMs`. */
export function strippedDownload(rttMs: number, negotiate: boolean): StrippedDownload {
  const buffer = bdpBytes(LINK_BPS, rttMs);
  // With the rule, the option never reached the server, so both shifts are 0.
  const shift = negotiate ? 0 : (minShift(buffer) ?? 0);
  const fieldValue = Math.min(MAX_UNSCALED_WINDOW, Math.floor(buffer / 2 ** shift));
  // The server saw no option, so it reads the field unscaled.
  const windowServerSees = fieldValue;
  return {
    shift,
    fieldValue,
    windowServerSees,
    throughputBps: Math.min(LINK_BPS, throughputBps(windowServerSees, rttMs)),
  };
}

const mbps = (bps: number) => `${(bps / 1e6).toFixed(1)} Mbit/s`;

export function tcpOptionsRuleBreak(): RuleBreakSpec {
  const on = strippedDownload(FAR_RTT_MS, true);
  const off = strippedDownload(FAR_RTT_MS, false);
  const answer =
    off.throughputBps >= 0.9 * LINK_BPS
      ? 'link'
      : off.throughputBps === on.throughputBps
        ? 'same'
        : off.throughputBps < on.throughputBps
          ? 'slower'
          : 'faster';
  const buffer = bdpBytes(LINK_BPS, FAR_RTT_MS);
  const factor = 2 ** off.shift;
  return {
    id: 'tcp-options-window-scale-negotiation',
    rule: {
      en: 'Window scaling is used only if both ends sent the option: the client in its SYN and the server in its SYN-ACK. Otherwise both shift counts must be 0 (RFC 7323 §2.2, §2.3).',
      ja: 'ウィンドウスケールは、両端がオプションを送ったときだけ使われます。クライアントは SYN で、サーバーは SYN-ACK で送ります。そうでなければ、どちらのシフトも 0 にしなければなりません（RFC 7323 §2.2、§2.3）。',
    },
    question: {
      en: `Back to the ${FAR_RTT_MS} ms, 1 Gbit/s download, and a middlebox strips the option from the client’s SYN, so the server never sees it and does not send it back. Suppose the client ignored that and still applied its own shift of ${off.shift} to the window it advertises, as it had planned. How fast could the download go?`,
      ja: `往復 ${FAR_RTT_MS} ms・1 Gbit/s のダウンロードに戻ります。途中の機器がクライアントの SYN からオプションを消すので、サーバーはそれを見ず、SYN-ACK でも送り返しません。それでもクライアントが気にせず、予定どおり自分のシフト ${off.shift} を広告するウィンドウに使ったとしたら、ダウンロードはどれくらいの速さになるでしょう？`,
    },
    options: [
      {
        id: 'link',
        label: {
          en: 'About 1 Gbit/s: the client’s window is large enough, whatever the server thinks.',
          ja: '約 1 Gbit/s。サーバーがどう思おうと、クライアントのウィンドウは十分大きいから。',
        },
      },
      {
        id: 'same',
        label: {
          en: `The same ${mbps(on.throughputBps)} as with scaling off.`,
          ja: `スケールが使われないときと同じ ${mbps(on.throughputBps)}。`,
        },
      },
      {
        id: 'slower',
        label: {
          en: `Even slower than ${mbps(on.throughputBps)}.`,
          ja: `${mbps(on.throughputBps)} よりさらに遅い。`,
        },
      },
      {
        id: 'faster',
        label: {
          en: `Somewhere between ${mbps(on.throughputBps)} and 1 Gbit/s.`,
          ja: `${mbps(on.throughputBps)} と 1 Gbit/s の間のどこか。`,
        },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, neither end scales: the client writes its window as it is, capped at ${on.fieldValue.toLocaleString('en')} bytes, the server reads the same ${on.windowServerSees.toLocaleString('en')} bytes, and the download goes at ${mbps(on.throughputBps)}. Slow, but both ends agree on the window.`,
      ja: `規則があると、どちらの端もスケールしません。クライアントはウィンドウをそのまま、上限の ${on.fieldValue.toLocaleString('ja')} バイトで書き、サーバーも同じ ${on.windowServerSees.toLocaleString('ja')} バイトと読むので、${mbps(on.throughputBps)} で流れます。遅いものの、ウィンドウについて両端の理解は一致しています。`,
    },
    withoutRule: {
      en: `Without it, the client wants ${buffer.toLocaleString('en')} bytes and writes ${buffer.toLocaleString('en')} >> ${off.shift} = ${off.fieldValue.toLocaleString('en')} into the field. The server applies no shift and reads ${off.windowServerSees.toLocaleString('en')} bytes, so the download goes at ${mbps(off.throughputBps)}, slower than with no scaling at all.`,
      ja: `規則がないと、クライアントは ${buffer.toLocaleString('ja')} バイトのウィンドウを示すつもりで、欄に ${buffer.toLocaleString('ja')} >> ${off.shift} = ${off.fieldValue.toLocaleString('ja')} を書きます。サーバーはシフトせずに ${off.windowServerSees.toLocaleString('ja')} バイトと読むので、ダウンロードは ${mbps(off.throughputBps)} になり、スケールがまったくないときより遅くなります。`,
    },
    protects: {
      en: `The window field is only a number; the shift that gives it meaning must be the same at both ends. Requiring the option in both SYNs makes them agree. Here the client meant each unit as ${factor} bytes, and the server read it as 1, a window ${factor} times smaller than meant. In the other direction the same mismatch would make a sender believe a window ${factor} times too large and overrun the receiver.`,
      ja: `ウィンドウ欄はただの数字で、その意味を決めるシフトは両端で同じでなければなりません。両方の SYN にオプションがあることを条件にすることで、両端の理解がそろいます。ここではクライアントは 1 単位を ${factor} バイトのつもりで書き、サーバーは 1 バイトと読んだので、ウィンドウは意図の ${factor} 分の 1 になりました。逆向きなら、送り手が ${factor} 倍も大きいウィンドウがあると思い込み、受信側をあふれさせます。`,
    },
  };
}
