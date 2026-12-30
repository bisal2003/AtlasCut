import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Box,
  Car,
  Check,
  Circle,
  CircleAlert,
  CircleOff,
  CircleUserRound,
  CloudLightning,
  CloudRain,
  Crown,
  Download,
  Footprints,
  Music2,
  Plane,
  RefreshCw,
  Ship,
  Snowflake,
  Sparkles,
  TrainFront,
  Trash2,
  Upload,
  VolumeX,
} from 'lucide-react';
import {
  hasProAccess,
  Media,
  ModelScope,
  Point,
  WeatherKind,
} from '@travel-studio/project';
import {
  findSignRouteAttachments,
  formatDistance,
  MAX_IMPORT_BYTES,
  parseDeterministicItinerary,
  parseGoogleMapsUrl,
  ParsedTrackFile,
  parseTrackBuffer,
  PlaceCandidate,
  searchLocalPlaces,
  simplifyPath,
} from '@travel-studio/geo';
import {
  buildCameraProjection,
  exportVehicleGlbBytes,
  InteractivePicker3DHandle,
  mountVehiclePreview3D,
  registerCustomGlbBytes,
  resolveMapLibreStyleUrl,
  SIGN_CATALOG,
  validateGlbBuffer,
  VEHICLE_CATEGORY_LABELS,
  VEHICLE_MODELS,
  VehicleCategory,
} from '@travel-studio/render';
import { compileProject, sampleTimelineForProject } from '@travel-studio/timeline';
import type {
  ExportFps,
  ExportProgress,
  ExportResolution,
  ExportResult,
} from '@travel-studio/export';
import { checkExportEntitlement as _checkExportEntitlement } from '@travel-studio/project';
import { Modal } from './Modal';
import { useEditorStore } from '../store/editorStore';
import { BUILTIN_AUDIO_TRACKS, renderTrackToAudioBuffer } from '../audio/soundEngine';

function getExportDimensionsLocal(
  ratio: '16:9' | '9:16' | '1:1',
  resolution: ExportResolution,
): { width: number; height: number } {
  const shortMap: Record<ExportResolution, number> = { '720p': 720, '1080p': 1080, '1440p': 1440, '2160p': 2160 };
  const longMap: Record<ExportResolution, number> = { '720p': 1280, '1080p': 1920, '1440p': 2560, '2160p': 3840 };
  const s = shortMap[resolution];
  const l = longMap[resolution];
  if (ratio === '9:16') return { width: s, height: l };
  if (ratio === '1:1') return { width: s, height: s };
  return { width: l, height: s };
}

export const ActiveDialogHost: React.FC = () => {
  const { activeDialog, closeDialog } = useEditorStore();
  if (!activeDialog) return null;

  switch (activeDialog.type) {
    case 'model':
      return <ModelWeatherDialog legIndex={activeDialog.legIndex} onClose={closeDialog} />;
    case 'import':
      return (
        <ImportDialog
          initialTab={activeDialog.tab}
          initialText={activeDialog.initialText}
          onClose={closeDialog}
        />
      );
    case 'media':
      return <MediaDialog target={activeDialog.target} onClose={closeDialog} />;
    case 'audio':
      return <AudioDialog onClose={closeDialog} />;
    case 'export':
      return <ExportDialog onClose={closeDialog} />;
    case 'sign':
      return <SignEditDialog signId={activeDialog.signId} onClose={closeDialog} />;
    case 'feedback':
      return <FeedbackDialog onClose={closeDialog} />;
    case 'account':
      return <AccountDialog onClose={closeDialog} />;
  }
};

function VehicleIcon({ category, id }: { category: VehicleCategory; id: string }) {
  if (id === 'blank') return <Ban size={18} />;
  if (id === 'dot') return <Circle size={18} />;
  if (
    category === 'passenger-aircraft' ||
    category === 'private-jet' ||
    category === 'helicopter'
  ) {
    return <Plane size={18} />;
  }
  if (category === 'train') return <TrainFront size={18} />;
  if (category === 'cruise-ship' || category === 'boat') return <Ship size={18} />;
  if (category === 'walking-cycling') return <Footprints size={18} />;
  return <Car size={18} />;
}

const VEHICLE_SWATCHES = ['#FFFFFF', '#EF4444', '#2563C9', '#10B981', '#F59E0B', '#334155', '#0EA5E9'];

