import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { tripApi } from '../../../api/trip';
import { TRIP_INVITES_KEY } from './TripTabs';

/** Dashboard banner for trip invites waiting for an answer. Hidden when there are none. */
export default function TripInvitesBanner() {
  const { data } = useQuery({ queryKey: TRIP_INVITES_KEY, queryFn: tripApi.myInvites, staleTime: 60_000 });
  const invites = data?.invites ?? [];
  if (invites.length === 0) return null;

  const first = invites[0];
  const text =
    invites.length === 1
      ? `${first.ownerName} invited you to "${first.trip.name}"`
      : `You have ${invites.length} trip invites`;

  return (
    <div className="card p-4 flex items-center gap-3 border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-900/20" id="trip-invites-banner">
      <span className="text-2xl">🧳</span>
      <p className="flex-1 text-sm font-medium text-surface-800 dark:text-surface-100">{text}</p>
      <Link to="/finance/trips/collab" className="btn-primary text-sm">View</Link>
    </div>
  );
}
