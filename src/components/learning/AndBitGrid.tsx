import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { maskInt } from '../../learning/subnetting/solver';
import { ipToInt } from '../../utils/cidr';
import { pillButton } from './drillKit';
import { useViewport } from '../../utils/useViewport';

/** The one number of a dotted quad the mask cuts, as the AND grid shows it (REQ-622). */
export function andOctet(host: string, prefix: number) {
  // ⌊prefix ÷ 8⌋ counted from 0: /13 cuts the second number, /24 to /30 the fourth.
  const index = Math.min(3, Math.floor(prefix / 8));
  const shift = 24 - index * 8;
  const hostValue = (ipToInt(host) >>> shift) & 0xff;
  const maskValue = (maskInt(prefix) >>> shift) & 0xff;
  const bits = (value: number) => value.toString(2).padStart(8, '0');
  return {
    /** 1-based, for the sentence. */
    position: (index + 1) as 1 | 2 | 3 | 4,
    hostValue,
    maskValue,
    resultValue: hostValue & maskValue,
    hostBits: bits(hostValue),
    maskBits: bits(maskValue),
    resultBits: bits(hostValue & maskValue),
  };
}

const MONO: React.CSSProperties = { fontFamily: 'ui-monospace, monospace' };
// Cells share the row's width, so eight of them fit a phone's drill card.
const CELL: React.CSSProperties = {
  ...MONO,
  flex: '1 1 0',
  minWidth: 22,
  maxWidth: 34,
  height: 40,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 16,
  boxSizing: 'border-box',
};

const TH: React.CSSProperties = { padding: '2px 8px', fontWeight: 400, textAlign: 'center' };
const TD: React.CSSProperties = { padding: '1px 8px', textAlign: 'center' };

/**
 * Whether a tap needs a 44px target here (the gallery's rule for a narrow or
 * touch screen): then eight cells side by side do not fit, and the bits stand
 * one per row.
 */
function useUpright(): boolean {
  const { width } = useViewport();
  const coarse =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return width <= 700 || coarse;
}

function BitRow({ testId, label, bits }: { testId: string; label: string; bits: string }) {
  return (
    <div data-testid={testId} style={{ display: 'grid', gap: 2 }}>
      <span style={{ fontSize: 13, color: 'var(--netlab-text-secondary)' }}>{label}</span>
      <span
        aria-label={`${label}: ${bits}`}
        style={{ display: 'flex', gap: 2, maxWidth: 8 * 34 + 14 }}
      >
        {[...bits].map((bit, index) => (
          <span
            key={index}
            aria-hidden="true"
            style={{
              ...CELL,
              border: '1px solid var(--netlab-learning-surface-border)',
              borderRadius: 4,
              fontWeight: bit === '1' ? 800 : 400,
            }}
          >
            {bit}
          </span>
        ))}
      </span>
    </div>
  );
}

/**
 * The AND of a network-address question, bit by bit, for the number the mask
 * cuts: the host's bits, the mask's bits, and a row of eight cells the learner
 * fills (1, then 0) and checks. Shown only after the question is answered.
 */
