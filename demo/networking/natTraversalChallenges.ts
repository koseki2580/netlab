/** REQ-449 — the NAT-traversal lesson's challenges, checked by its ICE model (TC-3106). */
import type { Challenge } from '../components/LessonChallenges';
import { NAT_BEHAVIOUR, pathCost, show, traverseTypes, type NatType } from './natTraversal';

export interface NatTraversalChallengeState {
  readonly natA: NatType;
  readonly natB: NatType;
  readonly bitrate: number;
}

export function natTraversalChallenges(state: NatTraversalChallengeState): Challenge[] {
  const ice = traverseTypes(state.natA, state.natB);
  const punch = traverseTypes(state.natA, state.natB, false);
  const cost = ice.selected ? pathCost(ice.selected, state.bitrate) : null;
  const direct = cost !== null && !cost.relayed;
  const relayed = cost !== null && cost.relayed;
  const a = NAT_BEHAVIOUR[state.natA];
  const b = NAT_BEHAVIOUR[state.natB];
  const selected = ice.selected;
  const letsIn =
    b.filtering === 'EIF'
      ? { en: 'it lets in any sender', ja: 'どこからのパケットも通す' }
      : {
          en: 'it lets in any port of an IP B has already sent to',
          ja: 'B が送ったことのある IP からなら、どのポートでも通す',
        };
  const pairText = selected
    ? `${selected.local.type} → ${selected.remote.type} ${show(selected.remote.address)}`
    : '—';

  return [
    {
      id: 'direct-change-b',
      goal: {
        en: 'Keep A’s NAT symmetric and make the call go direct, without the relay — changing only B’s NAT.',
        ja: 'A の NAT はシンメトリックのまま、B の NAT だけを変えて、リレーを使わず直接つながるようにしてください。',
      },
      hint: {
        en: 'A’s symmetric NAT sends to B from a port STUN never saw. Which filtering on B’s side still lets that port in?',
        ja: 'A のシンメトリック NAT は、STUN が見たことのないポートから B へ送ります。B 側のどのフィルタリングなら、そのポートを通しますか？',
      },
      reached: state.natA === 'symmetric' && direct,
      // RFC 4787 §5: EIF lets in any address, ADF any port of an IP the host
      // sent to, APDF only the exact IP and port.
      why: {
        en: `A’s symmetric NAT (${a.mapping}) sends to B from ${show(punch.usedTowardPeer.A)}, not the ${show(punch.reflexive.A)} STUN saw. B’s NAT filters ${b.filtering}: ${letsIn.en}, so that packet gets in and ICE uses ${pairText} with a ${cost?.rttMs} ms round trip, and the TURN server carries nothing. Against APDF the new port would be dropped.`,
        ja: `A のシンメトリック NAT（${a.mapping}）は、STUN が見た ${show(punch.reflexive.A)} ではなく ${show(punch.usedTowardPeer.A)} から B へ送ります。B の NAT のフィルタリングは ${b.filtering}（${letsIn.ja}）なので、このパケットは届きます。ICE は ${pairText} を使い、往復は ${cost?.rttMs} ms、TURN サーバは何も運びません。APDF なら新しいポートは捨てられます。`,
      },
    },
    {
      id: 'relay-without-symmetric-a',
      goal: {
        en: 'Make the call need the TURN relay while A’s NAT is not symmetric.',
        ja: 'A の NAT をシンメトリック以外にしたまま、通話に TURN のリレーが必要になるようにしてください。',
      },
      hint: {
        en: 'A relay is needed when one side’s NAT picks a new port for each destination and the other side lets in only the exact port it sent to.',
        ja: '一方の NAT が宛先ごとに新しいポートを選び、もう一方の NAT が送ったことのある正確なポートしか通さないとき、リレーが必要になります。',
      },
      reached: state.natA !== 'symmetric' && relayed,
      why: {
        en: `B’s NAT maps ${b.mapping}: STUN saw B as ${show(punch.reflexive.B)}, but toward A it sends from ${show(punch.usedTowardPeer.B)}, and A’s NAT filters ${a.filtering}, so it drops that port. A’s packet to ${show(punch.reflexive.B)} hits the hole B opened for the STUN server only, and is dropped too. ICE falls back to ${pairText}: ${cost?.rttMs} ms round trip, and the TURN server relays ${cost?.turnKbps} kbit/s for this one call.`,
        ja: `B の NAT のマッピングは ${b.mapping} です。STUN には B が ${show(punch.reflexive.B)} に見えましたが、A へは ${show(punch.usedTowardPeer.B)} から送ります。A の NAT のフィルタリングは ${a.filtering} なので、このポートは捨てられます。A から ${show(punch.reflexive.B)} へのパケットも、B が STUN サーバ向けにだけ開けた穴に当たって捨てられます。ICE は ${pairText} に切り替え、往復は ${cost?.rttMs} ms、TURN サーバはこの 1 通話で ${cost?.turnKbps} kbit/s を中継します。`,
      },
    },
  ];
}
