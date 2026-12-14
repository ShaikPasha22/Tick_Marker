import api from './axios';
import type {
  Trip, TripParticipant, TripCategory, TripExpense, TripAnalyticsSummary,
  TripMembersResponse, TripJoinPreview, TripInviteView, ContributionInput,
} from '../types';

/** What the New Trip / Edit trip form sends: trip fields plus optional starting contributions. */
export type TripFormData = Omit<Partial<Trip>, 'contributions'> & { contributions?: ContributionInput[] };

export const tripApi = {
  // Trips — "mine" = trips I own, "shared" = trips shared with me (Collab)
  createTrip: async (data: TripFormData): Promise<{ trip: Trip }> =>
    (await api.post('/trips', data)).data,
  listTrips: async (status?: string, scope: 'mine' | 'shared' = 'mine'): Promise<{ trips: Trip[] }> =>
    (await api.get('/trips', { params: { status, scope } })).data,
  getTrip: async (tripId: string): Promise<{ trip: Trip }> =>
    (await api.get(`/trips/${tripId}`)).data,
  updateTrip: async ({ tripId, data }: { tripId: string; data: Partial<Trip> }): Promise<{ trip: Trip }> =>
    (await api.patch(`/trips/${tripId}`, data)).data,
  deleteTrip: async (tripId: string): Promise<void> => {
    await api.delete(`/trips/${tripId}`);
  },

  // Analytics
  getDashboard: async (tripId: string): Promise<TripAnalyticsSummary> =>
    (await api.get(`/trips/${tripId}/dashboard`)).data,

  // Participants ("Paid by" people)
  addParticipant: async ({ tripId, name, avatar }: { tripId: string; name: string; avatar?: string }): Promise<{ participant: TripParticipant }> =>
    (await api.post(`/trips/${tripId}/participants`, { name, avatar })).data,
  listParticipants: async (tripId: string): Promise<{ participants: TripParticipant[] }> =>
    (await api.get(`/trips/${tripId}/participants`)).data,

  // Categories
  addCategory: async ({ tripId, data }: { tripId: string; data: Partial<TripCategory> }): Promise<{ category: TripCategory }> =>
    (await api.post(`/trips/${tripId}/categories`, data)).data,
  listCategories: async (tripId: string): Promise<{ categories: TripCategory[] }> =>
    (await api.get(`/trips/${tripId}/categories`)).data,

  // Expenses
  createExpense: async ({ tripId, data }: { tripId: string; data: Partial<TripExpense> }): Promise<{ expense: TripExpense }> =>
    (await api.post(`/trips/${tripId}/expenses`, data)).data,
  listExpenses: async ({ tripId, filters }: { tripId: string; filters?: any }): Promise<{ expenses: TripExpense[] }> =>
    (await api.get(`/trips/${tripId}/expenses`, { params: filters })).data,
  updateExpense: async ({ tripId, expenseId, data }: { tripId: string; expenseId: string; data: Partial<TripExpense> }): Promise<{ expense: TripExpense }> =>
    (await api.patch(`/trips/${tripId}/expenses/${expenseId}`, data)).data,
  deleteExpense: async ({ tripId, expenseId }: { tripId: string; expenseId: string }): Promise<void> => {
    await api.delete(`/trips/${tripId}/expenses/${expenseId}`);
  },

  // ─── Contributions (the pooled budget); each returns the updated trip ───────
  addContribution: async ({ tripId, data }: { tripId: string; data: ContributionInput }): Promise<{ trip: Trip }> =>
    (await api.post(`/trips/${tripId}/contributions`, data)).data,
  updateContribution: async ({ tripId, contributionId, data }: { tripId: string; contributionId: string; data: Partial<ContributionInput> }): Promise<{ trip: Trip }> =>
    (await api.patch(`/trips/${tripId}/contributions/${contributionId}`, data)).data,
  deleteContribution: async ({ tripId, contributionId }: { tripId: string; contributionId: string }): Promise<{ trip: Trip }> =>
    (await api.delete(`/trips/${tripId}/contributions/${contributionId}`)).data,

  // ─── Sharing ───────────────────────────────────────────────────────────────
  members: async (tripId: string): Promise<TripMembersResponse> =>
    (await api.get(`/trips/${tripId}/members`)).data,
  removeMember: async ({ tripId, userId }: { tripId: string; userId: string }) =>
    (await api.delete(`/trips/${tripId}/members/${userId}`)).data,
  leaveTrip: async (tripId: string) =>
    (await api.delete(`/trips/${tripId}/members/me`)).data,
  /** Turn the invite link on, or replace it (the old link stops working). */
  resetInviteLink: async (tripId: string): Promise<{ url: string }> =>
    (await api.post(`/trips/${tripId}/invite-link`)).data,
  disableInviteLink: async (tripId: string) =>
    (await api.delete(`/trips/${tripId}/invite-link`)).data,
  inviteByEmail: async ({ tripId, email }: { tripId: string; email: string }): Promise<{ message: string }> =>
    (await api.post(`/trips/${tripId}/invites`, { email })).data,
  cancelInvite: async ({ tripId, inviteId }: { tripId: string; inviteId: string }) =>
    (await api.delete(`/trips/${tripId}/invites/${inviteId}`)).data,

  // ─── Joining ───────────────────────────────────────────────────────────────
  myInvites: async (): Promise<{ invites: TripInviteView[] }> =>
    (await api.get('/trips/invites')).data,
  acceptInvite: async ({ inviteId, participantId }: { inviteId: string; participantId?: string }): Promise<{ tripId: string }> =>
    (await api.post(`/trips/invites/${inviteId}/accept`, { participantId })).data,
  declineInvite: async (inviteId: string) =>
    (await api.post(`/trips/invites/${inviteId}/decline`)).data,
  previewJoinLink: async (code: string): Promise<TripJoinPreview> =>
    (await api.get(`/trips/join/${code}`)).data,
  joinByLink: async ({ code, participantId }: { code: string; participantId?: string }): Promise<{ tripId: string }> =>
    (await api.post(`/trips/join/${code}`, { participantId })).data,
};
