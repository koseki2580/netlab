import { useState } from 'react';
import { NETLAB_LIGHT_THEME, NetlabApp } from '../../src/index';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { readLearningLocale } from '../learning/learningLocale';

// Simple 3-node topology: Client → Router → Server
const TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 80, y: 160 },
      data: {
        label: 'Client',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.0.10',
      },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 340, y: 160 },
      data: {
        label: 'R-1',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '10.0.0.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '192.168.1.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:01',
          },
        ],
        staticRoutes: [
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '192.168.1.0/24', nextHop: 'direct' },
        ],
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 600, y: 160 },
      data: {
        label: 'Server',
        role: 'server',
        layerId: 'l7',
        ip: '192.168.1.10',
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-1', target: 'router-1', type: 'smoothstep' },
    { id: 'e2', source: 'router-1', target: 'server-1', type: 'smoothstep' },
  ],
  areas: [],
  routeTables: new Map(),
};

export const EMBED_DEMO_TOPOLOGY = TOPOLOGY;

const PROSE_STYLE: React.CSSProperties = {
  fontFamily: 'monospace',
  fontSize: 13,
  color: 'var(--netlab-text-secondary)',
  lineHeight: 1.6,
};

const CODE_STYLE: React.CSSProperties = {
  display: 'block',
  background: 'var(--netlab-bg-surface)',
  border: '1px solid var(--netlab-border)',
  borderRadius: 6,
  padding: '10px 14px',
  fontSize: 12,
  color: 'var(--netlab-accent-cyan)',
  whiteSpace: 'pre',
  overflowX: 'auto',
};

export default function EmbedDemo() {
  // This component renders <DemoShell> itself, so its words sit outside the
  // shell's language context; read the learner's choice the way the shell does.
  const [locale] = useState(readLearningLocale);
  const t = (en: string, ja: string) => (locale === 'ja' ? ja : en);
  return (
    <DemoShell title="Embed" desc="NetlabApp embedded inside a host page">
      <div
        tabIndex={0}
        style={{
          height: '100%',
          overflowY: 'auto',
          padding: '28px 32px',
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          background: 'var(--netlab-bg-primary)',
        }}
      >
        {/* Host page header */}
        <div style={PROSE_STYLE}>
          <div
            style={{
              fontSize: 18,
              fontWeight: 700,
              color: 'var(--netlab-text-primary)',
              marginBottom: 4,
            }}
          >
            {t('My Network Documentation', 'わたしのネットワーク資料')}
          </div>
          <div style={{ color: 'var(--netlab-text-secondary)' }}>
            {t('The component below is a live', 'この下にあるのは、実際に動く')}{' '}
            <code style={{ color: 'var(--netlab-accent-cyan)' }}>NetlabApp</code>
            {t(
              ' embed — width: 100%, height: 480px. It lives inside this prose layout and does not overflow.',
              ' の埋め込みです（幅 100%、高さ 480px）。この文章のレイアウトの中に収まり、外にはみ出しません。',
            )}
          </div>
        </div>

        {/* ── THE EMBED ─────────────────────────────────────────────────────── */}
        <NetlabApp
          topology={TOPOLOGY}
          width="100%"
          height={480}
          simulation
          style={{ borderRadius: 8, border: '1px solid var(--netlab-border)' }}
        />
        {/* ──────────────────────────────────────────────────────────────────── */}

        {/* Usage example */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ ...PROSE_STYLE, color: 'var(--netlab-text-secondary)' }}>
            {t(
              'The embed above is produced by the following JSX. Copy it into any React page:',
              '上の埋め込みは、次の JSX で作られています。どの React ページにも貼り付けて使えます：',
            )}
          </div>
          <code tabIndex={0} style={CODE_STYLE}>{`import { NetlabApp } from '@koseki2580/netlab';

<NetlabApp
  topology={topology}
  width="100%"
  height={480}
  simulation
  style={{ borderRadius: 8, border: '1px solid var(--netlab-border)' }}
/>`}</code>
        </div>

        {/* Static variant */}
        <div style={{ ...PROSE_STYLE, color: 'var(--netlab-text-secondary)' }}>
          {t(
            'Static view (no simulation controls) — width: 100%, height: 260px:',
            'シミュレーションの操作がない静的な表示 — 幅 100%、高さ 260px：',
          )}
        </div>
        <NetlabApp
          topology={TOPOLOGY}
          width="100%"
          height={260}
          style={{ borderRadius: 8, border: '1px solid var(--netlab-border)' }}
        />

        {/* ── LIGHT THEME EXAMPLE ───────────────────────────────────────────── */}
        <div style={{ ...PROSE_STYLE, color: 'var(--netlab-text-secondary)', marginTop: 8 }}>
          {t('Light theme — pass', 'ライトテーマ —')}{' '}
          <code style={{ color: 'var(--netlab-accent-cyan)' }}>theme={'{NETLAB_LIGHT_THEME}'}</code>{' '}
          {t(
            'to blend into a light-mode host page:',
            'を渡すと、ライトモードのホストページになじみます：',
          )}
        </div>

        {/* Simulated light-mode host page */}
        <div
          data-testid="embed-light-host"
          style={{
            background: '#f8fafc',
            borderRadius: 8,
            padding: 24,
            border: '1px solid var(--netlab-text-primary)',
          }}
        >
          <div
            style={{
              fontFamily: 'sans-serif',
              fontSize: 14,
              color: 'var(--netlab-bg-primary)',
              marginBottom: 16,
            }}
          >
            <strong>{t('My Documentation Site', 'わたしの資料サイト')}</strong>
            {/* Slate-500 rather than slate-400: on this card's #f8fafc the
                lighter tone sits at 2.45:1, well under WCAG AA. */}
            <span style={{ color: 'var(--netlab-text-muted)', marginLeft: 8, fontSize: 12 }}>
              {t('light-mode host page', 'ライトモードのホストページ')}
            </span>
          </div>
          <NetlabApp
            topology={TOPOLOGY}
            width="100%"
            height={260}
            theme={NETLAB_LIGHT_THEME}
            style={{ borderRadius: 6, border: '1px solid var(--netlab-text-primary)' }}
          />
        </div>

        <code
          tabIndex={0}
          style={CODE_STYLE}
        >{`import { NetlabApp, NETLAB_LIGHT_THEME } from '@koseki2580/netlab';

<NetlabApp
  topology={topology}
  theme={NETLAB_LIGHT_THEME}
  style={{ borderRadius: 6 }}
/>

// Or override individual tokens:
<NetlabApp
  topology={topology}
  theme={{ bgPrimary: '#ffffff', bgSurface: 'var(--netlab-text-primary)', textPrimary: 'var(--netlab-bg-primary)' }}
/>`}</code>

        {/* Host page footer */}
        <div style={{ ...PROSE_STYLE, color: 'var(--netlab-text-secondary)', fontSize: 12 }}>
          {t(
            'All components are fully contained — they do not use viewport height and can be placed anywhere in a document.',
            'どのコンポーネントも自分の枠の中に収まります。ビューポートの高さを使わないので、文書のどこにでも置けます。',
          )}
        </div>
      </div>
    </DemoShell>
  );
}
