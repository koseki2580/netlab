import { describe, expect, it } from 'vitest';
import { LLDP_CABLES, LLDP_DEVICES, lldpTable } from './physicalLayer';
import { RULE_BREAK_DEVICE, physicalLayerRuleBreak } from './physicalLayerRuleBreak';

describe('TC-2930: switches that forwarded LLDP frames would list devices that are not on the other end of the cable', () => {
  const spec = physicalLayerRuleBreak();
  const names = (forwarded: boolean) =>
    lldpTable(RULE_BREAK_DEVICE, LLDP_DEVICES, LLDP_CABLES, forwarded).map(
      (row) => `${row.localPort} ${row.systemName} ${row.portId}`,
    );

  it('the question asks about access-1, whose only cable is Gi1/0/48', () => {
    expect(RULE_BREAK_DEVICE).toBe('access-1');
  });

  it('with the rule, access-1 lists only core-1 on Gi1/0/48', () => {
    expect(names(false)).toEqual(['Gi1/0/48 core-1 Gi1/0/1']);
  });

  it('with LLDP forwarded, access-1 lists all three other devices on the one cable', () => {
    expect(names(true)).toEqual([
      'Gi1/0/48 core-1 Gi1/0/1',
      'Gi1/0/48 access-2 Gi1/0/48',
      'Gi1/0/48 ap-3f eth0',
    ]);
    expect(spec.answer).toBe('all-three');
  });

  it('the default stays the direct-neighbour table for every device', () => {
    for (const device of LLDP_DEVICES)
      expect(lldpTable(device.name, LLDP_DEVICES, LLDP_CABLES)).toEqual(
        lldpTable(device.name, LLDP_DEVICES, LLDP_CABLES, false),
      );
    expect(lldpTable('core-1', LLDP_DEVICES, LLDP_CABLES, true)).toHaveLength(3);
    expect(lldpTable('ap-3f', LLDP_DEVICES, LLDP_CABLES, true)).toHaveLength(3);
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('1 neighbour');
    expect(spec.withRule.ja).toContain('1 台');
    expect(spec.withoutRule.en).toContain('3 neighbours');
    expect(spec.withoutRule.en).toContain('ap-3f');
    expect(spec.withoutRule.ja).toContain('3 台');
    expect(spec.protects.en).toContain('3 devices');
    expect(spec.protects.ja).toContain('3 台');
  });

  it('exactly one option is the answer, and the question does not give it away', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
    expect(spec.question.en).not.toContain('ap-3f');
  });
});
