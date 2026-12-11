import { Router } from "express";
import SpeedBreaker from "../models/SpeedBreaker.js";

const router = Router();

// Return the reports saved by people using this app.
router.get("/", async (req, res, next) => {
  try {
    const speedBreakers = await SpeedBreaker.find().sort({ createdAt: -1 });
    res.json(speedBreakers);
  } catch (error) {
    next(error);
  }
});

// Save a map report after checking that its coordinates are valid.
router.post("/", async (req, res, next) => {
  try {
    const { latitude, longitude, type } = req.body;
    const validCoordinates =
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude >= -90 &&
      latitude <= 90 &&
      longitude >= -180 &&
      longitude <= 180;

    if (!validCoordinates) {
      return res.status(400).json({ message: "Valid latitude and longitude are required." });
    }

    const speedBreaker = await SpeedBreaker.create({
      latitude,
      longitude,
      type: ["bump", "hump", "table"].includes(type) ? type : "bump",
      source: "user"
    });

    res.status(201).json(speedBreaker);
  } catch (error) {
    next(error);
  }
});

export default router;

