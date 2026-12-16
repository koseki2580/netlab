import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { loadLearnTier } from '../../protocols/packLearn';
import { useSimulation } from '../../simulation/SimulationContext';
import type { AnnotatedField, LayerTag, SerializedPacket } from '../../utils/packetSerializer';
import { serializeArpFrame, serializePacket } from '../../utils/packetSerializer';

// ── Layer color palette ───────────────────────────────────────────────────────

const LAYER_COLORS: Record<LayerTag, string> = {
  L2: 'var(--netlab-accent-cyan)', // sky-300   — matches existing CREATE event badge
  L3: 'var(--netlab-accent-purple)', // violet-400
  L4: 'var(--netlab-accent-green)', // green-400 — matches existing FORWARD event badge
  L7: 'color-mix(in srgb, #f472b6 45%, var(--netlab-text-primary))', // pink, readable in both themes
  ARP: 'var(--netlab-accent-orange)', // amber-500 — matches ARP event badges
  raw: 'var(--netlab-text-secondary)', // slate-400
};

const LAYER_LABELS: Record<LayerTag, string> = {
  L2: 'L2 Ethernet',
  L3: 'L3 IPv4',
  L4: 'L4 TCP/UDP',
  L7: 'L7 App',
  ARP: 'ARP Payload',
  raw: 'Payload',
};

const HEX_BYTES_PER_ROW = 16;
const MAX_RENDER_BYTES = 512;

// ── Shared badge style ────────────────────────────────────────────────────────

function layerBadgeStyle(layer: LayerTag): React.CSSProperties {
  const color = LAYER_COLORS[layer];
  return {
    display: 'inline-block',
    padding: '0 5px',
    borderRadius: 3,
    fontSize: 10,
    fontWeight: 'bold',
    letterSpacing: 0.3,
    background: `${color}22`,
    color,
    border: `1px solid ${color}44`,
    fontFamily: 'monospace',
    flexShrink: 0,
  };
}

// ── Sub-components ────────────────────────────────────────────────────────────

function EmptyState() {
  const { t } = useI18n();
  return (
    <div
      style={{
        color: 'var(--netlab-text-secondary)',
        fontSize: 11,
        fontStyle: 'italic',
        padding: '12px 0',
        fontFamily: 'monospace',
      }}
    >
      {t('simulation.packet.empty')}
    </div>
  );
}

function LegendPills({ annotations }: { annotations: LayerTag[] }) {
  const present = [...new Set(annotations)] as LayerTag[];
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
      {present.map((layer) => (
        <span key={layer} style={layerBadgeStyle(layer)}>
          {LAYER_LABELS[layer]}
        </span>
      ))}
    </div>
  );
}

function HexDump({
  serialized,
  changedFields,
}: {
  serialized: SerializedPacket;
  changedFields?: string[];
}) {
  const { bytes, annotations, fields } = serialized;
  const { t } = useI18n();
  const truncated = bytes.length > MAX_RENDER_BYTES;
  const renderBytes = truncated ? bytes.slice(0, MAX_RENDER_BYTES) : bytes;
  const changedFieldSet = new Set(changedFields ?? []);

  // Build a lookup: byteIndex → field name
  const fieldByByte = new Map<number, string>();
  for (const field of fields) {
    for (let i = 0; i < field.byteLength; i++) {
      fieldByByte.set(field.byteOffset + i, field.name);
    }
  }

  const rows: JSX.Element[] = [];
  for (let rowStart = 0; rowStart < renderBytes.length; rowStart += HEX_BYTES_PER_ROW) {
    const rowBytes = renderBytes.slice(rowStart, rowStart + HEX_BYTES_PER_ROW);
    rows.push(
      <div
        key={rowStart}
        style={{ display: 'flex', gap: 1, marginBottom: 2, alignItems: 'center' }}
      >
        {/* Offset label */}
        <span
          style={{
            fontSize: 10,
            color: 'var(--netlab-text-secondary)',
            width: 30,
            flexShrink: 0,
            textAlign: 'right',
            marginRight: 6,
            fontFamily: 'monospace',
          }}
        >
          {rowStart.toString(16).padStart(3, '0')}
        </span>
        {/* Byte cells */}
        {Array.from(rowBytes).map((byte, i) => {
          const absIdx = rowStart + i;
          const layer = annotations[absIdx] ?? 'raw';
          const color = LAYER_COLORS[layer];
          const fieldName = fieldByByte.get(absIdx) ?? '';
          const isChangedByte = changedFieldSet.has(fieldName);
          return (
            <span
              key={i}
              title={fieldName}
              style={{
                display: 'inline-block',
                width: 22,
                textAlign: 'center',
                fontSize: 11,
                fontFamily: 'monospace',
                borderRadius: 2,
                padding: '1px 0',
                color,
                background: `${color}18`,
                outline: isChangedByte ? '1px solid var(--netlab-accent-yellow)' : undefined,
                outlineOffset: isChangedByte ? '-1px' : undefined,
                cursor: 'default',
                userSelect: 'none',
              }}
            >
              {byte.toString(16).padStart(2, '0').toUpperCase()}
            </span>
          );
        })}
      </div>,
    );
  }

  return (
    <div style={{ marginBottom: 10 }}>
      <div
        style={{
          fontSize: 10,
          fontWeight: 'bold',
          letterSpacing: 1,
          color: 'var(--netlab-text-secondary)',
          marginBottom: 4,
        }}
      >
        {t('simulation.packet.hexDump')}
      </div>
      {rows}
      {truncated && (
        <div style={{ fontSize: 10, color: 'var(--netlab-text-secondary)', marginTop: 4 }}>
          {t('simulation.packet.moreBytes', { count: bytes.length - MAX_RENDER_BYTES })}
        </div>
      )}
    </div>
  );
}

