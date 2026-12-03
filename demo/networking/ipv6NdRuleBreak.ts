/**
 * "What if a rule broke?" for the IPv6 ND lesson (REQ-451): neighbour
 * unreachability detection. When a host sends to a neighbour whose entry is
 * STALE, it enters DELAY and, with no confirmation, PROBE: unicast Neighbor
 * Solicitations, then the entry is deleted (RFC 4861 §7.3.3). With that rule
 * off, A keeps B's cached MAC and keeps sending to it after B is gone.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { lessonScenario, nudTimeline, type NdEvent, type NdState } from './ipv6Nd';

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

/** The lesson's asked story: B is unplugged at 35 s, A sends again at 40 s. */
export function nudEvents(nud: boolean): NdEvent[] {
  return nudTimeline({ ...lessonScenario(true), nud });
}

export interface NudOutcome {
  /** Unicast probes A sends B. */
  readonly probes: number;
  /** When the entry is deleted, s, or null if it never is. */
  readonly deletedAtS: number | null;
  /** The entry's state at the end of the story. */
  readonly finalState: NdState;
  /** The story's end, s. */
  readonly untilS: number;
}

export function nudOutcome(nud: boolean): NudOutcome {
  const events = nudEvents(nud);
  const deleted = events.find((event) => event.kind === 'deleted');
  return {
    probes: events.filter((event) => event.kind === 'ns-unicast').length,
    deletedAtS: deleted ? deleted.atMs / 1000 : null,
    finalState: events[events.length - 1]!.state,
    untilS: lessonScenario(true).untilMs / 1000,
  };
}

export function ipv6NdRuleBreak(): RuleBreakSpec {
  const on = nudOutcome(true);
  const off = nudOutcome(false);
  const answer = off.deletedAtS === null && off.finalState !== 'NONE' ? 'keeps-sending' : 'deleted';
  return {
    id: 'ipv6-nd-nud',
    rule: {
      en: 'When A sends to a neighbour whose entry is STALE, it checks that the neighbour is still there: DELAY, then unicast Neighbor Solicitations, and the entry is deleted if none is answered (RFC 4861 §7.3.3).',
      ja: 'A は、エントリが STALE の近隣へ送るとき、相手がまだいるかを確かめます。DELAY のあとユニキャストで Neighbor Solicitation を送り、どれにも応答がなければエントリを消します（RFC 4861 §7.3.3）。',
    },
    question: {
      en: 'B is unplugged at 35 s, and A sends to B again at 40 s. If A never made this check, what would happen to its entry for B?',
      ja: 'B は 35 秒に抜かれ、A は 40 秒にまた B へ送ります。A がこの確認を一切しなかったら、A の B のエントリはどうなるでしょう？',
    },
    options: [
      {
        id: 'expires',
        label: {
          en: 'It is removed when ReachableTime runs out, so A resolves B afresh and finds it gone.',
          ja: 'ReachableTime が切れた時点で消えるので、A は B を解決し直し、いないことに気付く。',
        },
      },
      {
        id: 'keeps-sending',
        label: {
          en: 'It stays, and A keeps sending to B’s old MAC address with nothing telling it B is gone.',
          ja: 'エントリは残り、A は B の古い MAC アドレス宛てに送り続ける。B がいないと知らせるものは何もない。',
        },
      },
      {
        id: 'error-at-once',
        label: {
          en: 'A’s send fails at once with an error, because B does not answer.',
          ja: 'B が応答しないので、A の送信はその場でエラーになる。',
        },
      },
      {
        id: 'deleted',
        label: {
          en: 'Nothing changes: the entry is still deleted a few seconds after A sends.',
          ja: '何も変わらない。A が送った数秒後に、やはりエントリは消える。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the check, A’s packet at 40 s moves the entry to DELAY; ${on.probes} unicast probes go unanswered and the entry is deleted at ${on.deletedAtS} s. A’s next packet starts address resolution again, which fails, so A’s application gets an error.`,
      ja: `確認があると、40 秒の送信でエントリは DELAY になり、ユニキャストの確認 ${on.probes} 回に応答がないので ${on.deletedAtS} 秒に消えます。A の次の送信はアドレス解決からやり直して失敗し、A のアプリケーションにエラーが返ります。`,
    },
    withoutRule: {
      en: `Without it, A sends ${off.probes} probes and the entry is still ${off.finalState} at ${off.untilS} s: every packet for B goes to a MAC address nobody answers to and is lost without a word. A would go on like this until its cache dropped the entry for some other reason.`,
      ja: `確認がないと、A の確認は ${off.probes} 回で、${off.untilS} 秒になってもエントリは ${off.finalState} のままです。B 宛てのパケットはすべて、誰も応答しない MAC アドレスへ送られ、何も知らされないまま失われます。キャッシュが別の理由でエントリを消すまで、この状態が続きます。`,
    },
    protects: {
      en: `NUD notices a vanished neighbour only when it matters, when A has something to send, and costs ${on.probes} small solicitations to find out: here it turns endless silent loss into a deleted entry at ${on.deletedAtS} s and an error A can act on. A host uses the same check to move to another default router when its first one dies.`,
      ja: `NUD は、近隣が消えたことに「A に送るものがあるとき」だけ気付き、その確認にかかるのは小さな Solicitation ${on.probes} 回です。この例では、いつまでも続く気付かれない損失を、${on.deletedAtS} 秒のエントリ削除と、A が対処できるエラーに変えます。ホストは同じ確認で、既定のルータが止まったときに別のルータへ切り替えます。`,
    },
  };
}
