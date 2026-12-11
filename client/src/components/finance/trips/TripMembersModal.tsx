import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { X, Link2, Copy, Share2, RefreshCw, Mail, UserMinus, LogOut, Crown } from 'lucide-react';
import { tripApi } from '../../../api/trip';

/**
 * Who's on the trip. The owner shares the invite link, invites by exact email,
 * removes people and cancels invites; members see the list and can leave.
 */
export default function TripMembersModal({ tripId, tripName, onClose }: { tripId: string; tripName: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');

  const key = ['tripMembers', tripId];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => tripApi.members(tripId) });
  const isOwner = data?.role === 'owner';
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ['tripDashboard', tripId] });
    queryClient.invalidateQueries({ queryKey: ['trips'] });
  };
  const failed = (fallback: string) => (err: any) => toast.error(err?.response?.data?.message ?? fallback);

  const resetLink = useMutation({ mutationFn: () => tripApi.resetInviteLink(tripId), onSuccess: refresh, onError: failed("Couldn't create the link") });
  const disableLink = useMutation({
    mutationFn: () => tripApi.disableInviteLink(tripId),
    onSuccess: () => { refresh(); toast.success('Invite link turned off'); },
    onError: failed("Couldn't turn off the link"),
  });
  const invite = useMutation({
    mutationFn: () => tripApi.inviteByEmail({ tripId, email: email.trim() }),
    onSuccess: () => { setEmail(''); refresh(); toast.success('Invite sent'); },
    onError: failed("Couldn't send the invite"),
  });
  const cancelInvite = useMutation({ mutationFn: (inviteId: string) => tripApi.cancelInvite({ tripId, inviteId }), onSuccess: refresh, onError: failed("Couldn't cancel the invite") });
  const remove = useMutation({
    mutationFn: (userId: string) => tripApi.removeMember({ tripId, userId }),
    onSuccess: () => { refresh(); toast.success('Removed from the trip'); },
    onError: failed("Couldn't remove them"),
  });
  const leave = useMutation({
    mutationFn: () => tripApi.leaveTrip(tripId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      toast.success(`You left ${tripName}`);
      navigate('/finance/trips/collab', { replace: true });
    },
    onError: failed("Couldn't leave the trip"),
  });

  const link = data?.inviteLink;
  const copyLink = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link).catch(() => {});
    toast.success('Link copied — share it on WhatsApp or anywhere');
  };
  const shareLink = () => {
    if (link && navigator.share) navigator.share({ title: tripName, text: `Join "${tripName}" on TickMark`, url: link }).catch(() => {});
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
        <motion.div
          initial={{ opacity: 0, y: 100 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white dark:bg-surface-900 rounded-t-3xl sm:rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
          id="trip-members-modal"
        >
          <div className="flex items-center justify-between p-4 border-b border-surface-100 dark:border-surface-800">
            <h2 className="text-lg font-bold text-surface-900 dark:text-surface-50">👥 Members</h2>
            <button onClick={onClose} aria-label="Close" className="p-2 rounded-full hover:bg-surface-100 dark:hover:bg-surface-800"><X size={18} /></button>
          </div>

          {isLoading || !data ? (
            <div className="p-5 space-y-3">{[...Array(3)].map((_, i) => <div key={i} className="skeleton h-12 rounded-xl" />)}</div>
          ) : (
            <div className="p-5 space-y-6">
              {isOwner && (
                <section className="space-y-2">
                  <h3 className="text-sm font-bold text-surface-800 dark:text-surface-200 flex items-center gap-2"><Link2 size={15} /> Invite link</h3>
                  {link ? (
                    <>
                      <div className="flex gap-2">
                        <input readOnly value={link} className="input flex-1 text-xs" id="trip-invite-link" onFocus={(e) => e.target.select()} />
                        <button className="btn-primary px-3" onClick={copyLink} aria-label="Copy link"><Copy size={15} /></button>
                        {typeof navigator.share === 'function' && (
                          <button className="btn-ghost px-3" onClick={shareLink} aria-label="Share link"><Share2 size={15} /></button>
                        )}
                      </div>
                      <p className="text-xs text-surface-500">Anyone with this link can ask to join. They see the trip only after tapping Join.</p>
                      <div className="flex gap-4 text-xs font-semibold">
                        <button className="text-indigo-600 dark:text-indigo-400 flex items-center gap-1" onClick={() => resetLink.mutate()}>
                          <RefreshCw size={12} /> New link (old one stops working)
                        </button>
                        <button className="text-red-500" onClick={() => disableLink.mutate()}>Turn off</button>
                      </div>
                    </>
                  ) : (
                    <button className="btn-primary w-full justify-center" onClick={() => resetLink.mutate()} disabled={resetLink.isPending} id="trip-create-invite-link">
                      <Link2 size={15} /> Create invite link
                    </button>
                  )}
                </section>
              )}

              {isOwner && (
                <section className="space-y-2">
                  <h3 className="text-sm font-bold text-surface-800 dark:text-surface-200 flex items-center gap-2"><Mail size={15} /> Invite by email</h3>
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (email.trim()) invite.mutate(); }}>
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Their full email address" className="input flex-1" id="trip-invite-email" />
                    <button className="btn-primary" disabled={!email.trim() || invite.isPending}>Invite</button>
                  </form>
                  <p className="text-xs text-surface-500">They'll see the invite when they sign in with this email — or get an email if they're new.</p>
                </section>
              )}

              <section className="space-y-2">
                <h3 className="text-sm font-bold text-surface-800 dark:text-surface-200">On this trip ({data.members.length})</h3>
                <ul className="divide-y divide-surface-100 dark:divide-surface-800">
                  {data.members.map((m) => (
                    <li key={m.userId} className="flex items-center gap-3 py-2.5">
                      <div className="w-9 h-9 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300 font-bold flex items-center justify-center">
                        {m.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-surface-900 dark:text-surface-50 truncate">
                          {m.name}{m.isMe && <span className="text-surface-400 font-normal"> (you)</span>}
                        </p>
                        {m.role === 'owner' && <p className="text-xs text-amber-600 flex items-center gap-1"><Crown size={11} /> Owner</p>}
                      </div>
                      {isOwner && m.role !== 'owner' && (
                        <button
                          className="text-xs text-red-500 font-semibold flex items-center gap-1"
                          onClick={() => { if (confirm(`Remove ${m.name} from this trip? Their entries stay.`)) remove.mutate(m.userId); }}
                        >
                          <UserMinus size={13} /> Remove
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>

              {isOwner && (data.pendingInvites?.length ?? 0) > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-bold text-surface-800 dark:text-surface-200">Invited, not joined yet</h3>
                  <ul className="space-y-1.5">
                    {data.pendingInvites!.map((inv) => (
                      <li key={inv._id} className="flex items-center justify-between text-sm">
                        <span className="text-surface-600 dark:text-surface-300 truncate">{inv.email}</span>
                        <button className="text-xs text-surface-500 hover:text-red-500" onClick={() => cancelInvite.mutate(inv._id)}>Cancel</button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {!isOwner && (
                <button
                  className="w-full py-2.5 rounded-xl border border-red-200 dark:border-red-900 text-red-600 font-semibold text-sm flex items-center justify-center gap-2"
                  onClick={() => { if (confirm(`Leave ${tripName}? You'll lose access; your entries stay on the trip.`)) leave.mutate(); }}
                  id="trip-leave-btn"
                >
                  <LogOut size={15} /> Leave trip
                </button>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
