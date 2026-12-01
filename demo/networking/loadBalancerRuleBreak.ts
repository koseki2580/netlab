/**
 * "What if a rule broke?" for the load-balancer lesson (REQ-451): a health
 * check takes a server that stops answering out of the choice. No RFC defines
 * it; every load balancer implements it (vendor practice: HAProxy `check`,
 * NGINX `health_check`, cloud target-group health checks). Without it, a dead
 * server stays in the choice; with least connections it is worse than round
 * robin, because a server that refuses every connection never has one open
 * and so always looks the least busy.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { REQUESTS, SERVERS, assign, type Assignment } from './loadBalancer';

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

/** web2 has crashed: it refuses every connection at once. */
export const DEAD: readonly boolean[] = [false, true, false];

/** The question's case: least connections, web2 dead, with or without the health check. */
export function ruleBreakAssignments(checked: boolean): Assignment[] {
  return assign(
    'least-connections',
    REQUESTS,
    DEAD.map((dead) => !(checked && dead)),
    DEAD,
  );
}

const failedOf = (result: readonly Assignment[]) => result.filter((a) => a.failed).length;
const countsOf = (result: readonly Assignment[]) =>
  SERVERS.map((_, s) => result.filter((a) => a.server === s).length);

export function loadBalancerRuleBreak(): RuleBreakSpec {
  const on = ruleBreakAssignments(true);
  const off = ruleBreakAssignments(false);
  const total = REQUESTS.length;
  const failed = failedOf(off);
  const answer = failed === 0 ? 'none' : failed > total / 2 ? 'most' : 'share';
  const dead = SERVERS[DEAD.indexOf(true)]!;
  const onCounts = countsOf(on);
  const offCounts = countsOf(off);
  const alive = SERVERS.filter((_, i) => !DEAD[i]);
  const onShares = SERVERS.flatMap((_, i) => (DEAD[i] ? [] : [onCounts[i]!]));
  const roundRobinFailed = failedOf(
    assign(
      'round-robin',
      REQUESTS,
      SERVERS.map(() => true),
      DEAD,
    ),
  );
  return {
    id: 'lb-health-check',
    rule: {
      en: 'A health check probes each server every few seconds and takes one that stops answering out of the choice (no RFC defines it; every load balancer does it).',
      ja: 'ヘルスチェックは数秒おきに各サーバを確かめ、応答しなくなったサーバを選ぶ対象から外します（RFC での定めはなく、どのロードバランサも実装している仕組みです）。',
    },
    question: {
      en: `${dead} has crashed: it refuses every connection at once. The load balancer uses least connections. Suppose there were no health check. How many of the ${total} requests would fail?`,
      ja: `${dead} が故障し、接続をすべてすぐに拒否します。ロードバランサは最小接続で割り当てます。もしヘルスチェックがなかったら、${total} 件のリクエストのうち何件が失敗するでしょう？`,
    },
    options: [
      {
        id: 'none',
        label: {
          en: 'None: least connections already steers around a server in trouble.',
          ja: '0 件。最小接続は調子の悪いサーバをもともと避けるから。',
        },
      },
      {
        id: 'share',
        label: {
          en: `About a third: ${dead}’s turn, one in ${SERVERS.length}.`,
          ja: `3 分の 1 ほど。${SERVERS.length} 台に 1 回の ${dead} の番の分だけ。`,
        },
      },
      {
        id: 'most',
        label: {
          en: `Most of them: ${dead} keeps winning the choice.`,
          ja: `ほとんど。${dead} が選ばれ続ける。`,
        },
      },
    ],
    answer,
    withRule: {
      en: `With the health check, ${dead} is taken out and ${alive.join(' and ')} share the ${total} requests (${onShares.join(' and ')}); ${failedOf(on)} fail.`,
      ja: `ヘルスチェックがあると ${dead} は外され、${alive.join(' と ')} が ${total} 件を ${onShares.join(' 件と ')} 件で分けます。失敗は ${failedOf(on)} 件です。`,
    },
    withoutRule: {
      en: `Without it, least connections sends ${failed} of the ${total} requests to ${dead}, and all of them are refused. A dead server refuses at once, so it never has a connection open: it always looks the least busy. ${SERVERS[0]} gets only ${offCounts[0]}.`,
      ja: `ヘルスチェックがないと、最小接続は ${total} 件のうち ${failed} 件を ${dead} に送り、そのすべてが拒否されます。故障したサーバはすぐに拒否するので、開いている接続がいつも 0 で、いちばん空いているように見えるからです。${SERVERS[0]} が受けるのは ${offCounts[0]} 件だけです。`,
    },
    protects: {
      en: `The algorithm only sees connections, not whether a server works. Round robin would lose ${dead}’s turn, ${roundRobinFailed} of ${total}; least connections loses ${failed}. The health check is what keeps a broken server out, whatever the algorithm.`,
      ja: `割り当て方が見ているのは接続の数だけで、サーバが動いているかどうかは見ていません。ラウンドロビンなら失うのは ${dead} の番の ${total} 件中 ${roundRobinFailed} 件ですが、最小接続では ${failed} 件です。どの割り当て方でも、壊れたサーバを外すのはヘルスチェックです。`,
    },
  };
}
