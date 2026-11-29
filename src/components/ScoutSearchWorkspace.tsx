/// <reference types="google.maps" />
import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Search,
  Sparkles,
} from 'lucide-react';
import { AspectRatio, GroundingSource, ScoutedPlace } from '../types/clip';

interface ScoutSearchWorkspaceProps {
  aspectRatio: AspectRatio;
  durationSeconds: number;
  onSendResearchToClip: (payload: {
    topicPrompt: string;
    scriptDraft: string;
    locationLabel: string;
    sources: GroundingSource[];
  }) => void;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('429')
  );
}

interface InnerMapContentProps {
  selectedPlace: ScoutedPlace | null;
  searchResults: ScoutedPlace[];
  onSelectPlace: (place: ScoutedPlace) => void;
  onPlacesFound: (places: ScoutedPlace[]) => void;
  onMapError: (msg: string | null) => void;
}

const InnerMapScout: React.FC<InnerMapContentProps> = ({
  selectedPlace,
  searchResults,
  onSelectPlace,
  onPlacesFound,
  onMapError,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  const [query, setQuery] = useState('Shibuya Crossing Tokyo');
  const [suggestions, setSuggestions] = useState<
    Array<{ placeId: string; primaryText: string; secondaryText: string; prediction: google.maps.places.PlacePrediction }>
  >([]);
  const [searching, setSearching] = useState(false);
  const [infoOpenId, setInfoOpenId] = useState<string | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!placesLib || !query.trim() || query.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(async () => {
      try {
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query.trim(),
        });
        const items = (res.suggestions || [])
          .filter((s: google.maps.places.AutocompleteSuggestion) => Boolean(s.placePrediction))
          .slice(0, 5)
          .map((s: google.maps.places.AutocompleteSuggestion) => {
            const pred = s.placePrediction!;
            return {
              placeId: pred.placeId,
              primaryText: pred.mainText?.text || pred.text?.text || '',
              secondaryText: pred.secondaryText?.text || '',
              prediction: pred,
            };
          });
        setSuggestions(items);
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSuggestions([]);
      }
    }, 280);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [placesLib, query]);

  const handleSelectSuggestion = async (
    prediction: google.maps.places.PlacePrediction
  ) => {
    if (!placesLib) return;
    setSearching(true);
    onMapError(null);
    setSuggestions([]);
    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'types'],
      });
      if (place.location) {
        const scouted: ScoutedPlace = {
          id: place.id || `place-${Date.now()}`,
          name: place.displayName || query,
          address: place.formattedAddress || '',
          lat: place.location.lat(),
          lng: place.location.lng(),
          rating: place.rating ?? undefined,
          types: place.types ?? undefined,
        };
        onPlacesFound([scouted]);
        onSelectPlace(scouted);
        setInfoOpenId(scouted.id);
        map?.panTo({ lat: scouted.lat, lng: scouted.lng });
        map?.setZoom(14);
      }
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      onMapError(err instanceof Error ? err.message : 'Failed to fetch place details.');
    } finally {
      setSearching(false);
    }
  };

  const handleSearchPlaces = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!placesLib || !query.trim()) return;
    setSearching(true);
    onMapError(null);
    setSuggestions([]);

    try {
      const { places } = await placesLib.Place.searchByText({
        textQuery: query.trim(),
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'types'],
        maxResultCount: 6,
      });

      const mapped: ScoutedPlace[] = (places || [])
        .filter((p: google.maps.places.Place) => Boolean(p.location))
        .map((p: google.maps.places.Place) => ({
          id: p.id || `place-${Math.random().toString(36).slice(2)}`,
          name: p.displayName || 'Location',
          address: p.formattedAddress || '',
          lat: p.location!.lat(),
          lng: p.location!.lng(),
          rating: p.rating ?? undefined,
          types: p.types ?? undefined,
        }));

      onPlacesFound(mapped);
      if (mapped.length > 0) {
        onSelectPlace(mapped[0]);
        setInfoOpenId(mapped[0].id);
        map?.panTo({ lat: mapped[0].lat, lng: mapped[0].lng });
        map?.setZoom(13);
      } else {
        onMapError('No locations matched that search query.');
      }
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      onMapError(err instanceof Error ? err.message : 'Places search failed.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="relative flex-1 flex flex-col min-h-[420px]">
      {/* Floating Places Search Box */}
      <div className="p-3 border-b border-white/[0.08] bg-[#13161D] relative z-20">
        <form onSubmit={handleSearchPlaces} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#8B93A7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search filming locations, landmarks, neighborhoods..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none text-xs text-[#F4F5F7]"
            />
            {suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 rounded-xl bg-[#13161D] border border-white/[0.12] shadow-2xl overflow-hidden z-30">
                {suggestions.map((sug) => (
                  <button
                    key={sug.placeId}
                    type="button"
                    onClick={() => void handleSelectSuggestion(sug.prediction)}
                    className="w-full text-left px-3 py-2 hover:bg-white/[0.05] border-b last:border-b-0 border-white/[0.06] cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[#F4F5F7] truncate">
                      {sug.primaryText}
                    </div>
                    {sug.secondaryText && (
                      <div className="text-[11px] text-[#8B93A7] truncate">
                        {sug.secondaryText}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="submit"
            disabled={searching || !placesLib}
            className="px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-45 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            {searching ? 'Scouting...' : 'Scout Place'}
          </button>
        </form>
      </div>

      {/* Interactive Google Map */}
      <div className="flex-1 relative min-h-[360px]">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: 35.6595, lng: 139.7004 }}
          defaultZoom={13}
          gestureHandling="greedy"
          disableDefaultUI={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          className="w-full h-full"
        >
          {searchResults.map((place) => (
            <React.Fragment key={place.id}>
              <AdvancedMarker
                position={{ lat: place.lat, lng: place.lng }}
                onClick={() => {
                  onSelectPlace(place);
                  setInfoOpenId(place.id);
                }}
              >
                <Pin
                  background={selectedPlace?.id === place.id ? '#2563EB' : '#1E293B'}
                  borderColor="#FFFFFF"
                  glyphColor="#FFFFFF"
                />
              </AdvancedMarker>
              {infoOpenId === place.id && (
                <InfoWindow
                  position={{ lat: place.lat, lng: place.lng }}
                  onCloseClick={() => setInfoOpenId(null)}
                >
                  <div className="text-slate-900 max-w-[210px] p-0.5">
                    <div className="font-semibold text-xs">{place.name}</div>
                    {place.address && (
                      <div className="text-[11px] text-slate-600 mt-0.5">{place.address}</div>
                    )}
                    {place.rating && (
                      <div className="text-[11px] text-amber-600 font-medium mt-1">
                        Rating: {place.rating.toFixed(1)}
                      </div>
                    )}
                  </div>
                </InfoWindow>
              )}
            </React.Fragment>
          ))}
        </GoogleMap>
      </div>
    </div>
  );
};

export const ScoutSearchWorkspace: React.FC<ScoutSearchWorkspaceProps> = ({
  aspectRatio,
  durationSeconds,
  onSendResearchToClip,
}) => {
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
  );
  const [keyChecked, setKeyChecked] = useState(Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY));
  const [selectedPlace, setSelectedPlace] = useState<ScoutedPlace | null>(null);
  const [searchResults, setSearchResults] = useState<ScoutedPlace[]>([]);
  const [mapError, setMapError] = useState<string | null>(null);

  // Google Search Grounded Script Researcher state
  const [researchTopic, setResearchTopic] = useState(
    'Story behind Shibuya Crossing architectural lighting and pedestrian scramble design'
  );
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchSummary, setResearchSummary] = useState('');
  const [scriptDraft, setScriptDraft] = useState('');
  const [researchSources, setResearchSources] = useState<GroundingSource[]>([]);
  const [researchError, setResearchError] = useState<string | null>(null);

  useEffect(() => {
    if (mapsApiKey) {
      setKeyChecked(true);
      return;
    }
    fetch('/api/maps/config')
      .then((r) => r.json())
      .then((data: { apiKey?: string }) => {
        if (data.apiKey) setMapsApiKey(data.apiKey);
      })
      .catch(() => {})
      .finally(() => setKeyChecked(true));
  }, [mapsApiKey]);

  const handleRunSearchResearch = async () => {
    if (!researchTopic.trim()) return;
    setResearchLoading(true);
    setResearchError(null);
    setResearchSources([]);

    try {
      const locationLabel = selectedPlace
        ? `${selectedPlace.name}${selectedPlace.address ? ` (${selectedPlace.address})` : ''}`
        : '';

      const resp = await fetch('/api/search/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: researchTopic.trim(),
          locationLabel,
          aspectRatio,
          durationSeconds,
        }),
      });
      const data = (await resp.json()) as {
        summary?: string;
        scriptDraft?: string;
        sources?: GroundingSource[];
        error?: string;
      };
      if (!resp.ok || !data.summary) {
        throw new Error(data.error || 'Search grounding request failed.');
      }
      setResearchSummary(data.summary);
      setScriptDraft(data.scriptDraft || '');
      setResearchSources(data.sources || []);
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : 'Unexpected search error.');
    } finally {
      setResearchLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 bg-[#0B0D11] overflow-y-auto lg:overflow-hidden">
      {/* Left/Center: Interactive Google Maps Location Scout */}
      <section className="flex-1 flex flex-col min-h-[460px] border-b lg:border-b-0 lg:border-r border-white/[0.08]">
        <div className="px-5 py-3 border-b border-white/[0.08] bg-[#13161D] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#60A5FA]" />
            <h2 className="font-display text-sm font-semibold text-[#F4F5F7]">
              Location Scout Map
            </h2>
          </div>
          {selectedPlace && (
            <span className="text-xs font-mono text-[#60A5FA] truncate max-w-[260px]">
              Pinned: {selectedPlace.name}
            </span>
          )}
        </div>

        {mapError && (
          <div className="px-4 py-2 bg-rose-500/10 border-b border-rose-500/20 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{mapError}</span>
          </div>
        )}

        {!keyChecked ? (
          <div className="flex-1 flex items-center justify-center text-xs text-[#8B93A7]">
            <Loader2 className="w-4 h-4 animate-spin mr-2" />
            Loading Google Maps Platform...
          </div>
        ) : !mapsApiKey ? (
          <div className="flex-1 flex items-center justify-center p-6 text-center">
            <div className="max-w-sm space-y-2">
              <MapPin className="w-8 h-8 text-[#8B93A7] mx-auto" />
              <div className="text-sm font-semibold text-[#F4F5F7]">
                Google Maps API Key Not Loaded
              </div>
              <p className="text-xs text-[#8B93A7]">
                Configure <span className="font-mono">VITE_GOOGLE_MAPS_API_KEY</span> in Settings &gt; Secrets to activate the interactive Location Scout map. You can still run Google Search script research on the right.
              </p>
            </div>
          </div>
        ) : (
          <APIProvider apiKey={mapsApiKey}>
            <InnerMapScout
              selectedPlace={selectedPlace}
              searchResults={searchResults}
              onSelectPlace={(p) => {
                setSelectedPlace(p);
                setResearchTopic(
                  `Interesting facts, atmosphere, and story behind ${p.name}`
                );
              }}
              onPlacesFound={setSearchResults}
              onMapError={setMapError}
            />
          </APIProvider>
        )}
      </section>

      {/* Right Panel: Google Search Grounded Script Writer */}
      <aside className="w-full lg:w-[440px] shrink-0 bg-[#13161D] p-5 overflow-y-auto space-y-4">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#60A5FA]" />
            <h2 className="font-display text-sm font-semibold text-[#F4F5F7]">
              Search-Grounded Script Writer
            </h2>
          </div>
          <p className="text-xs text-[#8B93A7] mt-1">
            Pull real-time facts and citations via <span className="font-mono text-[#A3ACBE]">gemini-4-hydrogen</span> + Google Search, then send directly into Clip Studio.
          </p>
        </div>

        {selectedPlace && (
          <div className="rounded-xl bg-[#0B0D11] border border-[#3B82F6]/35 p-3 text-xs space-y-1">
            <div className="text-[11px] font-mono text-[#60A5FA]">Scouted Location Attached</div>
            <div className="font-semibold text-[#F4F5F7]">{selectedPlace.name}</div>
            {selectedPlace.address && (
              <div className="text-[#8B93A7] truncate">{selectedPlace.address}</div>
            )}
          </div>
        )}

        <div>
          <label htmlFor="search-topic" className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
            Topic or Location Angle
          </label>
          <textarea
            id="search-topic"
            rows={3}
            value={researchTopic}
            onChange={(e) => setResearchTopic(e.target.value)}
            placeholder="Ask for real-time facts, history, or trending context..."
            className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7] resize-none"
          />
        </div>

        <button
          type="button"
          onClick={handleRunSearchResearch}
          disabled={researchLoading || !researchTopic.trim()}
          className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          {researchLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Searching Live Web Data...</span>
            </>
          ) : (
            <>
              <Globe className="w-4 h-4" />
              <span>Research &amp; Draft Script</span>
            </>
          )}
        </button>

        {researchError && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 flex items-start gap-2 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{researchError}</span>
          </div>
        )}

        {researchSummary && (
          <div className="space-y-4 pt-2 border-t border-white/[0.08]">
            <div>
              <div className="text-xs font-semibold text-[#F4F5F7] mb-1.5">
                Grounded Brief &amp; Facts
              </div>
              <pre className="p-3 rounded-xl bg-[#0B0D11] border border-white/[0.08] text-xs text-[#D1D5E0] whitespace-pre-wrap font-sans leading-relaxed max-h-48 overflow-y-auto">
                {researchSummary}
              </pre>
            </div>

            {scriptDraft && (
              <div>
                <div className="text-xs font-semibold text-[#F4F5F7] mb-1.5">
                  Draft Narration Script
                </div>
                <textarea
                  rows={3}
                  value={scriptDraft}
                  onChange={(e) => setScriptDraft(e.target.value)}
                  className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] p-3 text-xs text-[#F4F5F7] resize-none"
                />
              </div>
            )}

            {researchSources.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#F4F5F7]">
                  Search Citations ({researchSources.length})
                </div>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {researchSources.map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0D11] border border-white/[0.07] hover:border-[#3B82F6]/50 text-xs text-[#60A5FA]"
                    >
                      <span className="truncate">{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                onSendResearchToClip({
                  topicPrompt: researchTopic.trim(),
                  scriptDraft: scriptDraft.trim(),
                  locationLabel: selectedPlace ? selectedPlace.name : '',
                  sources: researchSources,
                })
              }
              className="w-full py-2.5 px-4 rounded-xl bg-[#1B1F29] hover:bg-[#252B3B] border border-[#3B82F6]/40 text-xs font-semibold text-[#F4F5F7] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>Send Location &amp; Research to Clip Studio</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
