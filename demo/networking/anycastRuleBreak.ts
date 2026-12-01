/**
 * "What if a rule broke?" for the anycast lesson (REQ-451): a site whose
 * service fails withdraws its announcement of the anycast prefix. RFC 4786
 * (BCP 126, Operation of Anycast Services) §4.4.1 recommends tying the route
 * to the service's health so that a failed node stops attracting traffic;
 * BGP itself (RFC 4271) only carries the announcement and knows nothing of the
 * servers behind it. If the routers keep announcing after the servers fail,
 * every network still prefers the routes to that site, and the users it
 * attracts get no answer.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { SITES, USERS, routeFor, type Route, type SiteId, type UserId } from './anycast';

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

/** The site whose servers fail in the question. */
export const FAILED_SITE: SiteId = 'site-fra';

export interface FailRow {
  readonly user: UserId;
  readonly route: Route;
  /** Whether a live server answers at the end of the route. */
  readonly answered: boolean;
}

/** Each user when FAILED_SITE's servers fail, with or without the site withdrawing its route. */
export function siteFails(withdraws: boolean): readonly FailRow[] {
  const announcing = withdraws ? SITES.filter((site) => site !== FAILED_SITE) : SITES;
  return USERS.map((user) => {
    const route = routeFor(user, announcing)!;
    return { user, route, answered: route.site !== FAILED_SITE };
  });
}

const CITY: Record<SiteId, readonly [string, string]> = {
  'site-tyo': ['Tokyo', '東京'],
  'site-fra': ['Frankfurt', 'フランクフルト'],
  'site-nyc': ['New York', 'ニューヨーク'],
};
const USER_NAME: Record<UserId, readonly [string, string]> = {
  'isp-osaka': ['Osaka', '大阪'],
  'isp-sg': ['Singapore', 'シンガポール'],
  'isp-london': ['London', 'ロンドン'],
  'isp-chicago': ['Chicago', 'シカゴ'],
};

export function anycastRuleBreak(): RuleBreakSpec {
  const before = siteFails(false);
  const after = siteFails(true);
  const lost = before.filter((row) => !row.answered);
  const answer =
    lost.length === 0 ? 'fail-over' : lost.length === USERS.length ? 'everyone' : 'some-lost';
  const moves = lost.map((row) => {
    const now = after.find((other) => other.user === row.user)!;
    return { user: row.user, from: row.route, to: now.route };
  });
  const [fraEn, fraJa] = CITY[FAILED_SITE];
  const lostEn = lost.map((row) => USER_NAME[row.user][0]).join(' and ');
  const lostJa = lost.map((row) => USER_NAME[row.user][1]).join('と');
  return {
    id: 'anycast-withdraw',
    rule: {
      en: 'A site whose servers stop answering withdraws its announcement of the anycast prefix, so routers stop sending users there (RFC 4786, BCP 126, an operational practice: BGP itself does not know whether the servers are up).',
      ja: 'サーバが応答しなくなった拠点は、エニーキャストのプレフィックスの広告を取り下げ、ルータがそこへ利用者を送らないようにします（RFC 4786、BCP 126 の運用上の推奨。BGP 自体はサーバが動いているかを知りません）。',
    },
    question: {
      en: `All three sites are up and announcing. Then the servers in ${fraEn} crash, but its routers keep announcing the prefix. What happens to the ${USERS.length} users?`,
      ja: `3 拠点とも稼働して広告しています。そこで${fraJa}のサーバが止まりますが、${fraJa}のルータは広告を続けます。${USERS.length} 人の利用者はどうなるでしょう？`,
    },
    options: [
      {
        id: 'fail-over',
        label: {
          en: 'Nothing much: anycast sends them to another site by itself, just a little slower.',
          ja: 'たいしたことはない。エニーキャストがひとりでに別の拠点へ送るので、少し遅くなるだけ。',
        },
      },
      {
        id: 'some-lost',
        label: {
          en: `Those whose route ends in ${fraEn} get no answer; the others are unaffected.`,
          ja: `経路が${fraJa}で終わる利用者は応答を得られず、ほかの利用者には影響がない。`,
        },
      },
      {
        id: 'everyone',
        label: {
          en: 'Every user loses the service: they all send to the same address.',
          ja: '全員がサービスを失う。みな同じアドレスへ送っているから。',
        },
      },
    ],
    answer,
    withRule: {
      en: `When ${fraEn} withdraws, BGP moves its users: ${moves
        .map(
          (m) =>
            `${USER_NAME[m.user][0]} to ${CITY[m.to.site][0]} (${m.from.rttMs} → ${m.to.rttMs} ms)`,
        )
        .join(', ')}. All ${USERS.length} users are answered.`,
      ja: `${fraJa}が取り下げると、BGP がその利用者を移します。${moves
        .map(
          (m) =>
            `${USER_NAME[m.user][1]}は${CITY[m.to.site][1]}へ（${m.from.rttMs} → ${m.to.rttMs} ms）`,
        )
        .join('、')}。${USERS.length} 人とも応答を得られます。`,
    },
    withoutRule: {
      en: `Without the withdrawal, ${lost.length} of the ${USERS.length} users (${lostEn}) still have their shortest AS path to ${fraEn} and get no answer, for as long as the routers keep announcing. The others never went to ${fraEn}, so they see nothing.`,
      ja: `取り下げないと、${USERS.length} 人のうち ${lost.length} 人（${lostJa}）は今も${fraJa}への AS パスがいちばん短いままで、ルータが広告を続ける限り応答を得られません。ほかの利用者はもともと${fraJa}へ行っていないので、何も起きません。`,
    },
    protects: {
      en: `Anycast fails over only through routing: the route must disappear when the service does, which is why RFC 4786 asks operators to tie the announcement to the service's health. Without that, ${lost.length} users here are cut off instead of being moved.`,
      ja: `エニーキャストが別の拠点へ切り替わるのは、経路が変わったときだけです。サービスが止まったら経路も消えなければならないので、RFC 4786 は広告をサービスの状態に結びつけるよう求めています。それがないと、ここでは ${lost.length} 人が移されずに切り離されます。`,
    },
  };
}
