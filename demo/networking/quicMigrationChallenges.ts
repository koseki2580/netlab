/**
 * Challenges for the QUIC migration and 0-RTT lesson (REQ-449, REQ-450): goals
 * reached with the lesson's RTT slider and request method, each checked with
 * the lesson's model of the round trips before the first byte.
 */
import type { Challenge } from '../components/LessonChallenges';
import { timeToFirstByte } from './quicMigration';

/** The page's RTT slider. */
export const QM_RTT_MIN_MS = 10;
export const QM_RTT_MAX_MS = 300;
export const QM_RTT_STEP_MS = 10;

/** How much sooner the resumed QUIC connection must deliver its first byte. */
export const QM_SAVING_MS = 300;

export interface QuicMigrationChallengeState {
  readonly rttMs: number;
  readonly method: string;
}

/** How much sooner 0-RTT QUIC gets its first byte than a new TCP + TLS connection. */
function saving(rttMs: number, method: string): number {
  return (
    timeToFirstByte('tcp-tls', rttMs, method).firstByteMs -
    timeToFirstByte('quic-0rtt', rttMs, method).firstByteMs
  );
}

/** The smallest RTT on the slider at which a GET over 0-RTT QUIC saves QM_SAVING_MS. */
export function smallestSavingRttMs(): number {
  for (let rtt = QM_RTT_MIN_MS; rtt <= QM_RTT_MAX_MS; rtt += QM_RTT_STEP_MS) {
    if (saving(rtt, 'GET') >= QM_SAVING_MS) return rtt;
  }
  return QM_RTT_MAX_MS;
}

