/**
 * Challenges for the TCP flow-control lesson (REQ-449): goals reached by
 * choosing the Server application's reading speed and its MSS, then running
 * the transfer. Each is checked against what the simulator's TCP did on the
 * learner's last run — its segments, windows and rounds — not against a model
 * of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import { SERVER_BUFFER, TRANSFER_BYTES, type FlowRun } from '../simulation/tcpFlowLesson';
import { simChallenge } from './simChallengeKit';

/** The most rounds a transfer may take for the fast-transfer challenge. */
export const FLOW_ROUNDS_LIMIT = 3;

const roundsOf = (run: FlowRun) =>
  Math.max(0, ...run.rows.map((row) => (row.round === null ? -1 : row.round))) + 1;

interface Reopenings {
  readonly mss: number;
  /** The window each update carried, and the round it came in. */
  readonly updates: readonly { readonly round: number; readonly window: number }[];
}

/** A finished run in which the Server reopened its closed window more than once. */
function reopenedRepeatedly(run: FlowRun | null): Reopenings | null {
  if (!run?.completed || run.updates < 2) return null;
  return {
    mss: run.negotiated.clientSendMss,
    updates: run.rows
      .filter((row) => row.kind === 'window-update')
      .map((row) => ({ round: row.round ?? 0, window: row.window ?? 0 })),
  };
}

interface QuickTransfer {
  readonly rounds: number;
  readonly mss: number;
  readonly firstCwnd: number;
  readonly segments: number;
  readonly smallestRwnd: number;
}

/** A run that delivered every byte within the round limit. */
function deliveredQuickly(run: FlowRun | null): QuickTransfer | null {
  if (!run?.completed || run.delivered !== TRANSFER_BYTES) return null;
  const rounds = roundsOf(run);
  if (rounds > FLOW_ROUNDS_LIMIT) return null;
  const data = run.rows.filter((row) => row.kind === 'data');
  return {
    rounds,
    mss: run.negotiated.clientSendMss,
    firstCwnd: data[0]?.cwnd ?? 0,
    segments: data.length,
    smallestRwnd: Math.min(...data.map((row) => row.rwnd ?? SERVER_BUFFER)),
  };
}

export function tcpFlowControlChallenges(run: FlowRun | null): Challenge[] {
  return [
    simChallenge({
      id: 'several-updates',
      goal: {
        en: 'Make the Server reopen its closed window more than once in one transfer.',
        ja: '1 回の転送のなかで、Server が閉じたウィンドウを 2 回以上開き直すようにしてください。',
      },
      hint: {
        en: 'A closed window opens again only once enough of the buffer is free. A reader that stops frees it all at once; what does a reader that keeps going, a little at a time, do?',
        ja: '閉じたウィンドウは、バッファに十分な空きができてから開きます。読むのをやめたアプリは、再開すると一度に全部空けます。少しずつ読み続けるアプリなら、どうなるでしょうか？',
      },
      placeholder: {
        en: 'A reader that frees the buffer a little at a time makes the window close and reopen again and again.',
        ja: 'バッファを少しずつ空けるアプリだと、ウィンドウは閉じては開くことを繰り返します。',
      },
      facts: reopenedRepeatedly(run),
      // RFC 9293 §3.8.6.2.2: the receiver holds the window shut until min(half its buffer,
      // one MSS) is free, so a slow reader reopens it in steps of that size.
      why: ({ mss, updates }) => {
        const threshold = Math.min(SERVER_BUFFER / 2, mss);
        const list = updates.map((u) => `${u.window} B`).join(', ');
        const rounds = updates.map((u) => u.round).join(', ');
        return {
          en: `The Server sent ${updates.length} window updates, in rounds ${rounds}, opening the window to ${list}. Its application reads only a little each round, so the window keeps filling up again; and the Server reopens it only once at least min(${SERVER_BUFFER} ÷ 2, ${mss}) = ${threshold} bytes are free, so each reopening waits for the reader and is about that size, not just what was read last.`,
          ja: `Server はウィンドウ更新を ${updates.length} 回、${rounds} 回目に送り、ウィンドウを ${list} に開きました。アプリが 1 回に少ししか読まないので、ウィンドウはすぐまた埋まります。そして Server は min(${SERVER_BUFFER} ÷ 2, ${mss}) = ${threshold} バイト以上空くまで開かないので、開くたびにアプリが読むのを待ち、開く大きさもほぼその量になります。直前に読んだ分だけではありません。`,
        };
      },
    }),
    simChallenge({
      id: 'three-rounds',
      goal: {
        en: `Get all ${TRANSFER_BYTES} bytes across in ${FLOW_ROUNDS_LIMIT} rounds or fewer.`,
        ja: `${TRANSFER_BYTES} バイトすべてを ${FLOW_ROUNDS_LIMIT} 回以内で送り終えてください。`,
      },
      hint: {
        en: 'Two things limit each round: the receiver’s window (rwnd) and the sender’s cwnd. cwnd starts at two segments and is counted in segments. What makes each segment, and so the first window, bigger?',
        ja: '1 回に送れる量は、受信側のウィンドウ（rwnd）と送信側の cwnd で決まります。cwnd は 2 セグメントから始まり、セグメントの数で数えます。1 セグメント、つまり最初のウィンドウを大きくするのは何でしょうか？',
      },
      placeholder: {
        en: 'With room always free at the receiver, only cwnd limits a round; it starts at two segments and grows by one segment per ACK.',
        ja: '受信側にいつも空きがあれば、1 回の量を決めるのは cwnd だけです。cwnd は 2 セグメントから始まり、ACK ごとに 1 セグメント増えます。',
      },
      facts: deliveredQuickly(run),
      // RFC 5681 §3.1: the initial window and its growth are counted in segments (SMSS).
      why: ({ rounds, mss, firstCwnd, segments, smallestRwnd }) => ({
        en: `All ${TRANSFER_BYTES} bytes went in ${segments} data segments over ${rounds} rounds. cwnd started at 2 × ${mss} = ${firstCwnd} bytes and grew by one segment per ACK, and the receiver’s window never dropped below ${smallestRwnd} bytes, so cwnd alone set the pace. With a smaller MSS each segment, and so the first window, carries less.`,
        ja: `${TRANSFER_BYTES} バイトを ${segments} 個のデータセグメント、${rounds} 回で送りました。cwnd は 2 × ${mss} = ${firstCwnd} バイトから始まって ACK ごとに 1 セグメント増え、受信側のウィンドウは ${smallestRwnd} バイトより小さくなりませんでした。だから速さを決めたのは cwnd だけです。MSS が小さいと、1 セグメントも最初のウィンドウも小さくなります。`,
      }),
    }),
  ];
}
