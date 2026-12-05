/**
 * The PPPoE lesson's challenges (REQ-449, REQ-450): goals reached with the
 * lesson's own transfer controls (MSS clamping, the ICMP filter, the page
 * size). Every `reached` and every number in `why` comes from `transfer` in
 * pppoe.ts.
 *
 * Standards: the PPPoE session header (6 bytes) and the PPP protocol field
 * (2 bytes) leave an MRU of at most 1492 (RFC 2516 §7). Path MTU discovery
 * relies on ICMP "fragmentation needed" reaching the sender (RFC 1191 §3);
 * when it is filtered the path is a black hole (RFC 2923 §2.1). MSS clamping
 * rewrites the MSS option of SYNs a router forwards (RFC 4459 §3.2).
 */
import type { Challenge } from '../components/LessonChallenges';
import { linkMtu, transfer, type TransferSetup } from './pppoe';

/** The page-size slider, bytes. */
export const PAGE_BYTES_RANGE = { min: 500, max: 20_000, step: 500 } as const;
/** The page the lesson asks about, and the size the first two challenges must keep. */
export const ASKED_PAGE_BYTES = 10_000;
/** The transfer controls as the lesson starts. */
export const START_SETUP: TransferSetup = {
  clamp: false,
  icmpFiltered: true,
  responseBytes: ASKED_PAGE_BYTES,
};

const loads = (setup: TransferSetup) => transfer(setup).completed;

/** The largest page on the slider that loads through the black hole (no clamping, ICMP dropped): 1000 B. */
export const LARGEST_THROUGH_BLACK_HOLE = (() => {
  let largest = 0;
  for (
    let bytes = PAGE_BYTES_RANGE.min;
    bytes <= PAGE_BYTES_RANGE.max;
    bytes += PAGE_BYTES_RANGE.step
  ) {
    if (loads({ clamp: false, icmpFiltered: true, responseBytes: bytes })) largest = bytes;
  }
  return largest;
})();

const en = (n: number) => n.toLocaleString('en');
const ja = (n: number) => n.toLocaleString('ja');

