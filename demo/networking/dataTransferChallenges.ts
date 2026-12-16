/**
 * Challenges for the data-transfer lesson (REQ-449, REQ-450): goals reached by
 * choosing the message and the chunk size, then starting a transfer. Each is
 * checked against what the simulator's transfer pipeline did on the learner's
 * last transfer — how many chunks it cut, their sizes, whether every one
 * arrived and the checksum matched — not against a model of the controls.
 */
import type { Bilingual, Challenge } from '../components/LessonChallenges';
import type { FailureState } from '../../src/types/failure';
import type { TransferChunk, TransferMessage } from '../../src/types/transfer';
import { simChallenge } from './simChallengeKit';

/** The message the lesson starts with. */
export const DEFAULT_PAYLOAD = 'Hello, this is a test message from Server A to Server B!';
/** Who sends to whom. */
export const TRANSFER_SRC = 'server-a';
export const TRANSFER_DST = 'server-b';
/** The chunk-size field's range, in bytes. */
export const CHUNK_SIZE_MIN = 50;
export const CHUNK_SIZE_MAX = 5000;
/** The longest message, in characters, the multibyte challenge accepts. */
export const MULTIBYTE_CHAR_LIMIT = 60;
/** How many chunks the multibyte challenge asks for. */
export const MULTIBYTE_CHUNKS = 3;

type StartTransfer = (
  srcNodeId: string,
  dstNodeId: string,
  payload: string,
  options: { chunkSize: number; chunkDelay: number; failureState?: FailureState },
) => Promise<TransferMessage>;

/** "▶ Start Transfer", called by the page and by the tests alike. */
export function transferMessage(
  start: StartTransfer,
  payload: string,
  chunkSize: number,
  failureState: FailureState | undefined,
  chunkDelay = 100,
): Promise<TransferMessage> {
  return start(TRANSFER_SRC, TRANSFER_DST, payload, {
    chunkSize,
    chunkDelay,
    ...(failureState ? { failureState } : {}),
  });
}

/** The learner's last transfer, as the pipeline left it. */
export interface TransferObservation {
  readonly transfer: TransferMessage | null;
  readonly chunks: readonly TransferChunk[];
}

const utf8Bytes = (text: string) => new TextEncoder().encode(text).length;
const characters = (text: string) => [...text].length;

/** The largest chunk size that still cuts the lesson's message in two: one byte left over. */
export const LARGEST_TWO_CHUNK_SIZE = utf8Bytes(DEFAULT_PAYLOAD) - 1;

interface Chunked {
  readonly chars: number;
  readonly bytes: number;
  readonly sizes: readonly number[];
}

/** A finished transfer that arrived whole, checksum verified. */
function arrivedWhole(observation: TransferObservation): Chunked | null {
  const { transfer, chunks } = observation;
  if (transfer?.status !== 'delivered') return null;
  if (chunks.length === 0 || chunks.some((chunk) => chunk.state !== 'delivered')) return null;
  const payload = transfer.payloadData ?? '';
  return {
    chars: characters(payload),
    bytes: transfer.payloadSizeBytes,
    sizes: chunks.map((chunk) => chunk.sizeBytes),
  };
}

function cutInTwoWithOneLeft(observation: TransferObservation): Chunked | null {
  const whole = arrivedWhole(observation);
  if (!whole || observation.transfer?.payloadData !== DEFAULT_PAYLOAD) return null;
  return whole.sizes.length === 2 && whole.sizes[1] === 1 ? whole : null;
}

function shortButManyChunks(observation: TransferObservation): Chunked | null {
  const whole = arrivedWhole(observation);
  if (!whole) return null;
  return whole.chars <= MULTIBYTE_CHAR_LIMIT && whole.sizes.length >= MULTIBYTE_CHUNKS
    ? whole
    : null;
}

const BYTES = { en: 'bytes', ja: 'バイト' };

