import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Users } from 'lucide-react';
import { tripApi } from '../../../api/trip';
import FinanceSubNav from '../../../components/finance/FinanceSubNav';
import TripTabs, { TRIP_INVITES_KEY } from '../../../components/finance/trips/TripTabs';
import TripCard from '../../../components/finance/trips/TripCard';
import JoinTripCard from '../../../components/finance/trips/JoinTripCard';
import QueryError from '../../../components/ui/QueryError';

/** Trips other people shared with me, plus invites waiting for an answer. */
export default function CollabTripsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const invites = useQuery({ queryKey: TRIP_INVITES_KEY, queryFn: tripApi.myInvites });
  const shared = useQuery({
    queryKey: ['trips', 'shared'],
    queryFn: () => tripApi.listTrips(undefined, 'shared'),
    meta: { showsOwnError: true },
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: TRIP_INVITES_KEY });
    queryClient.invalidateQueries({ queryKey: ['trips'] });
  };

  const accept = useMutation({
    mutationFn: tripApi.acceptInvite,
    onSuccess: ({ tripId }) => {
      refresh();
      toast.success("You've joined the trip");
      navigate(`/finance/trips/${tripId}`);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? "Couldn't join the trip"),
  });

  const decline = useMutation({
    mutationFn: tripApi.declineInvite,
    onSuccess: () => { refresh(); toast.success('Invite declined'); },
    onError: () => toast.error("Couldn't decline the invite"),
  });

  const pending = invites.data?.invites ?? [];
  const trips = shared.data?.trips ?? [];

  return (
    <div className="space-y-6 pb-20 md:pb-6 animate-fade-in">
      <FinanceSubNav />

      <div>
        <h2 className="text-xl font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
          <Users className="text-indigo-500" /> Shared trips
        </h2>
        <p className="text-sm text-surface-500 mt-1">Trips other people invited you to. Everyone sees the same expenses.</p>
      </div>

      <TripTabs />

      {pending.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-bold text-surface-500 uppercase tracking-wider">Invites</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pending.map((invite) => (
              <JoinTripCard
                key={invite._id}
                preview={invite}
                busy={accept.isPending || decline.isPending}
                onJoin={(participantId) => accept.mutate({ inviteId: invite._id, participantId })}
                onDecline={() => decline.mutate(invite._id)}
              />
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        {pending.length > 0 && <h3 className="text-sm font-bold text-surface-500 uppercase tracking-wider">Your shared trips</h3>}
        {shared.isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[...Array(2)].map((_, i) => <div key={i} className="skeleton h-40 rounded-2xl" />)}
          </div>
        ) : shared.isError ? (
          <QueryError onRetry={() => shared.refetch()} isRetrying={shared.isFetching} message="Couldn't load your shared trips. Check your connection and try again." />
        ) : trips.length === 0 ? (
          <div className="text-center py-14 px-4 card">
            <div className="w-14 h-14 bg-indigo-100 dark:bg-indigo-900/30 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Users size={26} className="text-indigo-500" />
            </div>
            <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100">No shared trips yet</h3>
            <p className="text-surface-500 mt-2 max-w-sm mx-auto text-sm">
              When someone invites you to a trip — by link or email — it shows up here.
              To share one of your own trips, open it and tap <strong>Members</strong>.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {trips.map((trip) => <TripCard key={trip._id} trip={trip} />)}
          </div>
        )}
      </section>
    </div>
  );
}
