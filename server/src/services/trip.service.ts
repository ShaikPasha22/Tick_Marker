import { Types } from 'mongoose';
import { Trip, ITrip } from '../models/Trip';
import { TripParticipant } from '../models/TripParticipant';
import { TripCategory } from '../models/TripCategory';
import { TripExpense } from '../models/TripExpense';
import { TripMember } from '../models/TripMember';
import { TripInvite } from '../models/TripInvite';
import { User } from '../models/User';
import { createError } from '../middleware/errorHandler';
import type { CreateTripInput, UpdateTripInput, TripCategoryInput, ContributionInput, UpdateContributionInput } from '../validators/trip.validators';

type Id = string | Types.ObjectId;
export type TripRole = 'owner' | 'member';

export const DEFAULT_TRIP_CATEGORIES = [
  { name: 'Transportation', icon: '🚗', color: '#3b82f6' },
  { name: 'Fuel/Petrol', icon: '⛽', color: '#ef4444' },
  { name: 'Flights', icon: '✈️', color: '#0ea5e9' },
  { name: 'Train', icon: '🚆', color: '#8b5cf6' },
  { name: 'Bus', icon: '🚌', color: '#f59e0b' },
  { name: 'Hotel', icon: '🏨', color: '#6366f1' },
  { name: 'Food', icon: '🍔', color: '#f97316' },
  { name: 'Activities', icon: '🏄‍♂️', color: '#10b981' },
  { name: 'Shopping', icon: '🛍️', color: '#ec4899' },
  { name: 'Tickets', icon: '🎫', color: '#14b8a6' },
  { name: 'Sightseeing', icon: '📸', color: '#84cc16' },
  { name: 'Parking', icon: '🅿️', color: '#64748b' },
  { name: 'Tolls', icon: '🛣️', color: '#71717a' },
  { name: 'Medical', icon: '🏥', color: '#f43f5e' },
  { name: 'Emergency', icon: '🚨', color: '#dc2626' },
  { name: 'Other', icon: '📦', color: '#52525b' },
];

/**
 * A participant ("Paid by …" person) as one viewer sees it. People linked to an
 * account show their account name, and isMe is worked out for the viewer — so
 * the owner's "Me" from before sharing reads as the owner's name to everyone else.
 */
export function presentParticipant(p: any, viewerId: Id) {
  if (!p || typeof p !== 'object') return p;
  const linkedUser = p.userId && typeof p.userId === 'object' && 'name' in p.userId ? p.userId : null;
  const linkedId = linkedUser ? linkedUser._id : p.userId;
  return {
    _id: p._id,
    tripId: p.tripId,
    name: linkedUser?.name ?? p.name,
    avatar: p.avatar,
    linked: Boolean(linkedId),
    isMe: Boolean(linkedId && String(linkedId) === String(viewerId)),
  };
}

export class TripService {
  // ─── Access ────────────────────────────────────────────────────────────────

  /**
   * The trip and the viewer's role, or 404 for anyone who isn't the owner or a
   * member (404 rather than 403, so trip ids can't be probed).
   */
  static async access(userId: Id, tripId: Id): Promise<{ trip: ITrip; role: TripRole }> {
    if (!Types.ObjectId.isValid(String(tripId))) throw createError('Trip not found', 404);
    const trip = await Trip.findById(tripId);
    if (!trip) throw createError('Trip not found', 404);
    if (String(trip.userId) === String(userId)) return { trip, role: 'owner' };
    if (await TripMember.exists({ tripId: trip._id, userId })) return { trip, role: 'member' };
    throw createError('Trip not found', 404);
  }

  static async ownerTrip(userId: Id, tripId: Id): Promise<ITrip> {
    const { trip, role } = await this.access(userId, tripId);
    if (role !== 'owner') throw createError('Only the trip owner can do that', 403);
    return trip;
  }

  /** A trip as the client gets it: the invite code is for the owner's eyes only. */
  static present(trip: ITrip | any, role: TripRole, extras: Record<string, unknown> = {}) {
    const plain = typeof trip.toObject === 'function' ? trip.toObject() : { ...trip };
    if (role !== 'owner') delete plain.inviteCode;
    if (plain.userId && typeof plain.userId === 'object' && 'name' in plain.userId) {
      extras = { ownerName: plain.userId.name, ...extras };
      plain.userId = plain.userId._id;
    }
    return { ...plain, role, ...extras };
  }

  // ─── Trips ─────────────────────────────────────────────────────────────────

