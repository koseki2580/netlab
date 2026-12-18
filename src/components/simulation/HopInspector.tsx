import { memo } from 'react';
import { mplsRows, tunnelRows } from './tunnelWords';
import { useI18n } from '../../i18n/useI18n';
import { routingVerdict } from '../../simulation/pipeline/dispatch/routingHelpers';
import { useSimulation } from '../../simulation/SimulationContext';
import {
  isNeighborLookupHop,
  type NatTranslation,
  type PacketHop,
  type RoutingDecision,
} from '../../types/simulation';
import type { InFlightPacket, IpPacket } from '../../types/packets';
import type { NetworkTopology } from '../../types/topology';
import { CARD, FIELD_ROW, MONO_FONT_STACK, SECTION_HEADER, TEXT } from '../_styles/tokens';
import { useNetlabContext } from '../NetlabContext';
import { useLazyDropWords } from './useLazyDropWords';
import { usePacketInFlight } from './usePacketInFlight';
import { floodCopiesLabel, floodCopiesText } from './floodWords';
import { AclMatchView } from './AclMatchView';
import { HopObservabilityView } from './HopObservabilityView';

const EVENT_COLORS: Record<PacketHop['event'], string> = {
  create: 'var(--netlab-accent-cyan)',
  forward: 'var(--netlab-accent-green)',
  deliver: 'var(--netlab-accent-green)',
  drop: 'var(--netlab-accent-red)',
  'arp-request': 'var(--netlab-accent-orange)',
  'arp-reply': 'var(--netlab-accent-orange)',
  'ndp-solicit': 'var(--netlab-accent-orange)',
  'ndp-advert': 'var(--netlab-accent-orange)',
};

function resolveNodeLabel(
  nodeId: string | undefined,
  nodes: { id: string; data: { label: string; role: string } }[],
): string {
  if (!nodeId) return '-';
  return nodes.find((node) => node.id === nodeId)?.data.label ?? nodeId;
}

function isRouterNode(
  nodeId: string,
  nodes: { id: string; data: { label: string; role: string } }[],
): boolean {
  return nodes.find((node) => node.id === nodeId)?.data.role === 'router';
}

function getTtlOut(
  hop: PacketHop,
  nodes: { id: string; data: { label: string; role: string } }[],
): number {
  if (isNeighborLookupHop(hop)) {
    return 0;
  }
  if (hop.event === 'forward' && isRouterNode(hop.nodeId, nodes)) {
    return hop.ttl - 1;
  }
  // A router that drops a packet for its TTL took it to 0 (REQ-592).
  if (hop.event === 'drop' && (hop.reason === 'ttl-exceeded' || hop.reason === 'ttl-expired')) {
    return 0;
  }
  return hop.ttl;
}

function EventBadge({ event }: { event: PacketHop['event'] }) {
  const color = EVENT_COLORS[event] ?? 'var(--netlab-text-secondary)';

  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: 999,
        fontSize: 10,
        fontWeight: 'bold',
        background: `${color}22`,
        border: `1px solid ${color}44`,
        color,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
      }}
    >
      {event}
    </span>
  );
}

function FieldRow({
  label,
  value,
  valueColor,
  labelWidth,
}: {
  label: string;
  value: string;
  valueColor?: string;
  /** A wider label column, for a card whose field names are long. */
  labelWidth?: number;
}) {
  // In Japanese the field names load with the lazy words (REQ-355).
  const { locale } = useI18n();
  const words = useLazyDropWords(locale === 'ja');
  return (
    <div
      style={{
        ...FIELD_ROW,
        ...(labelWidth ? { gridTemplateColumns: `${labelWidth}px minmax(0, 1fr)` } : {}),
        alignItems: 'start',
      }}
    >
      <span style={{ color: TEXT.secondary }}>{words?.fieldLabel(label, locale) ?? label}</span>
      <span style={{ color: valueColor ?? TEXT.primary, wordBreak: 'break-word' }}>{value}</span>
    </div>
  );
}

function formatDropReason(reason: string): string {
  if (reason === 'acl-deny') {
    return 'ACL Deny';
  }
  return reason;
}

