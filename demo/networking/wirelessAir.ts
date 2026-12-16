/**
 * The air of the wireless lesson (REQ-664): Station A and Station B each have a
 * frame for the AP, and one model works out who sends when.
 *
 * The rules are the 802.11 DCF's (IEEE 802.11-2020 §10.3): a station listens
 * until the channel it HEARS has been idle for a DIFS, then sends; the AP
 * answers a frame it could read with an ACK one SIFS later; with RTS/CTS the
 * sender asks first, and the CTS, heard by every station near the AP, says how
 * long the channel is taken (the NAV). The times are those of OFDM at 2.4 GHz:
 * slot 9 µs, SIFS 10 µs, DIFS = SIFS + 2 slots = 28 µs, a 1500-byte frame at
 * 54 Mb/s about 248 µs, and 28 µs for an RTS, CTS or ACK at 24 Mb/s.
 *
 * Simplified: the 6 µs signal extension of OFDM at 2.4 GHz is left out, a
 * station that had to wait backs off a fixed 3 slots, and a collision is not
 * sent again.
 */

export type StationId = 'A' | 'B';
export type AirKind = 'rts' | 'cts' | 'data' | 'ack';

export const SLOT_US = 9;
export const SIFS_US = 10;
export const DIFS_US = SIFS_US + 2 * SLOT_US;
export const BACKOFF_US = 3 * SLOT_US;
export const DATA_US = 248;
export const CONTROL_US = 28;
/** A is ready at once; B's frame comes while A is already sending. */
export const READY_US: Readonly<Record<StationId, number>> = { A: 0, B: 100 };

export interface AirSettings {
  readonly bHearsA: boolean;
  readonly rtsCts: boolean;
  /** Listen before talk; off only for the lesson's rule break (REQ-451). */
  readonly carrierSense: boolean;
}

export interface AirFrame {
  readonly from: StationId | 'AP';
  /** The station the exchange belongs to. */
  readonly of: StationId;
  readonly kind: AirKind;
  readonly start: number;
  readonly end: number;
  /** Another station's frame was on the air at the AP at the same time. */
  readonly lost: boolean;
}

export interface AirRun {
  readonly frames: readonly AirFrame[];
  /** While B keeps quiet because of what it heard: A's frame, or the CTS's NAV. */
  readonly bWaits: { readonly start: number; readonly end: number; readonly nav: boolean } | null;
  /** Stations whose data the AP could not read. */
  readonly collided: readonly StationId[];
  readonly delivered: readonly StationId[];
  /** When the last frame ends, µs. */
  readonly endUs: number;
}

/** A station's whole exchange starting at `at`, as it goes when nothing disturbs it. */
function exchange(of: StationId, at: number, rtsCts: boolean): AirFrame[] {
  const frames: AirFrame[] = [];
  let now = at;
  const add = (from: AirFrame['from'], kind: AirKind, us: number) => {
    frames.push({ from, of, kind, start: now, end: now + us, lost: false });
    now += us + SIFS_US;
  };
  if (rtsCts) {
    add(of, 'rts', CONTROL_US);
    add('AP', 'cts', CONTROL_US);
  }
  add(of, 'data', DATA_US);
  add('AP', 'ack', CONTROL_US);
  return frames;
}

export function runAir(settings: AirSettings): AirRun {
  const a = exchange('A', READY_US.A + DIFS_US, settings.rtsCts);
  const aEnd = a[a.length - 1]!.end;
  const cts = a.find((frame) => frame.kind === 'cts');
  // What tells B to wait: hearing A itself, or else the AP's CTS.
  const heardByEar = settings.carrierSense && settings.bHearsA;
  const heardByNav = settings.carrierSense && cts !== undefined && cts.end <= READY_US.B + DIFS_US;
  const waits = heardByEar || heardByNav;
  const bStart = waits ? aEnd + DIFS_US + BACKOFF_US : READY_US.B + DIFS_US;
  const b = exchange('B', bStart, settings.rtsCts);
  const overlap = (x: AirFrame, y: AirFrame) => x.start < y.end && y.start < x.end;

  if (a.every((x) => b.every((y) => !overlap(x, y)))) {
    const frames = [...a, ...b];
    return {
      frames,
      bWaits: { start: READY_US.B, end: bStart, nav: !heardByEar },
      collided: [],
      delivered: ['A', 'B'],
      endUs: Math.max(...frames.map((frame) => frame.end)),
    };
  }
  // Both on the air at the AP: it reads neither, so it answers neither. B's
  // exchange stops at its first frame, which nobody answers.
  const bFirst = b[0]!;
  const sent = [...a.filter((frame) => frame.kind !== 'ack'), bFirst];
  const frames = sent.map((frame) => ({
    ...frame,
    lost: sent.some((other) => other.of !== frame.of && overlap(frame, other)),
  }));
  return {
    frames,
    bWaits: null,
    collided: ['A', 'B'],
    delivered: [],
    endUs: Math.max(...frames.map((frame) => frame.end)),
  };
}

