import mongoose, { Schema, Document } from 'mongoose';

/**
 * A pending invite by email. It is matched to an account by email address, so
 * it works for people who sign up later too. Accepting it creates a TripMember.
 */
export interface ITripInvite extends Document {
  tripId: mongoose.Types.ObjectId;
  email: string;
  invitedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const tripInviteSchema = new Schema(
  {
    tripId: { type: Schema.Types.ObjectId, ref: 'Trip', required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

tripInviteSchema.index({ tripId: 1, email: 1 }, { unique: true });

export const TripInvite = mongoose.model<ITripInvite>('TripInvite', tripInviteSchema);