export function dataTransferChallenges(observation: TransferObservation): Challenge[] {
  const defaultBytes = utf8Bytes(DEFAULT_PAYLOAD);
  return [
    {
      ...simChallenge({
        id: 'largest-two-chunks',
        goal: {
          en: 'With the lesson’s original message, find the largest chunk size that still cuts it into two chunks, and send it whole.',
          ja: 'レッスン最初のメッセージのまま、2 つのチャンクに分かれる最大のチャンクサイズを見つけ、まるごと届けてください。',
        },
        hint: {
          en: 'A chunk takes up to the chunk size in bytes, and the next chunk starts with what is left. How much has to be left for a second chunk?',
          ja: '1 つのチャンクはチャンクサイズのバイト数まで取り、残りから次のチャンクが始まります。2 つ目のチャンクができるには、何バイト残ればよいでしょうか？',
        },
        placeholder: {
          en: 'The message is cut into chunks of at most the chunk size, in bytes; the last chunk carries whatever is left.',
          ja: 'メッセージはチャンクサイズ（バイト）以下のチャンクに切られ、最後のチャンクは残りを運びます。',
        },
        facts: cutInTwoWithOneLeft(observation),
        why: ({ bytes, sizes }) => ({
          en: `The message is ${bytes} bytes. With chunks of up to ${sizes[0]} bytes, the first carries ${sizes[0]} and the second the ${sizes[1]} byte left over: ${sizes.join(' + ')} = ${bytes}. One byte larger and all ${bytes} bytes fit in one chunk, so ${sizes[0]} is the largest size that still needs two. Server B put the two back together in order and the checksum matched.`,
          ja: `メッセージは ${bytes} バイトです。最大 ${sizes[0]} バイトのチャンクなら、1 つ目が ${sizes[0]} バイト、2 つ目が残りの ${sizes[1]} バイトを運びます（${sizes.join(' + ')} = ${bytes}）。1 バイト大きくすると ${bytes} バイトすべてが 1 つに収まるので、2 つに分かれる最大は ${sizes[0]} です。Server B は 2 つを順番どおりに組み立て直し、チェックサムも一致しました。`,
        }),
      }),
      estimate: {
        unit: BYTES,
        value: LARGEST_TWO_CHUNK_SIZE,
        // Zero: the answer is the message's length minus one, which a correct
        // count gives exactly; one byte more already fits it in one chunk.
        tolerance: 0,
        question: {
          en: `First, estimate: the original message is ${defaultBytes} bytes. What is the largest chunk size, in bytes, that still cuts it into two chunks? (The field takes ${CHUNK_SIZE_MIN}–${CHUNK_SIZE_MAX}.)`,
          ja: `まず予想：最初のメッセージは ${defaultBytes} バイトです。2 つのチャンクに分かれる最大のチャンクサイズは何バイト？（入力できるのは ${CHUNK_SIZE_MIN}〜${CHUNK_SIZE_MAX}）`,
        },
        gapLow: {
          en: `Smaller than needed: any size from ${CHUNK_SIZE_MIN} to ${LARGEST_TWO_CHUNK_SIZE} cuts the ${defaultBytes} bytes in two. The largest leaves exactly one byte for the second chunk: ${LARGEST_TWO_CHUNK_SIZE} + 1 = ${defaultBytes}.`,
          ja: `必要より小さい値です。${CHUNK_SIZE_MIN}〜${LARGEST_TWO_CHUNK_SIZE} のどれでも ${defaultBytes} バイトは 2 つに分かれます。最大なのは、2 つ目にちょうど 1 バイトが残るときです（${LARGEST_TWO_CHUNK_SIZE} + 1 = ${defaultBytes}）。`,
        },
        gapHigh: {
          en: `Too large: with ${defaultBytes} bytes per chunk or more, the whole ${defaultBytes}-byte message fits in one chunk. A second chunk needs at least one byte left over, so the largest size is ${defaultBytes} − 1 = ${LARGEST_TWO_CHUNK_SIZE}.`,
          ja: `大きすぎます。チャンクが ${defaultBytes} バイト以上なら、${defaultBytes} バイトのメッセージ全体が 1 つに収まります。2 つ目のチャンクには最低 1 バイトの残りが必要なので、最大は ${defaultBytes} − 1 = ${LARGEST_TWO_CHUNK_SIZE} です。`,
        },
        gap: {
          en: `The second chunk needs only one byte left over: ${defaultBytes} − 1 = ${LARGEST_TWO_CHUNK_SIZE}.`,
          ja: `2 つ目のチャンクに必要な残りは 1 バイトだけです：${defaultBytes} − 1 = ${LARGEST_TWO_CHUNK_SIZE}。`,
        },
      },
    },
    simChallenge({
      id: 'multibyte-chunks',
      goal: {
        en: `Write a message of at most ${MULTIBYTE_CHAR_LIMIT} characters that travels in ${MULTIBYTE_CHUNKS} or more chunks, and arrives whole.`,
        ja: `${MULTIBYTE_CHAR_LIMIT} 文字以内のメッセージを、${MULTIBYTE_CHUNKS} つ以上のチャンクに分けて送り、まるごと届けてください。`,
      },
      hint: {
        en: `The chunk size is never below ${CHUNK_SIZE_MIN}. It is counted in one unit, the ${MULTIBYTE_CHAR_LIMIT}-character limit in another. Does every character take the same room?`,
        ja: `チャンクサイズは ${CHUNK_SIZE_MIN} より小さくできません。チャンクサイズと ${MULTIBYTE_CHAR_LIMIT} 文字の上限は、別の単位で数えています。どの文字も同じ大きさでしょうか？`,
      },
      placeholder: {
        en: 'Chunks are cut by bytes, not by characters.',
        ja: 'チャンクは文字数ではなくバイト数で切られます。',
      },
      facts: shortButManyChunks(observation),
      // RFC 3629 §3: UTF-8 encodes a character in 1 to 4 bytes (ASCII in 1).
      why: ({ chars, bytes, sizes }) => ({
        en: `Your ${chars} characters are ${bytes} bytes in UTF-8, where a character outside ASCII takes 2 to 4 bytes. The chunk size counts bytes, so the message went in ${sizes.length} chunks of ${sizes.join(', ')} bytes. A chunk never splits a character, which is why one may carry a little less than the chunk size. Even ${MULTIBYTE_CHAR_LIMIT} ASCII characters are only ${MULTIBYTE_CHAR_LIMIT} bytes: two chunks at most.`,
        ja: `${chars} 文字は UTF-8 で ${bytes} バイトです。ASCII 以外の文字は 1 文字 2〜4 バイトになります。チャンクサイズはバイトで数えるので、メッセージは ${sizes.join('、')} バイトの ${sizes.length} つのチャンクで送られました。チャンクは文字の途中では切らないので、チャンクサイズより少し小さいチャンクもあります。ASCII だけなら ${MULTIBYTE_CHAR_LIMIT} 文字でも ${MULTIBYTE_CHAR_LIMIT} バイトで、2 つまでにしかなりません。`,
      }),
    }),
  ];
}

