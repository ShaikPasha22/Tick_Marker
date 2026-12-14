import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { X, Map, Calendar, IndianRupee, MapPin, Trash2, Plus } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { tripApi, type TripFormData } from '../../../api/trip';
import type { Trip } from '../../../types';

interface AddTripModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Pass a trip to edit it (owner only); leave out to create a new one. */
  trip?: Trip | null;
}

const today = () => new Date().toISOString().split('T')[0];

/** A starting contribution on the New Trip form: "you" or someone by name. */
type Row = { who: 'me' | 'other'; name: string; amount: string };
const serverMessage = (err: any, fallback: string) => err?.response?.data?.message ?? fallback;

/** Create a trip, or edit one you own (name, destination, dates, budget) — and delete it. */
export default function AddTripModal({ isOpen, onClose, trip }: AddTripModalProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isEdit = !!trip;

  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState(today());
  const [budget, setBudget] = useState(''); // text, so "0" and "" both work
  const [rows, setRows] = useState<Row[]>([]); // optional starting contributions (new trips only)
  const contributionTotal = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const usesContributions = isEdit ? (trip?.contributions?.length ?? 0) > 0 : rows.some((r) => Number(r.amount) > 0);
  const setRow = (i: number, patch: Partial<Row>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  useEffect(() => {
    if (!isOpen) return;
    setName(trip?.name ?? '');
    setDestination(trip?.destination ?? '');
    setStartDate(trip ? trip.startDate.slice(0, 10) : today());
    setEndDate(trip ? trip.endDate.slice(0, 10) : today());
    setBudget(trip ? String(trip.budget) : '');
    setRows([]);
  }, [isOpen, trip]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['trips'] });
    if (trip) {
      queryClient.invalidateQueries({ queryKey: ['trip', trip._id] });
      queryClient.invalidateQueries({ queryKey: ['tripDashboard', trip._id] });
    }
  };

  const save = useMutation({
    mutationFn: ({ contributions, ...fields }: TripFormData) =>
      trip ? tripApi.updateTrip({ tripId: trip._id, data: fields }) : tripApi.createTrip({ ...fields, contributions }),
    onSuccess: () => {
      refresh();
      toast.success(isEdit ? 'Trip updated' : 'Trip created');
      onClose();
    },
    onError: (err) => toast.error(serverMessage(err, isEdit ? "Couldn't update the trip" : "Couldn't create the trip")),
  });

  const remove = useMutation({
    mutationFn: () => tripApi.deleteTrip(trip!._id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      toast.success('Trip deleted');
      onClose();
      navigate('/finance/trips', { replace: true });
    },
    onError: (err) => toast.error(serverMessage(err, "Couldn't delete the trip")),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (endDate < startDate) {
      toast.error('The end date must be on or after the start date');
      return;
    }
    const amount = budget.trim() === '' ? 0 : Number(budget);
    if (!(amount >= 0)) {
      toast.error('Budget must be 0 or more');
      return;
    }
    const filled = rows.filter((r) => Number(r.amount) > 0);
    if (filled.some((r) => r.who === 'other' && !r.name.trim())) {
      toast.error("Enter a name for each person who's contributing");
      return;
    }
    const contributions = filled.map((r) =>
      r.who === 'me' ? { self: true, amount: Number(r.amount), date: today() } : { name: r.name.trim(), amount: Number(r.amount), date: today() }
    );
    save.mutate({
      name: name.trim(), destination: destination.trim(), startDate, endDate,
      ...(isEdit && usesContributions ? {} : { budget: contributions.length ? contributionTotal : amount }),
      ...(isEdit ? {} : { currency: 'INR', contributions }),
    });
  };

  if (!isOpen) return null;
  const busy = save.isPending || remove.isPending;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="bg-white dark:bg-surface-900 rounded-2xl shadow-xl w-full max-w-md overflow-hidden"
          id="trip-form-modal"
        >
          <div className="flex items-center justify-between p-4 border-b border-surface-100 dark:border-surface-800">
            <h2 className="text-lg font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
              <Map className="text-emerald-500" size={20} />
              {isEdit ? 'Edit trip' : 'New Trip'}
            </h2>
            <button onClick={onClose} aria-label="Close" className="p-2 text-surface-400 hover:text-surface-600 dark:hover:text-surface-300">
              <X size={20} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4 space-y-4" id="trip-form">
            <div>
              <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1" htmlFor="trip-name">
                Trip Name
              </label>
              <input
                id="trip-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input w-full"
                placeholder="e.g. Summer Vacation, Goa Road Trip"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1" htmlFor="trip-destination">
                Destination (Optional)
              </label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400" size={18} />
                <input
                  id="trip-destination"
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="input pl-10 w-full"
                  placeholder="e.g. Goa, India"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1" htmlFor="trip-start">
                  Start Date
                </label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400" size={18} />
                  <input id="trip-start" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input pl-10 w-full" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1" htmlFor="trip-end">
                  End Date
                </label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400" size={18} />
                  <input id="trip-end" type="date" required value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} className="input pl-10 w-full" />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1" htmlFor="trip-budget">
                Total Budget {!usesContributions && <span className="font-normal text-surface-400">(leave empty for none)</span>}
              </label>
              <div className="relative">
                <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400" size={18} />
                <input
                  id="trip-budget"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={usesContributions ? String(isEdit ? trip!.budget : contributionTotal) : budget}
                  onChange={(e) => setBudget(e.target.value)}
                  readOnly={usesContributions}
                  className={`input pl-10 w-full ${usesContributions ? 'opacity-70' : ''}`}
                  placeholder="0"
                />
              </div>
              {usesContributions && (
                <p className="text-xs text-surface-500 mt-1">
                  {isEdit ? 'Total of contributions — tap Total Budget on the trip page to add or change them.' : 'Total of the contributions below.'}
                </p>
              )}
            </div>

            {!isEdit && (
              <div className="rounded-xl bg-surface-50 dark:bg-surface-800/60 p-3 space-y-2" id="trip-contributions">
                <p className="text-sm font-medium text-surface-700 dark:text-surface-300">
                  Who's putting money in? <span className="font-normal text-surface-400">(optional — add more later)</span>
                </p>
                {rows.map((r, i) => (
                  <div key={i} className="flex gap-2 items-center">
                    <select value={r.who} onChange={(e) => setRow(i, { who: e.target.value as Row['who'] })} className="input w-24 shrink-0 px-2" aria-label="Who">
                      <option value="me">You</option>
                      <option value="other">Other</option>
                    </select>
                    {r.who === 'other' && (
                      <input value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} className="input flex-1 min-w-0" placeholder="Name" aria-label="Name" />
                    )}
                    <input type="number" min="0" step="0.01" inputMode="decimal" value={r.amount} onChange={(e) => setRow(i, { amount: e.target.value })} className="input w-28 shrink-0" placeholder="₹ amount" aria-label="Amount" />
                    <button type="button" onClick={() => setRows((all) => all.filter((_, j) => j !== i))} aria-label="Remove" className="p-2 text-surface-400 hover:text-red-500 shrink-0"><X size={16} /></button>
                  </div>
                ))}
                <button
                  type="button"
                  id="trip-add-contributor"
                  onClick={() => setRows((all) => [...all, { who: all.some((r) => r.who === 'me') ? 'other' : 'me', name: '', amount: '' }])}
                  className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1"
                >
                  <Plus size={14} /> Add a contribution
                </button>
              </div>
            )}

            <div className="pt-4 flex gap-3">
              <button type="button" onClick={onClose} className="btn-ghost flex-1" disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="btn-primary flex-1" disabled={busy} id="trip-form-save">
                {save.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Create Trip'}
              </button>
            </div>

            {isEdit && (
              <button
                type="button"
                className="w-full py-2.5 rounded-xl border border-red-200 dark:border-red-900 text-red-600 font-semibold text-sm flex items-center justify-center gap-2"
                disabled={busy}
                onClick={() => {
                  // Permanent (all entries go), so this one keeps a confirmation.
                  if (confirm(`Delete "${trip!.name}" and all its expenses? This can't be undone.`)) remove.mutate();
                }}
              >
                <Trash2 size={15} /> Delete trip
              </button>
            )}
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
