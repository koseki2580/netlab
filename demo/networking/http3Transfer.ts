/**
 * The HTTP/3 lesson's transfer in words (REQ-530..532): the frames sent in
 * order, the one whose packet is lost and its retransmission, the same loss
 * under HTTP/2 over one TCP connection, and a brief built from the chosen
 * stream. Everything is read from the HTTP/3 model's run (http3Run) and the
 * connection-wide order of the rule-break model (http3RunWith), so the page
 * and the challenges never disagree.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { http3Run } from './http3Challenges';
import { http3RunWith } from './http3RuleBreak';

export type FrameKind = 'sent' | 'lost' | 'resent';
export type StreamStatus = 'complete' | 'stalled';

export interface FrameStep {
  readonly kind: FrameKind;
  readonly frame: 'SETTINGS' | 'HEADERS' | 'DATA';
  /** null for the control stream. */
  readonly streamId: bigint | null;
  readonly path: string | null;
}

/**
 * The frames in the order they are sent: SETTINGS on the control stream, then
 * each response's HEADERS and DATA in stream order (as the model's
 * annotations list them). The lost stream's DATA is marked lost where it was
 * sent, and sent again after the last frame — QUIC resends the data in a new
 * packet once it declares the old one lost.
 */
export function http3FrameSteps(lost: bigint | null): FrameStep[] {
  const steps: FrameStep[] = [{ kind: 'sent', frame: 'SETTINGS', streamId: null, path: null }];
  for (const stream of http3Run(lost).streams) {
    const on = { streamId: stream.id, path: stream.path };
    steps.push({ kind: 'sent', frame: 'HEADERS', ...on });
    steps.push({ kind: stream.id === lost ? 'lost' : 'sent', frame: 'DATA', ...on });
  }
  const lostStep = steps.find((step) => step.kind === 'lost');
  if (lostStep) steps.push({ ...lostStep, kind: 'resent' });
  return steps;
}

export function frameStepText(step: FrameStep): Bilingual {
  if (step.streamId === null)
    return { en: `${step.frame} on the control stream`, ja: `制御ストリームで ${step.frame}` };
  const id = String(step.streamId);
  const base = {
    en: `Stream ${id} (${step.path}): response ${step.frame}`,
    ja: `ストリーム ${id}（${step.path}）：応答の ${step.frame}`,
  };
  if (step.kind === 'lost')
    return { en: `${base.en} — packet lost`, ja: `${base.ja} — パケットが失われる` };
  if (step.kind === 'resent')
    return {
      en: `${base.en} sent again in a new packet (retransmission)`,
      ja: `${base.ja} を新しいパケットで送り直す（再送）`,
    };
  return base;
}

export interface ComparisonRow {
  readonly path: string;
  /** The HTTP/3 (QUIC) stream ID; HTTP/2 numbers its streams 1, 3, 5, 7 instead. */
  readonly h3Id: bigint;
  readonly h3: StreamStatus;
  readonly h2: StreamStatus;
}

/**
 * Each request's fate under HTTP/3 (per-stream order) and under HTTP/2 over
 * one TCP connection (one order for all bytes: every response sent from the
 * lost one on waits for the resend — head-of-line blocking).
 */
export function http2Comparison(lost: bigint | null): ComparisonRow[] {
  const h3 = http3RunWith(lost, true).streams;
  const h2 = http3RunWith(lost, false).streams;
  return h3.map((stream, index) => ({
    path: stream.path,
    h3Id: stream.id,
    h3: stream.status,
    h2: h2[index]!.status,
  }));
}

const listEn = (ids: readonly string[]) =>
  ids.length <= 1 ? ids.join('') : `${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]}`;

/** The brief's second sentence: the loss the learner chose (or none), and what it did once it has `ran` (REQ-656). */
export function http3Brief(lost: bigint | null, ran: boolean): Bilingual {
  const intro = {
    en: 'The four requests use stream IDs 0, 4, 8 and 12: streams the client opens for a request and its response take IDs whose last two bits are 00, so they count up in fours.',
    ja: '4 つのリクエストのストリーム ID は 0・4・8・12 です。クライアントが開く「リクエストと応答用」のストリームは ID の下位 2 ビットが 00 と決まっているため、4 ずつ増えます。',
  };
  const run = http3Run(lost);
  const stalled = run.streams.find((stream) => stream.status === 'stalled');
  if (lost === null || !stalled)
    return {
      en: `${intro.en} No packet is lost yet: choose a stream below to lose one of its packets, then press Run.`,
      ja: `${intro.ja} まだパケットは失われていません。下でパケットを失うストリームを選び、「実行」を押してください。`,
    };
  if (!ran)
    return {
      en: `${intro.en} The loss hits stream ${String(stalled.id)} (${stalled.path}). Which requests will have to wait for the resend? Decide, then press Run.`,
      ja: `${intro.ja} ロスはストリーム ${String(stalled.id)}（${stalled.path}）に当たります。再送を待つことになるのはどのリクエストでしょう？決めてから「実行」を押してください。`,
    };
  const others = run.streams
    .filter((stream) => stream.status === 'complete')
    .map((stream) => String(stream.id));
  return {
    en: `${intro.en} The loss here hits stream ${String(stalled.id)} (${stalled.path}); it waits for the lost data to be sent again, while ${listEn(others)} complete without waiting.`,
    ja: `${intro.ja} ここでのロスはストリーム ${String(stalled.id)}（${stalled.path}）に当たり、${String(stalled.id)} は失われたデータの再送を待ちますが、${others.join('・')} は待たずに完了します。`,
  };
}
