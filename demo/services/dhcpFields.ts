import type { DhcpMessage } from '../../src/types/packets';

/** A label in both of the lesson's languages. */
export interface Words {
  readonly en: string;
  readonly ja: string;
}

/** One BOOTP field or DHCP option of a message, as it travels (REQ-619). */
export interface DhcpField {
  readonly id: string;
  readonly label: Words;
  readonly value: string;
  /** The offered address on OFFER: what the exchange is for. */
  readonly marked?: boolean;
}

const NO_ADDRESS = '0.0.0.0';

/** RFC 2132 §9.6: the values of option 53. */
const MESSAGE_TYPE_CODE: Record<DhcpMessage['messageType'], number> = {
  DISCOVER: 1,
  OFFER: 2,
  REQUEST: 3,
  ACK: 5,
  NAK: 6,
};

/** RFC 2131 §2: the client's messages are BOOTREQUESTs, the server's BOOTREPLYs. */
const FROM_CLIENT = new Set<DhcpMessage['messageType']>(['DISCOVER', 'REQUEST']);

function leaseText(seconds: number): string {
  const hours = seconds / 3600;
  return Number.isInteger(hours) ? `${seconds} s (${hours} h)` : `${seconds} s`;
}

/**
 * The fields of one recorded DHCP message, in wire order: the BOOTP header
 * fields a learner needs (op, xid, ciaddr, yiaddr, chaddr), then the options
 * the message carries (RFC 2131 §2, Table 3; RFC 2132). The client has no
 * address in this exchange, so ciaddr is 0.0.0.0 throughout. The address a
 * REQUEST asks for travels as option 50, not in yiaddr (RFC 2131 §4.3.2).
 */
export function dhcpFields(message: DhcpMessage): DhcpField[] {
  const fromClient = FROM_CLIENT.has(message.messageType);
  const reply = message.messageType === 'OFFER' || message.messageType === 'ACK';
  const fields: DhcpField[] = [
    {
      id: 'op',
      label: { en: 'op', ja: 'op（向き）' },
      value: fromClient ? '1 BOOTREQUEST' : '2 BOOTREPLY',
    },
    {
      id: 'xid',
      label: { en: 'xid (transaction ID)', ja: 'xid（やり取りの番号）' },
      value: `0x${(message.transactionId >>> 0).toString(16).padStart(8, '0')}`,
    },
    {
      id: 'ciaddr',
      label: { en: 'ciaddr (client address)', ja: 'ciaddr（クライアントの今の住所）' },
      value: NO_ADDRESS,
    },
    {
      id: 'yiaddr',
      label: { en: 'yiaddr (your address)', ja: 'yiaddr（あなたの住所）' },
      value: reply && message.offeredIp ? message.offeredIp : NO_ADDRESS,
      ...(message.messageType === 'OFFER' && message.offeredIp ? { marked: true } : {}),
    },
    {
      id: 'chaddr',
      label: { en: 'chaddr (client MAC)', ja: 'chaddr（クライアントの MAC）' },
      value: message.clientMac,
    },
    {
      id: 'opt-53',
      label: { en: 'option 53 message type', ja: 'オプション 53 種類' },
      value: `${MESSAGE_TYPE_CODE[message.messageType]} ${message.messageType}`,
    },
  ];
  if (message.messageType === 'REQUEST' && message.offeredIp) {
    fields.push({
      id: 'opt-50',
      label: { en: 'option 50 requested address', ja: 'オプション 50 ほしい住所' },
      value: message.offeredIp,
    });
  }
  if (message.messageType !== 'DISCOVER' && message.serverIp) {
    fields.push({
      id: 'opt-54',
      label: { en: 'option 54 server identifier', ja: 'オプション 54 サーバの識別子' },
      value: message.serverIp,
    });
  }
  if (reply) {
    const { leaseTime, subnetMask, router, dnsServer } = message.options;
    if (leaseTime !== undefined) {
      fields.push({
        id: 'opt-51',
        label: { en: 'option 51 lease time', ja: 'オプション 51 貸す期間' },
        value: leaseText(leaseTime),
      });
    }
    if (subnetMask) {
      fields.push({
        id: 'opt-1',
        label: { en: 'option 1 subnet mask', ja: 'オプション 1 サブネットマスク' },
        value: subnetMask,
      });
    }
    if (router) {
      fields.push({
        id: 'opt-3',
        label: { en: 'option 3 router (gateway)', ja: 'オプション 3 ルータ（ゲートウェイ）' },
        value: router,
      });
    }
    if (dnsServer) {
      fields.push({
        id: 'opt-6',
        label: { en: 'option 6 DNS server', ja: 'オプション 6 DNS サーバ' },
        value: dnsServer,
      });
    }
  }
  return fields;
}

/** The DHCP message a recorded packet carries, if any. */
export function dhcpMessageOf(packet: unknown): DhcpMessage | null {
  const l3 = (packet as { frame?: { payload?: { payload?: { payload?: unknown } } } } | null)?.frame
    ?.payload?.payload?.payload;
  return l3 !== null && typeof l3 === 'object' && 'messageType' in l3 && 'transactionId' in l3
    ? (l3 as DhcpMessage)
    : null;
}