  /** Create a trip with its default categories and the owner as a participant. */
  static async createTrip(userId: Id, data: CreateTripInput) {
    const user = await User.findById(userId).select('name');
    if (!user) throw createError('User not found', 404);

    const { contributions = [], ...tripData } = data;
    const trip = await Trip.create({ ...tripData, userId, status: data.status || 'upcoming' });
    await TripParticipant.create({ tripId: trip._id, userId: user._id, name: user.name, isMe: true });
    await TripCategory.insertMany(
      DEFAULT_TRIP_CATEGORIES.map((cat) => ({ ...cat, tripId: trip._id, userId, isDefault: true }))
    );
    // Optional starting contributions ("A gives ₹20,000, B gives ₹13,000").
    for (const c of contributions) {
      const participantId = await this.resolveContributor(trip, userId, c);
      trip.contributions.push({ participantId, amount: c.amount, date: c.date ?? new Date(), note: c.note, addedBy: userId } as any);
    }
    if (contributions.length) {
      this.syncBudget(trip);
      await trip.save();
    }
    return this.present(trip, 'owner', { memberCount: 1 });
  }

  /** "mine" = trips I own; "shared" = trips others shared with me (the Collab page). */
  static async listTrips(userId: Id, scope: 'mine' | 'shared', status?: string) {
    const filter: Record<string, unknown> = status ? { status } : {};
    const trips =
      scope === 'mine'
        ? await Trip.find({ ...filter, userId }).sort({ startDate: 1 })
        : await Trip.find({ ...filter, _id: { $in: await TripMember.find({ userId }).distinct('tripId') } })
            .populate('userId', 'name')
            .sort({ startDate: 1 });

    const counts = await TripMember.aggregate([
      { $match: { tripId: { $in: trips.map((t) => t._id) } } },
      { $group: { _id: '$tripId', n: { $sum: 1 } } },
    ]);
    const members = new Map(counts.map((c) => [String(c._id), c.n as number]));
    const role: TripRole = scope === 'mine' ? 'owner' : 'member';
    return trips.map((t) => this.present(t, role, { memberCount: 1 + (members.get(String(t._id)) ?? 0) }));
  }

  static async getTrip(userId: Id, tripId: Id) {
    const { trip, role } = await this.access(userId, tripId);
    await trip.populate('userId', 'name');
    const memberCount = 1 + (await TripMember.countDocuments({ tripId: trip._id }));
    return this.present(trip, role, { memberCount, contributions: await this.presentContributions(trip, userId, role) });
  }

  static async updateTrip(userId: Id, tripId: Id, data: UpdateTripInput) {
    const trip = await this.ownerTrip(userId, tripId);
    // With contributions, the budget is their total — change it by adding contributions.
    if (trip.contributions.length) delete data.budget;
    Object.assign(trip, data);
    await trip.save();
    return this.present(trip, 'owner');
  }

  /** Delete a trip and everything in it, including members' entries and invites. */
  static async deleteTrip(userId: Id, tripId: Id) {
    const trip = await this.ownerTrip(userId, tripId);
    await Promise.all([
      TripParticipant.deleteMany({ tripId: trip._id }),
      TripCategory.deleteMany({ tripId: trip._id }),
      TripExpense.deleteMany({ tripId: trip._id }), // mirrored personal-finance copies stay
      TripMember.deleteMany({ tripId: trip._id }),
      TripInvite.deleteMany({ tripId: trip._id }),
    ]);
    await trip.deleteOne();
  }

  // ─── Contributions: the trip's pooled budget ───────────────────────────────

  /** Anyone on the trip may record money someone put into the pool. */
  static async addContribution(userId: Id, tripId: Id, data: ContributionInput) {
    const { trip } = await this.access(userId, tripId);
    const participantId = await this.resolveContributor(trip, userId, data);
    trip.contributions.push({ participantId, amount: data.amount, date: data.date ?? new Date(), note: data.note, addedBy: userId } as any);
    this.syncBudget(trip);
    await trip.save();
    return this.getTrip(userId, trip._id);
  }

  /** People change contributions they recorded; the owner can change any. */
  static async updateContribution(userId: Id, tripId: Id, contributionId: Id, data: UpdateContributionInput) {
    const { trip, role } = await this.access(userId, tripId);
    const c = this.editableContribution(trip, role, userId, contributionId);
    if (data.participantId) {
      if (!(await TripParticipant.exists({ _id: data.participantId, tripId: trip._id }))) throw createError('That person is not on this trip', 400);
      c.participantId = new Types.ObjectId(data.participantId);
    }
    if (data.amount !== undefined) c.amount = data.amount;
    if (data.date) c.date = data.date;
    if (data.note !== undefined) c.note = data.note;
    this.syncBudget(trip);
    await trip.save();
    return this.getTrip(userId, trip._id);
  }

