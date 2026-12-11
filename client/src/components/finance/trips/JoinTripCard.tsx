import { useState } from 'react';
import { format } from 'date-fns';
import { MapPin, Calendar, Wallet, Users } from 'lucide-react';
import type { TripJoinPreview } from '../../../types';

/**
 * The invite screen: trip basics (no expenses), who's in, and — when the owner
 * already added people by name — "which one is you?" so earlier entries link up.
 */
export default function JoinTripCard({
  preview,
  onJoin,
  onDecline,
  busy = false,
}: {
  preview: TripJoinPreview;
  onJoin: (participantId?: string) => void;
  onDecline?: () => void;
  busy?: boolean;
}) {
  const { trip, ownerName, memberNames, claimable } = preview;
  const [claim, setClaim] = useState<string>(''); // '' = add me as new

  return (
    <div className="card p-5 space-y-4" data-testid="join-trip-card">
      <div>
        <p className="text-xs font-semibold text-indigo-500 uppercase tracking-wider">{ownerName} invited you</p>
        <h3 className="text-xl font-bold text-surface-900 dark:text-surface-50 mt-1">🧳 {trip.name}</h3>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-surface-500 mt-2">
          {trip.destination && <span className="flex items-center gap-1"><MapPin size={13} /> {trip.destination}</span>}
          <span className="flex items-center gap-1">
            <Calendar size={13} /> {format(new Date(trip.startDate), 'd MMM')} – {format(new Date(trip.endDate), 'd MMM yyyy')}
          </span>
          {trip.budget > 0 && <span className="flex items-center gap-1"><Wallet size={13} /> Budget ₹{trip.budget.toLocaleString('en-IN')}</span>}
        </div>
        <p className="flex items-center gap-1 text-sm text-surface-500 mt-2">
          <Users size={13} /> {memberNames.join(', ')}
        </p>
      </div>

      {claimable.length > 0 && (
        <fieldset className="rounded-xl bg-surface-50 dark:bg-surface-800/60 p-3">
          <legend className="text-sm font-semibold text-surface-800 dark:text-surface-200 px-1">
            {ownerName} already added these people. Which one is you?
          </legend>
          <div className="space-y-1.5 mt-1">
            {claimable.map((p) => (
              <label key={p._id} className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="radio" name={`claim-${trip._id}`} checked={claim === p._id} onChange={() => setClaim(p._id)} />
                {p.name}
                <span className="text-xs text-surface-400">— entries "Paid by {p.name}" become yours</span>
              </label>
            ))}
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="radio" name={`claim-${trip._id}`} checked={claim === ''} onChange={() => setClaim('')} />
              None of these — add me as new
            </label>
          </div>
        </fieldset>
      )}

      <div className="flex gap-3">
        {onDecline && (
          <button className="btn-ghost flex-1 justify-center" onClick={onDecline} disabled={busy}>Decline</button>
        )}
        <button className="btn-primary flex-1 justify-center" onClick={() => onJoin(claim || undefined)} disabled={busy} data-testid="join-trip-btn">
          {busy ? 'Joining…' : 'Join trip'}
        </button>
      </div>
    </div>
  );
}
