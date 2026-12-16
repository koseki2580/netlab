/** REQ-375 — segment routing: the path is the SID stack the ingress pushes (TC-1810..TC-1812). */
import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../../src/cli/runtime';
import { HookEngine } from '../../src/hooks/HookEngine';
import { MainThreadEngine } from '../../src/simulation/worker/MainThreadEngine';
import { pathCost, readSrPath, srTopology, type SrPolicy } from './srLesson';

async function path(policy: SrPolicy) {
  const engine = new MainThreadEngine(enrichTopology(srTopology(policy)), new HookEngine());
  return readSrPath(await engine.ping('h1', '10.4.0.10'));
}

describe('TC-1810: one SID, R4’s, takes the shortest path', () => {
  it('crosses R1, R2, R4: R1 pushes 16004, R2 forwards it, R4 pops it', async () => {
    expect(await path('shortest')).toEqual({
      delivered: true,
      routers: ['R1', 'R2', 'R4'],
      labels: ['R1: push — → 16004', 'R2: swap 16004 → 16004', 'R4: pop 16004 → —'],
    });
  });
});

describe('TC-1811: two SIDs, R3’s then R4’s, steer it through R3', () => {
  it('crosses R1, R3, R4: R3 pops its own SID and the next one leads to R4', async () => {
    expect(await path('via-r3')).toEqual({
      delivered: true,
      routers: ['R1', 'R3', 'R4'],
      labels: ['R1: push — → 16003 | 16004', 'R3: pop 16003 | 16004 → 16004', 'R4: pop 16004 → —'],
    });
  });
});

describe('TC-1812: the core keeps no per-path state', () => {
  it('R2, R3 and R4 have the same tables whichever path R1 chooses', () => {
    const tables = (policy: SrPolicy) =>
      srTopology(policy)
        .nodes.filter((node) => ['r2', 'r3', 'r4'].includes(node.id))
        .map((node) => node.data.mpls);
    expect(tables('via-r3')).toEqual(tables('shortest'));
  });
});

describe('TC-3552: the link costs the lesson gives lead to the paths its tables use (REQ-646)', () => {
  it('R1 to R4 is cheapest through R2, 20 against 30, and R1 to R3 is the direct link', async () => {
    expect(pathCost(['r1', 'r2', 'r4'])).toBe(20);
    expect(pathCost(['r1', 'r3', 'r4'])).toBe(30);
    expect((await path('shortest')).routers).toEqual(['R1', 'R2', 'R4']);
    expect(pathCost(['r1', 'r3'])).toBeLessThan(pathCost(['r1', 'r2', 'r4', 'r3']));
    expect(pathCost(['r3', 'r4'])).toBeLessThan(pathCost(['r3', 'r1', 'r2', 'r4']));
  });

  it('two routers without a link between them have no cost', () => {
    expect(pathCost(['r1', 'r4'])).toBe(Infinity);
  });
});
