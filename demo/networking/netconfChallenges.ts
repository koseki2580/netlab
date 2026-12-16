/**
 * The NETCONF lesson's challenges (REQ-449, REQ-450): goals reached with the
 * "push to all three" controls and the confirmed-commit controls. Every
 * `reached` and every number in `why` comes from the model in netconf.ts.
 *
 * RFC 6241 §8.3.4.1: <commit> makes the whole candidate the running
 * configuration. RFC 6241 Appendix A: an address created with
 * operation="create" that already exists is `data-exists`. RFC 6241 §8.4.5.1:
 * a <confirmed/> commit is rolled back unless a confirming <commit> is issued
 * within the confirm-timeout.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  confirmedCommit,
  netconfPush,
  pushAll,
  startingDevices,
  uplinkChange,
  type Change,
  type Method,
} from './netconf';

/** When the script sends the confirming <commit>, s after the confirmed commit. */
export const CONFIRM_AFTER_S = 30;
/** The confirm-timeout slider. */
export const TIMEOUT_RANGE = { min: 10, max: 600, step: 10 } as const;

export type Trial = 'mtu' | 'shut-mgmt';

/** The lesson's controls after the reveal. */
export interface NetconfChallengeState {
  readonly method: Method;
  readonly description: string;
  readonly addresses: Readonly<Record<string, string>>;
  readonly mtus: Readonly<Record<string, string>>;
  readonly trial: Trial;
  readonly timeoutS: number;
}

const DEVICES = startingDevices();
const R2 = DEVICES[1]!;

/** The change set the confirmed-commit card sends to R2 for a trial. */
export function trialChanges(trial: Trial): Change[] {
  return trial === 'mtu'
    ? uplinkChange('uplink to core', '10.1.2.1/24', '9000')
    : [{ iface: 'eth0', leaf: 'enabled', value: 'false' }];
}

/** The confirmed commit the lesson shows for a trial and a timeout. */
export function confirmedFor(trial: Trial, timeoutS: number) {
  return confirmedCommit(R2.running, trialChanges(trial), {
    timeoutS,
    confirmAfterS: CONFIRM_AFTER_S,
    sessionIface: 'eth0',
  });
}

/** The changes R2 still runs once every timeout is over: those whose confirmation arrived in time. */
export function survivingTrials(timeoutS: number): Trial[] {
  return (['mtu', 'shut-mgmt'] as const).filter(
    (trial) => confirmedFor(trial, timeoutS).confirmedAtS !== null,
  );
}

const outcomesFor = (state: NetconfChallengeState) =>
  pushAll(
    DEVICES,
    (name) => uplinkChange(state.description, state.addresses[name] ?? '', state.mtus[name] ?? ''),
    state.method,
  );

/** The MTU change still reachable, yet rolled back: no confirmation within the timeout. */
const rollsBackReachable = (timeoutS: number) => {
  const result = confirmedFor('mtu', timeoutS);
  return result.reachable && result.rolledBackAtS !== null;
};

const TIMEOUTS: number[] = [];
for (let s = TIMEOUT_RANGE.min; s <= TIMEOUT_RANGE.max; s += TIMEOUT_RANGE.step) TIMEOUTS.push(s);

/** The longest offered confirm-timeout at which R2 still rolls the MTU change back (REQ-450). */
export const LONGEST_ROLLBACK_TIMEOUT_S = [...TIMEOUTS].reverse().find(rollsBackReachable)!;
const NEXT_TIMEOUT_S = LONGEST_ROLLBACK_TIMEOUT_S + TIMEOUT_RANGE.step;

