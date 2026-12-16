import type { Catalog } from '../../types';

/**
 * Canvas and device-panel text added after the browser UX review: link states
 * drawn on the canvas and their legend, the device panel's overview, header and
 * chrome. Keys keep the `simulation.` prefix; they live in their own file so
 * work on the canvas and on the lesson panels does not collide in one catalogue.
 * A key here must not also exist in `simulation.ts`.
 */
export const canvasPanel: Catalog = {
  'simulation.linkState.down': 'link down',
  'simulation.linkState.downHint': 'This link has failed. Nothing crosses it.',
  'simulation.linkState.blocked': 'blocked',
  'simulation.linkState.blockedHint':
    'This link works, but it is kept out of forwarding, as spanning tree does to break a loop.',
  'simulation.linkState.keyLabel': 'Link states on this diagram',
  'simulation.legend.linkStates': 'link states',
  'simulation.nodeDetail.layer.l1': 'L1 · physical layer',
  'simulation.nodeDetail.layer.l2': 'L2 · data link layer',
  'simulation.nodeDetail.layer.l3': 'L3 · network layer',
  'simulation.nodeDetail.layer.l4': 'L4 · transport layer',
  'simulation.nodeDetail.layer.l7': 'L7 · application layer',
  'simulation.nodeDetail.overview.heading': 'AT A GLANCE',
  'simulation.nodeDetail.overview.role': 'Role',
  'simulation.nodeDetail.overview.roleRouter':
    'Joins subnets together and passes each packet on toward its destination.',
  'simulation.nodeDetail.overview.roleSwitch':
    'Joins the devices of one network and passes each frame on by its MAC address.',
  'simulation.nodeDetail.overview.interfaces': 'Interfaces',
  'simulation.nodeDetail.overview.ports': 'Ports',
  'simulation.nodeDetail.overview.count': '{{count}}',
  'simulation.nodeDetail.overview.subnets': 'Subnets',
  'simulation.nodeDetail.overview.linkedTo': 'Linked to',
  'simulation.nodeDetail.overview.none': 'none',
  'simulation.nodeDetail.mtuUnlimited': 'no limit: a packet of any size passes',
  'simulation.packetStory.marker': 'Where the packet is now',
  'simulation.steps.history': 'Steps so far',
  'simulation.steps.column.result': 'Match',
  'simulation.packet.changed': 'changed here',
  'simulation.packet.column.bytes': 'Bytes',
  'simulation.packetStory.markerAt': 'The packet is at {{node}}',
  'simulation.packetStory.newFrame':
    'Sent on in a new frame\nsource MAC {{src}}\ndestination MAC {{dst}}',
  'simulation.packetStory.newPacket': 'The reply is a new packet\nwith its own {{ttl}}',
  'simulation.packetStory.arpRequest': 'Who has this IP address? ({{ip}})',
  'simulation.packetStory.arpReply': "It's me (MAC {{mac}})",
  'simulation.packetStory.notForMe': 'Not for me: thrown away',
  'simulation.packetStory.natSource': 'Sender {{from}} → {{to}}',
  'simulation.packetStory.natDestination': 'Destination {{from}} → {{to}}',
  'simulation.packetStory.dropNoRoute': 'Dropped here, sender told: no route',
  'simulation.packetStory.dropTtl': 'Dropped here: its TTL (lifetime) ran out',
  'simulation.packetStory.dropNodeDown': 'Dropped here: this device is down',
  'simulation.packetStory.dropLinkDown': 'Dropped here: the link onward is down',
  'simulation.packetStory.dropAcl': 'Dropped here: an ACL rule refused it',
  'simulation.packetStory.dropQueueFull': 'Dropped here: the waiting line was full',
  'simulation.packetStory.dropLoss': 'Lost here: it vanished on the link',
  'simulation.packetStory.dropNextHopOffLink':
    'Dropped here: the next router is not on this router’s networks',
  'simulation.packetStory.dropReservedAddress':
    'Dropped here: a device has its network’s first or last address',
  'simulation.packetStory.dropNoReceiver': 'Dropped here: no device took its copies',
  'simulation.packetStory.dropNotGroupMember':
    'Not taken here: this device has not joined the group',
  'simulation.packetStory.dropNoEgressInVlan':
    'Not sent on here: no port in its VLAN leads where it should go',
  'simulation.packetStory.icmpBackTimeExceeded':
    '{{router}} sent ICMP Time Exceeded back to {{host}}',
  'simulation.packetStory.icmpBackUnreachable':
    '{{router}} sent ICMP Destination Unreachable back to {{host}}',
  'simulation.packetStory.icmpBackFragNeeded':
    '{{router}} sent ICMP “fragmentation needed” (next-hop MTU {{mtu}}) back to {{host}}',
  'simulation.packetStory.dropOther': 'The packet was dropped here',
} as const;
