/**
 * The MPLS-TE lesson's failure question (REQ-684): the link B–Z fails with the
 * three LSPs as first asked for. How much does D–Z carry while B's bypass is in
 * use, and where does LSP 1 go once A has run CSPF again? Every answer comes
 * from `fastReroute` in mplsTe.ts.
 */
import {
  cspfPlacement,
  fastReroute,
  lspRequests,
  unreservedGbps,
  LINKS,
  type Path,
} from './mplsTe';
import { START_LSP3_GBPS } from './mplsTeChallenges';

/** The link the learner fails. */
export const FAILED_LINK = 'B-Z';

const routeOf = (path: Path | null) => path?.routers.join('-') ?? 'refused';

export function failureQuestion() {
  const requests = lspRequests(START_LSP3_GBPS);
  const [lsp1, , lsp3] = requests;
  const frr = fastReroute(requests, FAILED_LINK);
  const unaffected = cspfPlacement(requests).reservedGbps;
  const acz = LINKS.filter((link) => link.id === 'A-C' || link.id === 'C-Z');
  return {
    /** Gbit/s on D–Z just after the failure. */
    load: {
      options: [
        0,
        lsp1!.bandwidthGbps,
        lsp1!.bandwidthGbps + lsp3!.bandwidthGbps,
        requests.reduce((sum, request) => sum + request.bandwidthGbps, 0),
      ],
      answer: frr.bypassLoadGbps['D-Z']!,
    },
    /** LSP 1's path once A has computed again. */
    lsp1: {
      options: ['A-B-D-Z', 'A-C-Z', 'A-E-Z', 'refused'],
      answer: routeOf(frr.after.placements[0]!.path),
    },
    lsp1Gbps: lsp1!.bandwidthGbps,
    protectedGbps: frr.protectedIds.map(
      (id) => requests.find((request) => request.id === id)!.bandwidthGbps,
    ),
    /** What LSP 2 leaves on A–C–Z when LSP 1 asks again. */
    leftOnAcz: Math.min(...acz.map((link) => unreservedGbps(link, unaffected))),
  };
}
