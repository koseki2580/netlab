/* @vitest-environment jsdom */

// REQ-579: the sandbox components the package root exports load their code on
// first render, with the same names and props.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EditPopover } from './publicLazy';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('root sandbox exports (REQ-579)', () => {
  it('TC-3388: the root EditPopover shows its content once its code has loaded', async () => {
    const anchorElement = document.createElement('button');
    document.body.appendChild(anchorElement);

    await act(async () =>
      root.render(
        <EditPopover
          anchor={{ kind: 'node', nodeId: 'router-1' }}
          anchorElement={anchorElement}
          labelledBy="popover-heading"
          onDismiss={() => {}}
        >
          <h2 id="popover-heading">Edit router</h2>
        </EditPopover>,
      ),
    );

    // Let the chunk resolve and React retry the suspended render.
    for (let i = 0; i < 20 && !document.querySelector('[role="dialog"]'); i += 1) {
      await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
    }
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-labelledby')).toBe('popover-heading');
    expect(dialog?.textContent).toContain('Edit router');
    anchorElement.remove();
  });
});
