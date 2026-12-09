import { Component, type ReactNode } from 'react';
import { readLearningLocale } from '../learning/learningLocale';

interface Props {
  readonly children: ReactNode;
}

interface State {
  readonly failed: boolean;
}

/**
 * A route whose page code could not be loaded, even after the one reload of
 * REQ-564, says so instead of going blank (REQ-565). Keyed by the route, so
 * leaving for another page starts it afresh.
 */
export class PageLoadBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const ja = readLearningLocale() === 'ja';
    return (
      <div
        role="alert"
        data-testid="page-load-failed"
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: 24,
          textAlign: 'center',
          font: '15px system-ui, sans-serif',
        }}
      >
        <p style={{ margin: 0 }}>
          {ja
            ? 'このページを読み込めませんでした。接続を確かめて、もう一度お試しください。'
            : 'This page could not be loaded. Check your connection and try again.'}
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            data-testid="page-load-retry"
            onClick={() => window.location.reload()}
            style={{ minHeight: 44, padding: '8px 16px', font: 'inherit', cursor: 'pointer' }}
          >
            {ja ? 'もう一度読み込む' : 'Try again'}
          </button>
          <a
            data-testid="page-load-home"
            href="#/"
            style={{
              minHeight: 44,
              display: 'inline-flex',
              alignItems: 'center',
              color: 'inherit',
            }}
          >
            {ja ? 'ギャラリーへ戻る' : 'Back to the gallery'}
          </a>
        </div>
      </div>
    );
  }
}
