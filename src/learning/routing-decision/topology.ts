import type { NetworkTopology } from '../../types/topology';
import type { RouteProblem } from './types';

/** Node id the drill treats as "the router making the decision". */
export const DECIDING_ROUTER_ID = 'r-deciding';

/** Node id for the neighbor that owns a given next-hop address. */
export function nextHopNodeId(nextHop: string): string {
  return `hop-${nextHop}`;
}

/** Reverse of {@link nextHopNodeId}; `null` for non-neighbor node ids. */
export function nextHopFromNodeId(nodeId: string): string | null {
  return nodeId.startsWith('hop-') ? nodeId.slice('hop-'.length) : null;
}

/**
 * R1's own address on the next-hops' network. The generator's next-hops are
 * 192.0.2.1–250, so .254 is never one of them.
 */
export const DECIDING_ROUTER_IP = '192.0.2.254';

/** One interface on 192.0.2.0/24: every router on the diagram has an address. */
function lanInterface(ipAddress: string) {
  return [{ id: 'eth0', name: 'eth0', ipAddress, prefixLength: 24, macAddress: '' }];
}

/** Post-answer canvas feedback: color the LPM winner (and a wrong pick). */
export interface RouteHighlight {
  /** Next-hop of the longest-prefix-match winner — its edge turns green and animates. */
  readonly winner: string;
  /** A wrongly chosen next-hop — its edge turns red. */
  readonly wrongChoice?: string;
}

/**
 * Render a {@link RouteProblem} as a small star topology: the deciding router
 * in the middle and one neighbor router per unique next-hop around it. Clicking
 * a neighbor on the canvas is then a routing answer — the visual counterpart of
 * typing the next-hop address. Pass `highlight` after grading so the feedback
 * is visible on the network itself, not only in text.
 */
export function routeProblemTopology(
  problem: RouteProblem,
  highlight?: RouteHighlight,
): NetworkTopology {
  const nextHops = [...new Set(problem.routes.map((route) => route.nextHop))];
  // Wider than tall, and no wider than it needs to be: the drill's canvas is
  // short, and the smaller the spread the larger the names are drawn (REQ-486).
  const radius = { x: 220, y: 130 };
  const center = { x: 260, y: 200 };

  const neighborNodes = nextHops.map((nextHop, index) => {
    const angle = (2 * Math.PI * index) / nextHops.length - Math.PI / 2;
    return {
      id: nextHopNodeId(nextHop),
      type: 'router' as const,
      position: {
        x: Math.round(center.x + radius.x * Math.cos(angle)),
        y: Math.round(center.y + radius.y * Math.sin(angle)),
      },
      data: {
        label: nextHop,
        role: 'router' as const,
        layerId: 'l3' as const,
        // Without an address the editor marks every link "missing IP configuration" (REQ-486).
        interfaces: lanInterface(nextHop),
      },
    };
  });

  return {
    nodes: [
      {
        id: DECIDING_ROUTER_ID,
        type: 'router',
        position: center,
        data: {
          label: 'R1',
          role: 'router',
          layerId: 'l3',
          interfaces: lanInterface(DECIDING_ROUTER_IP),
        },
      },
      ...neighborNodes,
    ],
    edges: nextHops.map((nextHop) => {
      const isWinner = highlight?.winner === nextHop;
      const isWrong = !isWinner && highlight?.wrongChoice === nextHop;
      return {
        id: `e-${DECIDING_ROUTER_ID}-${nextHopNodeId(nextHop)}`,
        source: DECIDING_ROUTER_ID,
        target: nextHopNodeId(nextHop),
        type: 'smoothstep',
        ...(isWinner
          ? { animated: true, style: { stroke: 'var(--netlab-accent-green)', strokeWidth: 2.5 } }
          : {}),
        ...(isWrong ? { style: { stroke: 'var(--netlab-accent-red)', strokeWidth: 2.5 } } : {}),
      };
    }),
    areas: [],
    routeTables: new Map(),
  };
}
