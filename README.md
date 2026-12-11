# Speed Breaker Alert

A beginner-friendly MERN app that maps a driving route, finds nearby OpenStreetMap speed breakers, and lets people report more.

## What it does

- Search for a start and destination using Nominatim, then draw the driving route from OSRM.
- Find OpenStreetMap bumps, humps, and tables within 30 meters of the route using Overpass.
- Click the map to save a speed breaker in MongoDB.
- Start a location-tracked trip for spoken alerts, or simulate a trip to try the alerts on a laptop.

## Requirements

- Node.js 20.19 or newer (or Node.js 22.12 or newer) and npm.
- MongoDB running locally, or a MongoDB Atlas connection string.

The public Nominatim, OSRM, and Overpass services are rate-limited community services. Use them considerately; they are suitable for this demo, not a high-traffic production service.

## Install and run

Open two PowerShell terminals in the project folder.

### 1. Configure and run the backend

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Edit `backend\.env` and set `MONGO_URI` to your MongoDB connection string. For a local MongoDB server, the default example URI is usually suitable.

```powershell
npm run dev
```

The API runs at `http://localhost:5000`.

### 2. Install and run the frontend

In the second terminal, from the project folder:

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

## Using the app

1. Enter a start and destination, then select **Show route**.
2. Allow the map and route to load. OpenStreetMap speed breakers on the route are shown in orange; saved reports are shown in blue.
3. Click the map to report a speed breaker. The report is saved to MongoDB.
4. Select **Simulate trip** to hear sample alerts, or **Start trip** to use your device's location.

Browser geolocation requires permission and a secure context (localhost is allowed). Speech depends on the voices installed in your browser. A real trip alerts once when you come within approximately 150 meters of each mapped speed breaker.

## Project structure

```text
backend/
  models/SpeedBreaker.js
  routes/speedBreakers.js
  .env.example
  package.json
  server.js
frontend/
  src/App.jsx
  src/main.jsx
  src/styles.css
  index.html
  package.json
  vite.config.js
.gitignore
README.md
```

