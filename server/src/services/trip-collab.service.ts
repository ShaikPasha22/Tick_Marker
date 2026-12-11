import crypto from 'crypto';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { Trip, ITrip } from '../models/Trip';
import { TripMember } from '../models/TripMember';
import { TripInvite } from '../models/TripInvite';
import { TripParticipant } from '../models/TripParticipant';
import { User } from '../models/User';
import { createError } from '../middleware/errorHandler';
import { TripService } from './trip.service';
import { sendMail, escapeHtml } from './mail.service';

type Id = string | Types.ObjectId;

const joinUrl = (code: string) => `${env.CLIENT_URL}/join/${code}`;

/**
 * Sharing a trip. People join through the owner's invite link or an email
 * invite, and always confirm (Join / Decline) themselves. Nothing here reveals
 * whether an email address has an account, and nobody can list other users.
 */
export class TripCollabService {
  // ─── Invite link (owner) ───────────────────────────────────────────────────

  /** Turn the link on, or replace it (the old link stops working). */
  static async resetLink(ownerId: Id, tripId: Id) {
    const trip = await TripService.ownerTrip(ownerId, tripId);
    trip.inviteCode = crypto.randomBytes(9).toString('base64url');
    await trip.save();
    return { url: joinUrl(trip.inviteCode) };
  }

  static async disableLink(ownerId: Id, tripId: Id) {
    const trip = await TripService.ownerTrip(ownerId, tripId);
    trip.inviteCode = undefined;
    await trip.save();
  }

  // ─── Joining by link ───────────────────────────────────────────────────────

  /** What the invite screen shows: the trip basics and names to claim — no expenses. */
  static async previewLink(userId: Id, code: string) {
    const trip = await this.tripByCode(code);
    return this.preview(trip, userId);
  }

  static async joinByLink(userId: Id, code: string, participantId?: string) {
    const trip = await this.tripByCode(code);
    await this.addMember(trip, userId, 'link', participantId);
    return { tripId: trip._id };
  }

  // ─── Email invites ─────────────────────────────────────────────────────────

  /**
   * Invite by exact email. The response never says whether the address has an
   * account; the invite waits until someone with that email signs in.
   */
  static async inviteByEmail(ownerId: Id, tripId: Id, email: string) {
    const trip = await TripService.ownerTrip(ownerId, tripId);
    const owner = await User.findById(ownerId).select('name email');
    if (owner?.email === email) throw createError("That's your own email address", 400);

    const existing = await TripInvite.findOne({ tripId: trip._id, email });
    if (!existing) {
      await TripInvite.create({ tripId: trip._id, email, invitedBy: ownerId });
      const who = escapeHtml(owner?.name ?? 'Someone');
      const tripName = escapeHtml(trip.name);
      await sendMail(
        email,
        `${owner?.name ?? 'Someone'} invited you to "${trip.name}" on TickMark`,
        `<h2>${who} invited you to ${tripName}</h2>
         <p>Join the trip on TickMark to see its expenses and add your own.</p>
         <p><a href="${env.CLIENT_URL}/finance/trips/collab">Open TickMark</a> — sign in or sign up with this email address (${escapeHtml(email)}) to see the invite.</p>`
      );
    }
    return { message: 'Invite sent' };
  }

  /** Invites waiting for me (matched by my account's email), with what's needed to accept. */
  static async myInvites(userId: Id) {
    const user = await User.findById(userId).select('email');
    if (!user) return [];
    const invites = await TripInvite.find({ email: user.email }).sort({ createdAt: -1 }).lean();
    const result = [];
    for (const invite of invites) {
      const trip = await Trip.findById(invite.tripId);
      if (!trip) continue;
      const preview = await this.preview(trip, userId);
      if (preview.alreadyMember) {
        await TripInvite.deleteOne({ _id: invite._id }); // already in: the invite is spent
        continue;
      }
      result.push({ _id: invite._id, createdAt: invite.createdAt, ...preview });
    }
    return result;
  }

  static async acceptInvite(userId: Id, inviteId: Id, participantId?: string) {
    const invite = await this.myInvite(userId, inviteId);
    const trip = await Trip.findById(invite.tripId);
    if (!trip) throw createError('This trip no longer exists', 404);
    await this.addMember(trip, userId, 'email', participantId);
    await invite.deleteOne();
    return { tripId: trip._id };
  }

  static async declineInvite(userId: Id, inviteId: Id) {
    const invite = await this.myInvite(userId, inviteId);
    await invite.deleteOne();
  }

  static async cancelInvite(ownerId: Id, tripId: Id, inviteId: Id) {
    const trip = await TripService.ownerTrip(ownerId, tripId);
    await TripInvite.deleteOne({ _id: inviteId, tripId: trip._id });
  }