// ── Joining the network ───────────────────────────────────────────────────────

/** IEEE 802.11-2020 §11.3: what a station may send depends on its state with the AP. */
export type JoinState = 1 | 2 | 3 | 4;

export interface JoinStep {
  readonly id: string;
  readonly from: 'AP' | 'Station A';
  readonly name: { readonly en: string; readonly ja: string };
  readonly says: { readonly en: string; readonly ja: string };
  /** The station's state once this frame has been answered or received. */
  readonly state: JoinState;
}

const AP = 'AP' as const;
const STA = 'Station A' as const;

export const JOIN_STEPS: readonly JoinStep[] = [
  {
    id: 'beacon',
    from: AP,
    state: 1,
    name: { en: 'Beacon', ja: 'ビーコン' },
    says: {
      en: '“netlab-wifi is here, on channel 6, with WPA2.” Sent about every 100 ms.',
      ja: '「netlab-wifi はここ、チャネル 6、WPA2 です」。約 100 ms ごとに送られます。',
    },
  },
  {
    id: 'auth-request',
    from: STA,
    state: 1,
    name: { en: 'Authentication request', ja: '認証リクエスト' },
    says: {
      en: '“May I talk to you?” Open System: no password is checked yet.',
      ja: '「話してもいいですか」。Open System なので、まだパスワードは確かめません。',
    },
  },
  {
    id: 'auth-response',
    from: AP,
    state: 2,
    name: { en: 'Authentication response', ja: '認証レスポンス' },
    says: { en: '“Yes.”', ja: '「どうぞ」。' },
  },
  {
    id: 'assoc-request',
    from: STA,
    state: 2,
    name: { en: 'Association request', ja: 'アソシエーションリクエスト' },
    says: {
      en: '“Let me join; these are the rates and the security I support.”',
      ja: '「参加させてください。使える速度とセキュリティはこれです」。',
    },
  },
  {
    id: 'assoc-response',
    from: AP,
    state: 3,
    name: { en: 'Association response', ja: 'アソシエーションレスポンス' },
    says: {
      en: '“You are in; your association ID is 1.” Data is still blocked.',
      ja: '「参加しました。アソシエーション ID は 1 です」。データはまだ通しません。',
    },
  },
  {
    id: 'm1',
    from: AP,
    state: 3,
    name: { en: 'M1 (EAPOL-Key)', ja: 'M1（EAPOL-Key）' },
    says: {
      en: 'A random number from the AP (ANonce). The station can now work out the session key.',
      ja: 'AP の乱数（ANonce）。これで端末はセッション鍵を計算できます。',
    },
  },
  {
    id: 'm2',
    from: STA,
    state: 3,
    name: { en: 'M2 (EAPOL-Key)', ja: 'M2（EAPOL-Key）' },
    says: {
      en: 'The station’s random number (SNonce), signed with the session key: proof it knows the password, which itself is never sent.',
      ja: '端末の乱数（SNonce）に、セッション鍵で作った署名（MIC）を付けます。パスワードを知っている証明で、パスワード自体は送りません。',
    },
  },
  {
    id: 'm3',
    from: AP,
    state: 3,
    name: { en: 'M3 (EAPOL-Key)', ja: 'M3（EAPOL-Key）' },
    says: {
      en: 'The AP proves it knows the password too, and hands over the key for broadcasts.',
      ja: 'AP もパスワードを知っていることを示し、ブロードキャスト用の鍵を渡します。',
    },
  },
  {
    id: 'm4',
    from: STA,
    state: 4,
    name: { en: 'M4 (EAPOL-Key)', ja: 'M4（EAPOL-Key）' },
    says: { en: '“Keys installed.”', ja: '「鍵を入れました」。' },
  },
];

/** After `done` frames: the 802.11 state, and whether the AP lets data through. */
export function joinProgress(done: number): { readonly state: JoinState; readonly data: boolean } {
  const state = done === 0 ? 1 : JOIN_STEPS[Math.min(done, JOIN_STEPS.length) - 1]!.state;
  return { state, data: state === 4 };
}
