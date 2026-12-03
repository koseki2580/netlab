import { describe, expect, it } from 'vitest';
import { mobileCoreRuleBreak, pathSwitchResult } from './mobileCoreRuleBreak';

describe('TC-3022: without the path switch, the UE keeps its IP and uplink but loses its downlink', () => {
  const spec = mobileCoreRuleBreak();

  it('with the rule off, downlink still goes to gNB1 while the UE is on gNB2; uplink and IP are unchanged', () => {
    const off = pathSwitchResult(false);
    expect(off.session.downlink).toEqual({
      node: 'gNB1',
      address: '192.0.2.11',
      teid: '0x00000a01',
    });
    expect(off.downlinkReachesUe).toBe(false);
    expect(off.uplinkReachesUpf).toBe(true);
    expect(off.ipKept).toBe(true);
    expect(spec.answer).toBe('downlink-lost');
  });

  it('with the rule on, downlink goes to gNB2 with its own TEID', () => {
    const on = pathSwitchResult(true);
    expect(on.session.downlink).toEqual({
      node: 'gNB2',
      address: '192.0.2.12',
      teid: '0x00000b07',
    });
    expect(on.downlinkReachesUe).toBe(true);
    expect(on.uplinkReachesUpf).toBe(true);
  });

  it('the texts carry the model values', () => {
    expect(spec.withRule.en).toContain('gNB2 192.0.2.12 TEID 0x00000b07');
    expect(spec.withoutRule.en).toContain(
      'still sends downlink to gNB1 192.0.2.11 TEID 0x00000a01',
    );
    expect(spec.withoutRule.ja).toContain('10.45.0.7');
    expect(spec.protects.en).toContain(
      'from gNB1 192.0.2.11 TEID 0x00000a01 to gNB2 192.0.2.12 TEID 0x00000b07',
    );
    expect(spec.protects.ja).toContain('0x00000b07');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
