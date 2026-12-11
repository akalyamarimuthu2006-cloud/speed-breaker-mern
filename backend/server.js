import "dotenv/config";
import cors from "cors";
import express from "express";
import mongoose from "mongoose";
import speedBreakerRoutes from "./routes/speedBreakers.js";

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/speed-breakers", speedBreakerRoutes);

// Report unexpected request or database errors instead of hiding them.
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ message: "Something went wrong on the server." });
});

async function startServer() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing. Add it to backend/.env.");
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log("Connected to MongoDB.");
  app.listen(port, () => {
    console.log(`Speed Breaker Alert API listening on http://localhost:${port}`);
  });
}

startServer().catch((error) => {
  console.error("Could not start the API:", error.message);
  process.exitCode = 1;
});

