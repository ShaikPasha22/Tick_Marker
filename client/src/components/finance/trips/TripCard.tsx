import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { MapPin, Calendar, ChevronRight, Users } from 'lucide-react';
import type { Trip } from '../../../types';

/** One trip in a list. Shared trips also show who owns them and how many people are in. */
export default function TripCard({ trip }: { trip: Trip }) {
  const navigate = useNavigate();
  const shared = (trip.memberCount ?? 1) > 1;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={() => navigate(`/finance/trips/${trip._id}`)}
      className="card p-5 cursor-pointer hover:border-emerald-500/50 dark:hover:border-emerald-500/50 transition-colors group flex flex-col h-full relative overflow-hidden"
    >
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-400" />

      <div className="flex justify-between items-start mb-4 mt-2">
        <div className="min-w-0">
          <h3 className="font-bold text-surface-900 dark:text-surface-50 text-lg line-clamp-1">{trip.name}</h3>
          {trip.destination && (
            <div className="flex items-center gap-1 text-sm text-surface-500 mt-1">
              <MapPin size={12} />
              {trip.destination}
            </div>
          )}
        </div>
        <div className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
          trip.status === 'active' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' :
          trip.status === 'upcoming' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' :
          'bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-400'
        }`}>
          {trip.status}
        </div>
      </div>

      <div className="flex-1 space-y-2">
        <div className="flex items-center gap-2 text-sm text-surface-600 dark:text-surface-400">
          <Calendar size={14} className="text-surface-400" />
          {format(new Date(trip.startDate), 'MMM d')} - {format(new Date(trip.endDate), 'MMM d, yyyy')}
        </div>
        {(shared || trip.ownerName) && (
          <div className="flex items-center gap-2 text-sm text-surface-600 dark:text-surface-400">
            <Users size={14} className="text-indigo-400" />
            {trip.memberCount ?? 1} {(trip.memberCount ?? 1) === 1 ? 'person' : 'people'}
            {trip.role === 'member' && trip.ownerName && <span className="text-surface-400">· by {trip.ownerName}</span>}
          </div>
        )}
      </div>

      <div className="mt-6 pt-4 border-t border-surface-100 dark:border-surface-800 flex items-center justify-between">
        <div>
          <p className="text-xs text-surface-400 mb-0.5">Budget</p>
          <p className="font-semibold text-surface-900 dark:text-surface-100">₹{trip.budget.toLocaleString('en-IN')}</p>
        </div>
        <div className="w-8 h-8 rounded-full bg-surface-100 dark:bg-surface-800 flex items-center justify-center text-surface-400 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
          <ChevronRight size={16} />
        </div>
      </div>
    </motion.div>
  );
}