const ModelWeatherDialog: React.FC<{ legIndex: number; onClose: () => void }> = ({
  legIndex,
  onClose,
}) => {
  const { project, entitlements, dispatch, uploadAsset, assetRecords } =
    useEditorStore();
  const leg = project.legs[legIndex];
  const [category, setCategory] = useState<VehicleCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [scope, setScope] = useState<ModelScope>('current');
  const [glbStatus, setGlbStatus] = useState<string | null>(null);
  const [avatarZoom, setAvatarZoom] = useState(1);
  const [previewZoom, setPreviewZoom] = useState(1.0);
  const [previewLoading, setPreviewLoading] = useState(true);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewHandleRef = useRef<InteractivePicker3DHandle | null>(null);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return VEHICLE_MODELS.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (q && !m.name.toLowerCase().includes(q) && !m.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [category, searchQuery]);

  // Mount interactive Three.js 3D previewer & warm/cache GLB binary buffer
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || !leg) return;
    setPreviewLoading(true);
    const handle = mountVehiclePreview3D(
      el,
      leg.modelId,
      project.settings.vehicleColor,
    );
    previewHandleRef.current = handle;
    setPreviewLoading(false);
    return () => {
      handle?.dispose();
      previewHandleRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!leg) return;
    previewHandleRef.current?.setModel(
      leg.modelId,
      project.settings.vehicleColor,
      Math.max(0.5, Math.min(1.8, project.settings.vehicleScale)),
    );
    void exportVehicleGlbBytes(leg.modelId, project.settings.vehicleColor).catch(() => undefined);
  }, [leg?.modelId, project.settings.vehicleColor, project.settings.vehicleScale]);

  useEffect(() => {
    previewHandleRef.current?.setZoom(previewZoom);
  }, [previewZoom]);

  if (!leg) return null;

  const proUnlocked = hasProAccess(entitlements);

  const handleGlbUpload = async (file: File) => {
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = validateGlbBuffer(buf);
      if (!res.valid) {
        setGlbStatus(`GLB rejected: ${res.error}`);
        return;
      }
      const asset = await uploadAsset('glb', file);
      await registerCustomGlbBytes(asset.id, buf);
      dispatch({ type: 'SET_LEG_MODEL', legIndex, modelId: asset.id, scope });
      setGlbStatus(
        `Validated GLB "${asset.name}" (${res.meshCount ?? 0} meshes, normalized scale ${(res.bounds?.normalizedScale ?? 1).toFixed(2)}).`,
      );
    } catch (err) {
      setGlbStatus(err instanceof Error ? err.message : 'Failed to load GLB.');
    }
  };

  const handleAvatarUpload = async (file: File) => {
    const asset = await uploadAsset('avatar', file, {
      crop: { x: 0, y: 0, zoom: avatarZoom },
    });
    dispatch({
      type: 'SET_LEG_AVATARS',
      legIndex,
      avatarIds: [...leg.avatarIds, asset.id],
      scope,
    });
  };

  return (
    <Modal title="3D Vehicle Library, Avatar & Weather" maxWidth={620} onClose={onClose}>
      {/* Interactive 3D Three.js Stage + Weather + Zoom Controls */}
      <div
        style={{
          background: 'radial-gradient(circle at 50% 40%, #1E293B 0%, #0B1120 100%)',
          color: '#F8FAFC',
          borderRadius: 12,
          height: 196,
          position: 'relative',
          overflow: 'hidden',
          marginBottom: 12,
          border: '1px solid #334155',
        }}
      >
        <div
          ref={previewContainerRef}
          aria-label="Interactive 3D vehicle preview (drag to rotate)"
          style={{ width: '100%', height: '100%' }}
        />

        {previewLoading && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#94A3B8' }}>
            Loading 3D model…
          </div>
        )}

        <div style={{ position: 'absolute', top: 10, left: 12, pointerEvents: 'none' }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>
            {VEHICLE_MODELS.find((m) => m.id === leg.modelId)?.name ?? 'Custom 3D GLB'}
            {leg.avatarIds.length > 0 ? ` + ${leg.avatarIds.length} avatar(s)` : ''}
          </div>
          <div style={{ fontSize: 11, color: '#94A3B8' }}>
            Drag to rotate • Wheel or slider to zoom • Leg {legIndex + 1}
          </div>
        </div>

        <div
          style={{
            position: 'absolute',
            left: 12,
            bottom: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'rgba(15,23,42,0.78)',
            padding: '4px 10px',
            borderRadius: 10,
            border: '1px solid #334155',
          }}
        >
          <span style={{ fontSize: 11, color: '#CBD5E1' }}>Zoom</span>
          <input
            type="range"
            aria-label="3D preview zoom"
            min={0.6}
            max={1.9}
            step={0.05}
            value={previewZoom}
            onChange={(e) => setPreviewZoom(Number(e.target.value))}
            style={{ width: 78 }}
          />
        </div>

        <div
          style={{
            position: 'absolute',
            right: 10,
            bottom: 10,
            display: 'flex',
            gap: 4,
            background: 'rgba(15,23,42,0.78)',
            padding: 4,
            borderRadius: 10,
            border: '1px solid #334155',
          }}
        >
          {(
            [
              ['none', 'Clear', CircleOff],
              ['rain', 'Rain', CloudRain],
              ['snow', 'Snow', Snowflake],
              ['storm', 'Storm', CloudLightning],
            ] as Array<[WeatherKind, string, typeof CircleOff]>
          ).map(([wId, label, Icon]) => (
            <button
              key={wId}
              type="button"
              aria-label={`Weather ${label}`}
              title={label}
              onClick={() =>
                dispatch({
                  type: 'SET_LEG_WEATHER',
                  legIndex,
                  weather: wId,
                  scope,
                })
              }
              style={{
                minWidth: 32,
                minHeight: 32,
                borderRadius: 8,
                border: leg.weather === wId ? '1.5px solid #38BDF8' : '1px solid transparent',
                background: leg.weather === wId ? '#1E3A5F' : 'transparent',
                color: '#F8FAFC',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Icon size={16} />
            </button>
          ))}
        </div>
      </div>

      {/* Color & Size Customization Row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, padding: '8px 10px', borderRadius: 10, background: 'var(--bg-subtle)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Color</span>
          {VEHICLE_SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Vehicle color ${c}`}
              onClick={() => dispatch({ type: 'UPDATE_SETTINGS', patch: { vehicleColor: c } })}
              style={{
                width: 20,
                height: 20,
                borderRadius: '50%',
                background: c,
                border: project.settings.vehicleColor === c ? '2.5px solid var(--active)' : '1px solid var(--border)',
                cursor: 'pointer',
              }}
            />
          ))}
          <button
            type="button"
            className="pill"
            onClick={() => dispatch({ type: 'UPDATE_SETTINGS', patch: { vehicleColor: undefined } })}
            style={{ fontSize: 11, border: '1px solid var(--border)', cursor: 'pointer' }}
          >
            Default
          </button>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <span style={{ fontWeight: 600 }}>Size {project.settings.vehicleScale.toFixed(1)}×</span>
          <input
            type="range"
            aria-label="Vehicle size in picker"
            min={0.4}
            max={2.4}
            step={0.05}
            value={project.settings.vehicleScale}
            onChange={(e) =>
              dispatch({ type: 'UPDATE_SETTINGS', patch: { vehicleScale: Number(e.target.value) } })
            }
            style={{ width: 90 }}
          />
        </label>
      </div>

      {/* Search + Category Filter + Scope */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <input
          type="search"
          aria-label="Search 3D vehicles"
          placeholder="Search vehicles (aircraft, helicopter, train, ship…)"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            flex: 1,
            padding: '6px 10px',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'var(--bg-card)',
            fontSize: 12,
          }}
        />
        <select
          aria-label="Apply vehicle and weather scope"
          value={scope}
          onChange={(e) => setScope(e.target.value as ModelScope)}
          style={{
            padding: '4px 8px',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
            fontSize: 12,
          }}
        >
          <option value="current">Current leg only</option>
          <option value="following">Current through end</option>
          <option value="all">All legs</option>
        </select>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 12 }}>
        {VEHICLE_CATEGORY_LABELS.map(({ id: cat, label }) => (
          <button
            key={cat}
            type="button"
            className="pill"
            onClick={() => setCategory(cat)}
            style={{
              border: '1px solid var(--border)',
              cursor: 'pointer',
              fontSize: 11,
              background: category === cat ? 'var(--selected-fill)' : 'var(--bg-card)',
              borderColor: category === cat ? 'var(--active)' : 'var(--border)',
              color: category === cat ? 'var(--active)' : 'var(--muted)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 5-Column Tile Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: 8,
          maxHeight: 210,
          overflowY: 'auto',
          marginBottom: 14,
        }}
      >
        {filteredModels.map((m) => {
          const selected = leg.modelId === m.id;
          const locked = m.pro && !proUnlocked;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                dispatch({
                  type: 'SET_LEG_MODEL',
                  legIndex,
                  modelId: m.id,
                  scope,
                });
              }}
              style={{
                border: selected ? '2px solid var(--active)' : '1px solid var(--border)',
                background: selected ? 'var(--selected-fill)' : 'var(--bg-card)',
                borderRadius: 10,
                padding: '9px 4px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                cursor: 'pointer',
                position: 'relative',
              }}
            >
              {m.pro && (
                <Crown
                  size={12}
                  color={locked ? 'var(--pro)' : 'var(--active)'}
                  style={{ position: 'absolute', top: 4, right: 4 }}
                />
              )}
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: project.settings.vehicleColor || m.primaryColor,
                  color:
                    m.category === 'passenger-aircraft' ||
                    m.category === 'private-jet' ||
                    m.id === 'airliner'
                      ? '#1E293B'
                      : '#FFFFFF',
                  border: '1px solid var(--border)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <VehicleIcon category={m.category} id={m.id} />
              </span>
              <span style={{ fontSize: 11, fontWeight: selected ? 600 : 500, textAlign: 'center' }}>
                {m.name}
              </span>
            </button>
          );
        })}
      </div>

      {/* Custom GLB & Avatar Area */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div className="card" style={{ padding: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
            <Box size={15} />
            <span>Custom 3D GLB</span>
          </div>
          <label className="btn" style={{ width: '100%', fontSize: 12 }}>
            <Upload size={14} />
            <span>Validate & Load GLB</span>
            <input
              type="file"
              accept=".glb"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleGlbUpload(f);
              }}
            />
          </label>
          {glbStatus && (
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>{glbStatus}</div>
          )}
        </div>

        <div className="card" style={{ padding: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
            <CircleUserRound size={15} />
            <span>Circular Avatars ({leg.avatarIds.length})</span>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
            <label className="btn" style={{ flex: 1, fontSize: 12 }}>
              <Upload size={14} />
              <span>Add Avatar</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleAvatarUpload(f);
                }}
              />
            </label>
            {leg.avatarIds.length > 0 && (
              <button
                type="button"
                className="btn-icon"
                aria-label="Clear avatars on scope"
                onClick={() =>
                  dispatch({ type: 'SET_LEG_AVATARS', legIndex, avatarIds: [], scope })
                }
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
          <label style={{ fontSize: 11, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>Crop zoom</span>
            <input
              type="range"
              min={1}
              max={2.5}
              step={0.1}
              value={avatarZoom}
              onChange={(e) => setAvatarZoom(Number(e.target.value))}
              style={{ flex: 1 }}
            />
          </label>
          {leg.avatarIds.length > 0 && (
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
              Active: {leg.avatarIds.map((id) => assetRecords[id]?.name ?? id).join(', ')}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

const ImportDialog: React.FC<{
  initialTab: 'gpx' | 'google' | 'ai';
  initialText?: string;
  onClose: () => void;
}> = ({ initialTab, initialText, onClose }) => {
  const { project, dispatch, setLeftPhase } = useEditorStore();
  const [tab, setTab] = useState<'gpx' | 'google' | 'ai'>(initialTab);
  const [trackPreview, setTrackPreview] = useState<ParsedTrackFile | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);

  const [gmapsUrl, setGmapsUrl] = useState('');
  const [gmapsStops, setGmapsStops] = useState<string[]>([]);
  const [gmapsError, setGmapsError] = useState<string | null>(null);

  const [aiText, setAiText] = useState(initialText ?? '');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiItems, setAiItems] = useState<
    Array<{
      rawText: string;
      candidates: PlaceCandidate[];
      selectedIdx: number;
      suggestedMode: 'direct' | 'driving';
    }>
  >([]);

  const handleTrackFile = async (file: File) => {
    setTrackError(null);
    setTrackPreview(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setTrackError('File exceeds 50 MB limit.');
      return;
    }
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const parsed = parseTrackBuffer(file.name, buf);
      setTrackPreview(parsed);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Failed to parse track file.');
    }
  };

  const applyTrackImport = (mode: 'append' | 'replace') => {
    if (!trackPreview) return;
    const stopsInput: Array<{
      point: Point;
      name: string;
      label: string;
      iso2?: string;
    }> = [];
    const legPaths: Array<{ kind: 'track'; path: Point[] }> = [];

    if (trackPreview.segments.length > 0) {
      trackPreview.segments.forEach((seg, idx) => {
        const startPt = seg.points[0]!;
        const endPt = seg.points[seg.points.length - 1]!;
        if (idx === 0) {
          stopsInput.push({
            point: startPt,
            name: seg.name ? `${seg.name} Start` : 'Track Start',
            label: seg.name ? `${seg.name} Start` : 'Track Start',
          });
        } else {
          // Disconnected segment break: start of new segment gets its own stop;
          // connector leg between previous end and new start stays direct (never invents road!)
          stopsInput.push({
            point: startPt,
            name: seg.name ? `${seg.name} Start` : `Segment ${idx + 1} Start`,
            label: seg.name ? `${seg.name} Start` : `Segment ${idx + 1} Start`,
          });
          legPaths.push({ kind: 'track', path: [stopsInput[stopsInput.length - 2]!.point, startPt] });
        }
        stopsInput.push({
          point: endPt,
          name: seg.name ? `${seg.name} End` : `Segment ${idx + 1} End`,
          label: seg.name ? `${seg.name} End` : `Segment ${idx + 1} End`,
        });
        legPaths.push({ kind: 'track', path: simplifyPath(seg.points, 0.0001) });
      });
    } else {
      for (const wp of trackPreview.waypoints) {
        stopsInput.push({ point: wp.point, name: wp.name, label: wp.name });
      }
    }

    dispatch({
      type: 'APPLY_IMPORT',
      mode,
      stops: stopsInput,
      legPaths,
      title: trackPreview.title,
    });
    setLeftPhase('detail');
    onClose();
  };

  const handleParseGmaps = () => {
    const res = parseGoogleMapsUrl(gmapsUrl);
    if (!res.ok) {
      setGmapsError(res.error ?? 'Could not parse URL.');
      setGmapsStops([]);
      return;
    }
    setGmapsError(null);
    setGmapsStops(res.stops);
  };

  const applyGmapsImport = (mode: 'append' | 'replace') => {
    const resolved = gmapsStops
      .map((s) => searchLocalPlaces(s, 1)[0])
      .filter((c): c is PlaceCandidate => Boolean(c));
    if (resolved.length === 0) {
      setGmapsError('None of the extracted stop names matched the offline gazetteer.');
      return;
    }
    dispatch({
      type: 'APPLY_IMPORT',
      mode,
      stops: resolved.map((c) => ({
        placeId: c.providerId,
        point: c.point,
        name: c.name,
        label: c.name,
        country: c.country,
        iso2: c.iso2,
        regionId: c.regionId,
      })),
    });
    setLeftPhase('detail');
    onClose();
  };

  const handleParseItinerary = async () => {
    if (!aiText.trim()) return;
    setAiLoading(true);
    setAiNotice(null);
    try {
      const res = await fetch('/api/itinerary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: aiText }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          mode?: string;
          notice?: string;
          items?: Array<{
            rawText: string;
            candidates: PlaceCandidate[];
            suggestedMode: 'direct' | 'driving';
          }>;
        };
        if (data.items && data.items.length > 0) {
          setAiNotice(
            data.notice ??
              (data.mode === 'gemini-ai'
                ? 'Parsed with Gemini AI.'
                : 'Parsed deterministically.'),
          );
          setAiItems(
            data.items.map((item) => ({
              rawText: item.rawText,
              candidates: item.candidates,
              selectedIdx: 0,
              suggestedMode: item.suggestedMode,
            })),
          );
          return;
        }
      }
    } catch {
      // Fall through cleanly to offline parser
    } finally {
      setAiLoading(false);
    }
    const parsed = parseDeterministicItinerary(aiText);
    setAiNotice('Parsed offline with local place gazetteer.');
    setAiItems(
      parsed.map((p) => ({
        rawText: p.rawText,
        candidates: searchLocalPlaces(p.query, 4),
        selectedIdx: 0,
        suggestedMode: p.suggestedMode,
      })),
    );
  };

  const applyAiImport = (mode: 'append' | 'replace') => {
    const chosen = aiItems
      .map((item) => item.candidates[item.selectedIdx])
      .filter((c): c is PlaceCandidate => Boolean(c));
    if (chosen.length === 0) return;
    dispatch({
      type: 'APPLY_IMPORT',
      mode,
      stops: chosen.map((c) => ({
        placeId: c.providerId,
        point: c.point,
        name: c.name,
        label: c.name,
        country: c.country,
        iso2: c.iso2,
        regionId: c.regionId,
      })),
    });
    setLeftPhase('detail');
    onClose();
  };

  return (
    <Modal title="Import & Itinerary Assistant" maxWidth={526} onClose={onClose}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
        {(
          [
            ['gpx', 'GPX / KML / KMZ'],
            ['google', 'Google Maps Link'],
            ['ai', 'Itinerary Assistant'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="btn"
            onClick={() => setTab(id)}
            style={{
              flex: 1,
              fontSize: 12,
              background: tab === id ? 'var(--selected-fill)' : 'var(--bg-card)',
              borderColor: tab === id ? 'var(--active)' : 'var(--border)',
              color: tab === id ? 'var(--active)' : 'var(--ink)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'gpx' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label className="btn" style={{ padding: 18, borderStyle: 'dashed' }}>
            <Upload size={18} />
            <span>Choose .gpx, .kml, or .kmz (max 50 MB)</span>
            <input
              type="file"
              accept=".gpx,.kml,.kmz"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleTrackFile(f);
              }}
            />
          </label>

          {trackError && (
            <div style={{ padding: 10, borderRadius: 10, background: '#FEE2E2', color: '#991B1B', fontSize: 12 }}>
              {trackError}
            </div>
          )}

          {trackPreview && (
            <div className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 600 }}>
                {trackPreview.title || 'Parsed Track Preview'} ({trackPreview.format.toUpperCase()})
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                Segments: {trackPreview.segments.length} • Segment breaks: {trackPreview.segmentBreakCount} • Points: {trackPreview.pointCount} • Distance: {formatDistance(trackPreview.totalDistanceM, 'km')}
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                Bounds: [{trackPreview.bounds.map((n) => n.toFixed(2)).join(', ')}]
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                {project.stops.length > 0 && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => applyTrackImport('append')}
                  >
                    Append to trip
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => applyTrackImport('replace')}
                >
                  Replace trip
                </button>
                <button type="button" className="btn" onClick={onClose}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'google' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input
            type="url"
            placeholder="https://www.google.com/maps/dir/London/Paris/Rome"
            value={gmapsUrl}
            onChange={(e) => setGmapsUrl(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
            }}
          />
          <button type="button" className="btn btn-primary" onClick={handleParseGmaps}>
            Extract stops from link
          </button>

          {gmapsError && (
            <div style={{ padding: 10, borderRadius: 10, background: '#FEF3C7', color: '#92400E', fontSize: 12 }}>
              {gmapsError}
            </div>
          )}

          {gmapsStops.length > 0 && (
            <div className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 600, fontSize: 13 }}>Review & adjust extracted stops</div>
              {gmapsStops.map((s, idx) => (
                <input
                  key={idx}
                  type="text"
                  value={s}
                  onChange={(e) => {
                    const next = [...gmapsStops];
                    next[idx] = e.target.value;
                    setGmapsStops(next);
                  }}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-subtle)',
                  }}
                />
              ))}
              <div style={{ display: 'flex', gap: 8 }}>
                {project.stops.length > 0 && (
                  <button type="button" className="btn" onClick={() => applyGmapsImport('append')}>
                    Append
                  </button>
                )}
                <button type="button" className="btn btn-primary" onClick={() => applyGmapsImport('replace')}>
                  Replace trip
                </button>
                <button type="button" className="btn" onClick={onClose}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'ai' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            {aiNotice ?? 'Paste any travel itinerary or prose description; stops are resolved for your review before editing.'}
          </div>
          <textarea
            rows={4}
            placeholder="e.g.&#10;Fly from London to Tokyo, bullet train to Kyoto, then drive to Osaka"
            value={aiText}
            onChange={(e) => setAiText(e.target.value)}
            style={{
              width: '100%',
              padding: 10,
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={aiLoading || !aiText.trim()}
            onClick={() => void handleParseItinerary()}
          >
            <Sparkles size={16} />
            <span>{aiLoading ? 'Extracting itinerary...' : 'Parse & Resolve Places'}</span>
          </button>

          {aiItems.length > 0 && (
            <div className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {aiItems.map((item, idx) => (
                <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{item.rawText}</span>
                  {item.candidates.length > 0 ? (
                    <select
                      aria-label={`Select place for ${item.rawText}`}
                      value={item.selectedIdx}
                      onChange={(e) => {
                        const next = [...aiItems];
                        next[idx] = { ...next[idx]!, selectedIdx: Number(e.target.value) };
                        setAiItems(next);
                      }}
                      style={{
                        padding: '4px 8px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--bg-subtle)',
                        fontSize: 12,
                      }}
                    >
                      {item.candidates.map((c, ci) => (
                        <option key={c.providerId} value={ci}>
                          {c.name}, {c.country}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span style={{ fontSize: 11, color: 'var(--danger)' }}>No match</span>
                  )}
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                {project.stops.length > 0 && (
                  <button type="button" className="btn" onClick={() => applyAiImport('append')}>
                    Append
                  </button>
                )}
                <button type="button" className="btn btn-primary" onClick={() => applyAiImport('replace')}>
                  Apply itinerary
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

const MediaDialog: React.FC<{
  target: { kind: 'intro' | 'outro' } | { kind: 'stop'; stopId: string };
  onClose: () => void;
}> = ({ target, onClose }) => {
  const { project, dispatch, uploadAsset, assetRecords } = useEditorStore();
  const [error, setError] = useState<string | null>(null);

  const stopIndex =
    target.kind === 'stop'
      ? project.stops.findIndex((s) => s.id === target.stopId)
      : -1;
  const isLastStop =
    target.kind === 'stop' && stopIndex === project.stops.length - 1;

  const list: Media[] =
    target.kind === 'intro'
      ? project.intro
      : target.kind === 'outro'
        ? project.outro
        : project.stops[stopIndex]?.media ?? [];

  const stopIdTarget = target.kind === 'stop' ? target.stopId : null;
  const updateList = (next: Media[]) => {
    try {
      setError(null);
      if (target.kind === 'intro') {
        dispatch({ type: 'SET_INTRO_MEDIA', media: next });
      } else if (target.kind === 'outro') {
        dispatch({ type: 'SET_OUTRO_MEDIA', media: next });
      } else if (stopIdTarget) {
        dispatch({ type: 'SET_STOP_MEDIA', stopId: stopIdTarget, media: next });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media validation error.');
    }
  };

  const handleUploadPhoto = async (file: File) => {
    setError(null);
    const photos = list.filter((m) => m.kind === 'photo');
    if (target.kind === 'stop' && photos.length >= 8) {
      setError('Maximum 8 photos per stop.');
      return;
    }
    const asset = await uploadAsset('image', file);
    const item: Media = {
      assetId: asset.id,
      kind: 'photo',
      startMs: 0,
      endMs: 1800,
      timing: 'hold',
      layout: 'photo',
      anchor: 'auto',
      zoom: 1,
      effect: 'fade',
    };
    updateList([...list, item]);
  };

  const handleUploadVideo = async (file: File) => {
    setError(null);
    const videos = list.filter((m) => m.kind === 'video');
    if (target.kind === 'stop' && videos.length >= 3) {
      setError('Maximum 3 Pro clips per stop.');
      return;
    }
    const asset = await uploadAsset('video', file);
    const maxEnd = Math.min(30000, Math.max(1000, asset.durationMs ?? 5000));
    const item: Media = {
      assetId: asset.id,
      kind: 'video',
      startMs: 0,
      endMs: maxEnd,
      timing: 'hold',
      layout: isLastStop || target.kind !== 'stop' ? 'full' : 'pip',
      anchor: 2,
      zoom: 1,
    };
    updateList([...list, item]);
  };

  const validBlendEdges: Array<NonNullable<Media['edge']>> =
    project.settings.ratio === '16:9'
      ? ['left', 'right']
      : project.settings.ratio === '9:16'
        ? ['top', 'bottom']
        : ['left', 'right', 'top', 'bottom'];

  return (
    <Modal
      title={
        target.kind === 'intro'
          ? 'Intro Media'
          : target.kind === 'outro'
            ? 'Outro Media'
            : `Stop Media (${project.stops[stopIndex]?.label || 'Stop'})`
      }
      maxWidth={526}
      onClose={onClose}
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <label className="btn" style={{ flex: 1 }}>
          <Upload size={15} />
          <span>Add Photo (JPEG/PNG/WebP)</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadPhoto(f);
            }}
          />
        </label>
        <label className="btn" style={{ flex: 1 }}>
          <Upload size={15} />
          <span>Add Clip (MP4/WebM)</span>
          <input
            type="file"
            accept="video/mp4,video/webm"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadVideo(f);
            }}
          />
        </label>
      </div>

      {error && (
        <div style={{ padding: 8, borderRadius: 8, background: '#FEE2E2', color: '#991B1B', fontSize: 12, marginBottom: 10 }}>
          {error}
        </div>
      )}

      {list.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>
          No media added to this slot yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {list.map((m, idx) => {
            const rec = assetRecords[m.assetId];
            return (
              <div key={`${m.assetId}-${idx}`} className="card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>
                    {m.kind === 'photo' ? 'Photo' : 'Video'}: {rec?.name ?? m.assetId}
                  </strong>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={`Remove media ${idx + 1}`}
                    onClick={() => updateList(list.filter((_, i) => i !== idx))}
                    style={{ minWidth: 28, minHeight: 28 }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                {m.kind === 'video' && (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <label style={{ fontSize: 11 }}>
                        Timing
                        <select
                          value={m.timing}
                          onChange={(e) => {
                            const val = e.target.value as 'hold' | 'travel';
                            if (val === 'travel' && isLastStop) {
                              setError('Last stop has no following leg; use At-stop hold playback.');
                              return;
                            }
                            const next = [...list];
                            next[idx] = { ...m, timing: val };
                            updateList(next);
                          }}
                          style={{ width: '100%', padding: 4, borderRadius: 6, border: '1px solid var(--border)', marginTop: 2 }}
                        >
                          <option value="hold">At stop (freeze)</option>
                          <option value="travel" disabled={isLastStop || target.kind !== 'stop'}>
                            During trip {isLastStop ? '(requires following leg)' : ''}
                          </option>
                        </select>
                      </label>

                      <label style={{ fontSize: 11 }}>
                        Layout
                        <select
                          value={m.layout}
                          onChange={(e) => {
                            const layout = e.target.value as Media['layout'];
                            const next = [...list];
                            next[idx] = {
                              ...m,
                              layout,
                              edge: layout === 'blend' ? validBlendEdges[0] : m.edge,
                            };
                            updateList(next);
                          }}
                          style={{ width: '100%', padding: 4, borderRadius: 6, border: '1px solid var(--border)', marginTop: 2 }}
                        >
                          {m.timing === 'hold' && <option value="full">Full screen</option>}
                          <option value="pip">Picture-in-picture</option>
                          {m.timing === 'travel' && <option value="blend">Split blend</option>}
                        </select>
                      </label>
                    </div>

                    {m.layout === 'blend' && (
                      <label style={{ fontSize: 11 }}>
                        Blend edge ({project.settings.ratio})
                        <select
                          value={m.edge ?? validBlendEdges[0]}
                          onChange={(e) => {
                            const next = [...list];
                            next[idx] = { ...m, edge: e.target.value as Media['edge'] };
                            updateList(next);
                          }}
                          style={{ width: '100%', padding: 4, borderRadius: 6, border: '1px solid var(--border)', marginTop: 2 }}
                        >
                          {validBlendEdges.map((edge) => (
                            <option key={edge} value={edge}>
                              {edge}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <div style={{ display: 'flex', gap: 8, fontSize: 11 }}>
                      <label style={{ flex: 1 }}>
                        Start (s)
                        <input
                          type="number"
                          min={0}
                          max={29.9}
                          step={0.1}
                          value={(m.startMs / 1000).toFixed(1)}
                          onChange={(e) => {
                            const startMs = Math.max(0, Number(e.target.value) * 1000);
                            const endMs = Math.max(startMs + 100, Math.min(startMs + 30000, m.endMs));
                            const next = [...list];
                            next[idx] = { ...m, startMs, endMs };
                            updateList(next);
                          }}
                          style={{ width: '100%', padding: 4, borderRadius: 6, border: '1px solid var(--border)' }}
                        />
                      </label>
                      <label style={{ flex: 1 }}>
                        End (s, max 30s)
                        <input
                          type="number"
                          min={0.1}
                          max={30}
                          step={0.1}
                          value={(m.endMs / 1000).toFixed(1)}
                          onChange={(e) => {
                            const endMs = Math.max(m.startMs + 100, Math.min(m.startMs + 30000, Number(e.target.value) * 1000));
                            const next = [...list];
                            next[idx] = { ...m, endMs };
                            updateList(next);
                          }}
                          style={{ width: '100%', padding: 4, borderRadius: 6, border: '1px solid var(--border)' }}
                        />
                      </label>
                    </div>
                  </>
                )}

                {m.kind === 'photo' && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <label style={{ flex: 1, fontSize: 11 }}>
                      Anchor
                      <select
                        value={String(m.anchor)}
                        onChange={(e) => {
                          const val = e.target.value === 'auto' ? 'auto' : (Number(e.target.value) as Media['anchor']);
                          const next = [...list];
                          next[idx] = { ...m, anchor: val };
                          updateList(next);
                        }}
                        style={{ width: '100%', padding: 4, borderRadius: 6, border: '1px solid var(--border)' }}
                      >
                        <option value="auto">Auto above stop</option>
                        <option value="0">Top-Left</option>
                        <option value="1">Top-Center</option>
                        <option value="2">Top-Right</option>
                        <option value="4">Center</option>
                        <option value="6">Bottom-Left</option>
                        <option value="8">Bottom-Right</option>
                      </select>
                    </label>
                    <label style={{ flex: 1, fontSize: 11 }}>
                      Duration (s)
                      <input
                        type="number"
                        min={0.5}
                        max={12}
                        step={0.2}
                        value={((m.endMs - m.startMs) / 1000).toFixed(1)}
                        onChange={(e) => {
                          const durMs = Math.max(400, Number(e.target.value) * 1000);
                          const next = [...list];
                          next[idx] = { ...m, endMs: m.startMs + durMs };
                          updateList(next);
                        }}
                        style={{ width: '100%', padding: 4, borderRadius: 6, border: '1px solid var(--border)' }}
                      />
                    </label>
                  </div>
                )}

                {/* Polished Media Transition Controls (Photo & Video) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, paddingTop: 6, borderTop: '1px dashed var(--border)' }}>
                  <label style={{ fontSize: 11 }}>
                    Transition
                    <select
                      aria-label={`Media transition ${idx + 1}`}
                      value={m.transition ?? 'fade'}
                      onChange={(e) => {
                        const next = [...list];
                        next[idx] = { ...m, transition: e.target.value as Media['transition'] };
                        updateList(next);
                      }}
                      style={{ width: '100%', padding: 4, borderRadius: 6, border: '1px solid var(--border)', marginTop: 2 }}
                    >
                      <option value="fade">Fade In/Out</option>
                      <option value="crossfade">Cross Dissolve</option>
                      <option value="split">Split Screen</option>
                      <option value="blend">Edge Blend</option>
                      <option value="slide">Slide</option>
                      <option value="zoom">Smooth Zoom</option>
                      <option value="ken-burns">Pan & Zoom</option>
                      <option value="fullscreen">Full-Screen Reveal</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 11 }}>
                    Easing
                    <select
                      aria-label={`Media easing ${idx + 1}`}
                      value={m.easing ?? 'ease-in-out'}
                      onChange={(e) => {
                        const next = [...list];
                        next[idx] = { ...m, easing: e.target.value as Media['easing'] };
                        updateList(next);
                      }}
                      style={{ width: '100%', padding: 4, borderRadius: 6, border: '1px solid var(--border)', marginTop: 2 }}
                    >
                      <option value="ease-in-out">Ease In/Out</option>
                      <option value="cubic-out">Cubic Out</option>
                      <option value="linear">Linear</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 11 }}>
                    Trans. ms ({m.transitionDurationMs ?? 450})
                    <input
                      type="range"
                      min={100}
                      max={2000}
                      step={50}
                      value={m.transitionDurationMs ?? 450}
                      onChange={(e) => {
                        const next = [...list];
                        next[idx] = { ...m, transitionDurationMs: Number(e.target.value) };
                        updateList(next);
                      }}
                      style={{ width: '100%', marginTop: 6 }}
                    />
                  </label>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ fontSize: 11 }}>
                    Opacity ({Math.round((m.opacity ?? 1) * 100)}%)
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={m.opacity ?? 1}
                      onChange={(e) => {
                        const next = [...list];
                        next[idx] = { ...m, opacity: Number(e.target.value) };
                        updateList(next);
                      }}
                      style={{ width: '100%' }}
                    />
                  </label>
                  <label style={{ fontSize: 11 }}>
                    Zoom ({(m.zoom ?? 1).toFixed(1)}×)
                    <input
                      type="range"
                      min={1}
                      max={2.5}
                      step={0.1}
                      value={m.zoom ?? 1}
                      onChange={(e) => {
                        const next = [...list];
                        next[idx] = { ...m, zoom: Number(e.target.value) };
                        updateList(next);
                      }}
                      style={{ width: '100%' }}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
};

const AudioDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { project, entitlements, dispatch, uploadAsset } = useEditorStore();
  const [error, setError] = useState<string | null>(null);
  const proUnlocked = hasProAccess(entitlements);

  const handleAudioUpload = async (file: File) => {
    setError(null);
    if (file.size > entitlements.maxAudioBytes) {
      setError('Audio file exceeds 15 MB limit.');
      return;
    }
    const asset = await uploadAsset('audio', file);
    dispatch({ type: 'UPDATE_SETTINGS', patch: { audioId: asset.id } });
  };

  return (
    <Modal title="Soundtrack" maxWidth={460} onClose={onClose}>
      <p style={{ marginTop: 0, fontSize: 12, color: 'var(--muted)' }}>
        Projects start silent. Built-in tracks are original CC0 WebAudio synthesis.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
        <button
          type="button"
          className="btn"
          onClick={() => dispatch({ type: 'UPDATE_SETTINGS', patch: { audioId: undefined } })}
          style={{
            justifyContent: 'space-between',
            background: !project.settings.audioId ? 'var(--selected-fill)' : 'var(--bg-card)',
            borderColor: !project.settings.audioId ? 'var(--active)' : 'var(--border)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <VolumeX size={16} />
            <span>Off (Silent)</span>
          </span>
          {!project.settings.audioId && <Check size={16} color="var(--active)" />}
        </button>

        {BUILTIN_AUDIO_TRACKS.map((tr) => {
          const selected = project.settings.audioId === tr.id;
          return (
            <button
              key={tr.id}
              type="button"
              className="btn"
              onClick={() => dispatch({ type: 'UPDATE_SETTINGS', patch: { audioId: tr.id } })}
              style={{
                justifyContent: 'space-between',
                background: selected ? 'var(--selected-fill)' : 'var(--bg-card)',
                borderColor: selected ? 'var(--active)' : 'var(--border)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Music2 size={16} color="var(--active)" />
                <span>
                  <strong>{tr.title}</strong>{' '}
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                    ({tr.category} • {tr.durationSec}s)
                  </span>
                </span>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {tr.pro && !proUnlocked && <Crown size={14} color="var(--pro)" />}
                {selected && <Check size={16} color="var(--active)" />}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div style={{ padding: 8, borderRadius: 8, background: '#FEE2E2', color: '#991B1B', fontSize: 12, marginBottom: 8 }}>
          {error}
        </div>
      )}

      <label className="btn" style={{ width: '100%' }}>
        <Upload size={15} />
        <span>Upload own MP3 / M4A / WAV (max 15 MB)</span>
        <input
          type="file"
          accept=".mp3,.m4a,.wav,audio/*"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleAudioUpload(f);
          }}
        />
      </label>
    </Modal>
  );
};

const SignEditDialog: React.FC<{ signId: string; onClose: () => void }> = ({
  signId,
  onClose,
}) => {
  const { project, dispatch } = useEditorStore();
  const sign = project.signs.find((s) => s.id === signId);
  if (!sign) return null;

  const routeCandidates = useMemo(
    () => findSignRouteAttachments(sign.point, project.legs),
    [sign.point, project.legs],
  );
  const nearestDistKm = routeCandidates[0]
    ? routeCandidates[0].distanceFromRouteM / 1000
    : null;

  return (
    <Modal title="Edit Map Sign" maxWidth={420} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label style={{ fontSize: 12 }}>
          Title
          <input
            type="text"
            value={sign.title ?? ''}
            placeholder="Sign title"
            onChange={(e) =>
              dispatch({ type: 'UPDATE_SIGN', signId, patch: { title: e.target.value } })
            }
            style={{ width: '100%', padding: '7px 9px', borderRadius: 8, border: '1px solid var(--border)', marginTop: 4 }}
          />
        </label>

        <label style={{ fontSize: 12 }}>
          Subtitle
          <input
            type="text"
            value={sign.subtitle ?? ''}
            placeholder="Optional subtitle"
            onChange={(e) =>
              dispatch({ type: 'UPDATE_SIGN', signId, patch: { subtitle: e.target.value } })
            }
            style={{ width: '100%', padding: '7px 9px', borderRadius: 8, border: '1px solid var(--border)', marginTop: 4 }}
          />
        </label>

        <div style={{ display: 'flex', gap: 10 }}>
          <label style={{ flex: 1, fontSize: 12 }}>
            Visibility
            <select
              value={sign.show}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_SIGN',
                  signId,
                  patch: { show: e.target.value as 'always' | 'passed' | 'passing' },
                })
              }
              style={{ width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--border)', marginTop: 4 }}
            >
              <option value="always">Always</option>
              <option value="passing">While passing</option>
              <option value="passed">Once passed</option>
            </select>
          </label>
          <label style={{ fontSize: 12 }}>
            Color
            <input
              type="color"
              value={
                sign.color ??
                SIGN_CATALOG.find((c) => c.style === sign.style)?.defaultColor ??
                '#2563C9'
              }
              onChange={(e) =>
                dispatch({ type: 'UPDATE_SIGN', signId, patch: { color: e.target.value } })
              }
              style={{ display: 'block', width: 48, height: 34, marginTop: 4, border: 'none' }}
            />
          </label>
        </div>

        {routeCandidates.length > 0 && (
          <label style={{ fontSize: 12 }}>
            Route pass attachment
            <select
              value={sign.attachment?.legId ?? ''}
              onChange={(e) => {
                const chosen = routeCandidates.find((c) => c.legId === e.target.value);
                dispatch({
                  type: 'UPDATE_SIGN',
                  signId,
                  patch: {
                    attachment: chosen
                      ? { legId: chosen.legId, fraction: chosen.fraction }
                      : undefined,
                  },
                });
              }}
              style={{ width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--border)', marginTop: 4 }}
            >
              {routeCandidates.map((c) => (
                <option key={c.legId} value={c.legId}>
                  Leg {c.legIndex + 1} ({Math.round(c.fraction * 100)}% along • {(c.distanceFromRouteM / 1000).toFixed(1)} km away)
                </option>
              ))}
            </select>
          </label>
        )}

        {nearestDistKm !== null && nearestDistKm > 50 && (
          <div style={{ fontSize: 11, color: '#B45309', background: '#FEF3C7', padding: '6px 8px', borderRadius: 8 }}>
            Sign is {nearestDistKm.toFixed(0)} km from the nearest leg.
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
          <button
            type="button"
            className="btn"
            style={{ color: 'var(--danger)' }}
            onClick={() => {
              dispatch({ type: 'REMOVE_SIGN', signId });
              onClose();
            }}
          >
            <Trash2 size={14} />
            <span>Delete sign</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
};

const ExportDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    project,
    plan,
    entitlements,
    decodedMedia,
    reducedMotion,
    codecUnavailableSimulated,
    dispatch,
    toggleDevProUnlock,
  } = useEditorStore();

  const [resolution, setResolution] = useState<ExportResolution>('720p');
  const [fps, setFps] = useState<ExportFps>(30);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const dims = getExportDimensionsLocal(project.settings.ratio, resolution);
  const access = _checkExportEntitlement(entitlements, {
    resolution,
    fps,
    hideLogo: project.settings.hideLogo,
    usesProFeatures: Boolean(project.settings.audioId),
  });

  const handleStartExport = async () => {
    setError(null);
    setResult(null);
    if (codecUnavailableSimulated) {
      setError('H.264/AVC WebCodecs encoder is unavailable (simulated failure).');
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    let exportMapHost: HTMLDivElement | null = null;
    let exportMap: import('maplibre-gl').Map | null = null;

    try {
      const [{ default: maplibregl }, { exportProjectToMp4 }] = await Promise.all([
        import('maplibre-gl'),
        import('@travel-studio/export'),
      ]);
      const { backendTilesEnabled, webglUnavailableSimulated } = useEditorStore.getState();
      const styleUrl =
        backendTilesEnabled &&
        !webglUnavailableSimulated
          ? resolveMapLibreStyleUrl(
              project.settings.styleId,
              true,
              project.settings.terrain,
              project.settings.terrainExaggeration ?? 1.5,
            )
          : null;

      let prepareBasemap:
        | ((timeMs: number, width: number, height: number) => Promise<CanvasImageSource | undefined>)
        | undefined;
      let getProjectGround:
        | (() => ((p: Point) => { x: number; y: number } | null) | undefined)
        | undefined;
      let activeCamModeForFrame: string = project.settings.mode;

      if (styleUrl) {
        exportMapHost = document.createElement('div');
        exportMapHost.style.position = 'fixed';
        exportMapHost.style.left = '0px';
        exportMapHost.style.top = '0px';
        exportMapHost.style.width = `${dims.width}px`;
        exportMapHost.style.height = `${dims.height}px`;
        exportMapHost.style.opacity = '0.001';
        exportMapHost.style.pointerEvents = 'none';
        exportMapHost.style.zIndex = '-1';
        document.body.appendChild(exportMapHost);

        try {
          const snapPlan = compileProject(project);
          const initSample = sampleTimelineForProject(project, snapPlan, 0);
          const initCam = buildCameraProjection(snapPlan, initSample, dims.width, dims.height);

          exportMap = new maplibregl.Map({
            container: exportMapHost,
            style: styleUrl,
            center: initCam.mapView ? [initCam.mapView.centerLng, initCam.mapView.centerLat] : [0, 20],
            zoom: initCam.mapView?.zoom ?? 2,
            pitch: initCam.mapView?.pitch ?? 0,
            bearing: initCam.mapView?.bearing ?? 0,
            interactive: false,
            attributionControl: false,
            fadeDuration: 0,
            canvasContextAttributes: { preserveDrawingBuffer: true },
          });

          await new Promise<void>((resolve) => {
            const t = window.setTimeout(() => resolve(), 6000);
            exportMap?.once('load', () => {
              window.clearTimeout(t);
              resolve();
            });
            exportMap?.once('error', () => {
              window.clearTimeout(t);
              resolve();
            });
          });

          let lastZoom = initCam.mapView?.zoom ?? 2;
          let lastLng = initCam.mapView?.centerLng ?? 0;
          let lastLat = initCam.mapView?.centerLat ?? 20;
          let appliedProj = '';
          let appliedTerrain = false;

          prepareBasemap = async (timeMs, w, h) => {
            if (!exportMap) return undefined;
            const s = sampleTimelineForProject(project, snapPlan, timeMs);
            const cam = buildCameraProjection(snapPlan, s, w, h);
            activeCamModeForFrame = cam.mode;
            if (!cam.mapView || cam.mode === 'globe') return undefined;

            if (appliedProj !== 'mercator' && exportMap.isStyleLoaded() && typeof exportMap.setProjection === 'function') {
              try {
                exportMap.setProjection({ type: 'mercator' });
                appliedProj = 'mercator';
              } catch {
                // ignore
              }
            }
            if (!appliedTerrain && project.settings.terrain && exportMap.isStyleLoaded() && exportMap.getSource('atlascut-terrain')) {
              try {
                exportMap.setTerrain({
                  source: 'atlascut-terrain',
                  exaggeration: project.settings.terrainExaggeration ?? 1.5,
                });
                appliedTerrain = true;
              } catch {
                // ignore
              }
            }

            exportMap.jumpTo({
              center: [cam.mapView.centerLng, cam.mapView.centerLat],
              zoom: cam.mapView.zoom,
              pitch: cam.mapView.pitch,
              bearing: cam.mapView.bearing,
            });
            exportMap.triggerRepaint();

            const movedFar =
              Math.abs(cam.mapView.zoom - lastZoom) > 0.08 ||
              Math.hypot(cam.mapView.centerLng - lastLng, cam.mapView.centerLat - lastLat) > 0.8;
            lastZoom = cam.mapView.zoom;
            lastLng = cam.mapView.centerLng;
            lastLat = cam.mapView.centerLat;

            // Always wait for MapLibre WebGL render/idle pass so basemap never lags behind 3D overlays
            await new Promise<void>((resolve) => {
              if (!exportMap) return resolve();
              const needsIdle = movedFar || !exportMap.areTilesLoaded();
              const t = window.setTimeout(() => resolve(), needsIdle ? 2500 : 350);
              const done = () => {
                window.clearTimeout(t);
                resolve();
              };
              if (needsIdle) {
                exportMap.once('idle', done);
              } else {
                exportMap.once('render', done);
              }
              exportMap.triggerRepaint();
            });
            return exportMap.getCanvas();
          };

          getProjectGround = () => {
            if (!exportMap || activeCamModeForFrame !== 'flyover') {
              return undefined;
            }
            const m = exportMap;
            return (pt: Point) => {
              const px = m.project([pt[0], pt[1]]);
              return Number.isFinite(px.x) && Number.isFinite(px.y)
                ? { x: px.x, y: px.y }
                : null;
            };
          };
        } catch {
          prepareBasemap = undefined;
          getProjectGround = undefined;
        }
      }

      const audioBuf = project.settings.audioId
        ? await renderTrackToAudioBuffer(
            project.settings.audioId,
            Math.max(1, plan.totalDurationMs / 1000),
          )
        : null;

      const res = await exportProjectToMp4({
        project,
        resolution,
        fps,
        entitlements,
        mediaSources: decodedMedia,
        audioBuffer: audioBuf,
        reducedMotion,
        prepareBasemap,
        getProjectGround,
        signal: ctrl.signal,
        onProgress: setProgress,
      });
      setResult(res);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setError(err instanceof Error ? err.message : 'Export failed.');
      }
    } finally {
      exportMap?.remove();
      exportMapHost?.remove();
      abortRef.current = null;
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(project.title || 'atlascut-journey').replace(/[^\w-]+/g, '_')}_${result.width}x${result.height}.mp4`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const isRunning =
    progress !== null &&
    progress.stage !== 'done' &&
    progress.stage !== 'error' &&
    progress.stage !== 'cancelled';

  return (
    <Modal title="Export MP4 Video" maxWidth={480} onClose={() => {
      abortRef.current?.abort();
      onClose();
    }}>
      {/* Aspect Ratio */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>Aspect ratio</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {(
            [
              ['16:9', 'Landscape (16:9)'],
              ['9:16', 'Portrait (9:16)'],
              ['1:1', 'Square (1:1)'],
            ] as const
          ).map(([r, label]) => (
            <button
              key={r}
              type="button"
              className="btn"
              disabled={isRunning}
              onClick={() => dispatch({ type: 'UPDATE_SETTINGS', patch: { ratio: r } })}
              style={{
                fontSize: 12,
                background: project.settings.ratio === r ? 'var(--selected-fill)' : 'var(--bg-card)',
                borderColor: project.settings.ratio === r ? 'var(--active)' : 'var(--border)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Resolution 2-column grid */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>Resolution</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {(
            [
              ['720p', '720p', 'With watermark'],
              ['1080p', '1080p', 'No watermark'],
              ['1440p', '2K', 'No watermark'],
              ['2160p', '4K', 'No watermark'],
            ] as Array<[ExportResolution, string, string]>
          ).map(([res, title, sub]) => {
            const d = getExportDimensionsLocal(project.settings.ratio, res);
            const selected = resolution === res;
            return (
              <button
                key={res}
                type="button"
                className="btn"
                disabled={isRunning}
                onClick={() => setResolution(res)}
                style={{
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  padding: '8px 10px',
                  background: selected ? 'var(--selected-fill)' : 'var(--bg-card)',
                  borderColor: selected ? 'var(--active)' : 'var(--border)',
                }}
              >
                <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{title}</strong>
                  {res !== '720p' && <Crown size={13} color="var(--pro)" />}
                </div>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {d.width} × {d.height}<br/>{sub}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Frame Rate */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>Frame rate</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {([30, 50, 60] as ExportFps[]).map((f) => (
            <button
              key={f}
              type="button"
              className="btn"
              disabled={isRunning}
              onClick={() => setFps(f)}
              style={{
                background: fps === f ? 'var(--selected-fill)' : 'var(--bg-card)',
                borderColor: fps === f ? 'var(--active)' : 'var(--border)',
              }}
            >
              <span>{f} FPS</span>
              {f !== 30 && <Crown size={13} color="var(--pro)" />}
            </button>
          ))}
        </div>
      </div>

      {!access.allowed && (
        <div className="card" style={{ padding: 10, background: '#FFF8E6', borderColor: '#F6AF00', marginBottom: 12, fontSize: 12 }}>
          <div style={{ fontWeight: 600, color: '#92400E' }}>{access.reason}</div>
          {import.meta.env.DEV && <div style={{ marginTop: 6, display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-pro" onClick={toggleDevProUnlock} style={{ fontSize: 12 }}>
              Enable Dev All-Unlocked Mode
            </button>
          </div>}
        </div>
      )}

      {progress && (
        <div className="card" style={{ padding: 12, marginBottom: 12, background: 'var(--bg-subtle)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
            <strong>{progress.message}</strong>
            <span>{progress.percent}%</span>
          </div>
          <div style={{ height: 8, borderRadius: 99, background: 'var(--border)', overflow: 'hidden' }}>
            <div style={{ width: `${progress.percent}%`, height: '100%', background: 'var(--active)', transition: 'width 0.1s linear' }} />
          </div>
        </div>
      )}

      {error && (
        <div style={{ padding: 10, borderRadius: 10, background: '#FEE2E2', color: '#991B1B', fontSize: 12, marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <CircleAlert size={15} />
            <span>{error}</span>
          </span>
          <button type="button" className="btn" onClick={() => void handleStartExport()} style={{ fontSize: 12 }}>
            <RefreshCw size={13} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {result && (
        <div className="card" style={{ padding: 12, background: '#ECFDF5', borderColor: '#10B981', marginBottom: 12, fontSize: 12 }}>
          <div style={{ fontWeight: 600, color: '#065F46' }}>MP4 ready to download</div>
          <div style={{ color: '#047857', marginTop: 4 }}>
            {result.width}×{result.height} • {result.fps} fps • {result.durationSec.toFixed(2)}s ({result.frameCount} frames) • {(result.byteLength / 1024).toFixed(1)} KB • {result.codec}
          </div>
          {result.projectRevision !== project.revision && (
            <div style={{ color: '#B45309', marginTop: 4 }}>
              Project was edited after this render; re-export to include latest changes.
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="button" className="btn btn-primary" onClick={handleDownload}>
              <Download size={15} />
              <span>Download MP4</span>
            </button>
            <button type="button" className="btn" onClick={onClose}>
              Return to edit
            </button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
          Target: {dims.width}×{dims.height} @ {fps} fps • Keep tab open
        </span>
        {isRunning ? (
          <button
            type="button"
            className="btn"
            style={{ color: 'var(--danger)' }}
            onClick={() => abortRef.current?.abort()}
          >
            Cancel export
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!access.allowed || project.stops.length < 2}
            onClick={() => void handleStartExport()}
          >
            <Download size={16} />
            <span>Start MP4 Export</span>
          </button>
        )}
      </div>
    </Modal>
  );
};

const FeedbackDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);

  return (
    <Modal title="Send Feedback" maxWidth={440} onClose={onClose}>
      {sent ? (
        <div style={{ padding: 12, textAlign: 'center' }}>
          <p>Feedback saved locally to diagnostics log. Thank you!</p>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
            Share notes on routing accuracy, styles, or export diagnostics.
          </p>
          <textarea
            rows={4}
            placeholder="Describe what worked or what needs improvement..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            style={{ padding: 10, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-subtle)' }}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!text.trim()}
            onClick={() => {
              try {
                const existing = JSON.parse(localStorage.getItem('atlascut-feedback') ?? '[]') as unknown[];
                existing.push({ at: new Date().toISOString(), text: text.trim() });
                localStorage.setItem('atlascut-feedback', JSON.stringify(existing));
              } catch {
                // ignore
              }
              setSent(true);
            }}
          >
            Save feedback
          </button>
        </div>
      )}
    </Modal>
  );
};

const AccountDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    entitlements,
    reducedMotion,
    webglUnavailableSimulated,
    codecUnavailableSimulated,
    toggleDevProUnlock,
    setReducedMotion,
    setWebglUnavailableSimulated,
    setCodecUnavailableSimulated,
  } = useEditorStore();

  return (
    <Modal title="Workspace & Diagnostics" maxWidth={440} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="card" style={{ padding: 12 }}>
          <div style={{ fontWeight: 600 }}>Guest Session (Local Storage)</div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
            Projects and media remain on your device in IndexedDB. Sign-in is optional.
          </div>
        </div>

        {import.meta.env.DEV && <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
          <span>Developer All-Unlocked Pro Mode</span>
          <input
            type="checkbox"
            checked={entitlements.unlockAllInDev}
            onChange={toggleDevProUnlock}
          />
        </label>}

        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
          <span>Reduced Motion (no weather flashes)</span>
          <input
            type="checkbox"
            checked={reducedMotion}
            onChange={(e) => setReducedMotion(e.target.checked)}
          />
        </label>

        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
          <span>Simulate WebGL unavailable (2D fallback)</span>
          <input
            type="checkbox"
            checked={webglUnavailableSimulated}
            onChange={(e) => setWebglUnavailableSimulated(e.target.checked)}
          />
        </label>

        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
          <span>Simulate Codec unavailable</span>
          <input
            type="checkbox"
            checked={codecUnavailableSimulated}
            onChange={(e) => setCodecUnavailableSimulated(e.target.checked)}
          />
        </label>

        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
};
