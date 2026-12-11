import mongoose, { Schema, Document } from 'mongoose';

/**
 * Someone other than the owner who has joined a trip. The owner is Trip.userId
 * and has no row here. Members can see the trip and add entries; only the
 * owner manages the trip and its members.
 */
export interface ITripMember extends Document {
  tripId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  joinedVia: 'link' | 'email';
  createdAt: Date;
  updatedAt: Date;
}

const tripMemberSchema = new Schema(
  {
    tripId: { type: Schema.Types.ObjectId, ref: 'Trip', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true, immutable: true },
    joinedVia: { type: String, enum: ['link', 'email'], required: true },
  },
  { timestamps: true }
);

tripMemberSchema.index({ tripId: 1, userId: 1 }, { unique: true });

export const TripMember = mongoose.model<ITripMember>('TripMember', tripMemberSchema);
