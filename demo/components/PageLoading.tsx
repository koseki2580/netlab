import { readLearningLocale } from '../learning/learningLocale';

/**
 * What a route shows while its page's code is still on the way. Short, in the
 * language the learner chose, and announced politely to screen readers.
 */
export function PageLoading() {
  const ja = readLearningLocale() === 'ja';
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="page-loading"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        font: '15px system-ui, sans-serif',
        opacity: 0.75,
      }}
    >
      {ja ? 'ページを読み込んでいます…' : 'Loading the page…'}
    </div>
  );
}
