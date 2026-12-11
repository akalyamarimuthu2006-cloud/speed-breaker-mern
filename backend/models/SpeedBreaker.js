import mongoose from "mongoose";

const speedBreakerSchema = new mongoose.Schema(
  {
    latitude: {
      type: Number,
      required: true,
      min: -90,
      max: 90
    },
    longitude: {
      type: Number,
      required: true,
      min: -180,
      max: 180
    },
    type: {
      type: String,
      enum: ["bump", "hump", "table"],
      default: "bump"
    },
    source: {
      type: String,
      default: "user"
    }
  },
  { timestamps: true }
);

export default mongoose.model("SpeedBreaker", speedBreakerSchema);

