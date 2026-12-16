/**
 * TC-3132: the data-transfer challenges (REQ-449, REQ-450) are reached only by
 * what the simulator's transfer pipeline did on the learner's transfer — the
 * chunks it cut and whether they all arrived — and the estimate is the chunk
 * size a real transfer reaches the goal with.
 */
import { describe, expect, it } from 'vitest';
import { DataTransferController } from '../../src/simulation/DataTransferController';
import { dataTransferDemoTopology } from '../../src/simulation/__fixtures__/topologies';
import type { FailureState } from '../../src/types/failure';
import {
  DEFAULT_PAYLOAD,
  LARGEST_TWO_CHUNK_SIZE,
  dataTransferChallenges,
  transferMessage,
  transferOutcome,
  transferWhy,
} from './dataTransferChallenges';
import { simHarness } from './simHarness';

/** One press of "▶ Start Transfer" with this message and chunk size, as the page does it. */
async function observe(payload: string, chunkSize: number, failureState?: FailureState) {
  const harness = simHarness(dataTransferDemoTopology());
  const controller = new DataTransferController({
    engine: harness.engine,
    pipeline: harness.engine.pipeline!,
  });
  const message = await transferMessage(
    (src, dst, text, options) => controller.startTransfer(src, dst, text, options),
    payload,
    chunkSize,
    failureState,
    0,
  );
  return { transfer: message, chunks: controller.getChunks(message.messageId) };
}

const transfer = async (...args: Parameters<typeof observe>) =>
  dataTransferChallenges(await observe(...args));

const byId = (challenges: Awaited<ReturnType<typeof transfer>>, id: string) =>
  challenges.find((c) => c.id === id)!;

const JAPANESE = 'こんにちは、これはサーバー A からサーバー B への試験用のメッセージです。';

describe('TC-3132: the data-transfer challenges are reached only by what the transfer pipeline did', () => {
  it('none is reached before a transfer, nor by the lesson’s first transfer (one 56-byte chunk)', async () => {
    expect(dataTransferChallenges({ transfer: null, chunks: [] }).map((c) => c.reached)).toEqual([
      false,
      false,
    ]);
    expect((await transfer(DEFAULT_PAYLOAD, 1400)).map((c) => [c.id, c.reached])).toEqual([
      ['largest-two-chunks', false],
      ['multibyte-chunks', false],
    ]);
  });

  it('largest-two-chunks: 55-byte chunks cut the 56-byte message into 55 + 1', async () => {
    const c = byId(await transfer(DEFAULT_PAYLOAD, 55), 'largest-two-chunks');
    expect(c.reached).toBe(true);
    expect(c.why.en).toContain('55 + 1 = 56');
    expect(c.why.ja).toContain('2 つに分かれる最大は 55');
  });

  it('largest-two-chunks near misses: 56 fits it in one chunk; 54 is two chunks but not the largest; a cut link loses them', async () => {
    expect(byId(await transfer(DEFAULT_PAYLOAD, 56), 'largest-two-chunks').reached).toBe(false);
    expect(byId(await transfer(DEFAULT_PAYLOAD, 54), 'largest-two-chunks').reached).toBe(false);
    const cut: FailureState = {
      downNodeIds: new Set(),
      downEdgeIds: new Set(['e2']),
      downInterfaceIds: new Set(),
    };
    expect(byId(await transfer(DEFAULT_PAYLOAD, 55, cut), 'largest-two-chunks').reached).toBe(
      false,
    );
  });

  it('the estimate is the size that reaches the goal: 56 − 1 = 55', async () => {
    const est = byId(await transfer(DEFAULT_PAYLOAD, 1400), 'largest-two-chunks').estimate!;
    expect(est.value).toBe(LARGEST_TWO_CHUNK_SIZE);
    expect(est.value).toBe(55);
    expect(byId(await transfer(DEFAULT_PAYLOAD, est.value), 'largest-two-chunks').reached).toBe(
      true,
    );
  });

  it('multibyte-chunks: a short Japanese message is three bytes a character, so 50-byte chunks make several', async () => {
    const chars = [...JAPANESE].length;
    const bytes = new TextEncoder().encode(JAPANESE).length;
    expect(chars).toBeLessThanOrEqual(60);
    const c = byId(await transfer(JAPANESE, 50), 'multibyte-chunks');
    expect(c.reached).toBe(true);
    expect(c.why.en).toContain(`Your ${chars} characters are ${bytes} bytes in UTF-8`);
    // 50 is not a multiple of 3, so a full chunk stops at 48 bytes: a character is never split.
    expect(c.why.en).toContain('3 chunks of 48, 48, 9 bytes');
    expect(c.why.ja).toContain(`${chars} 文字は UTF-8 で ${bytes} バイト`);
  });

  it('multibyte-chunks near misses: 60 ASCII characters at 50 bytes make two chunks; 61 Japanese characters exceed the limit', async () => {
    expect(byId(await transfer('a'.repeat(60), 50), 'multibyte-chunks').reached).toBe(false);
    expect(byId(await transfer('あ'.repeat(61), 50), 'multibyte-chunks').reached).toBe(false);
  });
});

describe('TC-3571: how much of a message arrived', () => {
  it('whole with nothing down, nothing with a device on the way down', async () => {
    expect(transferOutcome({ transfer: null, chunks: [] })).toBeUndefined();
    const whole = await observe(DEFAULT_PAYLOAD, 50);
    expect(transferOutcome(whole)).toBe('whole');
    expect(transferWhy(whole)!.en).toContain('56 bytes went as 2 chunks');

    const lost = await observe(DEFAULT_PAYLOAD, 50, {
      downNodeIds: new Set(['router-1']),
      downEdgeIds: new Set(),
      downInterfaceIds: new Set(),
    });
    expect(transferOutcome(lost)).toBe('none');
    expect(transferWhy(lost)!.en).toContain('not sent again');

    const part = {
      ...whole,
      chunks: whole.chunks.map((chunk, index) =>
        index === 0 ? { ...chunk, state: 'dropped' as const } : chunk,
      ),
    };
    expect(transferOutcome(part)).toBe('part');
    expect(transferWhy(part)!.en).toContain('1 of 2 chunks arrived');
  });
});
