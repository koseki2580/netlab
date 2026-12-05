/**
 * The email lesson's challenges (REQ-449): goals reached with the MX "Up /
 * Down" switches and example.com's DMARC policy tabs. Every `reached` and
 * every host, attempt count and result in `why` comes from `deliver` and
 * `evaluate` in email.ts.
 *
 * RFC 5321 §5.1: a sender tries the MX hosts in order of preference, lowest
 * first, and moves on only when one cannot be reached. RFC 9989 (DMARC):
 * a message passes only if SPF or DKIM passes for a domain aligned with the
 * From: domain; the policy (p=) decides only what happens to a failing one.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  MESSAGES,
  MX_RECORDS,
  deliver,
  deliveryOrder,
  dnsData,
  evaluate,
  type DmarcPolicy,
} from './email';

export interface EmailExplore {
  /** The MX hosts switched off. */
  readonly down: ReadonlySet<string>;
  /** example.com's published DMARC policy. */
  readonly policy: DmarcPolicy;
}

const [preferred, backup] = deliveryOrder(MX_RECORDS) as [
  (typeof MX_RECORDS)[number],
  (typeof MX_RECORDS)[number],
];

export function emailChallenges(state: EmailExplore): Challenge[] {
  const delivery = deliver(MX_RECORDS, state.down);
  const list = MESSAGES.list;
  const verdict = evaluate(list, dnsData(state.policy));

  return [
    {
      id: 'backup-mx',
      goal: {
        en: `Make Alice’s server hand the message to ${backup.host}.`,
        ja: `Alice のサーバーがメールを ${backup.host} に渡すようにしてください。`,
      },
      hint: {
        en: 'The sender does not pick at random: it tries the MX records in a fixed order. When does it move on to the next one?',
        ja: '送り手はでたらめに選ぶのではなく、決まった順に MX レコードを試します。次のサーバーへ進むのはどんなときでしょうか？',
      },
      reached: delivery.deliveredTo === backup.host,
      why: {
        en: `${preferred.host} has preference ${preferred.preference}, lower than ${backup.host}’s ${backup.preference}, so it is tried first. It did not answer, so the sender moved on and ${backup.host} accepted after ${delivery.attempts.length} attempts. A higher-preference MX is a backup: it gets mail only when every lower one is unreachable.`,
        ja: `${preferred.host} の優先度は ${preferred.preference} で、${backup.host} の ${backup.preference} より小さいので先に試されます。応答がなかったので送り手は次へ進み、${delivery.attempts.length} 回目の試行で ${backup.host} が受け取りました。優先度の値が大きい MX は予備で、それより小さいものがすべてつながらないときだけメールを受け取ります。`,
      },
    },
    {
      id: 'list-to-spam',
      goal: {
        en: 'Change only example.com’s DMARC policy so that the mailing-list message goes to the spam folder instead of being rejected.',
        ja: 'example.com の DMARC ポリシーだけを変えて、メーリングリスト経由のメールが拒否されずに迷惑メールへ入るようにしてください。',
      },
      hint: {
        en: 'First work out whether the list message passes or fails DMARC. The policy only decides what happens to a message that fails.',
        ja: 'まず、リスト経由のメールが DMARC で pass か fail かを考えてください。ポリシーが決めるのは、fail したメールの扱いだけです。',
      },
      reached: verdict.action === 'quarantine',
      why: {
        en: `The list resent the message from ${list.connectingIp} with MAIL FROM ${list.mailFromDomain}: SPF gives “${verdict.spf}”, but for ${list.mailFromDomain}, which is ${verdict.spfAligned ? 'aligned' : 'not aligned'} with example.com. Its footer changed the body, so DKIM d=${list.dkim?.d ?? ''} gives “${verdict.dkim}”. With no aligned pass DMARC is “${verdict.dmarc}”, and p=${state.policy} sends a failing message to the spam folder. The policy changes only this step: the message fails under every policy.`,
        ja: `リストはこのメールを ${list.connectingIp} から MAIL FROM ${list.mailFromDomain} で送り直しました。SPF は「${verdict.spf}」ですが、それは ${list.mailFromDomain} に対してで、example.com とは${verdict.spfAligned ? '一致します' : '一致しません'}。本文の最後に足された署名欄で本文が変わったので、DKIM d=${list.dkim?.d ?? ''} は「${verdict.dkim}」です。一致したまま pass したものがないので DMARC は「${verdict.dmarc}」で、p=${state.policy} では fail したメールは迷惑メールへ入ります。ポリシーが変えるのはこの扱いだけで、どのポリシーでもこのメールは fail します。`,
      },
    },
  ];
}
