import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Star,
} from 'lucide-react';
import type { MapsGroundingResult } from '../domain/types';
import { apiFetch } from '../lib/supabaseApi';
import { loadGoogleMapsScript } from '../lib/googleMapsLoader';

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

interface CityPreset {
  city: string;
  lat: number;
  lng: number;
  note: string;
}

const CITY_PRESETS: CityPreset[] = [
  { city: 'Jaipur', lat: 26.9124, lng: 75.7873, note: 'Silk ribbons, block-print paper & brass ateliers' },
  { city: 'Bengaluru', lat: 12.9716, lng: 77.5946, note: 'Ceramic kilns, soy candles & air-express hubs' },
  { city: 'Mumbai', lat: 19.076, lng: 72.8777, note: 'Gifting boutiques & fast courier pickup points' },
  { city: 'New Delhi', lat: 28.6139, lng: 77.209, note: 'Dilli Haat craft clusters & packaging markets' },
  { city: 'Kochi', lat: 9.9312, lng: 76.2673, note: 'Cotton crochet guilds & coastal craft studios' },
];

const QUICK_QUERIES = [
  'Handicraft & handmade gift shops',
  'Pottery, ceramic & craft studios',
  'Blue Dart & Delhivery courier centers',
  'Handmade paper & gift wrapping shops',
];

interface LiveMapPlace {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  ratingCount?: number;
  googleMapsURI?: string;
}

interface InteractiveMapContentProps {
  center: { lat: number; lng: number };
  mapId: string;
  selectedCity: string;
  searchQuery: string;
  searchTrigger: number;
  places: LiveMapPlace[];
  selectedPlaceId: string | null;
  onPlacesLoaded: (places: LiveMapPlace[]) => void;
  onSelectPlace: (placeId: string | null) => void;
  onStatusChange: (loading: boolean, error: string | null) => void;
}

interface FallbackMapMarkerProps {
  position: { lat: number; lng: number };
  title: string;
  onClick?: () => void;
}

interface LegacyMapMarker {
  addListener(eventName: string, handler: () => void): { remove: () => void };
  setMap(map: null): void;
}

interface LegacyMapsApi {
  Marker?: new (options: {
    position: { lat: number; lng: number };
    map: unknown;
    draggable: boolean;
    title: string;
  }) => LegacyMapMarker;
}

function FallbackMapMarker({ position, title, onClick }: FallbackMapMarkerProps) {
  const map = useMap();
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  useEffect(() => {
    const maps = (window as Window & { google?: { maps?: LegacyMapsApi } }).google?.maps;
    if (!map || !maps?.Marker) return;
    const marker = new maps.Marker({
      position,
      map,
      draggable: true,
      title,
    });
    const clickListener = onClick
      ? marker.addListener('click', () => onClickRef.current?.())
      : null;
    return () => {
      clickListener?.remove();
      marker.setMap(null);
    };
  }, [map, position.lat, position.lng, title]);

  return null;
}

