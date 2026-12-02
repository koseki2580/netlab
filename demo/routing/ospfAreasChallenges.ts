/**
 * The OSPF areas lesson's challenges (REQ-449): goals reached with the LAN's
 * stop/start buttons and "restart all together". Every `reached` and every
 * priority and router ID in `why` comes from the lesson's LSDB (the
 * simulator's DR election, via ospfAreasLesson.ts).
 *
 * RFC 2328 §9.4: the DR and BDR are the routers with the highest priority
 * (then router ID), but a router that comes up on a LAN that already has a DR
 * and BDR accepts them: the election never takes a role away from a router
 * that holds it. Only when they leave, or every router restarts, is the role
 * open again.
 */
import type { Challenge } from '../components/LessonChallenges';
import { LAN_ROUTERS, labelOfRouterId, lessonLsdb, type LanState } from './ospfAreasLesson';

export function ospfAreasChallenges(lan: LanState): Challenge[] {
  const [segment] = lessonLsdb(lan).segments;
  const members = segment?.members ?? [];
  const priorityOf = (routerId: string | null) =>
    members.find((member) => member.routerId === routerId)?.priority ?? 0;
  const allRunning = lan.stopped.length === 0;
  const dr = labelOfRouterId(lan.dr);
  const bdr = labelOfRouterId(lan.bdr);
  const others = members
    .filter((member) => member.routerId !== lan.dr && member.routerId !== lan.bdr)
    .map((member) => `${labelOfRouterId(member.routerId)} ${member.priority}`);
  const lanNames = LAN_ROUTERS.map((router) => router.label).join(', ');

  return [
    {
      id: 'r7-dr',
      goal: {
        en: `Make R7, the highest priority, the DR with every LAN router (${lanNames} and R1) running.`,
        ja: `いちばんプライオリティの高い R7 を DR にしてください。LAN のルータ（${LAN_ROUTERS.map((router) => router.label).join('、')}、R1）はすべて動いている状態にします。`,
      },
      hint: {
        en: 'Start R7 and see who stays DR. When does a better router get the role: when it joins, or only when the role is open?',
        ja: 'R7 を起動して、だれが DR のままか見てください。よりよいルータが役に就けるのは、参加したときでしょうか、それとも役が空いたときだけでしょうか。',
      },
      reached: allRunning && dr === 'R7',
      why: {
        en: `DR ${dr} (priority ${priorityOf(lan.dr)}, router ID ${lan.dr}), BDR ${bdr} (priority ${priorityOf(lan.bdr)}). Starting R7 alone is not enough: a router joining a LAN that has a DR waits. R7 got the role only when it was open, after the DR and BDR left or everyone restarted together.`,
        ja: `DR は ${dr}（プライオリティ ${priorityOf(lan.dr)}、ルータ ID ${lan.dr}）、BDR は ${bdr}（プライオリティ ${priorityOf(lan.bdr)}）です。R7 を起動するだけでは足りません。DR がいる LAN に参加したルータは待つからです。R7 が役に就けたのは、DR と BDR がいなくなったときか、全台が同時に再起動したときに役が空いたからです。`,
      },
    },
    {
      id: 'r1-bdr',
      goal: {
        en: 'Make R1, the lowest priority (1), the BDR with every LAN router running.',
        ja: 'いちばんプライオリティの低い R1（1）を BDR にしてください。LAN のルータはすべて動いている状態にします。',
      },
      hint: {
        en: 'R1 can only win while the routers above it are away. What happens to its role when they come back?',
        ja: 'R1 が選ばれるのは、上のルータがいない間だけです。上のルータが戻ってきたとき、R1 の役はどうなるでしょう。',
      },
      reached: allRunning && bdr === 'R1',
      why: {
        en: `BDR ${bdr} with priority ${priorityOf(lan.bdr)}, while ${others.join(', ')} (and the DR, ${dr} ${priorityOf(lan.dr)}) all run. R1 took the role while the better routers were stopped, and they did not take it back when they started: an OSPF election never removes a router from a role it holds.`,
        ja: `BDR はプライオリティ ${priorityOf(lan.bdr)} の ${bdr} で、${others.join('、')}（それに DR の ${dr} ${priorityOf(lan.dr)}）もすべて動いています。R1 はよりよいルータが止まっている間に役に就き、それらが起動しても役を取り返されませんでした。OSPF の選出は、役に就いているルータからその役を取り上げません。`,
      },
    },
  ];
}