function formatHopAction(action: PacketHop['action']): string {
  switch (action) {
    case 'fragment':
      return 'Fragment';
    case 'reassembly-pending':
      return 'Reassembly Pending';
    case 'reassembly-complete':
      return 'Reassembly Complete';
    case 'ecmp:bucketed':
      return 'ECMP Bucketed';
    default:
      if (action?.startsWith('link:')) {
        return action.slice('link:'.length).replace(/-/g, ' ');
      }
      if (action?.startsWith('shaper:')) {
        return action.slice('shaper:'.length).replace(/-/g, ' ');
      }
      if (action?.startsWith('netflow:')) {
        return action.slice('netflow:'.length).replace(/-/g, ' ');
      }
      if (action?.startsWith('sflow:')) {
        return action.slice('sflow:'.length).replace(/-/g, ' ');
      }
      if (action?.startsWith('tunnel:')) {
        return action.slice('tunnel:'.length).replace(/-/g, ' ');
      }
      if (action?.startsWith('tls:')) {
        return action.slice('tls:'.length).replace(/-/g, ' ');
      }
      return '-';
  }
}

function formatEndpoint(ip: string, port: number): string {
  return `${ip}:${port}`;
}

function NatTranslationSection({ translation }: { translation: NatTranslation }) {
  const { t } = useI18n();
  const srcChanged =
    translation.preSrcIp !== translation.postSrcIp ||
    translation.preSrcPort !== translation.postSrcPort;
  const dstChanged =
    translation.preDstIp !== translation.postDstIp ||
    translation.preDstPort !== translation.postDstPort;

  return (
    <section style={CARD}>
      <div style={SECTION_HEADER}>{t('simulation.hop.nat')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
        <FieldRow label={t('simulation.hop.field.type')} value={translation.type.toUpperCase()} />
        <FieldRow
          label="Pre Src"
          value={formatEndpoint(translation.preSrcIp, translation.preSrcPort)}
        />
        <FieldRow
          label="Post Src"
          value={formatEndpoint(translation.postSrcIp, translation.postSrcPort)}
          valueColor={srcChanged ? 'var(--netlab-accent-green)' : 'var(--netlab-text-muted)'}
        />
        <FieldRow
          label="Pre Dst"
          value={formatEndpoint(translation.preDstIp, translation.preDstPort)}
        />
        <FieldRow
          label="Post Dst"
          value={formatEndpoint(translation.postDstIp, translation.postDstPort)}
          valueColor={dstChanged ? 'var(--netlab-accent-green)' : 'var(--netlab-text-muted)'}
        />
      </div>
    </section>
  );
}

/** A network uses VLANs when a switch port has a VLAN mode or a router a sub-interface (REQ-491). */
function usesVlans(nodes: NetworkTopology['nodes']): boolean {
  return nodes.some(
    (node) =>
      (node.data.ports ?? []).some((port) => port.vlanMode !== undefined) ||
      (node.data.interfaces ?? []).some((iface) => (iface.subInterfaces ?? []).length > 0),
  );
}

/**
 * The recorded packet's IPv4 header when it is a fragment: MF set or a
 * non-zero offset (RFC 791 §3.1). Anything else, or no packet, is null.
 */
function ipv4Fragment(packet: InFlightPacket | null): IpPacket | null {
  const ip = packet?.frame.payload;
  if (!ip || ip.layer !== 'L3' || ip.version === 6) return null;
  return ip.flags?.mf || (ip.fragmentOffset ?? 0) > 0 ? ip : null;
}

type Translate = ReturnType<typeof useI18n>['t'];

/** A fragment's own header fields, as R1 wrote them (REQ-617). */
function fragmentHeaderRows(ip: IpPacket, t: Translate): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  if (ip.identification !== undefined) {
    rows.push({
      label: t('simulation.hop.field.identification'),
      value: `0x${ip.identification.toString(16).padStart(4, '0')} (${ip.identification})`,
    });
  }
  const mf = ip.flags?.mf ?? false;
  rows.push({
    label: t('simulation.hop.field.flags'),
    value: t('simulation.hop.field.flagsValue', {
      mf: mf ? 1 : 0,
      mfWords: t(mf ? 'simulation.hop.field.mfMore' : 'simulation.hop.field.mfLast'),
      df: ip.flags?.df ? 1 : 0,
    }),
  });
  const offset = ip.fragmentOffset ?? 0;
  rows.push({
    label: t('simulation.hop.field.fragmentOffset'),
    value: t('simulation.hop.field.fragmentOffsetValue', { value: offset, bytes: offset * 8 }),
  });
  if (ip.totalLength !== undefined) {
    const header = (ip.ihl ?? 5) * 4;
    rows.push({
      label: t('simulation.hop.field.totalLength'),
      value: t('simulation.hop.field.totalLengthValue', {
        bytes: ip.totalLength,
        header,
        data: ip.totalLength - header,
      }),
    });
  }
  return rows;
}