function FieldTable({
  fields,
  changedFields,
}: {
  fields: AnnotatedField[];
  changedFields?: string[];
}) {
  const { t, locale } = useI18n();
  if (fields.length === 0) return null;
  const changedFieldSet = new Set(changedFields ?? []);
  return (
    <div>
      <div
        style={{
          fontSize: 10,
          fontWeight: 'bold',
          letterSpacing: 1,
          color: 'var(--netlab-text-secondary)',
          marginBottom: 4,
        }}
      >
        {t('simulation.packet.fieldDetails')}
      </div>
      <div
        role="table"
        aria-label={t('simulation.packet.fieldDetails')}
        style={{
          border: '1px solid var(--netlab-bg-surface)',
          borderRadius: 6,
          overflow: 'hidden',
          fontSize: 11,
          fontFamily: 'monospace',
        }}
      >
        {/* Header row */}
        <div
          role="row"
          style={{
            display: 'grid',
            gridTemplateColumns: '60px 110px 1fr 30px',
            gap: 4,
            padding: '4px 8px',
            background: 'var(--netlab-bg-surface)',
            color: 'var(--netlab-text-secondary)',
            fontSize: 10,
            letterSpacing: 0.5,
          }}
        >
          <span role="columnheader">{t('simulation.packet.column.layer')}</span>
          <span role="columnheader">{t('simulation.packet.column.field')}</span>
          <span role="columnheader">{t('simulation.packet.column.value')}</span>
          <span
            role="columnheader"
            aria-label={t('simulation.packet.column.bytes')}
            style={{ textAlign: 'right' }}
          >
            B
          </span>
        </div>
        {/* Data rows */}
        {fields.map((field, idx) => (
          <div
            key={idx}
            role="row"
            data-changed={changedFieldSet.has(field.name) ? 'true' : undefined}
            style={{
              display: 'grid',
              gridTemplateColumns: '60px 110px 1fr 30px',
              gap: 4,
              padding: '3px 8px',
              borderTop: idx > 0 ? '1px solid var(--netlab-bg-primary)' : undefined,
              background: changedFieldSet.has(field.name)
                ? '#92400e1a'
                : idx % 2 === 0
                  ? 'transparent'
                  : '#0f172a14',
              alignItems: 'center',
            }}
          >
            <span role="cell">
              <span style={layerBadgeStyle(field.layer)}>{field.layer}</span>
            </span>
            <span
              role="cell"
              style={{
                color: 'var(--netlab-text-secondary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              {...(field.meaning
                ? { title: locale === 'ja' ? field.meaning.ja : field.meaning.en }
                : {})}
            >
              {field.name}
            </span>
            <span
              role="cell"
              style={{
                color: 'var(--netlab-text-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={field.displayValue}
            >
              {changedFieldSet.has(field.name) && (
                // In words: the tint alone said it only to those who see it.
                <span
                  style={{
                    marginRight: 6,
                    padding: '0 4px',
                    borderRadius: 3,
                    border: '1px solid var(--netlab-accent-orange)',
                    color: 'var(--netlab-accent-orange)',
                    fontSize: 10,
                    fontWeight: 'bold',
                  }}
                >
                  {t('simulation.packet.changed')}
                </span>
              )}
              {field.displayValue}
            </span>
            <span role="cell" style={{ color: 'var(--netlab-text-secondary)', textAlign: 'right' }}>
              {field.byteLength}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

/** Loads the learn tier of each protocol on show; a failed load changes nothing (REQ-303). */
function useLearnTiers(packIds: string): void {
  const [, rerender] = useState(0);
  useEffect(() => {
    let current = true;
    const ids = packIds ? packIds.split(' ') : [];
    void Promise.allSettled(ids.map(loadLearnTier)).then((results) => {
      if (current && results.some((result) => result.status === 'fulfilled')) {
        rerender((count) => count + 1);
      }
    });
    return () => {
      current = false;
    };
  }, [packIds]);
}

export function PacketStructureViewer() {
  const { t } = useI18n();
  const { state } = useSimulation();
  const { selectedHop, selectedPacket } = state;
  const serialized = !selectedPacket
    ? null
    : selectedHop?.arpFrame
      ? serializeArpFrame(selectedHop.arpFrame)
      : serializePacket(selectedHop?.ndpFrame ?? selectedPacket.frame);
  useLearnTiers(
    [...new Set(serialized?.fields.flatMap((field) => field.packId ?? []) ?? [])].join(' '),
  );

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={t('simulation.packet.heading')}
      style={{
        height: 320,
        overflowY: 'auto',
        borderTop: '1px solid var(--netlab-bg-surface)',
        padding: '10px 12px',
        background: 'var(--netlab-bg-primary)',
        fontFamily: 'monospace',
        color: 'var(--netlab-text-primary)',
        flexShrink: 0,
        boxSizing: 'border-box',
      }}
    >
      {/* Header */}
      <div
        style={{
          fontSize: 10,
          fontWeight: 'bold',
          letterSpacing: 1,
          color: 'var(--netlab-text-secondary)',
          marginBottom: 6,
        }}
      >
        {t('simulation.packet.heading')}
      </div>

      {!serialized ? (
        <EmptyState />
      ) : (
        (() => {
          const changedFields = selectedHop?.changedFields;
          return (
            <>
              <LegendPills annotations={serialized.annotations} />
              <HexDump
                serialized={serialized}
                {...(changedFields !== undefined ? { changedFields } : {})}
              />
              <FieldTable
                fields={serialized.fields}
                {...(changedFields !== undefined ? { changedFields } : {})}
              />
            </>
          );
        })()
      )}
    </div>
  );
}
