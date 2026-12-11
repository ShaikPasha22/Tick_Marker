import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Map, Users } from 'lucide-react';
import { tripApi } from '../../../api/trip';

export const TRIP_INVITES_KEY = ['tripInvites'];

/** "My trips" | "Collab" switch at the top of the Trips section. */
export default function TripTabs() {
  // Pending invites show as a count on the Collab tab.
  const { data } = useQuery({ queryKey: TRIP_INVITES_KEY, queryFn: tripApi.myInvites, staleTime: 60_000 });
  const pending = data?.invites.length ?? 0;

  const tab = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
      isActive
        ? 'bg-white dark:bg-surface-700 shadow-sm text-surface-900 dark:text-surface-50'
        : 'text-surface-500 hover:text-surface-700 dark:hover:text-surface-300'
    }`;

  return (
    <div className="inline-flex gap-1 p-1 rounded-2xl bg-surface-100 dark:bg-surface-800">
      <NavLink to="/finance/trips" end className={tab} id="trips-tab-mine">
        <Map size={15} /> My trips
      </NavLink>
      <NavLink to="/finance/trips/collab" className={tab} id="trips-tab-collab">
        <Users size={15} /> Collab
        {pending > 0 && (
          <span className="min-w-[1.25rem] h-5 px-1 rounded-full bg-indigo-500 text-white text-[11px] font-bold flex items-center justify-center">
            {pending}
          </span>
        )}
      </NavLink>
    </div>
  );
}
