import type { Catalog } from '../../types';

/**
 * Canvas and device-panel text added after the browser UX review: link states
 * drawn on the canvas and their legend, the device panel's overview, header and
 * chrome. Keys keep the `simulation.` prefix; they live in their own file so
 * work on the canvas and on the lesson panels does not collide in one catalogue.
 * A key here must not also exist in `simulation.ts`.
 */
export const canvasPanel: Catalog = {
  'simulation.linkState.down': 'リンク故障',
  'simulation.linkState.downHint': 'このリンクは故障していて、何も通りません。',
  'simulation.linkState.blocked': 'ブロック中',
  'simulation.linkState.blockedHint':
    'このリンクはつながっていますが、ループを防ぐため（スパニングツリー）転送には使われていません。',
  'simulation.linkState.keyLabel': 'この図のリンクの状態',
  'simulation.legend.linkStates': 'リンクの状態',
  'simulation.nodeDetail.layer.l1': 'L1 物理層',
  'simulation.nodeDetail.layer.l2': 'L2 データリンク層',
  'simulation.nodeDetail.layer.l3': 'L3 ネットワーク層',
  'simulation.nodeDetail.layer.l4': 'L4 トランスポート層',
  'simulation.nodeDetail.layer.l7': 'L7 アプリケーション層',
  'simulation.nodeDetail.overview.heading': 'この機器のあらまし',
  'simulation.nodeDetail.overview.role': '役割',
  'simulation.nodeDetail.overview.roleRouter':
    'サブネットとサブネットをつなぎ、パケットを宛先へ向けて次の機器へ送ります。',
  'simulation.nodeDetail.overview.roleSwitch':
    '同じネットワークの機器どうしをつなぎ、MAC アドレスを見てフレームを送ります。',
  'simulation.nodeDetail.overview.interfaces': 'インタフェース',
  'simulation.nodeDetail.overview.ports': 'ポート',
  'simulation.nodeDetail.overview.count': '{{count}} 個',
  'simulation.nodeDetail.overview.subnets': 'つながるサブネット',
  'simulation.nodeDetail.overview.linkedTo': 'つながる機器',
  'simulation.nodeDetail.overview.none': 'なし',
  'simulation.nodeDetail.mtuUnlimited': '上限なし（どの大きさのパケットも通ります）',
  'simulation.packetStory.marker': 'パケットの現在地',
  'simulation.steps.history': 'ここまでのステップ',
  'simulation.steps.column.result': '一致',
  'simulation.packet.changed': 'ここで変更',
  'simulation.packet.column.bytes': 'バイト数',
  'simulation.packetStory.markerAt': 'パケットは {{node}} にあります',
  'simulation.packetStory.newFrame':
    '新しいフレームに入れて送り出します\n送信元 MAC {{src}}\n宛先 MAC {{dst}}',
  'simulation.packetStory.newPacket': '返事は新しいパケットです\n{{ttl}} から始まります',
  'simulation.packetStory.arpRequest': 'この IP アドレスの持ち主は？（{{ip}}）',
  'simulation.packetStory.arpReply': 'わたしです（MAC {{mac}}）',
  'simulation.packetStory.notForMe': '自分宛てではないので捨てます',
  'simulation.packetStory.natSource': '送り主 {{from}} → {{to}}',
  'simulation.packetStory.natDestination': '宛先 {{from}} → {{to}}',
  'simulation.packetStory.dropNoRoute': 'ここで捨てられました：経路がなく、送信元に通知',
  'simulation.packetStory.dropTtl': 'ここで捨てられました：TTL（寿命）が 0 になりました',
  'simulation.packetStory.dropNodeDown': 'ここで捨てられました：この機器が止まっています',
  'simulation.packetStory.dropLinkDown': 'ここで捨てられました：この先のリンクが切れています',
  'simulation.packetStory.dropAcl': 'ここで捨てられました：ACL のルールで拒否されました',
  'simulation.packetStory.dropQueueFull': 'ここで捨てられました：送信待ちの列があふれました',
  'simulation.packetStory.dropLoss': 'ここで失われました：リンクの途中で消えました',
  'simulation.packetStory.dropNextHopOffLink':
    'ここで捨てられました：次のルータが、このルータのネットワークにいません',
  'simulation.packetStory.dropReservedAddress':
    'ここで捨てられました：機器にネットワークの最初か最後のアドレスが付いています',
  'simulation.packetStory.dropNoReceiver':
    'ここで止まりました：全ポートへコピーしたが、受け取る機器がない',
  'simulation.packetStory.dropNotGroupMember':
    'ここでは受け取りません：この機器はグループに参加していません',
  'simulation.packetStory.dropNoEgressInVlan':
    'ここから先へは送られません：同じ VLAN で行くべき先につながるポートがありません',
  'simulation.packetStory.icmpBackTimeExceeded':
    '{{router}} が ICMP Time Exceeded（時間超過）を {{host}} に送り返しました',
  'simulation.packetStory.icmpBackUnreachable':
    '{{router}} が ICMP Destination Unreachable（到達不能）を {{host}} に送り返しました',
  'simulation.packetStory.icmpBackFragNeeded':
    '{{router}} が ICMP「断片化が必要」（この先の MTU {{mtu}}）を {{host}} に送り返しました',
  'simulation.packetStory.dropOther': 'ここでパケットが捨てられました',
} as const;
