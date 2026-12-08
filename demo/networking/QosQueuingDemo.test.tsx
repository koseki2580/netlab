/* @vitest-environment jsdom */
/** TC-3296: the QoS lesson's first prediction is not answered on the page before it is asked. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import QosQueuingDemo from './QosQueuingDemo';

const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <MemoryRouter initialEntries={['/networking/qos-queuing']}>
        <QosQueuingDemo />
      </MemoryRouter>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const testid = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe('TC-3296: the policer/shaper difference is revealed, not given before the prediction', () => {
  it('before the run the page does not say which drops and which holds', () => {
    const text = container.textContent ?? '';
    expect(text).toContain('Which drops packets, and which only delays them?');
    expect(text).not.toMatch(/policer drops the packet/i);
    expect(text).not.toMatch(/shaper holds it/i);
  });

  it('after the run the reveal explains it, and the chart has a legend and a bucket line', () => {
    act(() => testid('qq-guess-neither')!.click());
    act(() => testid('qq-condition-button')!.click());
    expect(testid('qq-condition-reveal')!.textContent).toMatch(
      /a policer drops a packet that finds too few tokens; a shaper holds it/i,
    );
    const legend = testid('qq-condition-legend')!;
    expect(legend.textContent).toContain('Offered (dashed)');
    expect(legend.textContent).toContain('Policer output');
    expect(legend.textContent).toContain('Tokens in the bucket');
    expect(testid('qq-bucket-chart')).not.toBeNull();
    expect(testid('qq-bucket-note')!.textContent).toContain('starts full at 100 kbit');
    expect(testid('qq-bucket-note')!.textContent).toContain('14.4 Mbit/s');
  });
});