  // ─── Members ───────────────────────────────────────────────────────────────

  /** Everyone on the trip. The owner also sees pending email invites and the link. */
  static async listMembers(userId: Id, tripId: Id) {
    const { trip, role } = await TripService.access(userId, tripId);
    const [owner, rows] = await Promise.all([
      User.findById(trip.userId).select('name'),
      TripMember.find({ tripId: trip._id }).populate('userId', 'name').sort({ createdAt: 1 }).lean(),
    ]);

    const members = [
      { userId: trip.userId, name: owner?.name ?? 'Owner', role: 'owner', joinedAt: trip.createdAt },
      ...rows
        .filter((m: any) => m.userId)
        .map((m: any) => ({ userId: m.userId._id, name: m.userId.name, role: 'member', joinedAt: m.createdAt })),
    ].map((m) => ({ ...m, isMe: String(m.userId) === String(userId) }));

    if (role !== 'owner') return { members, role };
    const pendingInvites = await TripInvite.find({ tripId: trip._id }).select('email createdAt').sort({ createdAt: -1 }).lean();
    return { members, role, pendingInvites, inviteLink: trip.inviteCode ? joinUrl(trip.inviteCode) : null };
  }

  /** The owner removes someone. Their past entries stay on the trip. */
  static async removeMember(ownerId: Id, tripId: Id, memberUserId: Id) {
    const trip = await TripService.ownerTrip(ownerId, tripId);
    if (String(memberUserId) === String(trip.userId)) throw createError("The owner can't be removed", 400);
    await TripMember.deleteOne({ tripId: trip._id, userId: memberUserId });
  }

  /** A member leaves. The owner can't leave — they delete the trip instead. */
  static async leave(userId: Id, tripId: Id) {
    const { trip, role } = await TripService.access(userId, tripId);
    if (role === 'owner') throw createError('You own this trip — delete it instead of leaving', 400);
    await TripMember.deleteOne({ tripId: trip._id, userId });
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  private static async tripByCode(code: string): Promise<ITrip> {
    const trip = code ? await Trip.findOne({ inviteCode: code }) : null;
    if (!trip) throw createError('This invite link is invalid or has been turned off', 404);
    return trip;
  }

  private static async myInvite(userId: Id, inviteId: Id) {
    const user = await User.findById(userId).select('email');
    const invite = Types.ObjectId.isValid(String(inviteId)) ? await TripInvite.findById(inviteId) : null;
    // Someone else's invite looks the same as a missing one.
    if (!invite || !user || invite.email !== user.email) throw createError('Invite not found', 404);
    return invite;
  }

  private static async preview(trip: ITrip, userId: Id) {
    const [owner, memberRows, unclaimed] = await Promise.all([
      User.findById(trip.userId).select('name'),
      TripMember.find({ tripId: trip._id }).populate('userId', 'name').lean(),
      TripParticipant.find({ tripId: trip._id, userId: null }).select('name').sort({ name: 1 }).lean(),
    ]);
    const isOwner = String(trip.userId) === String(userId);
    const alreadyMember = isOwner || memberRows.some((m: any) => String(m.userId?._id) === String(userId));
    return {
      trip: {
        _id: trip._id,
        name: trip.name,
        destination: trip.destination,
        startDate: trip.startDate,
        endDate: trip.endDate,
        budget: trip.budget,
        currency: trip.currency,
      },
      ownerName: owner?.name ?? 'Someone',
      memberNames: [owner?.name ?? 'Owner', ...memberRows.map((m: any) => m.userId?.name).filter(Boolean)],
      // Names the owner added before inviting anyone; the newcomer may say "that's me".
      claimable: unclaimed.map((p) => ({ _id: p._id, name: p.name })),
      alreadyMember,
    };
  }

  /**
   * Make someone a member and give them a "Paid by" identity: the name they
   * claimed (if it was unclaimed), their earlier one if they're rejoining, or a
   * new one with their account name.
   */
  private static async addMember(trip: ITrip, userId: Id, via: 'link' | 'email', participantId?: string) {
    if (String(trip.userId) === String(userId)) return; // the owner is already in
    await TripMember.updateOne(
      { tripId: trip._id, userId },
      { $setOnInsert: { tripId: trip._id, userId, joinedVia: via } },
      { upsert: true }
    );

    if (await TripParticipant.exists({ tripId: trip._id, userId })) return;
    if (participantId) {
      const claimed = await TripParticipant.findOneAndUpdate(
        { _id: participantId, tripId: trip._id, userId: null },
        { $set: { userId } }
      );
      if (claimed) return;
    }
    const user = await User.findById(userId).select('name');
    await TripParticipant.create({ tripId: trip._id, userId, name: user?.name ?? 'Member', isMe: false });
  }
}
