/**
 * "What if a rule broke?" for the IPv6 addressing lesson (REQ-451): RFC 4291
 * §2.2 — "The "::" can only appear once in an address." (RFC 5952 §4.2 builds
 * the canonical form on it.) With the rule off, a text with two "::" no longer
 * names one address: the zero groups it leaves out can be shared between the
 * two "::" in several ways, and each way is a different 128-bit value.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { canonical, parseIpv6 } from './ipv6Addressing';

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

/** The spelling the lesson's first question offered with two "::". */
export const AMBIGUOUS = '2001:db8::1::1';

/**
 * Every address `text` can stand for. With the rule, that is the one address
 * the lesson's parser reads, or none. Without it, each "::" stands for at
 * least one zero group (RFC 4291 §2.2), and every way of sharing the missing
 * groups between them is a reading.
 */
export function readings(text: string, oneDoubleColon: boolean): bigint[] {
  if (oneDoubleColon) {
    const value = parseIpv6(text);
    return value === null ? [] : [value];
  }
  const parts = text.trim().toLowerCase().split('::');
  if (parts.length <= 2) return readings(text, true);
  const groups = parts.map((part) => (part === '' ? [] : part.split(':')));
  const gaps = parts.length - 1;
  const missing = 8 - groups.flat().length;
  const out: bigint[] = [];
  const share = (left: number, sizes: number[]) => {
    if (sizes.length === gaps - 1) {
      if (left < 1) return;
      const all = [...sizes, left];
      const full = groups.flatMap((part, index) =>
        index < gaps ? [...part, ...Array<string>(all[index]!).fill('0')] : part,
      );
      const value = parseIpv6(full.join(':'));
      if (value !== null) out.push(value);
      return;
    }
    for (let size = 1; size <= left - (gaps - 1 - sizes.length); size += 1) {
      share(left - size, [...sizes, size]);
    }
  };
  share(missing, []);
  return out;
}

export function ipv6AddressingRuleBreak(): RuleBreakSpec {
  const on = readings(AMBIGUOUS, true);
  const off = readings(AMBIGUOUS, false).map(canonical);
  const answer = off.length > 1 ? 'several' : off.length === 1 ? 'one' : 'none';
  const list = off.join(', ');
  const listJa = off.join('、');
  const written = AMBIGUOUS.split(/::|:/).filter(Boolean).length;
  return {
    id: 'ipv6-addressing-one-double-colon',
    rule: {
      en: '“::” may appear only once in an address (RFC 4291 §2.2).',
      ja: '「::」は 1 つのアドレスに 1 回しか使えません（RFC 4291 §2.2）。',
    },
    question: {
      en: `Take the spelling ${AMBIGUOUS} from the first question. If “::” were allowed more than once, what would this text mean?`,
      ja: `最初の問題に出てきた ${AMBIGUOUS} という書き方を考えます。「::」を何回でも使えるとしたら、この文字列は何を表すでしょう？`,
    },
    options: [
      {
        id: 'one',
        label: {
          en: 'Exactly one address: the missing zeros are split evenly between the two “::”.',
          ja: 'ちょうど 1 つのアドレス。足りない 0 は 2 つの「::」に均等に分けられるから。',
        },
      },
      {
        id: 'first-greedy',
        label: {
          en: 'Exactly one address: the first “::” takes as many zero groups as it can.',
          ja: 'ちょうど 1 つのアドレス。前の「::」ができるだけ多くの 0 のグループを取るから。',
        },
      },
      {
        id: 'several',
        label: {
          en: 'Several addresses, and nothing in the text says which one is meant.',
          ja: 'いくつものアドレスになり、どれのことかは文字列からはわからない。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, ${AMBIGUOUS} is rejected (${on.length} addresses): the lesson’s explorer says it is not a valid IPv6 address, and every other spelling names exactly one address.`,
      ja: `規則があると、${AMBIGUOUS} は受け付けません（アドレスは ${on.length} 個）。レッスンのアドレス入力でも「有効な IPv6 アドレスではありません」と表示され、それ以外の書き方はどれもちょうど 1 つのアドレスを表します。`,
    },
    withoutRule: {
      en: `Without it, the text has ${written} groups, so the two “::” must stand for ${8 - written} zero groups between them, at least one each. That can be shared out in ${off.length} ways, which are ${off.length} different addresses: ${list}.`,
      ja: `規則がないと、この文字列には ${written} つのグループしかないので、2 つの「::」で合わせて ${8 - written} つの 0 のグループを表すことになります（それぞれ 1 つ以上）。分け方は ${off.length} 通りあり、${off.length} つの異なるアドレスになります：${listJa}。`,
    },
    protects: {
      en: `The rule makes every written address stand for exactly one 128-bit value. Without it, a firewall rule, a DNS record or a log line written ${AMBIGUOUS} could mean any of ${off.length} hosts, and two programs could read it differently without either reporting an error.`,
      ja: `この規則があるので、書かれたアドレスはどれもちょうど 1 つの 128 ビットの値を表します。規則がないと、${AMBIGUOUS} と書かれたファイアウォールのルールや DNS レコード、ログの行は、${off.length} 台のホストのどれのことにもなり得ます。2 つのプログラムが別々に読んでも、どちらもエラーを出しません。`,
    },
  };
}
