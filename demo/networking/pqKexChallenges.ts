/**
 * The post-quantum key-exchange lesson's challenges (REQ-449, REQ-450): goals
 * reached with the "everything else in the ClientHello" slider. Every
 * `reached` and every number in `why` comes from the model in pqKex.ts.
 *
 * FIPS 203 Table 3: an ML-KEM-768 encapsulation key is 1184 bytes. RFC 7748
 * §6.1: an X25519 public key is 32 bytes. draft-ietf-tls-ecdhe-mlkem §3: the
 * X25519MLKEM768 client share is the ML-KEM-768 encapsulation key followed by
 * the X25519 public key, 1216 bytes.
 */
import type { Challenge } from '../components/LessonChallenges';
import { CLIENT_HELLO_REST, MSS, SHARE, clientHelloBytes, segmentsFor, type Group } from './pqKex';

/** The "everything else in the ClientHello" slider, bytes. */
export const REST_RANGE = { min: 200, max: 800, step: 4 } as const;

const RESTS: number[] = [];
for (let b = REST_RANGE.min; b <= REST_RANGE.max; b += REST_RANGE.step) RESTS.push(b);

const fitsOne = (group: Group, rest: number) => segmentsFor(clientHelloBytes(group, rest)) === 1;
const largestFitting = (group: Group) => [...RESTS].reverse().find((rest) => fitsOne(group, rest))!;

/** The largest offered rest that keeps the hybrid ClientHello in one segment (REQ-450). */
export const HYBRID_LARGEST_REST = largestFitting('x25519mlkem768');
/** The same for ML-KEM-768 alone. */
const MLKEM_LARGEST_REST = largestFitting('mlkem768');

const HYBRID = SHARE.x25519mlkem768.client;
const MLKEM = SHARE.mlkem768.client;
const X25519 = SHARE.x25519.client;

export function pqKexChallenges(rest: number): Challenge[] {
  const hybridBytes = clientHelloBytes('x25519mlkem768', rest);
  const mlkemBytes = clientHelloBytes('mlkem768', rest);
  const hybridReached = fitsOne('x25519mlkem768', rest) && rest === HYBRID_LARGEST_REST;
  const gapReached = fitsOne('mlkem768', rest) && !fitsOne('x25519mlkem768', rest);
  const next = HYBRID_LARGEST_REST + REST_RANGE.step;

  return [
    {
      id: 'hybrid-one-segment',
      goal: {
        en: `Find the largest size for everything else in the ClientHello that still lets the X25519MLKEM768 ClientHello fit one ${MSS}-byte segment.`,
        ja: `X25519MLKEM768 の ClientHello が ${MSS} バイトのセグメント 1 つに収まる、鍵の材料以外の部分のいちばん大きなサイズを見つけてください。`,
      },
      hint: {
        en: 'The segment holds the key share plus everything else. What exactly is in the hybrid’s share?',
        ja: 'セグメントには、鍵の材料とそれ以外のすべてが入ります。ハイブリッドの鍵の材料には、正確には何が入っているでしょう？',
      },
      reached: hybridReached,
      why: hybridReached
        ? {
            en: `${rest} B plus the hybrid share of ${HYBRID} B (ML-KEM-768’s ${MLKEM} B followed by X25519’s ${X25519} B) is ${hybridBytes} B, within ${MSS} B: one segment. ${next} B more would make ${clientHelloBytes('x25519mlkem768', next)} B, two segments. A typical browser’s ${CLIENT_HELLO_REST} B is far past it, which is why the hybrid ClientHello always arrives in two.`,
            ja: `${rest} B にハイブリッドの鍵の材料 ${HYBRID} B（ML-KEM-768 の ${MLKEM} B のあとに X25519 の ${X25519} B）を足すと ${hybridBytes} B で、${MSS} B 以内なのでセグメント 1 つです。${next} B にすると ${clientHelloBytes('x25519mlkem768', next)} B でセグメント 2 つになります。一般的なブラウザの ${CLIENT_HELLO_REST} B はこれを大きく超えるので、ハイブリッドの ClientHello はいつも 2 つに分かれて届きます。`,
          }
        : {
            en: 'Not yet: the hybrid ClientHello takes two segments, or a larger rest still fits one.',
            ja: 'まだです。ハイブリッドの ClientHello がセグメント 2 つになるか、もっと大きくてもまだ 1 つに収まります。',
          },
      // Tolerance one slider step (4 B). An estimate of 276 B counts only
      // ML-KEM's 1184 B and misses the 32 B of X25519 the hybrid also carries.
      estimate: {
        unit: { en: 'B', ja: 'B' },
        value: HYBRID_LARGEST_REST,
        tolerance: REST_RANGE.step,
        question: {
          en: `First, estimate: the largest rest of the ClientHello that keeps the hybrid in one ${MSS}-byte segment, in bytes?`,
          ja: `まず予想：ハイブリッドが ${MSS} バイトのセグメント 1 つに収まる、鍵の材料以外の部分のいちばん大きなサイズは何バイト？`,
        },
        gap: {
          en: `The hybrid sends both shares, one after the other: ML-KEM-768’s ${MLKEM} B and X25519’s ${X25519} B, ${HYBRID} B in all. ${MSS} − ${HYBRID} = ${HYBRID_LARGEST_REST} B is what is left; counting ML-KEM alone would leave ${MLKEM_LARGEST_REST} B.`,
          ja: `ハイブリッドは 2 つの鍵の材料を続けて送ります。ML-KEM-768 の ${MLKEM} B と X25519 の ${X25519} B で、合わせて ${HYBRID} B です。残りは ${MSS} − ${HYBRID} = ${HYBRID_LARGEST_REST} B です。ML-KEM だけを数えると ${MLKEM_LARGEST_REST} B になってしまいます。`,
        },
      },
    },
    {
      id: 'mlkem-fits-hybrid-not',
      goal: {
        en: 'Set the rest of the ClientHello so that ML-KEM-768 alone fits one segment, but the hybrid needs two.',
        ja: 'ML-KEM-768 だけなら 1 つのセグメントに収まり、ハイブリッドだと 2 つ必要になるように、鍵の材料以外の部分のサイズを決めてください。',
      },
      hint: {
        en: 'The two shares differ by one component. How many bytes is it?',
        ja: '2 つの鍵の材料のちがいは、部品 1 つ分です。それは何バイトでしょう？',
      },
      reached: gapReached,
      why: gapReached
        ? {
            en: `With ${rest} B, ML-KEM-768 alone makes ${mlkemBytes} B, one segment; the hybrid makes ${hybridBytes} B, over ${MSS} B. Only the ${X25519} B of X25519 separates them: any rest from ${HYBRID_LARGEST_REST + 1} B to ${MLKEM_LARGEST_REST} B does this. Those ${X25519} B buy protection if ML-KEM is ever broken.`,
            ja: `${rest} B だと、ML-KEM-768 だけなら ${mlkemBytes} B でセグメント 1 つ、ハイブリッドは ${hybridBytes} B で ${MSS} B を超えます。差は X25519 の ${X25519} B だけで、${HYBRID_LARGEST_REST + 1}〜${MLKEM_LARGEST_REST} B ならこうなります。この ${X25519} B が、ML-KEM が破られた場合の守りになります。`,
          }
        : {
            en: 'Not yet: both fit one segment, or both need two.',
            ja: 'まだです。どちらも 1 つに収まるか、どちらも 2 つ必要です。',
          },
    },
  ];
}