/** The fragment's IPv4 header, in a card of its own: its field names are long (REQ-617). */
function FragmentHeaderSection({ ip }: { ip: IpPacket }) {
  const { t } = useI18n();
  return (
    <section style={CARD} data-testid="hop-fragment-header">
      <div style={SECTION_HEADER}>{t('simulation.hop.fragmentHeader')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
        {fragmentHeaderRows(ip, t).map((field) => (
          <FieldRow key={field.label} label={field.label} value={field.value} labelWidth={128} />
        ))}
      </div>
    </section>
  );
}

function HopFields({ hop, nodes }: { hop: PacketHop; nodes: NetworkTopology['nodes'] }) {
  const { t, locale } = useI18n();
  const fields = [
    { label: t('simulation.hop.field.node'), value: resolveNodeLabel(hop.nodeId, nodes) },
    { label: t('simulation.hop.field.nextHop'), value: resolveNodeLabel(hop.toNodeId, nodes) },
    { label: 'Src IP', value: hop.srcIp },
    { label: 'Dst IP', value: hop.dstIp },
    { label: 'Src MAC', value: hop.srcMac ?? '—' },
    { label: 'Dst MAC', value: hop.dstMac ?? '—' },
    // NDP rides on IPv6 with hop limit 255 (RFC 4861 §7.1): no TTL in and out (REQ-354).
    { label: hop.ndpFrame ? 'Hop Limit' : 'TTL In', value: String(hop.ttl) },
    ...(hop.ndpFrame ? [] : [{ label: 'TTL Out', value: String(getTtlOut(hop, nodes)) }]),
    { label: t('simulation.hop.field.protocol'), value: hop.protocol },
  ];

  if (hop.ingressInterfaceName || hop.egressInterfaceName) {
    fields.push(
      { label: t('simulation.hop.field.ingress'), value: hop.ingressInterfaceName ?? '—' },
      { label: t('simulation.hop.field.egress'), value: hop.egressInterfaceName ?? '—' },
    );
  }

  // The tag the frame left with: untagged on an access port, VLAN n on a trunk (REQ-491).
  if (hop.event === 'forward' && usesVlans(nodes)) {
    fields.push({
      label: t('simulation.hop.field.vlanTag'),
      value:
        hop.vlanTag !== undefined
          ? t('simulation.hop.field.vlanTagged', { vid: hop.vlanTag })
          : t('simulation.hop.field.vlanUntagged'),
    });
  }

  if (hop.action) {
    fields.push({ label: t('simulation.hop.field.action'), value: formatHopAction(hop.action) });
  }

  if (hop.tunnel) fields.push(...tunnelRows(hop.tunnel, locale));
  if (hop.mpls) fields.push(...mplsRows(hop.mpls, locale));

  // The other copies a switch sent out, and what became of each.
  const copies = floodCopiesText(hop, (nodeId) => resolveNodeLabel(nodeId, nodes), locale);
  if (copies) {
    fields.push({ label: floodCopiesLabel(locale), value: copies });
  }

  if (
    hop.action === 'fragment' &&
    hop.fragmentIndex !== undefined &&
    hop.fragmentCount !== undefined
  ) {
    fields.push({
      label: t('simulation.hop.field.fragment'),
      value: `${hop.fragmentIndex + 1}/${hop.fragmentCount}`,
    });
  }

  if (hop.action === 'reassembly-complete' && hop.fragmentCount !== undefined) {
    fields.push({
      label: t('simulation.hop.field.fragment'),
      value: t('simulation.hop.field.fragmentTotal', { count: hop.fragmentCount }),
    });
  }

  if (hop.nextHopMtu !== undefined) {
    fields.push({ label: 'Next-hop MTU', value: String(hop.nextHopMtu) });
  }

  if (hop.ecmpTrace) {
    fields.push(
      {
        label: 'ECMP Bucket',
        value: `${hop.ecmpTrace.bucket + 1}/${hop.ecmpTrace.candidateCount}`,
      },
      { label: 'ECMP Next Hop', value: hop.ecmpTrace.chosen.nextHop },
      { label: 'ECMP Hash', value: `0x${hop.ecmpTrace.flowHash.toString(16).padStart(8, '0')}` },
    );
  }

  if (hop.shaperTrace) {
    fields.push(
      { label: 'Shaper Class', value: hop.shaperTrace.classId },
      { label: 'Shaper DSCP', value: String(hop.shaperTrace.dscp) },
      { label: 'Shaper Queue', value: String(hop.shaperTrace.queueDepth) },
    );
  }

  return (
    <section style={CARD}>
      <div style={SECTION_HEADER}>{t('simulation.hop.fields')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
        {fields.map((field) => (
          <FieldRow key={field.label} label={field.label} value={field.value} />
        ))}
      </div>
    </section>
  );
}

/**
 * In a reply the sender is the device that answered and the target the one
 * that asked, so the Japanese names follow the operation; the English names
 * are the protocol's own and stay as they are.
 */
const ARP_REPLY_FIELDS_JA: Readonly<Record<string, string>> = {
  'Sender MAC': '答えた機器の MAC',
  'Sender IP': '答えた機器の IP',
  'Target MAC': '問い合わせた機器の MAC',
  'Target IP': '問い合わせた機器の IP',
};

function ArpHopDetails({ hop }: { hop: PacketHop }) {
  const { t, locale } = useI18n();
  const frame = hop.arpFrame;
  if (!frame) return null;
  const isRequest = frame.payload.operation === 'request';
  const field = (label: string) =>
    !isRequest && locale === 'ja' ? (ARP_REPLY_FIELDS_JA[label] ?? label) : label;

  const rows: [string, string][] = [
    [t('simulation.hop.field.operation'), isRequest ? 'REQUEST (1)' : 'REPLY (2)'],
    [field('Sender MAC'), frame.payload.senderMac],
    [field('Sender IP'), frame.payload.senderIp],
    [field('Target MAC'), isRequest ? '(unknown)' : frame.payload.targetMac],
    [field('Target IP'), frame.payload.targetIp],
    ['Eth Dst', frame.dstMac],
    ['Eth Src', frame.srcMac],
    ['EtherType', '0x0806 (ARP)'],
  ];

  return (
    <section
      style={{
        ...CARD,
        border: '1px solid color-mix(in srgb, var(--netlab-accent-yellow) 18%, transparent)',
      }}
    >
      <div
        style={{
          color: 'var(--netlab-accent-orange)',
          fontSize: 10,
          fontWeight: 'bold',
          letterSpacing: 1,
          marginBottom: 10,
        }}
      >
        {t('simulation.hop.arpFields')}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
        {rows.map(([label, value]) => (
          <FieldRow key={label} label={label} value={value} />
        ))}
      </div>
    </section>
  );
}

function RoutingSection({ decision }: { decision: RoutingDecision }) {
  const { t } = useI18n();
  const verdict = routingVerdict(decision);
  return (
    <section style={CARD}>
      <div style={SECTION_HEADER}>{t('simulation.hop.routing')}</div>

      <div
        style={{
          fontSize: 12,
          color: decision.winner ? 'var(--netlab-accent-green)' : 'var(--netlab-accent-yellow)',
          padding: '8px 10px',
          background: decision.winner
            ? 'color-mix(in srgb, var(--netlab-accent-green) 8%, transparent)'
            : 'color-mix(in srgb, var(--netlab-accent-yellow) 8%, transparent)',
          borderRadius: 6,
          border: `1px solid ${decision.winner ? 'color-mix(in srgb, var(--netlab-accent-green) 18%, transparent)' : 'color-mix(in srgb, var(--netlab-accent-yellow) 18%, transparent)'}`,
          marginBottom: 10,
        }}
      >
        {t(verdict.key, verdict.params)}
      </div>

      <div
        role="table"
        aria-label={t('simulation.hop.routing')}
        style={{
          border: '1px solid var(--netlab-border-subtle)',
          borderRadius: 6,
          overflow: 'hidden',
          fontSize: 11,
        }}
      >
        <div
          role="row"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(120px, 1.5fr) minmax(84px, 1fr) 72px 40px 56px 68px',
            gap: 8,
            padding: '6px 8px',
            background: 'var(--netlab-bg-surface)',
            color: 'var(--netlab-text-secondary)',
            fontWeight: 'bold',
            letterSpacing: 0.4,
            fontSize: 10,
            alignItems: 'center',
          }}
        >
          <span role="columnheader">{t('simulation.steps.column.destination')}</span>
          <span role="columnheader">{t('simulation.steps.column.nextHop')}</span>
          <span role="columnheader">{t('simulation.hop.column.protocol')}</span>
          <span
            role="columnheader"
            title={t('simulation.panelGloss.ad.title')}
            style={{ cursor: 'help' }}
          >
            AD
          </span>
          <span role="columnheader">{t('simulation.steps.column.metric')}</span>
          <span role="columnheader" aria-label={t('simulation.steps.column.result')}></span>
        </div>

        {decision.candidates.length === 0 ? (
          <div role="row" style={{ padding: '10px 8px', color: 'var(--netlab-text-secondary)' }}>
            <span role="cell">{t('simulation.hop.noCandidates')}</span>
          </div>
        ) : (
          decision.candidates.map((candidate, index) => {
            let background = 'transparent';
            let badgeBackground = 'transparent';
            let badgeColor = 'transparent';
            let badgeText = '';

            if (candidate.selectedByLpm) {
              background = 'color-mix(in srgb, var(--netlab-accent-green) 18%, transparent)';
              badgeBackground = 'color-mix(in srgb, var(--netlab-accent-green) 18%, transparent)';
              badgeColor = 'var(--netlab-accent-green)';
              badgeText = t('simulation.hop.match');
            } else if (candidate.matched) {
              background = 'color-mix(in srgb, var(--netlab-accent-orange) 18%, transparent)';
              badgeBackground = 'color-mix(in srgb, var(--netlab-accent-yellow) 18%, transparent)';
              badgeColor = 'var(--netlab-accent-yellow)';
              badgeText = t('simulation.steps.matched');
            }

            return (
              <div
                key={`${candidate.destination}-${candidate.nextHop}-${index}`}
                role="row"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(120px, 1.5fr) minmax(84px, 1fr) 72px 40px 56px 68px',
                  gap: 8,
                  padding: '7px 8px',
                  borderTop: '1px solid var(--netlab-border-subtle)',
                  background,
                  color: candidate.matched
                    ? 'var(--netlab-text-primary)'
                    : 'var(--netlab-text-secondary)',
                  alignItems: 'center',
                }}
              >
                <span role="cell" style={{ wordBreak: 'break-word' }}>
                  {candidate.destination}
                </span>
                <span role="cell" style={{ wordBreak: 'break-word' }}>
                  {candidate.nextHop}
                </span>
                <span role="cell">{candidate.protocol}</span>
                <span role="cell">{candidate.adminDistance}</span>
                <span role="cell">{candidate.metric}</span>
                <span role="cell">
                  {badgeText && (
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: badgeBackground,
                        color: badgeColor,
                        fontSize: 10,
                        fontWeight: 'bold',
                      }}
                    >
                      {badgeText}
                    </span>
                  )}
                </span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

function DropReasonBlock({ reason }: { reason: string }) {
  const { t, locale } = useI18n();
  const words = useLazyDropWords(true)?.dropWords(reason, locale) ?? null;
  return (
    <section
      style={{
        background: 'color-mix(in srgb, var(--netlab-accent-red) 8%, transparent)',
        border: '1px solid color-mix(in srgb, var(--netlab-accent-red) 30%, transparent)',
        borderRadius: 8,
        padding: 12,
      }}
    >
      <div
        style={{
          color: 'var(--netlab-accent-red)',
          fontSize: 10,
          fontWeight: 'bold',
          letterSpacing: 1,
          marginBottom: 8,
        }}
      >
        {t('simulation.hop.dropReason')}
      </div>
      <div style={{ color: TEXT.primary, fontSize: 12 }}>{formatDropReason(reason)}</div>
      {words && <div style={{ color: TEXT.primary, fontSize: 12, marginTop: 4 }}>{words}</div>}
    </section>
  );
}

function ChangedFieldsBlock({ fields }: { fields: string[] }) {
  const { t } = useI18n();
  return (
    <section
      style={{
        ...CARD,
        border: '1px solid color-mix(in srgb, var(--netlab-accent-yellow) 18%, transparent)',
      }}
    >
      <div
        style={{
          color: 'var(--netlab-accent-yellow)',
          fontSize: 10,
          fontWeight: 'bold',
          letterSpacing: 1,
          marginBottom: 8,
        }}
      >
        {t('simulation.hop.mutated')}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {fields.map((field) => (
          <span
            key={field}
            style={{
              display: 'inline-block',
              padding: '2px 8px',
              borderRadius: 999,
              fontSize: 10,
              fontWeight: 'bold',
              background: 'color-mix(in srgb, var(--netlab-accent-orange) 18%, transparent)',
              border: '1px solid color-mix(in srgb, var(--netlab-accent-orange) 60%, transparent)',
              color: 'var(--netlab-accent-yellow)',
              letterSpacing: 0.4,
            }}
          >
            {field}
          </span>
        ))}
      </div>
    </section>
  );
}

export interface HopInspectorProps {
  /**
   * While the packet of the hop being shown is still moving to that hop's
   * device, say it is on its way instead of the hop's details (REQ-748).
   */
  readonly holdUnreached?: boolean;
}

export const HopInspector = memo(function HopInspector({
  holdUnreached = false,
}: HopInspectorProps = {}) {
  const { t } = useI18n();
  const { topology } = useNetlabContext();
  const { state } = useSimulation();
  const { selectedHop, selectedPacket, traces, currentTraceId } = state;
  const trace = traces.find((item) => item.packetId === currentTraceId);
  const totalHops = trace?.hops.length ?? 0;
  const fragmentIp = ipv4Fragment(selectedPacket);
  const travelling = usePacketInFlight(
    holdUnreached && selectedHop ? `${currentTraceId}:${selectedHop.step}` : null,
  );

  if (!selectedHop || travelling) {
    return (
      <div
        data-testid="hop-inspector"
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          minHeight: 0,
          ...CARD,
          padding: 0,
          overflow: 'hidden',
          color: TEXT.primary,
          fontFamily: MONO_FONT_STACK,
        }}
      >
        <div
          style={{
            padding: '12px 14px',
            borderBottom: '1px solid var(--netlab-border-subtle)',
            ...SECTION_HEADER,
            position: 'sticky',
            top: 0,
            background: 'var(--netlab-bg-panel)',
            zIndex: 1,
            marginBottom: 0,
          }}
        >
          {t('simulation.hop.heading')}
        </div>
        <div
          style={{
            padding: '16px 14px',
            color: TEXT.secondary,
            fontSize: 12,
          }}
        >
          {selectedHop
            ? t('simulation.hop.travelling', {
                node: resolveNodeLabel(selectedHop.nodeId, topology.nodes),
              })
            : t('simulation.hop.empty')}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="hop-inspector"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        ...CARD,
        padding: 0,
        overflow: 'hidden',
        color: TEXT.primary,
        fontFamily: MONO_FONT_STACK,
      }}
    >
      <div
        style={{
          padding: '12px 14px',
          borderBottom: '1px solid var(--netlab-border-subtle)',
          position: 'sticky',
          top: 0,
          background: 'var(--netlab-bg-panel)',
          zIndex: 1,
        }}
      >
        <header style={{ ...SECTION_HEADER, marginBottom: 8 }}>
          {t('simulation.hop.heading')}
        </header>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span style={{ fontSize: 12, color: TEXT.secondary }}>
            {t('simulation.hop.position', {
              current: selectedHop.step + 1,
              total: totalHops || selectedHop.step + 1,
            })}
          </span>
          <EventBadge event={selectedHop.event} />
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label={t('simulation.hop.heading')}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {selectedHop.arpFrame ? (
          <ArpHopDetails hop={selectedHop} />
        ) : (
          <HopFields hop={selectedHop} nodes={topology.nodes} />
        )}
        {fragmentIp && <FragmentHeaderSection ip={fragmentIp} />}
        {selectedHop.natTranslation && !selectedHop.arpFrame && (
          <NatTranslationSection translation={selectedHop.natTranslation} />
        )}
        {selectedHop.aclMatch && !selectedHop.arpFrame && (
          <AclMatchView aclMatch={selectedHop.aclMatch} />
        )}
        {selectedHop.observabilityTrace && !selectedHop.arpFrame && (
          <HopObservabilityView trace={selectedHop.observabilityTrace} />
        )}
        {selectedHop.routingDecision && !selectedHop.arpFrame && (
          <RoutingSection decision={selectedHop.routingDecision} />
        )}
        {selectedHop.changedFields && selectedHop.changedFields.length > 0 && (
          <ChangedFieldsBlock fields={selectedHop.changedFields} />
        )}
        {selectedHop.event === 'drop' && selectedHop.reason && (
          <DropReasonBlock reason={selectedHop.reason} />
        )}
      </div>
    </div>
  );
});
