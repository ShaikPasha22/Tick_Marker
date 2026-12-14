import mongoose, { Schema, Document } from 'mongoose';

/** Money someone put into the trip's pool (the budget), on a given date. */
export interface ITripContribution {
  _id: mongoose.Types.ObjectId;
  participantId: mongoose.Types.ObjectId; // the "Paid by" person who gave it
  amount: number;
  date: Date;
  note?: string;
  addedBy: mongoose.Types.ObjectId; // the user who recorded it
  createdAt?: Date;
}

export interface ITrip extends Document {
  userId: mongoose.Types.ObjectId;
  name: string;
  destination?: string;
  description?: string;
  startDate: Date;
  endDate: Date;
  budget: number;
  currency: string;
  status: 'upcoming' | 'active' | 'completed' | 'archived';
  coverImage?: string;
  notes?: string;
  inviteCode?: string; // set while the trip's invite link is on
  contributions: mongoose.Types.DocumentArray<ITripContribution & mongoose.Types.Subdocument>;
  createdAt: Date;
  updatedAt: Date;
}

const contributionSchema = new Schema(
  {
    participantId: { type: Schema.Types.ObjectId, ref: 'TripParticipant', required: true },
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, required: true },
    note: { type: String, trim: true },
    addedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

const tripSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true, immutable: true },
    name: { type: String, required: true, trim: true },
    destination: { type: String, trim: true },
    description: { type: String, trim: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    budget: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    status: {
      type: String,
      enum: ['upcoming', 'active', 'completed', 'archived'],
      default: 'upcoming',
    },
    coverImage: { type: String },
    notes: { type: String },
    // Secret part of the invite link (/join/<code>); absent when the link is off.
    inviteCode: { type: String, index: { unique: true, sparse: true } },
    // When there are contributions, budget is their total (kept in step by the trip service).
    contributions: { type: [contributionSchema], default: [] },
  },
  { timestamps: true }
);

export const Trip = mongoose.model<ITrip>('Trip', tripSchema);
