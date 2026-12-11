import { RefreshCw, WifiOff } from 'lucide-react';

/**
 * Shown when a page's data failed to load — instead of an empty state
 * ("No habits yet") or a skeleton that never finishes.
 */
export default function QueryError({
  onRetry,
  isRetrying = false,
  message = "Couldn't load this. Check your connection and try again.",
}: {
  onRetry: () => void;
  isRetrying?: boolean;
  message?: string;
}) {
  return (
    <div className="card p-8 text-center" role="alert" data-query-error>
      <WifiOff size={28} className="mx-auto mb-3 text-surface-400" />
      <p className="text-sm text-surface-600 dark:text-surface-300">{message}</p>
      <button onClick={onRetry} disabled={isRetrying} className="btn-primary mt-4" id="query-error-retry">
        <RefreshCw size={15} className={isRetrying ? 'animate-spin' : ''} />
        {isRetrying ? 'Retrying…' : 'Retry'}
      </button>
    </div>
  );
}
