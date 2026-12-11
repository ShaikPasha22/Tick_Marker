import { Types } from 'mongoose';
import { Trip, ITrip } from '../models/Trip';
import { TripParticipant } from '../models/TripParticipant';
import { TripCategory } from '../models/TripCategory';
import { TripExpense } from '../models/TripExpense';
import { TripMember } from '../models/TripMember';
import { TripInvite } from '../models/TripInvite';
import { User } from '../models/User';
import { createError } from '../middleware/errorHandler';
import type { CreateTripInput, UpdateTripInput, TripCategoryInput } from '../validators/trip.validators';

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

    const trip = await Trip.create({ ...data, userId, status: data.status || 'upcoming' });
    await TripParticipant.create({ tripId: trip._id, userId: user._id, name: user.name, isMe: true });
    await TripCategory.insertMany(
      DEFAULT_TRIP_CATEGORIES.map((cat) => ({ ...cat, tripId: trip._id, userId, isDefault: true }))
    );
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
    return this.present(trip, role, { memberCount });
  }

  static async updateTrip(userId: Id, tripId: Id, data: UpdateTripInput) {
    const trip = await this.ownerTrip(userId, tripId);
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
