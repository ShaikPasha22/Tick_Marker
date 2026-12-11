import { QueryCache, QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';

export const queryClient = new QueryClient({
  // Safety net for pages without their own error state: when data fails to load
  // and there's nothing on screen yet, say so instead of showing an empty page.
  // Pages that render <QueryError> mark their query with meta.showsOwnError, and
  // the toast is skipped whenever such a card is already on screen, so the user
  // sees one message, not two.
  queryCache: new QueryCache({
    onError: (error: any, query) => {
      if (query.meta?.showsOwnError) return;
      if (query.state.data !== undefined) return; // keep showing the data we have
      if (error?.response?.status === 401) return; // the 401 handler logs out
      setTimeout(() => {
        if (document.querySelector('[data-query-error]')) return;
        toast.error("Couldn't load some data. Check your connection.", { id: 'query-load-error' });
      }, 1500);
    },
  }),
  defaultOptions: {
    queries: {
      // Retry once for network blips and server errors. A 4xx answer (not found,
      // not allowed, bad request) won't change on retry — except timeouts and rate limits.
      retry: (failureCount, error: any) => {
        const status = error?.response?.status;
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) return false;
        return failureCount < 1;
      },
      staleTime: 1000 * 60 * 5, // 5 minutes
      refetchOnWindowFocus: false, // Prevent refetch every time window regains focus
    },
  },
});
