import { describe, expect, it } from 'vitest';
import { tcpHandshake } from '../../src/scenarios';
import { simHarness } from '../networking/simHarness';
import {
  flowEnding,
  flowWhy,
  readerBytes,
  RESUME_ROUND,
  runFlow,
  type ReaderSpeed,
} from './tcpFlowLesson';

describe('the reader speeds of the flow-control lesson', () => {
  it('reads nothing until the round it resumes', () => {
    const stops = readerBytes('stops');
    expect(stops(RESUME_ROUND - 1)).toBe(0);
    expect(stops(RESUME_ROUND)).toBe(Number.POSITIVE_INFINITY);
    expect(readerBytes('slow')(0)).toBe(500);
  });
});

describe('TC-3567: the answer to the window question is what the simulator’s Server did', () => {
  it.each<[ReaderSpeed, number, string]>([
    ['fast', 1460, 'never'],
    ['fast', 1000, 'never'],
    ['fast', 536, 'never'],
    ['slow', 1460, 'several'],
    ['slow', 1000, 'several'],
    // Its window reaches 0 only with the last byte, when nothing is left to send.
    ['slow', 536, 'never'],
    ['stops', 1460, 'once'],
    ['stops', 1000, 'once'],
    ['stops', 536, 'once'],
  ])('%s reader, MSS %i: %s', async (speed, mss, ending) => {
    const harness = simHarness(tcpHandshake.topology);
    const run = (await runFlow(harness.engine, harness.topology, mss, speed))!;
    expect(flowEnding(run)).toBe(ending);
    if (ending !== 'never') expect(flowWhy(run).en).toContain(`${run.updates} window update`);
    else expect(flowWhy(run).en).toContain('never had to wait');
  });
});
