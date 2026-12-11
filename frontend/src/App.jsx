import { useEffect, useRef, useState } from "react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents
} from "react-leaflet";

const API_URL = "http://localhost:5000/api/speed-breakers";
const DEFAULT_CENTER = [20, 0];

function distanceBetween(first, second) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const earthRadius = 6371000;
  const latitudeDifference = radians(second[0] - first[0]);
  const longitudeDifference = radians(second[1] - first[1]);
  const a =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(first[0])) *
      Math.cos(radians(second[0])) *
      Math.sin(longitudeDifference / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Find the closest point on one route segment, then measure to that point.
function distanceToSegment(point, start, end) {
  const latitudeScale = 111320;
  const longitudeScale = 111320 * Math.cos((point[0] * Math.PI) / 180);
  const toLocal = ([latitude, longitude]) => [
    (longitude - point[1]) * longitudeScale,
    (latitude - point[0]) * latitudeScale
  ];
  const startLocal = toLocal(start);
  const endLocal = toLocal(end);
  const segmentX = endLocal[0] - startLocal[0];
  const segmentY = endLocal[1] - startLocal[1];
  const segmentLengthSquared = segmentX ** 2 + segmentY ** 2;
  const fraction =
    segmentLengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            -(startLocal[0] * segmentX + startLocal[1] * segmentY) /
              segmentLengthSquared
          )
        );
  return Math.hypot(
    startLocal[0] + fraction * segmentX,
    startLocal[1] + fraction * segmentY
  );
}

function distanceToRoute(point, route) {
  let closest = Infinity;
  for (let index = 0; index < route.length - 1; index += 1) {
    closest = Math.min(closest, distanceToSegment(point, route[index], route[index + 1]));
  }
  return closest;
}

function FitRoute({ route }) {
  const map = useMap();

  useEffect(() => {
    if (route.length) {
      map.fitBounds(route, { padding: [40, 40] });
    }
  }, [map, route]);

  return null;
}

function ClickToReport({ enabled, onReport }) {
  useMapEvents({
    click(event) {
      if (enabled) {
        onReport(event.latlng.lat, event.latlng.lng);
      }
    }
  });
  return null;
}

