import { describe, expect, it } from 'vitest';
import { resolveSlaacMode, type SlaacFlags } from './dhcpv6SlaacChallenges';
import { connectMessages, dhcpv6Questions, dhcpv6Why } from './dhcpv6Messages';

const names = (flags: SlaacFlags) => connectMessages(flags).map((message) => message.name);
const answers = (flags: SlaacFlags) => dhcpv6Questions(flags, true).map(({ answer }) => answer);

describe('TC-3548: the messages of a connecting host follow the RA’s flags (REQ-644)', () => {
  it('M=1: four DHCPv6 messages, and the Reply has the address and DNS server', () => {
    expect(names('managed')).toEqual([
      'Router Solicitation',
      'Router Advertisement',
      'Solicit',
      'Advertise',
      'Request',
      'Reply',
    ]);
    const { address, dns } = resolveSlaacMode('managed');
    const reply = connectMessages('managed').slice(-1)[0]!;
    expect(reply.says.en).toContain(address);
    expect(reply.says.ja).toContain(dns);
    expect(answers('managed')).toEqual(['dhcp', 'dhcp']);
    expect(connectMessages('managed')[1]!.says.en).toContain('A=0');
  });

  it('O=1: two DHCPv6 messages, without an address', () => {
    expect(names('other').slice(2)).toEqual(['Information-request', 'Reply']);
    const { address, dns } = resolveSlaacMode('other');
    const reply = connectMessages('other').slice(-1)[0]!;
    expect(reply.says.en).toContain(dns);
    expect(reply.says.en).not.toContain(address);
    expect(answers('other')).toEqual(['self', 'dhcp']);
  });

  it('both 0: no DHCPv6 at all', () => {
    expect(names('slaac')).toEqual(['Router Solicitation', 'Router Advertisement']);
    expect(answers('slaac')).toEqual(['self', 'none']);
    expect(dhcpv6Why('slaac').en).toContain('no DNS server');
  });

  it('questions go to the groups the RFCs name, answers to the host’s link-local address', () => {
    for (const message of connectMessages('managed')) {
      if (message.name === 'Router Solicitation') expect(message.to).toBe('ff02::2');
      else if (message.name === 'Router Advertisement') expect(message.to).toBe('ff02::1');
      else if (message.from === 'host') expect(message.to).toBe('ff02::1:2');
      else expect(message.to).toBe('fe80::ff:fe00:a');
    }
  });

  it('gives no answer before the host is connected', () => {
    expect(dhcpv6Questions('managed', false).map(({ answer }) => answer)).toEqual([
      undefined,
      undefined,
    ]);
  });
});
