import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownUp,
  ChevronRight,
  Clapperboard,
  Crown,
  FileInput,
  Film,
  GripVertical,
  ImagePlus,
  Info,
  LoaderCircle,
  Play,
  Plus,
  RotateCcw,
  Route,
  Search,
  Sparkles,
  Spline,
  Undo2,
  Video,
  X,
} from 'lucide-react';
import {
  createBrowserGeoAdapter,
  formatDistance,
  iso2ToFlagEmoji,
  PlaceCandidate,
  QUICK_CITIES,
  searchLocalPlaces,
  totalLegDistanceM,
} from '@travel-studio/geo';
import { getVehicleModel } from '@travel-studio/render';
import { useEditorStore } from '../store/editorStore';

const geoAdapter = createBrowserGeoAdapter('/');

export const LeftStopsPanel: React.FC<{
  onStartPreview: () => void;
  mobileOpen?: boolean;
}> = ({ onStartPreview, mobileOpen }) => {
  const {
    project,
    leftPhase,
    expandedStopId,
    mapTool,
    dispatch,
    setLeftPhase,
    setExpandedStopId,
    setMapTool,
    openDialog,
  } = useEditorStore();

  const [query, setQuery] = useState('');
  const [candidates, setCandidates] = useState<PlaceCandidate[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [tripMenuOpen, setTripMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aiDraft, setAiDraft] = useState('');

  // Replacement search inside expanded stop card
  const [replaceQuery, setReplaceQuery] = useState('');
  const [replaceCandidates, setReplaceCandidates] = useState<PlaceCandidate[]>([]);
  const [routingLegId, setRoutingLegId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Debounced place search (250ms)
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setCandidates([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const res = await geoAdapter.searchPlaces(q, { signal: ctrl.signal });
        setCandidates(res);
        setHighlightedIdx(0);
      } catch {
        // ignore abort
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Debounced replacement search
  useEffect(() => {
    const q = replaceQuery.trim();
    if (!q) {
      setReplaceCandidates([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setReplaceCandidates(searchLocalPlaces(q, 5));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [replaceQuery]);

  const addCandidate = (c: PlaceCandidate) => {
    dispatch({
      type: 'ADD_STOP',
      stop: {
        placeId: c.providerId,
        point: c.point,
        name: c.name,
        label: c.name,
        country: c.country,
        iso2: c.iso2,
        regionId: c.regionId,
      },
    });
    setQuery('');
    setCandidates([]);
  };

  const handleToggleDriving = async (legIndex: number) => {
    const leg = project.legs[legIndex];
    const fromStop = project.stops[legIndex];
    const toStop = project.stops[legIndex + 1];
    if (!leg || !fromStop || !toStop) return;

    if (leg.kind === 'driving') {
      dispatch({
        type: 'SET_LEG_GEOMETRY',
        legId: leg.id,
        kind: 'direct',
        path: [fromStop.point, toStop.point],
        savePrevious: true,
      });
      return;
    }

    setRoutingLegId(leg.id);
    try {
      const res = await geoAdapter.routeDrive({
        from: fromStop.point,
        to: toStop.point,
        profile: 'driving',
      });
      if (res.ok) {
        dispatch({
          type: 'SET_LEG_GEOMETRY',
          legId: leg.id,
          kind: 'driving',
          path: res.geometry,
          savePrevious: true,
          warning: res.warnings[0],
        });
      } else {
        // Keep existing path and attach actionable warning
        dispatch({
          type: 'SET_LEG_GEOMETRY',
          legId: leg.id,
          kind: leg.kind,
          path: leg.path,
          warning: res.errorMessage ?? 'No road route available between these stops.',
        });
      }
    } finally {
      setRoutingLegId(null);
    }
  };

  const legDistances = useMemo(
    () => project.legs.map((l) => totalLegDistanceM(l)),
    [project.legs],
  );

  return (
    <aside
      className={`editor-left ${mobileOpen ? 'mobile-open' : ''}`}
      aria-label="Stops and itinerary"
      data-testid="left-stops-panel"
    >
      {leftPhase === 'picker' ? (
        <>
          {/* Phase A Header */}
          <div style={{ padding: '14px 14px 10px', borderBottom: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
                Stops <small className="stop-count">{project.stops.length}</small>
              </h2>
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setImportMenuOpen((v) => !v)}
                  aria-expanded={importMenuOpen}
                >
                  <FileInput size={16} strokeWidth={1.8} />
                  <span>Import route ⌄</span>
                </button>
                {importMenuOpen && (
                  <div
                    className="floating-control"
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: '105%',
                      width: 196,
                      padding: 4,
                      zIndex: 25,
                    }}
                  >
                    <button
                      type="button"
                      className="btn"
                      style={{ width: '100%', justifyContent: 'flex-start', border: 'none' }}
                      onClick={() => {
                        setImportMenuOpen(false);
                        openDialog({ type: 'import', tab: 'gpx' });
                      }}
                    >
                      GPX / KML / KMZ file
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ width: '100%', justifyContent: 'flex-start', border: 'none' }}
                      onClick={() => {
                        setImportMenuOpen(false);
                        openDialog({ type: 'import', tab: 'google' });
                      }}
                    >
                      Google Maps link
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Search Input */}
            <div style={{ position: 'relative' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  background: 'var(--bg-subtle)',
                }}
              >
                <Search size={16} strokeWidth={1.8} color="var(--muted)" />
                <input
                  type="text"
                  aria-label="Search cities, places or coordinates"
                  placeholder="Search city, place, or coordinates"
                  value={query}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setHighlightedIdx((i) =>
                        Math.min(candidates.length - 1, i + 1),
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setHighlightedIdx((i) => Math.max(0, i - 1));
                    } else if (e.key === 'Enter' && candidates[highlightedIdx]) {
                      e.preventDefault();
                      addCandidate(candidates[highlightedIdx]!);
                    } else if (e.key === 'Escape') {
                      setCandidates([]);
                      setQuery('');
                    }
                  }}
                  style={{
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    width: '100%',
                    fontSize: 13,
                  }}
                />
              </div>

              {searchFocused && candidates.length > 0 && (
                <div
                  className="floating-control"
                  role="listbox"
                  aria-label="Place search results"
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: '104%',
                    zIndex: 30,
                    maxHeight: 220,
                    overflowY: 'auto',
                    padding: 4,
                  }}
                >
                  {candidates.map((cand, idx) => (
                    <button
                      key={cand.providerId}
                      type="button"
                      role="option"
                      aria-selected={idx === highlightedIdx}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        addCandidate(cand);
                      }}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        border: 'none',
                        borderRadius: 8,
                        padding: '7px 9px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background:
                          idx === highlightedIdx ? 'var(--selected-fill)' : 'transparent',
                      }}
                    >
                      <span>
                        {iso2ToFlagEmoji(cand.iso2)} <strong>{cand.name}</strong>
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {cand.country}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

          </div>
          <div className="cities-scroll">
          {/* Scrollable Quick Cities 2-column grid */}
          <div style={{ flex: 1, overflowY: 'auto', padding: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginBottom: 8 }}>
              QUICK ADD
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
              }}
            >
              {QUICK_CITIES.map((city) => (
                <button
                  key={city.providerId}
                  type="button"
                  onClick={() => addCandidate(city)}
                  title={`${city.name}, ${city.country}`}
                  className="card"
                  style={{
                    padding: '9px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 13,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {iso2ToFlagEmoji(city.iso2)} {city.name}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {city.country}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      background: 'var(--selected-fill)',
                      color: 'var(--active)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Plus size={14} strokeWidth={2} />
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="selected-summary"><strong>Selected stops · {project.stops.length}</strong>
            {/* Selected numbered chips */}
            {project.stops.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  marginTop: 10,
                }}
              >
                {project.stops.map((stop, idx) => (
                  <div
                    key={stop.id}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) {
                        dispatch({
                          type: 'REORDER_STOPS',
                          fromIndex: dragIndex,
                          toIndex: idx,
                        });
                      }
                      setDragIndex(null);
                    }}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                        e.preventDefault();
                        if (idx > 0) {
                          dispatch({
                            type: 'REORDER_STOPS',
                            fromIndex: idx,
                            toIndex: idx - 1,
                          });
                        }
                      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                        e.preventDefault();
                        if (idx < project.stops.length - 1) {
                          dispatch({
                            type: 'REORDER_STOPS',
                            fromIndex: idx,
                            toIndex: idx + 1,
                          });
                        }
                      } else if (e.key === 'Delete' || e.key === 'Backspace') {
                        e.preventDefault();
                        dispatch({ type: 'REMOVE_STOP', stopId: stop.id });
                      }
                    }}
                    className="pill"
                    style={{
                      background: 'var(--selected-fill)',
                      border: '1px solid var(--active)',
                      color: 'var(--ink)',
                      cursor: 'grab',
                    }}
                    title="Use arrow keys or drag to reorder"
                  >
                    <span style={{ fontWeight: 700, color: 'var(--active)' }}>
                      {idx + 1}
                    </span>
                    <span>{stop.label || stop.name}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${stop.label || stop.name}`}
                      onClick={() => dispatch({ type: 'REMOVE_STOP', stopId: stop.id })}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        padding: 0,
                        display: 'inline-flex',
                        cursor: 'pointer',
                      }}
                    >
                      <X size={14} strokeWidth={2} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--muted)' }}>
              {project.stops.length === 0
                ? 'Pick at least 2 places to preview your animation.'
                : project.stops.length === 1
                  ? 'Add 1 more place to enable Next.'
                  : 'Drag chips or use arrow keys to reorder stops.'}
            </p>
          </div></div>
          {/* Sticky Footer: AI prompt + Next */}
          <div
            style={{
              padding: 12,
              borderTop: '1px solid var(--border)',
              background: 'var(--bg-card)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                borderRadius: 10,
                padding: 1,
                background: 'linear-gradient(135deg, #2563C9, #7C3AED)',
              }}
            >
              <div
                style={{
                  background: 'var(--bg-card)',
                  borderRadius: 9,
                  padding: 8,
                  display: 'flex',
                  gap: 6,
                  alignItems: 'flex-end',
                }}
              >
                <textarea
                  rows={2}
                  aria-label="Itinerary assistant prompt"
                  placeholder="Describe a trip to generate a route…"
                  value={aiDraft}
                  onChange={(e) => setAiDraft(e.target.value)}
                  style={{
                    flex: 1,
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    resize: 'none',
                    fontSize: 12,
                  }}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => openDialog({ type: 'import', tab: 'ai', initialText: aiDraft })}
                  title="Open Itinerary Assistant"
                  style={{ padding: '6px 10px' }}
                >
                  <Sparkles size={16} color="var(--active)" />
                  <span>AI</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={project.stops.length < 2}
              onClick={() => setLeftPhase('detail')}
              style={{ width: '100%', minHeight: 40, fontWeight: 600 }}
            >
              Next
            </button>
          </div>
        </>
      ) : (
        <>
          {/* Phase B Header */}
          <div
            style={{
              padding: '12px 14px',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
            }}
          >
            <button
              type="button"
              className="btn"
              onClick={() => setLeftPhase('picker')}
              style={{ padding: '5px 10px', fontSize: 12 }}
            >
              Edit stops ({project.stops.length})
            </button>
            <div style={{ display: 'flex', gap: 6, position: 'relative' }}>
              <button
                type="button"
                className="btn-icon"
                aria-label="Import stops or track"
                title="Import GPX/KML/KMZ or Google link"
                onClick={() => openDialog({ type: 'import', tab: 'gpx' })}
              >
                <FileInput size={16} />
              </button>
              <button
                type="button"
                className="btn-icon"
                aria-label="Reverse or return trip"
                title="Reverse or Return trip"
                onClick={() => setTripMenuOpen((v) => !v)}
              >
                <ArrowDownUp size={16} />
              </button>
              <button
                type="button"
                className="btn-icon"
                aria-label="Itinerary tips"
                title="Tips"
                onClick={() => setHelpOpen((v) => !v)}
              >
                <Info size={16} />
              </button>

              {tripMenuOpen && (
                <div
                  className="floating-control"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '108%',
                    width: 190,
                    padding: 4,
                    zIndex: 25,
                  }}
                >
                  <button
                    type="button"
                    className="btn"
                    style={{ width: '100%', justifyContent: 'flex-start', border: 'none' }}
                    onClick={() => {
                      setTripMenuOpen(false);
                      dispatch({ type: 'REVERSE_TRIP' });
                    }}
                  >
                    <ArrowDownUp size={15} />
                    <span>Reverse route</span>
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ width: '100%', justifyContent: 'flex-start', border: 'none' }}
                    onClick={() => {
                      setTripMenuOpen(false);
                      dispatch({ type: 'RETURN_TRIP' });
                    }}
                  >
                    <Undo2 size={15} />
                    <span>Add return trip</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {helpOpen && (
            <div
              style={{
                padding: '8px 14px',
                background: 'var(--selected-fill)',
                borderBottom: '1px solid var(--border)',
                fontSize: 12,
              }}
            >
              Click any stop to rename, swap place, or add photos/videos. Drag route midpoints on the map to bend legs.
            </div>
          )}

          {/* Vertical Itinerary List */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {/* Intro Slot */}
            <button
              type="button"
              onClick={() => openDialog({ type: 'media', target: { kind: 'intro' } })}
              style={{
                border: '1.5px dashed var(--border)',
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                padding: '9px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                fontSize: 12,
                color: 'var(--muted)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Clapperboard size={16} />
                <span>Intro media</span>
              </span>
              <span>{project.intro.length > 0 ? `${project.intro.length} item(s)` : '+ Add'}</span>
            </button>

            {project.stops.map((stop, idx) => {
              const isExpanded = expandedStopId === stop.id;
              const role =
                idx === 0
                  ? 'Start'
                  : idx === project.stops.length - 1
                    ? 'Destination'
                    : 'Stop';
              const leg = project.legs[idx];
              const legDistM = legDistances[idx] ?? 0;
              const photoCount = stop.media.filter((m) => m.kind === 'photo').length;
              const videoCount = stop.media.filter((m) => m.kind === 'video').length;

              return (
                <React.Fragment key={stop.id}>
                  <div
                    className="card"
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) {
                        dispatch({
                          type: 'REORDER_STOPS',
                          fromIndex: dragIndex,
                          toIndex: idx,
                        });
                      }
                      setDragIndex(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.target instanceof HTMLInputElement) {
                        if (e.key === 'Escape') setExpandedStopId(null);
                        return;
                      }
                      if (e.key === 'ArrowUp' && idx > 0) {
                        e.preventDefault();
                        dispatch({ type: 'REORDER_STOPS', fromIndex: idx, toIndex: idx - 1 });
                      } else if (e.key === 'ArrowDown' && idx < project.stops.length - 1) {
                        e.preventDefault();
                        dispatch({ type: 'REORDER_STOPS', fromIndex: idx, toIndex: idx + 1 });
                      } else if (e.key === 'Escape' && isExpanded) {
                        setExpandedStopId(null);
                      }
                    }}
                    style={{
                      padding: 10,
                      borderColor: isExpanded ? 'var(--active)' : 'var(--border)',
                      borderWidth: isExpanded ? 1.5 : 1,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        cursor: 'pointer',
                      }}
                      onClick={() => {
                        setReplaceQuery('');
                        setReplaceCandidates([]);
                        setExpandedStopId(stop.id);
                      }}
                    >
                      <span
                        tabIndex={0}
                        aria-label={`Reorder stop ${idx + 1} ${stop.label || stop.name} with arrow keys`}
                        style={{ color: 'var(--muted)', display: 'inline-flex', cursor: 'grab' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <GripVertical size={16} />
                      </span>
                      <span>{iso2ToFlagEmoji(stop.iso2)}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {idx + 1}. {stop.label || stop.name}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{role}</div>
                      </div>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={`Remove ${stop.label || stop.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          dispatch({ type: 'REMOVE_STOP', stopId: stop.id });
                        }}
                        style={{ minWidth: 28, minHeight: 28, border: 'none' }}
                      >
                        <X size={15} />
                      </button>
                    </div>

                    {isExpanded && (
                      <div
                        style={{
                          marginTop: 10,
                          paddingTop: 10,
                          borderTop: '1px solid var(--border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div>
                          <label style={{ fontSize: 11, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
                            Display label (preserves route distance)
                          </label>
                          <input
                            type="text"
                            aria-label={`Label for stop ${idx + 1}`}
                            value={stop.label}
                            onChange={(e) =>
                              dispatch(
                                {
                                  type: 'RENAME_STOP',
                                  stopId: stop.id,
                                  label: e.target.value,
                                },
                                { coalesceKey: `rename-${stop.id}` },
                              )
                            }
                            style={{
                              width: '100%',
                              padding: '6px 8px',
                              borderRadius: 8,
                              border: '1px solid var(--border)',
                              background: 'var(--bg-subtle)',
                              fontSize: 13,
                            }}
                          />
                        </div>

                        <div style={{ position: 'relative' }}>
                          <label style={{ fontSize: 11, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
                            Replace location ({stop.name})
                          </label>
                          <input
                            type="text"
                            placeholder="Search replacement city..."
                            value={replaceQuery}
                            onChange={(e) => setReplaceQuery(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '6px 8px',
                              borderRadius: 8,
                              border: '1px solid var(--border)',
                              background: 'var(--bg-subtle)',
                              fontSize: 12,
                            }}
                          />
                          {replaceCandidates.length > 0 && (
                            <div
                              className="floating-control"
                              style={{
                                position: 'absolute',
                                left: 0,
                                right: 0,
                                top: '102%',
                                zIndex: 20,
                                padding: 4,
                              }}
                            >
                              {replaceCandidates.map((cand) => (
                                <button
                                  key={cand.providerId}
                                  type="button"
                                  onClick={() => {
                                    dispatch({
                                      type: 'REPLACE_STOP',
                                      stopId: stop.id,
                                      replacement: {
                                        placeId: cand.providerId,
                                        point: cand.point,
                                        name: cand.name,
                                        label: cand.name,
                                        country: cand.country,
                                        iso2: cand.iso2,
                                        regionId: cand.regionId,
                                      },
                                    });
                                    setReplaceQuery('');
                                    setReplaceCandidates([]);
                                  }}
                                  style={{
                                    width: '100%',
                                    textAlign: 'left',
                                    border: 'none',
                                    background: 'transparent',
                                    padding: '5px 8px',
                                    cursor: 'pointer',
                                    fontSize: 12,
                                  }}
                                >
                                  {iso2ToFlagEmoji(cand.iso2)} {cand.name}, {cand.country}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn"
                            style={{ flex: 1, fontSize: 12 }}
                            onClick={() =>
                              openDialog({
                                type: 'media',
                                target: { kind: 'stop', stopId: stop.id },
                              })
                            }
                          >
                            <ImagePlus size={15} />
                            <span>Photos ({photoCount}/8)</span>
                          </button>
                          <button
                            type="button"
                            className="btn"
                            style={{ flex: 1, fontSize: 12 }}
                            onClick={() =>
                              openDialog({
                                type: 'media',
                                target: { kind: 'stop', stopId: stop.id },
                              })
                            }
                          >
                            <Video size={15} />
                            <span>Video ({videoCount}/3)</span>
                            <Crown size={13} color="var(--pro)" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Intervening Leg Controls */}
                  {leg && (
                    <div
                      style={{
                        marginLeft: 14,
                        padding: '6px 10px',
                        borderLeft: '2px solid var(--border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 12,
                            color: 'var(--muted)',
                            fontWeight: 500,
                          }}
                        >
                          <ArrowDown size={14} />
                          <span>
                            {project.settings.units === 'off'
                              ? formatDistance(legDistM, 'km')
                              : formatDistance(legDistM, project.settings.units)}
                          </span>
                        </span>

                        <div style={{ display: 'flex', gap: 4 }}>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '4px 8px', minHeight: 30, fontSize: 12 }}
                            onClick={() => openDialog({ type: 'model', legIndex: idx })}
                            aria-label={`Choose vehicle and weather for leg ${idx + 1}`}
                          >
                            <span
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                background: getVehicleModel(leg.modelId).primaryColor,
                                border: '1px solid var(--border)',
                              }}
                            />
                            <span>{getVehicleModel(leg.modelId).name}</span>
                            <ChevronRight size={14} />
                          </button>

                          <button
                            type="button"
                            className={`btn ${leg.kind === 'driving' ? 'btn-primary' : ''}`}
                            style={{ padding: '4px 8px', minHeight: 30, fontSize: 12 }}
                            disabled={routingLegId === leg.id}
                            onClick={() => void handleToggleDriving(idx)}
                            title={
                              leg.kind === 'driving'
                                ? 'Switch back to direct route'
                                : 'Calculate driving road route'
                            }
                          >
                            {routingLegId === leg.id ? (
                              <LoaderCircle size={14} />
                            ) : (
                              <Route size={14} />
                            )}
                            <span>{leg.kind === 'driving' ? 'Driving' : 'Drive'}</span>
                            <Crown size={12} color={leg.kind === 'driving' ? '#FFFFFF' : 'var(--pro)'} />
                          </button>
                        </div>
                      </div>

                      {leg.routingWarning && (
                        <div style={{ fontSize: 11, color: '#B45309', background: '#FEF3C7', padding: '4px 8px', borderRadius: 6 }}>
                          {leg.routingWarning}
                        </div>
                      )}
                      {leg.previousGeometry && (
                        <button
                          type="button"
                          onClick={() =>
                            dispatch({ type: 'RESTORE_PREVIOUS_LEG_GEOMETRY', legId: leg.id })
                          }
                          style={{
                            alignSelf: 'flex-start',
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--active)',
                            fontSize: 11,
                            cursor: 'pointer',
                            padding: 0,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <RotateCcw size={12} />
                          <span>Restore previous geometry</span>
                        </button>
                      )}
                    </div>
                  )}
                </React.Fragment>
              );
            })}

            {/* Outro Slot */}
            <button
              type="button"
              onClick={() => openDialog({ type: 'media', target: { kind: 'outro' } })}
              style={{
                border: '1.5px dashed var(--border)',
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                padding: '9px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                fontSize: 12,
                color: 'var(--muted)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Film size={16} />
                <span>Outro media</span>
              </span>
              <span>{project.outro.length > 0 ? `${project.outro.length} item(s)` : '+ Add'}</span>
            </button>
          </div>

          {/* Phase B Sticky Footer */}
          <div
            style={{
              padding: 12,
              borderTop: '1px solid var(--border)',
              background: 'var(--bg-card)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`btn ${mapTool === 'add-stop' ? 'btn-primary' : ''}`}
                style={{ flex: 1, fontSize: 12 }}
                onClick={() => setMapTool(mapTool === 'add-stop' ? 'pan' : 'add-stop')}
              >
                <Plus size={15} />
                <span>Add stop</span>
              </button>
              <button
                type="button"
                className={`btn ${mapTool === 'draw-path' ? 'btn-primary' : ''}`}
                style={{ flex: 1, fontSize: 12 }}
                onClick={() => setMapTool(mapTool === 'draw-path' ? 'pan' : 'draw-path')}
              >
                <Spline size={15} />
                <span>Draw path</span>
              </button>
              <button
                type="button"
                className="btn"
                style={{ fontSize: 12 }}
                onClick={() => openDialog({ type: 'import', tab: 'ai' })}
                title="AI Itinerary Assistant"
              >
                <Sparkles size={15} color="var(--active)" />
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={onStartPreview}
              style={{ width: '100%', minHeight: 40, fontWeight: 600 }}
            >
              <Play size={16} />
              <span>Preview</span>
            </button>
          </div>
        </>
      )}
    </aside>
  );
};