function AlertMap({ route, breakers, isAddingBreaker, isSavingReport, onReport }) {
  return (
    <MapContainer
      center={DEFAULT_CENTER}
      zoom={2}
      className={`map${isAddingBreaker ? " is-adding-breaker" : ""}`}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitRoute route={route} />
      <ClickToReport
        enabled={isAddingBreaker && !isSavingReport}
        onReport={onReport}
      />
      {route.length > 1 && <Polyline positions={route} pathOptions={{ color: "#177d62", weight: 5 }} />}
      {breakers.map((breaker) => {
        const isUserReport = breaker.source === "user";
        const position = [breaker.latitude, breaker.longitude];
        return (
          <CircleMarker
            key={breaker.id}
            center={position}
            radius={isUserReport ? 8 : 6}
            pathOptions={{
              color: isUserReport ? "#315bd6" : "#e58c28",
              fillColor: isUserReport ? "#315bd6" : "#e58c28",
              fillOpacity: 0.9
            }}
          >
            <Popup>
              {isUserReport ? "Community report" : "OpenStreetMap"} speed breaker ({breaker.type})
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}

async function searchPlace(place) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.search = new URLSearchParams({ q: place, format: "jsonv2", limit: "1" });
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Place search failed. Please try again.");
  }
  const results = await response.json();
  if (!results.length) {
    throw new Error(`Could not find "${place}". Try a nearby town or address.`);
  }
  return [Number(results[0].lat), Number(results[0].lon)];
}

async function findOpenStreetMapBreakers(route) {
  const latitudes = route.map(([latitude]) => latitude);
  const longitudes = route.map(([, longitude]) => longitude);
  const middleLatitude = (Math.min(...latitudes) + Math.max(...latitudes)) / 2;
  const latitudePadding = 30 / 111320;
  const longitudePadding = 30 / (111320 * Math.max(0.01, Math.cos((middleLatitude * Math.PI) / 180)));
  const south = Math.min(...latitudes) - latitudePadding;
  const north = Math.max(...latitudes) + latitudePadding;
  const west = Math.min(...longitudes) - longitudePadding;
  const east = Math.max(...longitudes) + longitudePadding;
  const query = `[out:json][timeout:25];(node["traffic_calming"~"^(bump|hump|table)$"](${south},${west},${north},${east});way["traffic_calming"~"^(bump|hump|table)$"](${south},${west},${north},${east}););out center;`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams({ data: query }),
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error("OpenStreetMap speed breaker search is unavailable. Please try again later.");
    }
    const data = await response.json();
    // The box narrows the Overpass request; this distance check keeps only
    // breakers that are actually within 30 meters of the route line.
    return data.elements
      .map((element) => {
        const latitude = element.lat ?? element.center?.lat;
        const longitude = element.lon ?? element.center?.lon;
        return {
          id: `osm-${element.type}-${element.id}`,
          latitude,
          longitude,
          type: element.tags.traffic_calming,
          source: "openstreetmap"
        };
      })
      .filter(
        (breaker) =>
          Number.isFinite(breaker.latitude) &&
          distanceToRoute([breaker.latitude, breaker.longitude], route) <= 30
      );
  } finally {
    window.clearTimeout(timeout);
  }
}

function App() {
  const [start, setStart] = useState("");
  const [destination, setDestination] = useState("");
  const [route, setRoute] = useState([]);
  const [breakers, setBreakers] = useState([]);
  const [status, setStatus] = useState("Search for a route to get started.");
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [tripMode, setTripMode] = useState("");
  const [isAddingBreaker, setIsAddingBreaker] = useState(false);
  const [isSavingReport, setIsSavingReport] = useState(false);
  const watchedBreakers = useRef(new Set());
  const geolocationWatch = useRef(null);
  const simulationTimer = useRef(null);
  const routeBreakers = breakers.filter(
    (breaker) =>
      route.length > 1 &&
      distanceToRoute([breaker.latitude, breaker.longitude], route) <= 30
  );

  useEffect(() => {
    fetch(API_URL)
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load saved reports.");
        return response.json();
      })
      .then((savedBreakers) => {
        setBreakers(savedBreakers.map((breaker) => ({ ...breaker, id: breaker._id })));
      })
      .catch(() => setStatus("Could not connect to the backend. Start it to load and save reports."));

    return () => {
      if (geolocationWatch.current !== null) {
        navigator.geolocation.clearWatch(geolocationWatch.current);
      }
      window.clearInterval(simulationTimer.current);
      window.speechSynthesis?.cancel();
    };
  }, []);

  async function loadRoute(event) {
    event.preventDefault();
    if (!start.trim() || !destination.trim()) {
      setStatus("Enter both a start and a destination.");
      return;
    }

    setIsLoadingRoute(true);
    setRoute([]);
    setStatus("Finding places and planning your route...");
    try {
      const startPoint = await searchPlace(start.trim());
      // Leave a gap between public Nominatim searches to respect its usage policy.
      await new Promise((resolve) => window.setTimeout(resolve, 1100));
      const destinationPoint = await searchPlace(destination.trim());
      const routeUrl = new URL(
        `https://router.project-osrm.org/route/v1/driving/${startPoint[1]},${startPoint[0]};${destinationPoint[1]},${destinationPoint[0]}`
      );
      routeUrl.search = new URLSearchParams({ overview: "full", geometries: "geojson" });
      const routeResponse = await fetch(routeUrl);
      if (!routeResponse.ok) throw new Error("Route service is unavailable. Please try again.");
      const routeData = await routeResponse.json();
      if (routeData.code !== "Ok" || !routeData.routes.length) {
        throw new Error("No driving route was found between those places.");
      }
      // OSRM returns [longitude, latitude], while Leaflet expects [latitude, longitude].
      const routePoints = routeData.routes[0].geometry.coordinates.map(([longitude, latitude]) => [
        latitude,
        longitude
      ]);
      setRoute(routePoints);
      setStatus("Loading speed breakers within 30 meters of your route...");

      const [osmBreakers, response] = await Promise.all([
        findOpenStreetMapBreakers(routePoints),
        fetch(API_URL)
      ]);
      if (!response.ok) throw new Error("Could not load saved speed breaker reports.");
      const savedBreakers = await response.json();
      setBreakers([
        ...osmBreakers,
        ...savedBreakers.map((breaker) => ({ ...breaker, id: breaker._id }))
      ]);
      setStatus(
        `Route ready. Found ${osmBreakers.length} OpenStreetMap speed breaker(s) within 30 meters. Click the map to report another.`
      );
    } catch (error) {
      setStatus(error.message || "Could not plan this route.");
    } finally {
      setIsLoadingRoute(false);
    }
  }

  async function reportBreaker(latitude, longitude) {
    setIsAddingBreaker(false);
    setIsSavingReport(true);
    setStatus("Saving your speed breaker report...");

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ latitude, longitude, type: "bump" })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not save this report.");
      setBreakers((current) => [...current, { ...data, id: data._id }]);
      setStatus("Speed breaker saved successfully! Thanks for helping other drivers.");
    } catch (error) {
      setStatus(error.message || "Could not save this report. Check that the backend is running.");
    } finally {
      setIsSavingReport(false);
    }
  }

  function speakAlert(breaker, distance) {
    if (!("speechSynthesis" in window)) {
      setStatus("Speech alerts are not supported by this browser.");
      return;
    }
    const speech = new SpeechSynthesisUtterance(
      `Speed breaker ahead in about ${Math.max(10, Math.round(distance / 10) * 10)} meters.`
    );
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(speech);
    setStatus(`Alert: ${breaker.type} ahead.`);
  }

  function stopTrip() {
    if (geolocationWatch.current !== null) {
      navigator.geolocation.clearWatch(geolocationWatch.current);
      geolocationWatch.current = null;
    }
    window.clearInterval(simulationTimer.current);
    simulationTimer.current = null;
    window.speechSynthesis?.cancel();
    setTripMode("");
  }

  function startTrip() {
    if (!route.length || !routeBreakers.length) {
      setStatus("Plan a route with speed breakers before starting your trip.");
      return;
    }
    if (!navigator.geolocation) {
      setStatus("This browser does not support geolocation.");
      return;
    }
    stopTrip();
    watchedBreakers.current = new Set();
    setTripMode("live");
    setStatus("Trip started. Waiting for your location...");
    // Browser location updates let us announce each nearby breaker only once.
    geolocationWatch.current = navigator.geolocation.watchPosition(
      (position) => {
        const currentPosition = [position.coords.latitude, position.coords.longitude];
        routeBreakers.forEach((breaker) => {
          const distance = distanceBetween(currentPosition, [breaker.latitude, breaker.longitude]);
          if (distance <= 150 && !watchedBreakers.current.has(breaker.id)) {
            watchedBreakers.current.add(breaker.id);
            speakAlert(breaker, distance);
          }
        });
      },
      (error) => {
        stopTrip();
        setStatus(`Location error: ${error.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );
  }

  function simulateTrip() {
    if (!routeBreakers.length) {
      setStatus("Plan a route with speed breakers before simulating a trip.");
      return;
    }
    stopTrip();
    setTripMode("simulation");
    setStatus("Simulation started. Listen for the sample alerts.");
    // Use the same voice alert as a real trip, but play one report at a time.
    let index = 0;
    simulationTimer.current = window.setInterval(() => {
      if (index >= routeBreakers.length) {
        stopTrip();
        setStatus("Simulation complete.");
        return;
      }
      speakAlert(routeBreakers[index], 150);
      index += 1;
    }, 2500);
    speakAlert(routeBreakers[index], 150);
    index += 1;
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true">!</div>
        <div>
          <p className="eyebrow">DRIVE A LITTLE SAFER</p>
          <h1>Speed Breaker Alert</h1>
        </div>
      </header>

      <section className="search-panel" aria-label="Plan your trip">
        <form className="route-form" onSubmit={loadRoute}>
          <label>
            <span>Starting point</span>
            <input
              value={start}
              onChange={(event) => setStart(event.target.value)}
              placeholder="e.g. Pune, India"
            />
          </label>
          <label>
            <span>Destination</span>
            <input
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              placeholder="e.g. Mumbai, India"
            />
          </label>
          <button className="primary-button" type="submit" disabled={isLoadingRoute}>
            {isLoadingRoute ? "Finding route..." : "Show route"}
          </button>
        </form>

        <div className="trip-actions">
          <button className="trip-button" type="button" onClick={startTrip} disabled={Boolean(tripMode)}>
            Start trip
          </button>
          <button
            className="simulate-button"
            type="button"
            onClick={simulateTrip}
            disabled={Boolean(tripMode)}
          >
            Simulate trip
          </button>
          {tripMode && (
            <button className="stop-button" type="button" onClick={stopTrip}>
              Stop
            </button>
          )}
        </div>
        <p className="status-message" role="status">{status}</p>
      </section>

      <section className="map-section">
        <div className="map-heading">
          <div>
            <h2>Your route map</h2>
            <p>
              {isAddingBreaker
                ? "Click the map once to place your speed breaker report."
                : "Select Add speed breaker, then click the map to place your report."}
            </p>
          </div>
          <div className="map-controls">
            <button
              className={`add-breaker-button${isAddingBreaker ? " is-active" : ""}`}
              type="button"
              onClick={() => {
                setIsAddingBreaker((active) => !active);
                setStatus(
                  isAddingBreaker
                    ? "Add speed breaker mode cancelled."
                    : "Click the map to save a new speed breaker."
                );
              }}
              disabled={isSavingReport}
            >
              {isSavingReport
                ? "Saving report..."
                : isAddingBreaker
                  ? "Cancel adding"
                  : "+ Add speed breaker"}
            </button>
            <div className="legend">
              <span><i className="legend-dot osm-dot" /> OpenStreetMap</span>
              <span><i className="legend-dot user-dot" /> Community</span>
            </div>
          </div>
        </div>
        <AlertMap
          route={route}
          breakers={breakers}
          isAddingBreaker={isAddingBreaker}
          isSavingReport={isSavingReport}
          onReport={reportBreaker}
        />
      </section>

      <footer>Map data &copy; OpenStreetMap contributors</footer>
    </main>
  );
}

export default App;

