/**
 * "What if a rule broke?" for the QUIC migration lesson (REQ-451): an endpoint
 * MUST NOT reuse a connection ID when sending from more than one local
 * address, so a phone that moves to a new network switches to a spare ID the
 * server issued (RFC 9000 §9.5, §5.1.1). With that rule off the server still
 * finds the connection — it holds every ID it issued — but the same ID now
 * appears on both networks, so an observer can link the two paths.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { ISSUED_CIDS, arrive, interruption, type Arrival } from './quicMigration';

export interface RuleBreakSpec {
  readonly id: string;
  readonly rule: Bilingual;
  readonly question: Bilingual;
  readonly options: readonly { readonly id: string; readonly label: Bilingual }[];
  readonly answer: string;
  readonly withRule: Bilingual;
  readonly withoutRule: Bilingual;
  readonly protects: Bilingual;
}

export interface CidResult {
  /** The ID the phone's packets carried on Wi-Fi. */
  readonly onWifi: string;
  /** The ID its first packet on mobile data carries, and whether the server finds the connection. */
  readonly onMobile: Arrival;
  /** Whether the same ID shows on both networks, so the two paths can be linked. */
  readonly linkable: boolean;
  /** From the first packet on mobile data until data flows again, ms. */
  readonly totalMs: number;
}

export function cidResult(freshCid: boolean): CidResult {
  const onWifi = arrive('quic', 'none').arrivingKey;
  const onMobile = arrive('quic', 'new-network', { freshCid });
  return {
    onWifi,
    onMobile,
    linkable: onMobile.arrivingKey === onWifi,
    totalMs: interruption('quic', 'new-network', { freshCid }).totalMs,
  };
}

export function quicMigrationRuleBreak(): RuleBreakSpec {
  const on = cidResult(true);
  const off = cidResult(false);
  const answer = !off.onMobile.matched ? 'server-loses' : off.linkable ? 'linkable' : 'nothing';
  return {
    id: 'quic-fresh-cid',
    rule: {
      en: 'When the phone starts sending from a new network, it switches to a connection ID it has not used before, one of the spares the server issued (RFC 9000 §9.5).',
      ja: 'スマートフォンが新しいネットワークから送り始めるときは、まだ使っていないコネクション ID に切り替えます。サーバーが渡しておいた予備の 1 つです（RFC 9000 §9.5）。',
    },
    question: {
      en: 'Suppose the phone kept the connection ID it used on Wi-Fi after it moved to mobile data. What would happen?',
      ja: 'モバイル通信に移ったあとも、スマートフォンが Wi-Fi で使っていたコネクション ID をそのまま使い続けたとします。何が起きるでしょう？',
    },
    options: [
      {
        id: 'server-loses',
        label: {
          en: 'The server no longer finds the connection, and the phone has to reconnect as TCP does.',
          ja: 'サーバーが接続を見つけられなくなり、TCP と同じように張り直すことになる。',
        },
      },
      {
        id: 'validation-skipped',
        label: {
          en: 'The server knows the ID already, so it skips path validation and data flows at once.',
          ja: 'サーバーはその ID を知っているので経路の確認を省き、データがすぐに流れる。',
        },
      },
      {
        id: 'linkable',
        label: {
          en: 'The download carries on as before, but anyone watching both networks can tell the two paths are the same phone.',
          ja: 'ダウンロードは今までどおり続くが、両方のネットワークを見ている人に、2 つの経路が同じスマートフォンだと分かってしまう。',
        },
      },
      {
        id: 'nothing',
        label: {
          en: 'Nothing: the connection ID is encrypted, so no one else can see it anyway.',
          ja: '何も起きない。コネクション ID は暗号化されているので、どのみちほかの人には見えない。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, the phone sends ${on.onWifi} on Wi-Fi and ${on.onMobile.arrivingKey} on mobile data. The server holds all ${ISSUED_CIDS.length} IDs it issued, finds the connection, and data flows again after ${on.totalMs} ms of path validation. The two IDs have nothing in common.`,
      ja: `規則があると、スマートフォンは Wi-Fi では ${on.onWifi}、モバイル通信では ${on.onMobile.arrivingKey} を送ります。サーバーは渡した ${ISSUED_CIDS.length} 個の ID をすべて持っているので接続を見つけ、経路の確認の ${on.totalMs} ms のあとでデータがまた流れます。2 つの ID には共通点がありません。`,
    },
    withoutRule: {
      en: `Without it, the phone sends ${off.onMobile.arrivingKey} on mobile data too. The server ${off.onMobile.matched ? 'still finds' : 'does not find'} the connection and data flows again after ${off.totalMs} ms, exactly as before. What changed is outside the server: the connection ID travels unencrypted in every packet's header, so the same ${off.onWifi} now shows on both networks.`,
      ja: `規則がないと、スマートフォンはモバイル通信でも ${off.onMobile.arrivingKey} を送ります。サーバーは${off.onMobile.matched ? '変わらず接続を見つけ' : '接続を見つけられず'}、${off.totalMs} ms でデータがまた流れます。ここまでは規則があるときと同じです。変わったのはサーバーの外です。コネクション ID はどのパケットのヘッダーにも暗号化されずに入っているので、同じ ${off.onWifi} が両方のネットワークに現れます。`,
    },
    protects: {
      en: `The rule protects privacy, not the connection: the server finds it either way (${on.totalMs} ms and ${off.totalMs} ms). Addresses change when the phone moves, so without fresh IDs the connection ID would become the thing that follows the phone from network to network — an observer on both could link the home Wi-Fi to the mobile address. That is why the server hands out spare IDs in advance (NEW_CONNECTION_ID), and why a NAT rebinding the phone cannot see is the one case where the old ID stays.`,
      ja: `この規則が守っているのは接続ではなくプライバシーです。どちらでもサーバーは接続を見つけます（${on.totalMs} ms と ${off.totalMs} ms）。移動するとアドレスは変わるので、新しい ID に替えなければ、コネクション ID こそがネットワークをまたいでスマートフォンを追いかける目印になります。両方を見ている人は、自宅の Wi-Fi とモバイルのアドレスを結び付けられます。だからサーバーは予備の ID を前もって渡し（NEW_CONNECTION_ID）、スマートフォンに見えない NAT のポート変更のときだけ古い ID が残るのです。`,
    },
  };
}