function InteractiveMapContent({
  center,
  mapId,
  selectedCity,
  searchQuery,
  searchTrigger,
  places,
  selectedPlaceId,
  onPlacesLoaded,
  onSelectPlace,
  onStatusChange,
}: InteractiveMapContentProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const markerLib = useMapsLibrary('marker');
  const useAdvancedMarkers = Boolean(
    mapId && markerLib && 'AdvancedMarkerElement' in markerLib,
  );

  // Pan map smoothly when center changes
  useEffect(() => {
    if (!map) return;
    map.panTo(center);
  }, [map, center]);

  // Run modern Places API (New) Place.searchByText whenever city/query/library is ready
  useEffect(() => {
    if (!placesLib || !searchQuery.trim()) return;
    let cancelled = false;

    const runPlaceSearch = async () => {
      onStatusChange(true, null);
      try {
        const PlaceCtor = placesLib.Place as unknown as {
          searchByText: (req: {
            textQuery: string;
            fields: string[];
            locationBias?: { center: { lat: number; lng: number }; radius: number };
            maxResultCount?: number;
          }) => Promise<{ places?: Array<Record<string, unknown>> }>;
        };

        const fullQuery =
          selectedCity && selectedCity !== 'My Current Location'
            ? `${searchQuery} in ${selectedCity}, India`
            : searchQuery;

        const { places: rawPlaces } = await PlaceCtor.searchByText({
          textQuery: fullQuery,
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'rating',
            'userRatingCount',
            'googleMapsURI',
          ],
          locationBias: {
            center,
            radius: 18000,
          },
          maxResultCount: 10,
        });

        if (cancelled) return;

        const mapped: LiveMapPlace[] = (rawPlaces ?? [])
          .map((p): LiveMapPlace | null => {
            const loc = p.location as { lat: () => number; lng: () => number } | undefined;
            if (!loc || typeof loc.lat !== 'function' || typeof loc.lng !== 'function') {
              return null;
            }
            return {
              id: String(p.id || `${loc.lat()},${loc.lng()}`),
              name: String(p.displayName || 'Craft Location'),
              address: String(p.formattedAddress || selectedCity),
              lat: loc.lat(),
              lng: loc.lng(),
              rating: typeof p.rating === 'number' ? p.rating : undefined,
              ratingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
              googleMapsURI: p.googleMapsURI ? String(p.googleMapsURI) : undefined,
            };
          })
          .filter((x): x is LiveMapPlace => x !== null);

        onPlacesLoaded(mapped);
        if (mapped.length > 0 && map) {
          map.panTo({ lat: mapped[0].lat, lng: mapped[0].lng });
        }
        onStatusChange(false, null);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        const status = String((err as { status?: unknown } | null)?.status ?? '');
        if (
          status === 'OVER_QUERY_LIMIT' ||
          status === 'REQUEST_DENIED' ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('REQUEST_DENIED')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onStatusChange(false, 'Unable to load live places right now. You can still use the Local Craft Guide below.');
      }
    };

    void runPlaceSearch();
    return () => {
      cancelled = true;
    };
  }, [placesLib, center, selectedCity, searchQuery, searchTrigger, map, onPlacesLoaded, onStatusChange]);

  const activePlace = places.find((p) => p.id === selectedPlaceId) ?? null;

  return (
    <GoogleMap
      mapId={mapId || undefined}
      defaultCenter={center}
      defaultZoom={12}
      gestureHandling="greedy"
      streetViewControl={false}
      mapTypeControl={false}
      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      className="w-full h-[460px]"
    >
      {/* Active City Hub Pin */}
      {useAdvancedMarkers ? (
        <AdvancedMarker position={center} title={`${selectedCity} Hub`}>
          <Pin background="#211B2E" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={0.9} />
        </AdvancedMarker>
      ) : (
        <FallbackMapMarker position={center} title={`${selectedCity} Hub`} />
      )}

      {/* Live Google Places (New) Markers */}
      {places.map((place) => {
        const isSelected = place.id === selectedPlaceId;
        const position = { lat: place.lat, lng: place.lng };
        return useAdvancedMarkers ? (
          <AdvancedMarker
            key={place.id}
            position={position}
            title={place.name}
            onClick={() => onSelectPlace(place.id)}
          >
            <Pin
              background={isSelected ? '#211B2E' : '#5E43A6'}
              borderColor="#FFFFFF"
              glyphColor="#FFFFFF"
              scale={isSelected ? 1.18 : 1}
            />
          </AdvancedMarker>
        ) : (
          <FallbackMapMarker
            key={place.id}
            position={position}
            title={place.name}
            onClick={() => onSelectPlace(place.id)}
          />
        );
      })}

      {/* Interactive InfoWindow for Selected Place */}
      {activePlace && (
        <InfoWindow
          position={{ lat: activePlace.lat, lng: activePlace.lng }}
          onCloseClick={() => onSelectPlace(null)}
        >
          <div className="p-1 max-w-[230px] text-[#211B2E] space-y-1">
            <p className="font-semibold text-sm leading-snug">{activePlace.name}</p>
            <p className="text-xs text-[#5A5268] leading-snug">{activePlace.address}</p>
            {typeof activePlace.rating === 'number' && (
              <p className="text-xs font-medium text-[#5E43A6]">
                ★ {activePlace.rating.toFixed(1)}
                {activePlace.ratingCount ? ` (${activePlace.ratingCount} reviews)` : ''}
              </p>
            )}
            {safeExternalUrl(activePlace.googleMapsURI) && (
              <a
                href={safeExternalUrl(activePlace.googleMapsURI) || undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#5E43A6] hover:underline pt-1"
              >
                Open in Google Maps
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </InfoWindow>
      )}
    </GoogleMap>
  );
}

export function ArtisanMapView() {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '';
  const mapsMapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() ?? '';
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsLoadError, setMapsLoadError] = useState<string | null>(null);
  const [mapsRetry, setMapsRetry] = useState(0);

  const [selectedCity, setSelectedCity] = useState(CITY_PRESETS[0].city);
  const [activePincode, setActivePincode] = useState('');
  const [center, setCenter] = useState<{ lat: number; lng: number }>({
    lat: CITY_PRESETS[0].lat,
    lng: CITY_PRESETS[0].lng,
  });
  const [queryInput, setQueryInput] = useState(QUICK_QUERIES[0]);
  const [activeQuery, setActiveQuery] = useState(QUICK_QUERIES[0]);
  const [searchTrigger, setSearchTrigger] = useState(0);

  const [places, setPlaces] = useState<LiveMapPlace[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [locStatus, setLocStatus] = useState<string | null>(null);

  // Secondary Gemini Maps Grounding local guide
  const [guideLoading, setGuideLoading] = useState(false);
  const [guideError, setGuideError] = useState<string | null>(null);
  const [guideResult, setGuideResult] = useState<MapsGroundingResult | null>(null);

  useEffect(() => {
    if (!mapsApiKey) return;
    let active = true;
    setMapsReady(false);
    setMapsLoadError(null);
    void loadGoogleMapsScript(mapsApiKey)
      .then(() => {
        if (active) setMapsReady(true);
      })
      .catch((error: unknown) => {
        if (active) {
          setMapsLoadError(
            error instanceof Error ? error.message : 'Google Maps could not be loaded.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [mapsApiKey, mapsRetry]);

  const handlePlacesLoaded = useCallback((loaded: LiveMapPlace[]) => {
    setPlaces(loaded);
    setSelectedPlaceId(loaded[0]?.id ?? null);
  }, []);

  const handleMapStatusChange = useCallback((loading: boolean, error: string | null) => {
    setMapLoading(loading);
    setMapError(error);
  }, []);

  const runGeminiLocalGuide = async (
    customQuery?: string,
    customCity?: string,
    customCenter?: { lat: number; lng: number }
  ) => {
    const q = (customQuery ?? queryInput).trim();
    if (q.length < 3) return;
    if (activePincode && !/^[1-9][0-9]{5}$/.test(activePincode)) {
      setGuideError('Enter a valid 6-digit PIN or clear the PIN field.');
      return;
    }
    setGuideLoading(true);
    setGuideError(null);
    const pt = customCenter ?? center;
    try {
      const res = await apiFetch('/api/maps/grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          city: customCity ?? selectedCity,
          pincode: activePincode,
          latLng: { latitude: pt.lat, longitude: pt.lng },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setGuideError(data.error || 'Unable to load the local craft guide right now.');
        return;
      }
      setGuideResult(data as MapsGroundingResult);
    } catch {
      setGuideError('Network error while contacting the local craft guide.');
    } finally {
      setGuideLoading(false);
    }
  };

  const triggerFullSearch = (
    nextQuery?: string,
    nextCity?: string,
    nextCenter?: { lat: number; lng: number }
  ) => {
    const q = (nextQuery ?? queryInput).trim();
    if (q.length < 2) return;
    setActiveQuery(q);
    setSearchTrigger((n) => n + 1);
    void runGeminiLocalGuide(q, nextCity, nextCenter);
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setLocStatus('Browser location is not available on this device.');
      return;
    }
    setLocStatus('Checking your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCenter(next);
        setSelectedCity('My Current Location');
        setActivePincode('');
        setLocStatus(`Showing places near ${next.lat.toFixed(3)}, ${next.lng.toFixed(3)}`);
        setSearchTrigger((n) => n + 1);
      },
      () => {
        setLocStatus('Location permission declined — choose any Indian craft city below.');
      },
      { timeout: 6000 }
    );
  };

  return (
    <div className="bg-[#FBF9FD] dark:bg-[#100D18] min-h-[calc(100vh-116px)] transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        {/* Search & City Hub Controls */}
        <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
            <div>
              <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-1">
                Live Interactive Google Map · Places API (New)
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] text-balance">
                Explore Indian Craft Makers &amp; Courier Shops
              </h1>
              <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] mt-1.5 max-w-2xl">
                Pick a city or search below to see real craft studios, gift wrapping markets, and
                Blue Dart / Delhivery parcel drop-off points directly on the map.
              </p>
            </div>
            <button
              type="button"
              onClick={handleUseMyLocation}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#EDF4FC] dark:bg-[#1D2D44] text-[#211B2E] dark:text-[#E5F0FF] border border-[#D4E4F7] dark:border-[#304A6E] rounded-lg hover:bg-[#DCEAF9] dark:hover:bg-[#263C5B] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5 text-[#4A7FB5] dark:text-[#8DC0F5]" />
              Use My Location
            </button>
          </div>

          {locStatus && (
            <p className="text-xs text-[#4A7FB5] dark:text-[#8DC0F5] mb-3 font-mono">{locStatus}</p>
          )}

          {/* City Hub Presets */}
          <div className="flex flex-wrap gap-2 mb-4">
            {CITY_PRESETS.map((preset) => (
              <button
                key={preset.city}
                type="button"
                onClick={() => {
                  const nextCenter = { lat: preset.lat, lng: preset.lng };
                  setSelectedCity(preset.city);
                    setActivePincode('');
                  setCenter(nextCenter);
                  setLocStatus(null);
                  setSearchTrigger((n) => n + 1);
                }}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  selectedCity === preset.city
                    ? 'bg-[#5E43A6] text-white border-[#5E43A6]'
                    : 'bg-[#FBF9FD] dark:bg-[#241D35] text-[#211B2E] dark:text-[#E6DDF7] border-[#E5DEF0] dark:border-[#3A3054] hover:bg-[#F3EFFA] dark:hover:bg-[#32294A]'
                }`}
              >
                {preset.city}
              </button>
            ))}
          </div>

          <label className="mb-4 block max-w-xs text-xs font-medium text-[#211B2E] dark:text-[#F5F1FC]">
            PIN for Local Guide recommendations (optional)
            <input
              type="text"
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={6}
              value={activePincode}
              onChange={(event) => {
                setActivePincode(event.target.value.replace(/\D/g, '').slice(0, 6));
                setGuideError(null);
              }}
              placeholder="6-digit PIN"
              className="mt-1.5 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2 text-sm text-[#211B2E] placeholder:text-[#8E859E] focus:border-[#5E43A6] focus:outline-none dark:border-[#3A3054] dark:bg-[#241D35] dark:text-[#F6F2FD]"
            />
          </label>

          {/* Search Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              triggerFullSearch();
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#5A5268] dark:text-[#BFB5D4] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="maps-query-input" className="sr-only">
                Search craft shops or courier centers
              </label>
              <input
                id="maps-query-input"
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Search craft shops, pottery studios, or courier centers…"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] placeholder:text-[#8E859E] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
              />
            </div>
            <button
              type="submit"
              disabled={mapLoading}
              className="px-6 py-2.5 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {mapLoading ? 'Searching Map…' : 'Search on Map'}
            </button>
          </form>

          {/* Quick Craft & Courier Queries */}
          <div className="flex flex-wrap gap-2 mt-3.5">
            {QUICK_QUERIES.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => {
                  setQueryInput(prompt);
                  setActiveQuery(prompt);
                  setSearchTrigger((n) => n + 1);
                }}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors text-left cursor-pointer ${
                  activeQuery === prompt
                    ? 'bg-[#E9E2F8] dark:bg-[#32294A] text-[#5E43A6] dark:text-[#D5C4FC] border-[#C9B6EE] dark:border-[#5E43A6]'
                    : 'bg-[#F3EFFA] dark:bg-[#241D35] text-[#5A5268] dark:text-[#C7BDD9] border-transparent hover:text-[#5E43A6]'
                }`}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Google Map + Live Places Sidebar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Map Canvas (Explicit 460px height — prevents CF2 collapse) */}
          <div className="lg:col-span-8 bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3 border-b border-[#E5DEF0] dark:border-[#2E2642] flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                <MapPin className="w-4 h-4 text-[#5E43A6] dark:text-[#B89FF6]" />
                <span>
                  {selectedCity} · {activeQuery}
                </span>
              </div>
              {mapLoading && (
                <span className="inline-flex items-center gap-1.5 text-[#5E43A6] dark:text-[#C4AEFA]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Loading pins…
                </span>
              )}
            </div>

            <div className="relative w-full h-[460px] bg-[#F3EFFA] dark:bg-[#141020]">
              {!mapsApiKey ? (
                <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <MapPin className="w-8 h-8 text-[#5E43A6]" />
                  <p className="font-display text-xl text-[#211B2E] dark:text-[#F6F2FD]">
                    Google Maps key not bundled in this build
                  </p>
                  <p className="text-xs text-[#5A5268] dark:text-[#C7BDD9] max-w-md">
                    Add VITE_GOOGLE_MAPS_API_KEY at build time to load live map pins. The Local Craft Guide remains available below.
                  </p>
                </div>
              ) : mapsLoadError ? (
                <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
                  <p role="alert" className="text-sm text-[#5A5268] dark:text-[#C7BDD9]">{mapsLoadError}</p>
                  <button type="button" onClick={() => setMapsRetry((attempt) => attempt + 1)} className="rounded-lg bg-[#5E43A6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4B338C]">Retry map loading</button>
                </div>
              ) : !mapsReady ? (
                <div className="h-full flex items-center justify-center text-sm text-[#5A5268] dark:text-[#C7BDD9] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading Google Maps…
                </div>
              ) : (
                <APIProvider apiKey={mapsApiKey} language="en" region="IN" libraries={['places', 'marker']} version="weekly">
                  <InteractiveMapContent
                    center={center}
                    mapId={mapsMapId}
                    selectedCity={selectedCity}
                    searchQuery={activeQuery}
                    searchTrigger={searchTrigger}
                    places={places}
                    selectedPlaceId={selectedPlaceId}
                    onPlacesLoaded={handlePlacesLoaded}
                    onSelectPlace={setSelectedPlaceId}
                    onStatusChange={handleMapStatusChange}
                  />
                </APIProvider>
              )}
            </div>

            {mapError && (
              <div className="px-5 py-3 bg-amber-50 dark:bg-amber-950/40 border-t border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                {mapError}
              </div>
            )}
          </div>

          {/* Live Places List (Synced with Map Pins) */}
          <div className="lg:col-span-4 bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl p-5 flex flex-col max-h-[512px]">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5DEF0] dark:border-[#2E2642]">
              <h2 className="font-display text-lg font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                Nearby Spots ({places.length})
              </h2>
              <button
                type="button"
                onClick={() => void runGeminiLocalGuide()}
                disabled={guideLoading}
                className="text-xs font-semibold text-[#5E43A6] dark:text-[#C4AEFA] hover:underline cursor-pointer"
              >
                {guideLoading ? 'Loading Guide…' : 'Ask Local Guide'}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pt-3 space-y-2.5">
              {places.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#5A5268] dark:text-[#C7BDD9] space-y-2">
                  <Compass className="w-6 h-6 mx-auto text-[#8E859E]" />
                  <p>
                    {mapLoading
                      ? `Finding real places in ${selectedCity}…`
                      : `Tap any city button or search above to pin craft shops and courier branches in ${selectedCity}.`}
                  </p>
                </div>
              ) : (
                places.map((place) => {
                  const active = place.id === selectedPlaceId;
                  return (
                    <div
                      key={place.id}
                      onClick={() => setSelectedPlaceId(place.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedPlaceId(place.id);
                        }
                      }}
                      className={`p-3.5 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                        active
                          ? 'bg-[#F3EFFA] dark:bg-[#281F3D] border-[#5E43A6] dark:border-[#B89FF6]'
                          : 'bg-[#FBF9FD] dark:bg-[#201A30] border-[#E5DEF0] dark:border-[#32294A] hover:border-[#C9B6EE]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-snug">
                          {place.name}
                        </p>
                        {typeof place.rating === 'number' && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-semibold text-[#5E43A6] dark:text-[#C4AEFA] shrink-0">
                            <Star className="w-3 h-3 fill-current" />
                            {place.rating.toFixed(1)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4] line-clamp-2">
                        {place.address}
                      </p>
                      {safeExternalUrl(place.googleMapsURI) && (
                        <a
                          href={safeExternalUrl(place.googleMapsURI) || undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5E43A6] dark:text-[#C4AEFA] hover:underline pt-0.5"
                        >
                          Directions on Google Maps
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Optional Grounded Local Craft Guide Output */}
        {(guideResult || guideError) && (
          <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#5E43A6] dark:text-[#B89FF6]">
              <Compass className="w-4 h-4" />
              <span>Local Craft Guide · {selectedCity}</span>
            </div>
            {guideError ? (
              <p className="text-xs text-rose-700 dark:text-rose-300">{guideError}</p>
            ) : (
              guideResult && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-8 text-sm text-[#211B2E] dark:text-[#EFE9FB] leading-relaxed whitespace-pre-wrap">
                    {guideResult.text}
                  </div>
                  {guideResult.places.length > 0 && (
                    <ul className="lg:col-span-4 space-y-2.5">
                      {guideResult.places
                        .map((p) => ({ ...p, safeUri: safeExternalUrl(p.uri) }))
                        .filter((p): p is typeof p & { safeUri: string } => Boolean(p.safeUri))
                        .map((p) => (
                          <li
                            key={p.safeUri}
                            className="border border-[#E5DEF0] dark:border-[#32294A] rounded-xl p-3 bg-[#FBF9FD] dark:bg-[#221C32]"
                          >
                            <a
                              href={p.safeUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 text-xs font-semibold text-[#5E43A6] dark:text-[#C4AEFA] hover:underline"
                            >
                              <span>{p.title}</span>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            </a>
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
