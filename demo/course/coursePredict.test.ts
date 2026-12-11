/**
 * Steps 3 and 4 ask for a prediction before the send and judge it from the
 * run (REQ-586), and step 3 shows what its switch learns, frame by frame
 * (REQ-587), in fewer words (REQ-588).
 */
import { describe, expect, it } from 'vitest';
import type { PacketTrace } from '../../src/types/simulation';
import { predictionAnswer, switchLearning } from './coursePredict';
import { COURSE_STEPS, type CourseLocale, type CourseStep } from './courseSteps';

const LOCALES: CourseLocale[] = ['en', 'ja'];

function step(id: string): CourseStep {
  const found = COURSE_STEPS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no step ${id}`);
  return found;
}

/** The engine for a step, and a send as the course's button makes it. */
async function courseEngine(target: CourseStep) {
  await import('../../src/layers/l2-datalink');
  await import('../../src/layers/l3-network');
  await import('../../src/layers/l7-application');
  const { HookEngine } = await import('../../src/hooks/HookEngine');
  const { SimulationEngine } = await import('../../src/simulation/SimulationEngine');
  const { buildUdpPacket } = await import('../../src/layers/l4-transport/udpPacketBuilder');
  const engine = new SimulationEngine(target.topology, new HookEngine());
  const ip = (id: string) => target.topology.nodes.find((node) => node.id === id)!.data.ip!;
  return async (): Promise<PacketTrace[]> => {
    await engine.send(
      buildUdpPacket({
        srcNodeId: target.from,
        dstNodeId: target.to,
        srcIp: ip(target.from),
        dstIp: ip(target.to),
        srcPort: 40000,
        dstPort: 7,
        payload: { layer: 'raw', data: 'course' },
      }),
    );
    return [...engine.getState().traces];
  };
}

describe('the prediction before steps 3 and 4 (REQ-586)', () => {
  /** TC-3401 — the right choice is the one the real run bears out. */
  it('TC-3401: judges each prediction from the run, and asks it in both languages', async () => {
    const four = step('another-network');
    const three = step('three-machines');
    for (const target of [three, four]) {
      const predict = target.predict;
      expect(predict, target.id).toBeDefined();
      for (const locale of LOCALES) {
        expect(predict!.question[locale].trim().length, `${target.id}.${locale}`).toBeGreaterThan(
          0,
        );
        for (const choice of predict!.choices) {
          expect(choice.label[locale].trim().length).toBeGreaterThan(0);
        }
      }
      expect(predict!.question.ja).not.toBe(predict!.question.en);
    }
    // Step 4: one choice per device, left to right, the destination last.
    expect(four.predict!.choices.map((choice) => choice.id)).toEqual([
      'pc-a',
      'sw-left',
      'sw-right',
      'pc-d',
    ]);
    expect(four.predict!.question.ja).toBe('PC-D に届く？止まるならどこ？');
    expect(three.predict!.question.ja).toBe('パケットは PC-C にも届く？');

    const fourTraces = await (await courseEngine(four))();
    expect(predictionAnswer(four, fourTraces[fourTraces.length - 1]!)).toBe('pc-a');
    const threeTraces = await (await courseEngine(three))();
    expect(predictionAnswer(three, threeTraces[threeTraces.length - 1]!)).toBe('no');
  }, 20_000);

  /** TC-121 (amended by REQ-586) — the failing step no longer gives its ending away. */
  it('does not say before the send that step 4 fails', () => {
    const four = step('another-network');
    for (const locale of LOCALES) {
      const before = [four.copy[locale].goal, four.copy[locale].task].join('\n');
      expect(before).not.toMatch(/fail|失敗/i);
    }
  });
});

describe('what the switch of step 3 learns (REQ-587)', () => {
  /** TC-3404 — rows come from the frames that crossed the switch, in order. */
  it('TC-3404: learns PC-A from the question, PC-B from the answer, and nothing on a second send', async () => {
    const three = step('three-machines');
    const send = await courseEngine(three);
    const first = switchLearning(three, await send());
    expect(first.map((row) => [row.mac, row.port, row.host, row.teacher, row.run])).toEqual([
      ['aa:00:00:00:00:01', 1, 'pc-a', 'question', 0],
      ['aa:00:00:00:00:02', 2, 'pc-b', 'answer', 0],
    ]);
    const second = switchLearning(three, await send());
    expect(second.map((row) => [row.mac, row.run])).toEqual([
      ['aa:00:00:00:00:01', 0],
      ['aa:00:00:00:00:02', 0],
    ]);
  }, 20_000);
});

describe('what step 3 says (REQ-588)', () => {
  /** TC-3406 — fewer points, the vocabulary behind more, and a line for the second send. */
  it('TC-3406: says its idea in three points and what a second send changes', () => {
    const three = step('three-machines');
    for (const locale of LOCALES) {
      const copy = three.copy[locale];
      expect(copy.points.length, locale).toBeLessThanOrEqual(3);
      expect(copy.again, locale).toBeDefined();
    }
    expect(three.copy.ja.more.join('\n')).toMatch(/\*\*フレーム\*\*/);
    expect(three.copy.ja.more.join('\n')).toMatch(/封筒/);
    expect(three.copy.en.more.join('\n')).toMatch(/\*\*frame\*\*/);
    expect(three.copy.en.more.join('\n')).toMatch(/\*\*ports\*\*/);
    expect(three.copy.ja.points.join('\n')).not.toMatch(/フレーム/);
    expect(three.copy.en.points.join('\n')).not.toMatch(/frame/);
    expect(three.copy.ja.again).toMatch(/^今回は問い合わせなし・PC-C に写しなし。/);
    expect(three.copy.en.again).toMatch(/^This time: no question, and no copy to PC-C\./);
  });
});
