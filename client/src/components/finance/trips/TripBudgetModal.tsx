import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { X, Plus, Pencil, Trash2, IndianRupee } from 'lucide-react';
import { tripApi } from '../../../api/trip';
import { undoToast } from '../../ui/undoToast';
import type { TripAnalyticsSummary, TripContributionView, ContributionInput } from '../../../types';

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const NEW_PERSON = '__new__';

/**
 * The trip's pooled budget: who put in how much (and paid how much), the dated
 * history of contributions, and a form to add a top-up later.
 */
export default function TripBudgetModal({
  tripId,
  dashboard,
  onClose,
}: {
  tripId: string;
  dashboard: TripAnalyticsSummary;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: tripData } = useQuery({ queryKey: ['trip', tripId], queryFn: () => tripApi.getTrip(tripId) });
  const { data: peopleData } = useQuery({ queryKey: ['tripParticipants', tripId], queryFn: () => tripApi.listParticipants(tripId) });
  const contributions = tripData?.trip.contributions ?? [];
  const people = peopleData?.participants ?? [];

  // Add / edit form
  const [editing, setEditing] = useState<TripContributionView | null>(null);
  const [personId, setPersonId] = useState('');
  const [newName, setNewName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [note, setNote] = useState('');

  const resetForm = () => {
    setEditing(null);
    setPersonId(people.find((p) => p.isMe)?._id ?? '');
    setNewName('');
    setAmount('');
    setDate(format(new Date(), 'yyyy-MM-dd'));
    setNote('');
  };
  useEffect(() => {
    if (!personId && people.length) setPersonId(people.find((p) => p.isMe)?._id ?? people[0]._id);
  }, [people, personId]);

  const refresh = () => {
    for (const key of [['trip', tripId], ['tripDashboard', tripId], ['tripParticipants', tripId], ['trips']]) {
      queryClient.invalidateQueries({ queryKey: key });
    }
  };
  const failed = (fallback: string) => (err: any) => toast.error(err?.response?.data?.message ?? fallback);

  const add = useMutation({
    mutationFn: (data: ContributionInput) => tripApi.addContribution({ tripId, data }),
    onSuccess: () => { refresh(); resetForm(); toast.success('Contribution added'); },
    onError: failed("Couldn't add the contribution"),
  });
  const update = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<ContributionInput> }) => tripApi.updateContribution({ tripId, contributionId: id, data }),
    onSuccess: () => { refresh(); resetForm(); toast.success('Contribution updated'); },
    onError: failed("Couldn't update the contribution"),
  });
  const remove = useMutation({
    mutationFn: (c: TripContributionView) => tripApi.deleteContribution({ tripId, contributionId: c._id }),
    onSuccess: (_res, c) => {
      refresh();
      // Undo re-records the same contribution.
      undoToast('Contribution removed', () =>
        tripApi
          .addContribution({ tripId, data: { participantId: c.participant._id, amount: c.amount, date: c.date.slice(0, 10), note: c.note } })
          .then(refresh)
      );
    },
    onError: failed("Couldn't remove the contribution"),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(amount);
    if (!(value > 0)) return toast.error('Enter an amount more than 0');
    if (personId === NEW_PERSON && !newName.trim()) return toast.error('Enter the person’s name');
    const who = personId === NEW_PERSON ? { name: newName.trim() } : { participantId: personId };
    if (editing) update.mutate({ id: editing._id, data: { ...(personId !== NEW_PERSON && { participantId: personId }), amount: value, date, note } });
    else add.mutate({ ...who, amount: value, date, note: note.trim() || undefined });
  };

  const startEdit = (c: TripContributionView) => {
    setEditing(c);
    setPersonId(c.participant._id);
    setAmount(String(c.amount));
    setDate(c.date.slice(0, 10));
    setNote(c.note ?? '');
  };

  const { summary, trip } = dashboard;
  const rows = dashboard.people ?? [];
  const fromContributions = (summary.contributionCount ?? 0) > 0;
  const busy = add.isPending || update.isPending;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
        <motion.div
          initial={{ opacity: 0, y: 100 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white dark:bg-surface-900 rounded-t-3xl sm:rounded-2xl shadow-xl w-full max-w-xl max-h-[92vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
          id="trip-budget-modal"
        >
          <div className="flex items-center justify-between p-4 border-b border-surface-100 dark:border-surface-800 sticky top-0 bg-white dark:bg-surface-900 z-10">
            <h2 className="text-lg font-bold text-surface-900 dark:text-surface-50">Budget &amp; contributions</h2>
            <button onClick={onClose} aria-label="Close" className="p-2 rounded-full hover:bg-surface-100 dark:hover:bg-surface-800"><X size={18} /></button>
          </div>

          <div className="p-5 space-y-6">
            {/* Totals */}
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 p-3">
                <p className="text-xs text-surface-500">Total budget</p>
                <p className="text-lg font-bold text-surface-900 dark:text-surface-50" data-testid="budget-total">{inr(trip.budget)}</p>
                <p className="text-[11px] text-surface-400">{fromContributions ? `from ${summary.contributionCount} contribution${summary.contributionCount === 1 ? '' : 's'}` : 'set by hand'}</p>
              </div>
              <div className="rounded-xl bg-surface-50 dark:bg-surface-800 p-3">
                <p className="text-xs text-surface-500">Spent</p>
                <p className="text-lg font-bold text-surface-900 dark:text-surface-50">{inr(summary.totalSpent)}</p>
              </div>
              <div className="rounded-xl bg-surface-50 dark:bg-surface-800 p-3">
                <p className="text-xs text-surface-500">{summary.remainingBudget < 0 ? 'Over by' : 'Left'}</p>
                <p className={`text-lg font-bold ${summary.remainingBudget < 0 ? 'text-red-500' : 'text-surface-900 dark:text-surface-50'}`}>{inr(Math.abs(summary.remainingBudget))}</p>
              </div>
            </div>

            {/* Per person */}
            <section>
              <h3 className="text-sm font-bold text-surface-800 dark:text-surface-200 mb-2">Who put in, who paid</h3>
              {rows.length === 0 ? (
                <p className="text-sm text-surface-500">No contributions or payments yet.</p>
              ) : (
                <table className="w-full text-sm" data-testid="budget-people">
                  <thead>
                    <tr className="text-xs text-surface-400 text-left">
                      <th className="py-1.5 font-semibold">Person</th>
                      <th className="py-1.5 font-semibold text-right">Contributed</th>
                      <th className="py-1.5 font-semibold text-right">Paid for expenses</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.participantId} className="border-t border-surface-100 dark:border-surface-800">
                        <td className="py-2 font-medium text-surface-900 dark:text-surface-100">{r.name}{r.isMe && <span className="text-surface-400 font-normal"> (you)</span>}</td>
                        <td className="py-2 text-right font-semibold">{inr(r.contributed)}</td>
                        <td className="py-2 text-right text-surface-600 dark:text-surface-300">{inr(r.paid)}</td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-surface-200 dark:border-surface-700 font-bold">
                      <td className="py-2">Total</td>
                      <td className="py-2 text-right">{inr(rows.reduce((s, r) => s + r.contributed, 0))}</td>
                      <td className="py-2 text-right">{inr(rows.reduce((s, r) => s + r.paid, 0))}</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </section>

            {/* Add / edit */}
            <section className="rounded-2xl border border-surface-200 dark:border-surface-700 p-4">
              <h3 className="text-sm font-bold text-surface-800 dark:text-surface-200 mb-1">{editing ? 'Edit contribution' : 'Add a contribution'}</h3>
              {!fromContributions && !editing && (
                <p className="text-xs text-surface-500 mb-3">Once you add a contribution, the total budget becomes the sum of all contributions.</p>
              )}
              <form onSubmit={submit} className="grid grid-cols-2 gap-3" id="contribution-form">
                <label className="col-span-2 sm:col-span-1 text-xs font-medium text-surface-600 dark:text-surface-300">
                  Who
                  <select value={personId} onChange={(e) => setPersonId(e.target.value)} className="input w-full mt-1" id="contribution-person">
                    {people.map((p) => <option key={p._id} value={p._id}>{p.name}{p.isMe ? ' (you)' : ''}</option>)}
                    {!editing && <option value={NEW_PERSON}>+ Someone new…</option>}
                  </select>
                </label>
                {personId === NEW_PERSON ? (
                  <label className="col-span-2 sm:col-span-1 text-xs font-medium text-surface-600 dark:text-surface-300">
                    Name
                    <input value={newName} onChange={(e) => setNewName(e.target.value)} className="input w-full mt-1" placeholder="e.g. Rahul" id="contribution-new-name" />
                  </label>
                ) : (
                  <div className="hidden sm:block" />
                )}
                <label className="text-xs font-medium text-surface-600 dark:text-surface-300">
                  Amount
                  <div className="relative mt-1">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400" size={15} />
                    <input type="number" min="0" step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="input w-full pl-9" placeholder="20000" id="contribution-amount" />
                  </div>
                </label>
                <label className="text-xs font-medium text-surface-600 dark:text-surface-300">
                  Date
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input w-full mt-1" id="contribution-date" />
                </label>
                <label className="col-span-2 text-xs font-medium text-surface-600 dark:text-surface-300">
                  Note <span className="font-normal text-surface-400">(optional)</span>
                  <input value={note} onChange={(e) => setNote(e.target.value)} className="input w-full mt-1" placeholder="e.g. top-up, cash" id="contribution-note" />
                </label>
                <div className="col-span-2 flex gap-2">
                  {editing && <button type="button" className="btn-ghost flex-1" onClick={resetForm}>Cancel</button>}
                  <button type="submit" className="btn-primary flex-1 justify-center" disabled={busy} id="contribution-save">
                    <Plus size={15} /> {busy ? 'Saving…' : editing ? 'Save change' : 'Add contribution'}
                  </button>
                </div>
              </form>
            </section>

            {/* History */}
            <section>
              <h3 className="text-sm font-bold text-surface-800 dark:text-surface-200 mb-2">History</h3>
              {contributions.length === 0 ? (
                <p className="text-sm text-surface-500">No contributions yet.</p>
              ) : (
                <ul className="divide-y divide-surface-100 dark:divide-surface-800" data-testid="contribution-history">
                  {contributions.map((c) => (
                    <li key={c._id} className="flex items-center gap-3 py-2.5">
                      <div className="w-12 text-center shrink-0">
                        <p className="text-[11px] text-surface-400 leading-tight">{format(new Date(c.date), 'MMM')}</p>
                        <p className="text-base font-bold text-surface-800 dark:text-surface-100 leading-tight">{format(new Date(c.date), 'd')}</p>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-surface-900 dark:text-surface-50 truncate">
                          {c.participant.name}{c.participant.isMe && ' (you)'} <span className="text-emerald-600 dark:text-emerald-400">+{inr(c.amount)}</span>
                        </p>
                        <p className="text-xs text-surface-400 truncate">
                          {c.note ? `${c.note} · ` : ''}recorded by {c.addedBy.isMe ? 'you' : c.addedBy.name}
                        </p>
                      </div>
                      {c.canEdit && (
                        <div className="flex gap-1 shrink-0">
                          <button onClick={() => startEdit(c)} aria-label="Edit contribution" className="p-2 rounded-lg hover:bg-surface-100 dark:hover:bg-surface-800 text-surface-500"><Pencil size={14} /></button>
                          <button onClick={() => remove.mutate(c)} aria-label="Delete contribution" className="p-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-surface-500 hover:text-red-500"><Trash2 size={14} /></button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