export function AndBitGrid({ host, prefix }: { host: string; prefix: number }) {
  const { t } = useI18n();
  const octet = andOctet(host, prefix);
  const [cells, setCells] = useState<readonly ('0' | '1' | null)[]>(() => Array(8).fill(null));
  const [checked, setChecked] = useState(false);
  const filled = cells.every((cell) => cell !== null);
  const wrong = cells.filter((cell, index) => cell !== octet.resultBits[index]).length;
  const upright = useUpright();

  const cellButton = (cell: '0' | '1' | null, index: number) => {
    const mark = checked ? (cell === octet.resultBits[index] ? 'right' : 'wrong') : undefined;
    return (
      <button
        key={index}
        type="button"
        data-testid={`subnet-and-cell-${index}`}
        data-mark={mark}
        disabled={checked}
        aria-label={t('learning.subnet.and.cell', {
          index: index + 1,
          value: cell ?? t('learning.subnet.and.empty'),
        })}
        onClick={() =>
          setCells((now) =>
            now.map((value, at) => (at === index ? (value === '1' ? '0' : '1') : value)),
          )
        }
        style={{
          ...CELL,
          ...(upright ? { flex: 'none', width: 44, maxWidth: 44 } : {}),
          padding: 0,
          cursor: checked ? 'default' : 'pointer',
          borderRadius: 4,
          fontWeight: 800,
          color: 'var(--netlab-text-primary)',
          background:
            mark === 'right'
              ? 'color-mix(in srgb, var(--netlab-accent-green) 22%, var(--netlab-bg-surface))'
              : mark === 'wrong'
                ? 'color-mix(in srgb, var(--netlab-accent-red) 22%, var(--netlab-bg-surface))'
                : 'var(--netlab-bg-primary)',
          border: `2px ${cell === null ? 'dashed' : 'solid'} ${
            mark === 'wrong' ? 'var(--netlab-accent-red)' : 'var(--netlab-learning-surface-border)'
          }`,
        }}
      >
        {cell ?? ''}
      </button>
    );
  };

  return (
    <section
      data-testid="subnet-and-grid"
      aria-label={t('learning.subnet.and.title')}
      style={{
        display: 'grid',
        gap: 8,
        padding: 10,
        minWidth: 0,
        borderRadius: 'var(--netlab-radius-md)',
        border: '1px solid var(--netlab-learning-surface-border)',
        color: 'var(--netlab-text-primary)',
      }}
    >
      <h3 style={{ margin: 0, fontSize: 15 }}>{t('learning.subnet.and.title')}</h3>
      <p data-testid="subnet-and-octet" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
        {t('learning.subnet.and.octet', {
          position: t(`learning.subnet.and.position.octet${octet.position}`),
        })}
      </p>
      {upright ? (
        // A phone's taps need 44px: eight across do not fit, so each bit is a row.
        <>
          <p data-testid="subnet-and-host" style={{ ...MONO, margin: 0, fontSize: 14 }}>
            {t('learning.subnet.and.host', { value: octet.hostValue })}: {octet.hostBits}
          </p>
          <p data-testid="subnet-and-mask" style={{ ...MONO, margin: 0, fontSize: 14 }}>
            {t('learning.subnet.and.mask', { value: octet.maskValue })}: {octet.maskBits}
          </p>
          <span style={{ fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
            {t('learning.subnet.and.tapHint')}
          </span>
          <table style={{ borderCollapse: 'collapse', ...MONO, fontSize: 16 }}>
            <thead>
              <tr style={{ fontSize: 12, color: 'var(--netlab-text-secondary)' }}>
                <th style={TH}>{t('learning.subnet.and.column.bit')}</th>
                <th style={TH}>{t('learning.subnet.and.column.host')}</th>
                <th style={TH}>{t('learning.subnet.and.column.mask')}</th>
                <th style={TH}>{t('learning.subnet.and.answerRow')}</th>
              </tr>
            </thead>
            <tbody>
              {cells.map((cell, index) => (
                <tr key={index}>
                  <td style={TD}>{index + 1}</td>
                  <td style={{ ...TD, fontWeight: octet.hostBits[index] === '1' ? 800 : 400 }}>
                    {octet.hostBits[index]}
                  </td>
                  <td style={{ ...TD, fontWeight: octet.maskBits[index] === '1' ? 800 : 400 }}>
                    {octet.maskBits[index]}
                  </td>
                  <td style={TD}>{cellButton(cell, index)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <>
          <BitRow
            testId="subnet-and-host"
            label={t('learning.subnet.and.host', { value: octet.hostValue })}
            bits={octet.hostBits}
          />
          <BitRow
            testId="subnet-and-mask"
            label={t('learning.subnet.and.mask', { value: octet.maskValue })}
            bits={octet.maskBits}
          />
          <div style={{ display: 'grid', gap: 2 }}>
            <span style={{ fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
              {t('learning.subnet.and.answerRow')} — {t('learning.subnet.and.tapHint')}
            </span>
            <span style={{ display: 'flex', gap: 2, maxWidth: 8 * 34 + 14 }}>
              {cells.map((cell, index) => cellButton(cell, index))}
            </span>
          </div>
        </>
      )}
      {checked ? (
        <div style={{ display: 'grid', gap: 4 }}>
          <p style={{ margin: 0, fontWeight: 700 }}>
            {wrong === 0
              ? t('learning.subnet.and.allRight')
              : t('learning.subnet.and.someWrong', { count: wrong })}
          </p>
          <p
            data-testid="subnet-and-result"
            style={{ ...MONO, margin: 0, fontSize: 14, overflowWrap: 'anywhere' }}
          >
            {t('learning.subnet.and.result', {
              hostValue: octet.hostValue,
              host: octet.hostBits,
              maskValue: octet.maskValue,
              mask: octet.maskBits,
              result: octet.resultBits,
              value: octet.resultValue,
            })}
          </p>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
            {t('learning.subnet.and.rest')}
          </p>
        </div>
      ) : (
        <button
          type="button"
          data-testid="subnet-and-check"
          disabled={!filled}
          onClick={() => setChecked(true)}
          style={{
            ...pillButton('var(--netlab-accent-blue)'),
            justifySelf: 'start',
            opacity: filled ? 1 : 0.5,
          }}
        >
          {t('learning.subnet.and.check')}
        </button>
      )}
    </section>
  );
}
