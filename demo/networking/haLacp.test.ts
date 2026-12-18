import { describe, expect, it } from 'vitest';
import { lacpBundle } from './haLacp';

/** REQ-771: the bundle's members and the member each flow uses. */
describe('the HA lesson’s LACP bundle', () => {
  it('TC-3817: with both members up the two flows use different members; with fa0/1 down both use fa0/2 and only flow A moved', () => {
    const before = lacpBundle(false);
    expect(before.members).toEqual([
      { id: 'fa0/1', up: true },
      { id: 'fa0/2', up: true },
    ]);
    expect(before.flows).toEqual([
      { id: 'A', member: 'fa0/1' },
      { id: 'B', member: 'fa0/2' },
    ]);

    const after = lacpBundle(true);
    expect(after.members).toEqual([
      { id: 'fa0/1', up: false },
      { id: 'fa0/2', up: true },
    ]);
    expect(after.flows).toEqual([
      { id: 'A', member: 'fa0/2' },
      { id: 'B', member: 'fa0/2' },
    ]);
  });
});
