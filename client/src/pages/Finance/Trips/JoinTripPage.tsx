import { useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { tripApi } from '../../../api/trip';
import JoinTripCard from '../../../components/finance/trips/JoinTripCard';
import { TRIP_INVITES_KEY } from '../../../components/finance/trips/TripTabs';
import { clearReturnPath } from '../../../utils/returnTo';

/** Where an invite link lands (/join/:code): preview the trip, then Join or not. */
export default function JoinTripPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  useEffect(clearReturnPath, []); // we're here now — don't come back again after a later login

  const preview = useQuery({
    queryKey: ['tripJoinPreview', code],
    queryFn: () => tripApi.previewJoinLink(code!),
    retry: false,
    meta: { showsOwnError: true },
  });

  const join = useMutation({
    mutationFn: (participantId?: string) => tripApi.joinByLink({ code: code!, participantId }),
    onSuccess: ({ tripId }) => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      queryClient.invalidateQueries({ queryKey: TRIP_INVITES_KEY });
      toast.success("You've joined the trip");
      navigate(`/finance/trips/${tripId}`, { replace: true });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? "Couldn't join the trip"),
  });

  return (
    <div className="max-w-lg mx-auto py-6 space-y-4 animate-fade-in">
      {preview.isLoading ? (
        <div className="skeleton h-64 rounded-2xl" />
      ) : preview.isError ? (
        <div className="card p-8 text-center" role="alert">
          <p className="text-4xl mb-3">🔗</p>
          <h2 className="text-lg font-bold text-surface-900 dark:text-surface-50">This invite link doesn't work</h2>
          <p className="text-sm text-surface-500 mt-2">
            {(preview.error as any)?.response?.data?.message ?? "It may have been turned off or replaced."} Ask the trip owner for a new one.
          </p>
          <Link to="/finance/trips/collab" className="btn-primary mt-5 inline-flex">Go to shared trips</Link>
        </div>
      ) : preview.data!.alreadyMember ? (
        <div className="card p-8 text-center">
          <h2 className="text-lg font-bold text-surface-900 dark:text-surface-50">You're already on "{preview.data!.trip.name}"</h2>
          <Link to={`/finance/trips/${preview.data!.trip._id}`} className="btn-primary mt-5 inline-flex">Open trip</Link>
        </div>
      ) : (
        <JoinTripCard
          preview={preview.data!}
          busy={join.isPending}
          onJoin={(participantId) => join.mutate(participantId)}
          onDecline={() => navigate('/finance/trips/collab', { replace: true })}
        />
      )}
    </div>
  );
}