  static async deleteContribution(userId: Id, tripId: Id, contributionId: Id) {
    const { trip, role } = await this.access(userId, tripId);
    this.editableContribution(trip, role, userId, contributionId).deleteOne();
    this.syncBudget(trip);
    await trip.save();
    return this.getTrip(userId, trip._id);
  }

  /** While there are contributions, the budget is their total. */
  private static syncBudget(trip: ITrip) {
    if (!trip.contributions.length) return; // none left: keep the last budget as a plain number
    trip.budget = Math.round(trip.contributions.reduce((sum, c) => sum + c.amount, 0) * 100) / 100;
  }

  private static editableContribution(trip: ITrip, role: TripRole, userId: Id, contributionId: Id) {
    const c = Types.ObjectId.isValid(String(contributionId)) ? trip.contributions.id(contributionId) : null;
    if (!c) throw createError('Contribution not found', 404);
    if (role !== 'owner' && String(c.addedBy) !== String(userId)) throw createError('You can only change contributions you recorded', 403);
    return c;
  }

  /**
   * The "Paid by" person a contribution belongs to: an existing one on this trip,
   * the viewer themself ("me"), or a person by name — reused if the trip already
   * has someone with that name, otherwise added.
   */
  private static async resolveContributor(trip: ITrip, userId: Id, who: { participantId?: string; self?: boolean; name?: string }) {
    if (who.participantId) {
      const p = await TripParticipant.findOne({ _id: who.participantId, tripId: trip._id }).select('_id');
      if (!p) throw createError('That person is not on this trip', 400);
      return p._id as Types.ObjectId;
    }
    if (who.self) {
      const me = await TripParticipant.findOne({ tripId: trip._id, userId }).select('_id');
      if (me) return me._id as Types.ObjectId;
      const user = await User.findById(userId).select('name');
      return (await TripParticipant.create({ tripId: trip._id, userId, name: user?.name ?? 'Me' }))._id as Types.ObjectId;
    }
    const name = who.name!.trim();
    const people = await TripParticipant.find({ tripId: trip._id }).populate('userId', 'name').lean();
    const match = people.find((p) => presentParticipant(p, userId).name.toLowerCase() === name.toLowerCase());
    if (match) return match._id as Types.ObjectId;
    return (await TripParticipant.create({ tripId: trip._id, name }))._id as Types.ObjectId;
  }

  /** Contributions newest first, with names, who recorded each, and whether the viewer may change it. */
  static async presentContributions(trip: ITrip, viewerId: Id, role: TripRole) {
    if (!trip.contributions.length) return [];
    const [people, authors] = await Promise.all([
      TripParticipant.find({ tripId: trip._id }).populate('userId', 'name').lean(),
      User.find({ _id: { $in: trip.contributions.map((c) => c.addedBy) } }).select('name').lean(),
    ]);
    const person = new Map(people.map((p) => [String(p._id), presentParticipant(p, viewerId)]));
    const author = new Map(authors.map((a) => [String(a._id), a.name]));
    return trip.contributions
      .map((c) => {
        const mine = String(c.addedBy) === String(viewerId);
        return {
          _id: c._id,
          amount: c.amount,
          date: c.date,
          note: c.note,
          participant: person.get(String(c.participantId)) ?? { _id: c.participantId, name: 'Someone', isMe: false },
          addedBy: { _id: c.addedBy, name: author.get(String(c.addedBy)) ?? 'Someone', isMe: mine },
          canEdit: mine || role === 'owner',
        };
      })
      .sort((a, b) => +new Date(b.date) - +new Date(a.date));
  }

  // ─── People and categories (any member may add) ────────────────────────────

  static async addParticipant(userId: Id, tripId: Id, name: string, avatar?: string) {
    const { trip } = await this.access(userId, tripId);
    const participant = await TripParticipant.create({ tripId: trip._id, name, avatar, isMe: false });
    return presentParticipant(participant.toObject(), userId);
  }

  static async listParticipants(userId: Id, tripId: Id) {
    const { trip } = await this.access(userId, tripId);
    const participants = await TripParticipant.find({ tripId: trip._id }).populate('userId', 'name').lean();
    return participants
      .map((p) => presentParticipant(p, userId))
      .sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name));
  }

  static async addCategory(userId: Id, tripId: Id, data: TripCategoryInput) {
    const { trip } = await this.access(userId, tripId);
    return TripCategory.create({ ...data, tripId: trip._id, userId, isDefault: false });
  }

  static async listCategories(userId: Id, tripId: Id) {
    const { trip } = await this.access(userId, tripId);
    return TripCategory.find({ tripId: trip._id }).sort({ name: 1 });
  }
}