export function quicMigrationChallenges(state: QuicMigrationChallengeState): Challenge[] {
  const { rttMs, method } = state;
  const tcp = timeToFirstByte('tcp-tls', rttMs, method);
  const quic = timeToFirstByte('quic', rttMs, method);
  const zero = timeToFirstByte('quic-0rtt', rttMs, method);
  const answer = smallestSavingRttMs();
  const below = answer - QM_RTT_STEP_MS;
  const belowSaving = saving(below, 'GET');
  const at = (rtt: number) => ({
    tcp: timeToFirstByte('tcp-tls', rtt, 'GET').firstByteMs,
    zero: timeToFirstByte('quic-0rtt', rtt, 'GET').firstByteMs,
  });
  const answerTimes = at(answer);

  return [
    {
      id: 'zero-rtt-saving',
      goal: {
        en: `With GET, find the smallest RTT at which a resumed QUIC connection (0-RTT) gets its first byte at least ${QM_SAVING_MS} ms sooner than a new TCP + TLS connection.`,
        ja: `GET のまま、0-RTT で再開した QUIC が、初回の TCP + TLS より ${QM_SAVING_MS} ms 以上早く最初の 1 バイトを受け取れる、最も小さい RTT を見つけてください。`,
      },
      hint: {
        en: 'Count the round trips each one waits before its request can leave. Which handshakes does 0-RTT QUIC skip that a new TCP + TLS connection must do?',
        ja: 'リクエストを送れるまでに、それぞれ何往復待つかを数えてみましょう。初回の TCP + TLS がしなければならないハンドシェイクのうち、0-RTT の QUIC が飛ばすのはどれですか？',
      },
      // RFC 9001 §4.6.1: 0-RTT data rides in the first flight; RFC 9293 §3.5: TCP's own
      // SYN / SYN-ACK comes before the TLS 1.3 handshake (RFC 8446 §2).
      reached: method === 'GET' && rttMs === answer,
      why: {
        en: `A new TCP + TLS connection waits ${tcp.roundTripsBeforeRequest} round trips (TCP's SYN / SYN-ACK, then the TLS 1.3 handshake) before the request leaves, so its first byte comes at ${tcp.roundTripsBeforeRequest + 1} × ${rttMs} = ${tcp.firstByteMs} ms. 0-RTT QUIC sends the GET in its first flight: ${zero.firstByteMs} ms. It saves ${tcp.roundTripsBeforeRequest - zero.roundTripsBeforeRequest} round trips, ${saving(rttMs, method)} ms; at ${below} ms it would save only ${belowSaving} ms.`,
        ja: `初回の TCP + TLS は、リクエストを送るまでに ${tcp.roundTripsBeforeRequest} 往復（TCP の SYN / SYN-ACK と、TLS 1.3 のハンドシェイク）待つので、最初の 1 バイトは ${tcp.roundTripsBeforeRequest + 1} × ${rttMs} = ${tcp.firstByteMs} ms です。0-RTT の QUIC は最初の送信に GET を入れるので ${zero.firstByteMs} ms です。${tcp.roundTripsBeforeRequest - zero.roundTripsBeforeRequest} 往復、${saving(rttMs, method)} ms 早くなります。${below} ms では ${belowSaving} ms しか早くなりません。`,
      },
      estimate: {
        unit: { en: 'ms', ja: 'ms' },
        value: answer,
        // One slider step: counting the two skipped round trips gives 300 ÷ 2 exactly, so only
        // a slip of one step on the slider is still close.
        tolerance: QM_RTT_STEP_MS,
        question: {
          en: `First, estimate: with GET, what is the smallest RTT, in ms, at which 0-RTT QUIC gets its first byte ${QM_SAVING_MS} ms sooner than a new TCP + TLS connection? (The slider runs from ${QM_RTT_MIN_MS} to ${QM_RTT_MAX_MS} ms.)`,
          ja: `まず予想：GET で、0-RTT の QUIC が初回の TCP + TLS より ${QM_SAVING_MS} ms 早く最初の 1 バイトを受け取れる最も小さい RTT は何 ms？（スライダーは ${QM_RTT_MIN_MS}〜${QM_RTT_MAX_MS} ms）`,
        },
        gap: {
          en: `0-RTT saves two round trips over a new TCP + TLS connection, not one: TCP's own SYN / SYN-ACK and the TLS 1.3 handshake. So the saving is 2 × RTT, and ${QM_SAVING_MS} ms needs ${answer} ms (first byte ${answerTimes.tcp} ms against ${answerTimes.zero} ms).`,
          ja: `0-RTT が初回の TCP + TLS より早くなるのは 1 往復ではなく 2 往復です。TCP 自身の SYN / SYN-ACK と、TLS 1.3 のハンドシェイクです。だから差は 2 × RTT で、${QM_SAVING_MS} ms には ${answer} ms が要ります（最初の 1 バイトは ${answerTimes.tcp} ms と ${answerTimes.zero} ms）。`,
        },
      },
    },
    {
      id: 'no-zero-rtt-gain',
      goal: {
        en: 'Make the resumed QUIC connection (0-RTT) get its first byte no sooner than a new QUIC connection.',
        ja: '0-RTT で再開した QUIC が、初回の QUIC より早く最初の 1 バイトを受け取れないようにしてください。',
      },
      hint: {
        en: 'Anyone who copies 0-RTT data can send it to the server again. Which requests would be harmed if the server ran them twice?',
        ja: '0-RTT のデータは、コピーした人がもう一度サーバーへ送れます。2 回実行されると困るのは、どんなリクエストでしょうか？',
      },
      // RFC 8446 §8 and RFC 9001 §9.2: 0-RTT data can be replayed, so only requests that are
      // safe to repeat go in it; RFC 9110 §9.2.1 lists GET, HEAD and OPTIONS as safe.
      reached: zero.firstByteMs === quic.firstByteMs,
      why: {
        en: `${method} can change something on the server, and 0-RTT data can be replayed, so the client keeps it until the handshake is done: it leaves after ${zero.roundTripsBeforeRequest} round trip, the same as a new QUIC connection, and both first bytes come at ${zero.firstByteMs} ms. The resumption ticket still saves the certificate check, but not a round trip.`,
        ja: `${method} はサーバー側で何かを変えうるうえ、0-RTT のデータはリプレイされることがあるので、クライアントはハンドシェイクが終わるまで送りません。${zero.roundTripsBeforeRequest} 往復後に送るのは初回の QUIC と同じで、最初の 1 バイトはどちらも ${zero.firstByteMs} ms です。再開用のチケットで証明書の確認は省けますが、往復は減りません。`,
      },
    },
  ];
}
