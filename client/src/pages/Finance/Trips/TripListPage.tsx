import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Map, Plus } from 'lucide-react';
import { tripApi } from '../../../api/trip';
import FinanceSubNav from '../../../components/finance/FinanceSubNav';
import AddTripModal from '../../../components/finance/trips/AddTripModal';
import TripCard from '../../../components/finance/trips/TripCard';
import TripTabs from '../../../components/finance/trips/TripTabs';


export default function TripListPage() {
  const [statusFilter, setStatusFilter] = useState<'active' | 'upcoming' | 'completed' | 'all'>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['trips', statusFilter],
    queryFn: () => tripApi.listTrips(statusFilter === 'all' ? undefined : statusFilter),
  });

  const trips = data?.trips || [];

  return (
    <div className="space-y-6 pb-20 md:pb-6 animate-fade-in">
      <FinanceSubNav />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
            <Map className="text-emerald-500" />
            Trip Finance
          </h2>
          <p className="text-sm text-surface-500 mt-1">Manage budgets and expenses for specific trips.</p>
        </div>
        <button className="btn-primary" onClick={() => setIsAddModalOpen(true)}>
          <Plus size={16} /> New Trip
        </button>
      </div>

      <TripTabs />

      {/* Filters */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {['all', 'active', 'upcoming', 'completed'].map((filter) => (
          <button
            key={filter}
            onClick={() => setStatusFilter(filter as any)}
            className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
              statusFilter === filter
                ? 'bg-surface-900 dark:bg-surface-100 text-white dark:text-surface-900'
                : 'bg-surface-100 dark:bg-surface-800 text-surface-600 dark:text-surface-400 hover:bg-surface-200 dark:hover:bg-surface-700'
            }`}
          >
            {filter.charAt(0).toUpperCase() + filter.slice(1)}
          </button>
        ))}
      </div>

      {/* Trip List */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="skeleton h-40 rounded-2xl" />
          ))}
        </div>
      ) : trips.length === 0 ? (
        <div className="text-center py-16 px-4">
          <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-900/30 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Map size={32} className="text-emerald-500" />
          </div>
          <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100">No trips found</h3>
          <p className="text-surface-500 mt-2 max-w-sm mx-auto">
            You don't have any {statusFilter !== 'all' ? statusFilter : ''} trips yet. Create a new trip to start tracking dedicated budgets and expenses.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {trips.map((trip) => <TripCard key={trip._id} trip={trip} />)}
        </div>
      )}

      <AddTripModal 
        isOpen={isAddModalOpen} 
        onClose={() => setIsAddModalOpen(false)} 
      />
    </div>
  );
}