export function pppoeChallenges(setup: TransferSetup): Challenge[] {
  const run = transfer(setup);
  const mtu = linkMtu('pppoe');
  const unclamped = transfer({ ...setup, clamp: false });
  const icmpDelivered = run.packets.filter((p) => p.kind === 'icmp' && p.fate === 'delivered');
  const resends = run.packets.filter((p) => p.kind === 'resend');
  const resendBytes = resends.length > 0 ? Math.max(...resends.map((p) => p.ipBytes)) : 0;
  const bigger = setup.responseBytes + PAGE_BYTES_RANGE.step;
  const blackHole = { clamp: false, icmpFiltered: true } as const;
  const biggerRun =
    bigger <= PAGE_BYTES_RANGE.max ? transfer({ ...blackHole, responseBytes: bigger }) : null;

  // 1. ICMP still dropped, the full page, and it loads: only clamping can do it.
  const clampFixes = setup.icmpFiltered && setup.responseBytes >= ASKED_PAGE_BYTES && run.completed;

  // 2. No clamping, the full page, and it loads: PMTUD must work, so ICMP has to arrive.
  const pmtudFixes = !setup.clamp && setup.responseBytes >= ASKED_PAGE_BYTES && run.completed;

  // 3. Through the black hole, the largest page that still loads.
  const largestThrough =
    !setup.clamp &&
    setup.icmpFiltered &&
    run.completed &&
    biggerRun !== null &&
    !biggerRun.completed;

  const firstPacket = (r: typeof run) => r.firstSegment + 40;

  return [
    {
      id: 'clamp-fixes',
      goal: {
        en: `Keep the firewall dropping ICMP and the page at ${en(ASKED_PAGE_BYTES)} bytes or more, and make the page load.`,
        ja: `ファイアウォールが ICMP を捨てるまま、ページも ${ja(ASKED_PAGE_BYTES)} バイト以上のまま、ページが表示されるようにしてください。`,
      },
      hint: {
        en: 'The server never learns the link is smaller. Who else could tell it how big to make its packets, before the first data packet is sent?',
        ja: 'サーバは、リンクが小さいことを知る手段がありません。最初のデータを送る前に、パケットの大きさをサーバに伝えられるのは誰でしょう。',
      },
      reached: clampFixes,
      why: {
        en: `The browser announced MSS ${run.announcedMss}, but the home router rewrote it in the SYN, so the server sees MSS ${run.serverSeesMss} and sends ${firstPacket(run)}-byte packets, within the ${mtu}-byte PPPoE link: ${run.dropped} dropped, and no ICMP was needed. Without clamping the server would send ${firstPacket(unclamped)}-byte packets and ${unclamped.dropped} would be dropped.`,
        ja: `ブラウザは MSS ${run.announcedMss} を伝えましたが、家のルータが SYN の中で書き換えたので、サーバには MSS ${run.serverSeesMss} が見えます。サーバは ${firstPacket(run)} バイトのパケットで送り、${mtu} バイトの PPPoE リンクに収まります。捨てられるのは ${run.dropped} 個で、ICMP は要りませんでした。クランプがなければ、サーバは ${firstPacket(unclamped)} バイトのパケットで送り、${unclamped.dropped} 個が捨てられます。`,
      },
    },
    {
      id: 'pmtud-fixes',
      goal: {
        en: `Without MSS clamping, with the page at ${en(ASKED_PAGE_BYTES)} bytes or more, make the page load.`,
        ja: `MSS クランプを使わず、ページも ${ja(ASKED_PAGE_BYTES)} バイト以上のまま、ページが表示されるようにしてください。`,
      },
      hint: {
        en: 'The provider’s router already knows the packet was too big and says so. What stops that message reaching the server?',
        ja: '事業者側のルータは、パケットが大きすぎたことに気づいて知らせています。その知らせがサーバに届かないのはなぜでしょう。',
      },
      reached: pmtudFixes,
      why: {
        en: `${run.dropped} packets of ${firstPacket(run)} bytes were dropped, but ${icmpDelivered.length} ICMP “fragmentation needed” messages reached the server and told it the link carries ${mtu} bytes. It resent the lost data in packets of at most ${resendBytes} bytes, one round trip later (${run.extraRoundTrips} extra).`,
        ja: `${firstPacket(run)} バイトのパケットが ${run.dropped} 個捨てられましたが、ICMP「分割が必要」が ${icmpDelivered.length} 個サーバに届き、リンクが ${mtu} バイトまでだと伝えました。サーバは失われたデータを最大 ${resendBytes} バイトのパケットで再送し、${run.extraRoundTrips} 往復ぶん遅れて表示されます。`,
      },
    },
    {
      id: 'largest-through',
      goal: {
        en: 'With no clamping and the firewall dropping ICMP (the black hole), find the largest page that still loads.',
        ja: 'クランプなし、ファイアウォールが ICMP を捨てる（ブラックホールの）まま、それでも表示される最も大きいページを見つけてください。',
      },
      hint: {
        en: 'A page loads if every one of its packets fits the link. How big is the first packet the server sends, for a given page?',
        ja: 'ページが表示されるのは、そのパケットがすべてリンクに収まるときです。ページの大きさによって、サーバが最初に送るパケットは何バイトになりますか。',
      },
      reached: largestThrough,
      why: {
        en: `A ${en(setup.responseBytes)}-byte page goes in one ${setup.responseBytes + 40}-byte packet (40 bytes of IPv4 and TCP headers), within ${mtu}. A ${en(bigger)}-byte page starts with a ${biggerRun ? firstPacket(biggerRun) : 0}-byte packet: the server fills a segment up to MSS ${run.serverSeesMss}, the packet is too big, and without ICMP it is never resent smaller.`,
        ja: `${ja(setup.responseBytes)} バイトのページは、${setup.responseBytes + 40} バイト（IPv4 と TCP のヘッダ 40 バイト込み）のパケット 1 個で送られ、${mtu} に収まります。${ja(bigger)} バイトのページは ${biggerRun ? firstPacket(biggerRun) : 0} バイトのパケットから始まります。サーバは MSS ${run.serverSeesMss} いっぱいまで詰めるのでパケットが大きすぎ、ICMP が届かないので小さくして再送されることもありません。`,
      },
      // Tolerance 0: answers sit on the slider's 500-byte grid, and the
      // one-step-larger answer (1500 B) is exactly the naive mistake of
      // forgetting PPPoE's 8 bytes, so any slack would hide it.
      estimate: {
        unit: { en: 'bytes', ja: 'バイト' },
        value: LARGEST_THROUGH_BLACK_HOLE,
        tolerance: 0,
        question: {
          en: `First, estimate: through the black hole, what is the largest page, in bytes, that still loads? (The slider runs from ${en(PAGE_BYTES_RANGE.min)} to ${en(PAGE_BYTES_RANGE.max)} bytes in ${PAGE_BYTES_RANGE.step}-byte steps.)`,
          ja: `まず予想：ブラックホールのままで表示される最も大きいページは何バイト？（スライダーは ${ja(PAGE_BYTES_RANGE.min)}〜${ja(PAGE_BYTES_RANGE.max)} バイト、${PAGE_BYTES_RANGE.step} バイト刻み）`,
        },
        gapLow: {
          en: `Smaller than needed: a ${en(LARGEST_THROUGH_BLACK_HOLE)}-byte page is one ${LARGEST_THROUGH_BLACK_HOLE + 40}-byte packet, which fits the ${mtu}-byte link, so it loads too.`,
          ja: `必要より小さい値です。${ja(LARGEST_THROUGH_BLACK_HOLE)} バイトのページは ${LARGEST_THROUGH_BLACK_HOLE + 40} バイトのパケット 1 個で、${mtu} バイトのリンクに収まるので、これも表示されます。`,
        },
        gap: {
          en: `Each packet carries 40 bytes of IPv4 and TCP headers, and the link takes only ${mtu} bytes (PPPoE’s 8 bytes come out of the 1,500), so a page loads only if it fits in one packet of ${mtu} − 40 = ${mtu - 40} bytes of data. On the slider that is ${en(LARGEST_THROUGH_BLACK_HOLE)}. A ${en(LARGEST_THROUGH_BLACK_HOLE + PAGE_BYTES_RANGE.step)}-byte page is sent as a ${transfer({ ...blackHole, responseBytes: LARGEST_THROUGH_BLACK_HOLE + PAGE_BYTES_RANGE.step }).firstSegment + 40}-byte packet and is lost.`,
          ja: `パケットには IPv4 と TCP のヘッダが 40 バイト付き、リンクが運べるのは ${mtu} バイトだけです（1,500 のうち 8 バイトは PPPoE が使います）。だからページが表示されるのは、${mtu} − 40 = ${mtu - 40} バイトのデータ 1 個に収まるときだけで、スライダーでは ${ja(LARGEST_THROUGH_BLACK_HOLE)} です。${ja(LARGEST_THROUGH_BLACK_HOLE + PAGE_BYTES_RANGE.step)} バイトのページは ${transfer({ ...blackHole, responseBytes: LARGEST_THROUGH_BLACK_HOLE + PAGE_BYTES_RANGE.step }).firstSegment + 40} バイトのパケットで送られ、失われます。`,
        },
      },
    },
  ];
}