// ── Predict first (REQ-655) ──────────────────────────────────────────────────

export type TransferOutcome = 'whole' | 'part' | 'none';

/** How much of the message arrived, or undefined while nothing has been sent. */
export function transferOutcome({
  transfer,
  chunks,
}: TransferObservation): TransferOutcome | undefined {
  if (!transfer || chunks.length === 0) return undefined;
  const delivered = chunks.filter((chunk) => chunk.state === 'delivered').length;
  if (delivered === chunks.length) return 'whole';
  return delivered === 0 ? 'none' : 'part';
}

export const TRANSFER_OPTIONS = [
  { id: 'whole', label: { en: 'The whole message arrives', ja: 'メッセージ全体が届く' } },
  { id: 'part', label: { en: 'Only some of the chunks arrive', ja: '一部のチャンクだけが届く' } },
  { id: 'none', label: { en: 'Nothing arrives', ja: '何も届かない' } },
] as const;

const NOT_RESENT = {
  en: 'This lesson’s chunks are not sent again: the receiver can only notice that they are missing. Over TCP the sender would resend what is not acknowledged.',
  ja: 'このレッスンのチャンクは再送されません。受信側は、足りないことに気づくだけです。TCP なら、確認応答のないデータを送信側が送り直します。',
};

/** Why that much arrived, from the chunks the pipeline sent. */
export function transferWhy(observation: TransferObservation): Bilingual | undefined {
  const { transfer, chunks } = observation;
  const total = chunks.length;
  const delivered = chunks.filter((chunk) => chunk.state === 'delivered').length;
  switch (transferOutcome(observation)) {
    case undefined:
      return undefined;
    case 'whole':
      return {
        en: `The ${transfer!.payloadSizeBytes} bytes went as ${total} ${total === 1 ? 'chunk' : 'chunks'}, each in its own packet. Every one arrived, so the receiver put them in order and the checksum of the result matched.`,
        ja: `${transfer!.payloadSizeBytes} バイトを ${total} 個のチャンクに分け、1 つずつ別のパケットで送りました。すべて届いたので、受信側が順番どおりに並べ直し、チェックサムも一致しました。`,
      };
    case 'part':
      return {
        en: `${delivered} of ${total} chunks arrived, so the message cannot be put together. ${NOT_RESENT.en}`,
        ja: `${total} 個のうち ${delivered} 個だけが届いたので、メッセージは復元できません。${NOT_RESENT.ja}`,
      };
    case 'none':
      return {
        en: `All ${total} ${total === 1 ? 'chunk' : 'chunks'} took the same way and were lost at the same place. ${NOT_RESENT.en}`,
        ja: `${total} 個のチャンクはすべて同じ道を通り、同じ場所で失われました。${NOT_RESENT.ja}`,
      };
  }
}