export function netconfChallenges(state: NetconfChallengeState): Challenge[] {
  const outcomes = outcomesFor(state);
  const r1 = DEVICES[0]!;

  // 1. All or none across routers: R2 stays invalid, and no router changes.
  const r2Push = netconfPush(
    R2.running,
    uplinkChange(state.description, state.addresses.R2 ?? '', state.mtus.R2 ?? ''),
  );
  const r2Error = r2Push.errors[0];
  const aborted = outcomes.filter((o) => o.status === 'aborted');
  const unchanged = outcomes.every((o) => o.status === 'aborted' || o.status === 'rejected');
  const consistentNone = !r2Push.committed && aborted.length > 0 && unchanged;

  // 2. data-exists on R1: the address list is keyed by ip.
  const r1Push = netconfPush(
    r1.running,
    uplinkChange(state.description, state.addresses.R1 ?? '', state.mtus.R1 ?? ''),
  );
  const exists = r1Push.errors.find((e) => e.tag === 'data-exists');
  const r1Existing = r1.running.eth1!.addresses.map((a) => `${a.ip}/${a.prefixLength}`).join(', ');
  const dataExists = state.method !== 'cli' && exists !== undefined;

  // 3. The longest confirm-timeout that still rolls the reachable MTU change back.
  const confirmed = confirmedFor(state.trial, state.timeoutS);
  const rollback =
    state.trial === 'mtu' &&
    rollsBackReachable(state.timeoutS) &&
    state.timeoutS === LONGEST_ROLLBACK_TIMEOUT_S;

  return [
    {
      id: 'consistent-none',
      goal: {
        en: 'Leave R2’s MTU at an invalid value and push so that the three routers stay consistent: not one of them changes.',
        ja: 'R2 の MTU はまちがった値のままで、3 台がそろったままになるように送ってください。1 台も変わらないことが条件です。',
      },
      hint: {
        en: 'One router’s commit is all or nothing. What decides whether R1 and R3 commit when R2’s candidate fails <validate>?',
        ja: '1 台の commit は「全部か無しか」です。R2 の candidate が <validate> で失敗したとき、R1 と R3 が commit するかどうかは何で決まるでしょう？',
      },
      reached: consistentNone,
      why: consistentNone
        ? {
            en: `R2’s <validate> found ${r2Push.errors.length} error (${r2Error?.tag} at ${r2Error?.path}), so its candidate was discarded. Under “all or none” the orchestrator then committed no router: ${aborted.map((o) => o.device).join(' and ')}, valid on their own, were discarded too. Running eth1 is MTU ${outcomes.map((o) => o.running.eth1!.mtu).join(' / ')} on R1 / R2 / R3, exactly as before.`,
            ja: `R2 の <validate> がエラーを ${r2Push.errors.length} 件見つけたので（${r2Error?.path} で ${r2Error?.tag}）、R2 の candidate は破棄されました。「全台そろって」では、オーケストレーターはそこでどのルータにも commit しません。単独なら正しかった ${aborted.map((o) => o.device).join(' と ')} も破棄されます。running の eth1 の MTU は R1 / R2 / R3 で ${outcomes.map((o) => o.running.eth1!.mtu).join(' / ')}、元のままです。`,
          }
        : {
            en: 'Not yet: some router changed, or R2’s change is valid.',
            ja: 'まだです。どれかのルータが変わったか、R2 の変更が正しい値になっています。',
          },
    },
    {
      id: 'data-exists',
      goal: {
        en: 'With NETCONF, make R1 reject its change with the error-tag data-exists, by changing only R1’s new address.',
        ja: 'NETCONF で、R1 が変更を error-tag data-exists で拒否するようにしてください。変えてよいのは R1 の追加アドレスだけです。',
      },
      hint: {
        en: 'The new address is sent with nc:operation="create". What is already in R1’s running eth1?',
        ja: '追加アドレスは nc:operation="create" 付きで送られます。R1 の running の eth1 には、すでに何が入っているでしょう？',
      },
      reached: dataExists,
      why:
        dataExists && exists
          ? {
              en: `R1’s eth1 already has ${r1Existing}. The address list is keyed by ip, so “create” of ${exists.path.match(/ip='([^']+)'/)?.[1]} finds an entry and fails with data-exists at ${exists.path}, whatever the prefix length. Nothing was merged: R1’s running still has ${r1Push.running.eth1!.addresses.length} address.`,
              ja: `R1 の eth1 にはすでに ${r1Existing} があります。アドレスのリストは ip をキーにしているので、${exists.path.match(/ip='([^']+)'/)?.[1]} の「create」は既存の項目にぶつかり、プレフィックス長に関係なく ${exists.path} で data-exists になります。黙って上書きはされず、R1 の running のアドレスは ${r1Push.running.eth1!.addresses.length} 個のままです。`,
            }
          : {
              en: 'Not yet: R1’s new address is not one it already has.',
              ja: 'まだです。R1 の追加アドレスが、R1 にすでにあるアドレスになっていません。',
            },
    },
    {
      id: 'rollback-reachable',
      goal: {
        en: 'With the MTU change (the script can still reach R2), find the longest confirm-timeout at which R2 still rolls the change back by itself.',
        ja: 'MTU の変更（スクリプトは R2 に届いたまま）で、R2 が自分で元に戻す、いちばん長い confirm-timeout を見つけてください。',
      },
      hint: {
        en: `The confirming <commit> leaves the script ${CONFIRM_AFTER_S} s after the commit. When does it arrive too late?`,
        ja: `確定のための <commit> は、commit の ${CONFIRM_AFTER_S} 秒後にスクリプトから送られます。どんなときに間に合わないでしょう？`,
      },
      reached: rollback,
      why: rollback
        ? {
            en: `The confirmation comes at ${CONFIRM_AFTER_S} s, but the ${state.timeoutS} s timeout ran out first: at ${confirmed.rolledBackAtS} s R2 restored MTU ${confirmed.running.eth1!.mtu}. At ${NEXT_TIMEOUT_S} s the confirmation arrives within the timeout and the MTU stays at ${confirmedFor('mtu', NEXT_TIMEOUT_S).running.eth1!.mtu}. A rollback does not need a lost session: a timeout shorter than the script’s own pace is enough.`,
            ja: `確定は ${CONFIRM_AFTER_S} 秒後に来ますが、その前に ${state.timeoutS} 秒のタイムアウトが切れました。${confirmed.rolledBackAtS} 秒後、R2 は MTU を ${confirmed.running.eth1!.mtu} に戻しました。${NEXT_TIMEOUT_S} 秒にすると確定がタイムアウト内に届き、MTU は ${confirmedFor('mtu', NEXT_TIMEOUT_S).running.eth1!.mtu} のまま残ります。接続が切れなくても、スクリプトの確定より短いタイムアウトなら元に戻ります。`,
          }
        : {
            en: 'Not yet: the change is confirmed, the session is lost, or a longer timeout still rolls back.',
            ja: 'まだです。変更が確定しているか、接続が切れているか、もっと長いタイムアウトでも元に戻ります。',
          },
      // Tolerance one slider step (10 s): an estimate of 30 s uses the right
      // mechanism (the confirmation's time) and only misses that a confirmation
      // arriving exactly at the timeout is still within it.
      estimate: {
        unit: { en: 's', ja: '秒' },
        value: LONGEST_ROLLBACK_TIMEOUT_S,
        tolerance: TIMEOUT_RANGE.step,
        question: {
          en: 'First, estimate: the longest confirm-timeout at which R2 still rolls the MTU change back, in seconds?',
          ja: 'まず予想：R2 が MTU の変更を自分で元に戻す、いちばん長い confirm-timeout は何秒？',
        },
        gap: {
          en: `Only the confirmation’s time matters, since the script never loses R2: it confirms at ${CONFIRM_AFTER_S} s, and a confirmation within the timeout keeps the change (at ${NEXT_TIMEOUT_S} s, MTU ${confirmedFor('mtu', NEXT_TIMEOUT_S).running.eth1!.mtu} stays). The slider moves in ${TIMEOUT_RANGE.step} s steps, so the longest timeout that rolls back is ${LONGEST_ROLLBACK_TIMEOUT_S} s.`,
          ja: `スクリプトは R2 に届いたままなので、効くのは確定の時刻だけです。確定は ${CONFIRM_AFTER_S} 秒後で、タイムアウト内に届けば変更は残ります（${NEXT_TIMEOUT_S} 秒なら MTU ${confirmedFor('mtu', NEXT_TIMEOUT_S).running.eth1!.mtu} が残ります）。スライダーは ${TIMEOUT_RANGE.step} 秒刻みなので、元に戻るいちばん長いタイムアウトは ${LONGEST_ROLLBACK_TIMEOUT_S} 秒です。`,
        },
      },
    },
  ];
}
