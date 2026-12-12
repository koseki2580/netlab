import { describe, expect, it } from 'vitest';
import type { DhcpMessage } from '../../src/types/packets';
import { dhcpFields } from './dhcpFields';

const base = {
  layer: 'L7',
  transactionId: 0x1a2b3c4d,
  clientMac: '02:00:00:00:00:01',
} as const;
const options = {
  subnetMask: '255.255.255.0',
  router: '192.168.1.1',
  dnsServer: '192.168.1.53',
  leaseTime: 86400,
};
const values = (message: DhcpMessage) =>
  Object.fromEntries(dhcpFields(message).map((field) => [field.id, field.value]));

// TC-3484: each DHCP message's BOOTP fields and options as RFC 2131/2132 place them (REQ-619).
describe('dhcpFields (TC-3484)', () => {
  it('DISCOVER: a request from no address, with only its message type', () => {
    const fields = values({ ...base, messageType: 'DISCOVER', options: {} });
    expect(fields).toEqual({
      op: '1 BOOTREQUEST',
      xid: '0x1a2b3c4d',
      ciaddr: '0.0.0.0',
      yiaddr: '0.0.0.0',
      chaddr: '02:00:00:00:00:01',
      'opt-53': '1 DISCOVER',
    });
  });

  it('OFFER: a reply whose yiaddr is the offered address, marked, with options 54, 51, 1, 3 and 6', () => {
    const message: DhcpMessage = {
      ...base,
      messageType: 'OFFER',
      offeredIp: '192.168.1.101',
      serverIp: '192.168.1.1',
      options,
    };
    expect(values(message)).toEqual({
      op: '2 BOOTREPLY',
      xid: '0x1a2b3c4d',
      ciaddr: '0.0.0.0',
      yiaddr: '192.168.1.101',
      chaddr: '02:00:00:00:00:01',
      'opt-53': '2 OFFER',
      'opt-54': '192.168.1.1',
      'opt-51': '86400 s (24 h)',
      'opt-1': '255.255.255.0',
      'opt-3': '192.168.1.1',
      'opt-6': '192.168.1.53',
    });
    expect(
      dhcpFields(message)
        .filter((field) => field.marked)
        .map((field) => field.id),
    ).toEqual(['yiaddr']);
  });

  it('REQUEST: the offered address travels as option 50, not yiaddr, with the server identifier', () => {
    expect(
      values({
        ...base,
        messageType: 'REQUEST',
        offeredIp: '192.168.1.101',
        serverIp: '192.168.1.1',
        options,
      }),
    ).toEqual({
      op: '1 BOOTREQUEST',
      xid: '0x1a2b3c4d',
      ciaddr: '0.0.0.0',
      yiaddr: '0.0.0.0',
      chaddr: '02:00:00:00:00:01',
      'opt-53': '3 REQUEST',
      'opt-50': '192.168.1.101',
      'opt-54': '192.168.1.1',
    });
  });

  it('ACK: the lease confirmed, nothing marked', () => {
    const message: DhcpMessage = {
      ...base,
      messageType: 'ACK',
      offeredIp: '192.168.1.101',
      serverIp: '192.168.1.1',
      options,
    };
    expect(values(message)['opt-53']).toBe('5 ACK');
    expect(values(message).yiaddr).toBe('192.168.1.101');
    expect(values(message)['opt-51']).toBe('86400 s (24 h)');
    expect(dhcpFields(message).some((field) => field.marked)).toBe(false);
  });
});
