import { describe, expect, it } from 'vitest';
import { haChange, haMasterAfter, haQuestion, haWhy } from './haFailover';

describe('TC-3546: the HA lesson’s VRRP group over time (REQ-643)', () => {
  it('nobody answers until R2’s Master Down timer ends: 3 s plus (256 − 110) / 256', () => {
    const change = haChange('fail', 110);
    expect(change.ms).toBe(3570);
    expect(haMasterAfter(change, 0)).toBeNull();
    expect(haMasterAfter(change, 3569)).toBeNull();
    expect(haMasterAfter(change, 3570)).toBe('r2');
    expect(haQuestion(110, change).answer).toBe('three');
    expect(haWhy(change).en).toContain('3.57 s');
    expect(haWhy(change).ja).toContain('3.57 秒');
  });

  it('a higher priority waits less', () => {
    expect(haChange('fail', 149).ms).toBeLessThan(haChange('fail', 110).ms);
  });

  it('R1 returns and takes the gateway after its own timer; R2 answers until then', () => {
    const change = haChange('restore', 110);
    expect(change.ms).toBe(3414);
    expect(haMasterAfter(change, 3413)).toBe('r2');
    expect(haMasterAfter(change, 3414)).toBe('r1');
    expect(haWhy(change).en).toContain('3.41 s');
  });

  it('with R2 already master, R1 failing changes nothing', () => {
    for (const priority of [150, 200]) {
      const change = haChange('fail', priority);
      expect(haMasterAfter(change, 0)).toBe('r2');
      expect(haQuestion(priority, change).answer).toBe('none');
      expect(haMasterAfter(haChange('restore', priority), 9999)).toBe('r2');
    }
  });

  it('has no answer before R1 fails', () => {
    expect(haQuestion(110, null).answer).toBeUndefined();
  });
});
