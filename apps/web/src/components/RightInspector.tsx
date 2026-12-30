import React, { useMemo, useRef, useState } from 'react';
import {
  Crown,
  Globe,
  Info,
  ListFilter,
  LockKeyhole,
  Map as MapIcon,
  Mountain,
  Music2,
  Palette,
  Plane,
  Plus,
  RotateCcw,
  Trash2,
  VolumeX,
} from 'lucide-react';
import {
  AnimationPresetId,
  CameraMode,
  PRESET_CONFIGS,
  RecapLayout,
} from '@travel-studio/project';
import {
  MAP_STYLES,
  TripCategoryFilter,
} from '@travel-studio/render';
import { solveSpeedForTargetDuration } from '@travel-studio/timeline';
import { formatDistance } from '@travel-studio/geo';
import { InspectorTab, useEditorStore } from '../store/editorStore';

const FILTER_OPTIONS: Array<{ id: TripCategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'road', label: 'Road' },
  { id: 'flight', label: 'Flight' },
  { id: 'hiking', label: 'Hiking' },
  { id: 'water', label: 'Water' },
  { id: 'skiing', label: 'Skiing' },
  { id: 'cycling', label: 'Cycling' },
  { id: 'rail', label: 'Rail' },
  { id: 'city_walk', label: 'City Walk' },
];

const LINE_COLORS = [
  '#FF0000',
  '#10B981',
  '#2563C9',
  '#7C3AED',
  '#F97316',
  '#64748B',
  '#FFFFFF',
];

export const RightInspector: React.FC<{ mobileOpen?: boolean }> = ({
  mobileOpen,
}) => {
  const {
    project,
    plan,
    activeInspectorTab,
    setActiveInspectorTab,
    dispatch,
    openDialog,
  } = useEditorStore();

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const mapSecRef = useRef<HTMLElement | null>(null);
  const motionSecRef = useRef<HTMLElement | null>(null);
  const labelsSecRef = useRef<HTMLElement | null>(null);
  const recapSecRef = useRef<HTMLElement | null>(null);

  const [expanded, setExpanded] = useState(false);
  const [styleFilter, setStyleFilter] = useState<TripCategoryFilter>('all');
  const [sourceInfoOpen, setSourceInfoOpen] = useState(false);

  const { settings } = project;

  const filteredStyles = useMemo(
    () =>
      MAP_STYLES.filter(
        (s) =>
          s.modes.includes(settings.mode) &&
          (styleFilter === 'all' || s.tags.includes(styleFilter)),
      ),
    [settings.mode, styleFilter],
  );

  const activeStyle = useMemo(
    () => MAP_STYLES.find((s) => s.id === settings.styleId) ?? MAP_STYLES[0]!,
    [settings.styleId],
  );

  const scrollToSection = (tab: InspectorTab) => {
    setActiveInspectorTab(tab);
    const ref =
      tab === 'map'
        ? mapSecRef
        : tab === 'motion'
          ? motionSecRef
          : tab === 'labels'
            ? labelsSecRef
            : recapSecRef;
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleScroll = () => {
    const container = scrollRef.current;
    if (!container) return;
    const top = container.scrollTop + 48;
    const sections: Array<{ tab: InspectorTab; el: HTMLElement | null }> = [
      { tab: 'map', el: mapSecRef.current },
      { tab: 'motion', el: motionSecRef.current },
      { tab: 'labels', el: labelsSecRef.current },
      { tab: 'recap', el: recapSecRef.current },
    ];
    let current: InspectorTab = 'map';
    for (const s of sections) {
      if (s.el && s.el.offsetTop <= top) {
        current = s.tab;
      }
    }
    if (current !== activeInspectorTab) {
      setActiveInspectorTab(current);
    }
  };

  const updateSettings = (patch: Partial<typeof settings>) => {
    dispatch({ type: 'UPDATE_SETTINGS', patch }, { coalesceKey: 'inspector-slider' });
  };

  const durationSec = Math.round((plan.totalDurationMs / 1000) * 10) / 10;
  const minSec = Math.round((plan.minDurationMs / 1000) * 10) / 10;
  const maxSec = Math.round((plan.maxDurationMs / 1000) * 10) / 10;
  const lengthUnlocked = Boolean(project.hasSuccessfulPreview);

  const autoRecapStats = [
    { value: String(plan.stops.length), label: 'Places' },
    { value: String(plan.compiledLegs.length), label: 'Trips' },
    { value: String(plan.distinctCountries), label: 'Countries' },
    {
      value:
        settings.units === 'off'
          ? `${Math.round(plan.totalDistanceM / 1000)} km`
          : formatDistance(plan.totalDistanceM, settings.units),
      label: 'Distance',
    },
  ];
  const isCustomRecap = Boolean(settings.recap.custom);

  return (
    <aside
      className={`editor-right ${mobileOpen ? 'mobile-open open' : ''}`}
      aria-label="Project inspector"
      data-testid="right-inspector"
    >
      {/* Sticky Tab Strip */}
      <div
        role="tablist"
        aria-label="Inspector sections"
        style={{
          height: 42,
          flexShrink: 0,
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-card)',
        }}
      >
        {(
          [
            ['map', 'Map'],
            ['motion', 'Motion'],
            ['labels', 'Labels'],
            ['recap', 'Recap'],
          ] as Array<[InspectorTab, string]>
        ).map(([id, label]) => {
          const active = activeInspectorTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => scrollToSection(id)}
              style={{
                border: 'none',
                borderBottom: active ? '2px solid var(--active)' : '2px solid transparent',
                background: 'transparent',
                color: active ? 'var(--active)' : 'var(--muted)',
                fontWeight: active ? 600 : 500,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Single Scrolling Inspector */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
          position: 'relative',
        }}
      >
        {/* MAP SECTION */}
        <section ref={mapSecRef} aria-labelledby="sec-map">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 id="sec-map" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              Map Mode
            </h3>
            <button
              type="button"
              className="btn-icon"
              aria-label="Map source attribution info"
              onClick={() => setSourceInfoOpen((v) => !v)}
              style={{ minWidth: 28, minHeight: 28 }}
            >
              <Info size={14} />
            </button>
          </div>

          {sourceInfoOpen && (
            <div className="card" style={{ padding: 10, marginBottom: 10, fontSize: 12, background: 'var(--bg-subtle)' }}>
              <strong>{activeStyle.name}</strong>: {activeStyle.credit}
            </div>
          )}

          {/* Animation Preset Switcher */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>Animation Preset</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {(Object.keys(PRESET_CONFIGS) as AnimationPresetId[]).map((pid) => {
                const active = (settings.presetId ?? 'classic') === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      dispatch({ type: 'APPLY_PRESET', presetId: pid, updateLegModel: true })
                    }
                    className="btn"
                    style={{
                      padding: '6px 4px',
                      fontSize: 11,
                      background: active ? 'var(--selected-fill)' : 'var(--bg-card)',
                      borderColor: active ? 'var(--active)' : 'var(--border)',
                      color: active ? 'var(--active)' : 'var(--ink)',
                    }}
                  >
                    {pid === 'classic' ? 'Classic' : pid === 'satellite-flyover' ? 'Satellite 3D' : 'Dark Tracker'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode: Flat / Globe / Flyover */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 12 }}>
            {(
              [
                ['flat', 'Flat', MapIcon],
                ['globe', 'Globe', Globe],
                ['flyover', 'Flyover', Plane],
              ] as const
            ).map(([modeId, label, Icon]) => {
              const active = settings.mode === modeId;
              return (
                <button
                  key={modeId}
                  type="button"
                  onClick={() => {
                    const compatible = MAP_STYLES.find(
                      (s) => s.id === settings.styleId && s.modes.includes(modeId),
                    );
                    const nextStyle = compatible
                      ? settings.styleId
                      : MAP_STYLES.find((s) => s.modes.includes(modeId))?.id ?? 'sunlit-coast';
                    setExpanded(false); setStyleFilter('all'); updateSettings({ mode: modeId, styleId: nextStyle });
                  }}
                  className="btn"
                  style={{
                    flexDirection: 'column',
                    padding: '8px 6px',
                    gap: 4,
                    background: active ? 'var(--selected-fill)' : 'var(--bg-card)',
                    borderColor: active ? 'var(--active)' : 'var(--border)',
                    color: active ? 'var(--active)' : 'var(--ink)',
                  }}
                >
                  <Icon size={18} strokeWidth={1.8} />
                  <span style={{ fontSize: 12 }}>{label}</span>
                </button>
              );
            })}
          </div>

          {settings.mode === 'flyover' && project.stops.length > 5 && (
            <div style={{ fontSize: 11, color: '#92400E', background: '#FEF3C7', padding: '6px 8px', borderRadius: 8, marginBottom: 10 }}>
              Flyover guest recommendation: best suited up to 5 stops for smooth pacing.
            </div>
          )}

          {/* Filter pills */}
          <label className="style-heading">Map Style
            <span><ListFilter size={14}/><select aria-label="Filter map styles" value={styleFilter}
              onChange={e=>{ setStyleFilter(e.target.value as TripCategoryFilter); setExpanded(false) }}>
              {FILTER_OPTIONS.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}
            </select></span>
          </label>
          <div className="swatches">
            {(expanded ? filteredStyles : filteredStyles.slice(0,3)).map(st=>
              <button key={st.id} type="button" title={st.name} aria-pressed={settings.styleId===st.id}
                onClick={()=>updateSettings({styleId:st.id})} style={{background:st.ocean}}>
                <svg viewBox="0 0 84 54" preserveAspectRatio="none" aria-hidden="true">
                  <path fill={st.land} stroke={st.border} d="M0 0H49L34 6 40 10 28 15 31 20 15 22 21 31 0 44ZM84 3L64 10 54 20 60 21 43 27 47 31 29 42 27 54H84Z"/>
                  <path stroke={st.border} fill="none" d="M0 9L13 17 20 10 35 7M56 54L59 40 73 32 68 21 84 11"/>
                </svg>
                <span>{st.name}</span>
              </button>)}
            {filteredStyles.length>3 && <button className="more-styles" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
              {expanded?'Less':<>+{filteredStyles.length-3}<br/>More</>}
            </button>}
            {!filteredStyles.length && <small style={{gridColumn:'1/-1'}}>No matches. Choose All to reset.</small>}
          </div>

          {/* Terrain & Local Labels toggles */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Mountain size={16} color="var(--muted)" />
                <span>3D terrain</span>
              </span>
              <input
                type="checkbox"
                checked={settings.terrain}
                disabled={!activeStyle.supportsTerrain}
                onChange={(e) => updateSettings({ terrain: e.target.checked })}
              />
            </label>
            {settings.terrain && (
              <div style={{ paddingLeft: 22 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)' }}>
                  <span>Terrain Relief</span>
                  <strong>{(settings.terrainExaggeration ?? 1.4).toFixed(1)}×</strong>
                </div>
                <input
                  type="range"
                  aria-label="Terrain relief exaggeration"
                  min={0.5}
                  max={3.0}
                  step={0.1}
                  value={settings.terrainExaggeration ?? 1.4}
                  onChange={(e) => updateSettings({ terrainExaggeration: Number(e.target.value) })}
                  style={{ width: '100%' }}
                />
              </div>
            )}
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Palette size={16} color="var(--muted)" />
                <span>Map labels: Local</span>
              </span>
              <input
                type="checkbox"
                checked={settings.localLabels}
                disabled={!activeStyle.supportsLocalLabels}
                onChange={(e) => updateSettings({ localLabels: e.target.checked })}
              />
            </label>
          </div>
        </section>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: 0 }} />

        {/* MOTION SECTION */}
        <section ref={motionSecRef} aria-labelledby="sec-motion" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 id="sec-motion" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            Motion
          </h3>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span>Vehicle Size</span>
              <strong>{settings.vehicleScale.toFixed(2)}×</strong>
            </div>
            <input
              type="range"
              aria-label="Vehicle size"
              min={0.1}
              max={3.0}
              step={0.05}
              value={settings.vehicleScale}
              onChange={(e) => updateSettings({ vehicleScale: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {!lengthUnlocked && <LockKeyhole size={13} color="var(--muted)" />}
                <span>Video Length</span>
              </span>
              <strong>{lengthUnlocked ? durationSec+'s' : 'Preview to adjust'}</strong>
            </div>
            <input
              type="range"
              aria-label="Video length in seconds"
              disabled={!lengthUnlocked || project.stops.length < 2 || minSec >= maxSec}
              min={minSec}
              max={Math.max(minSec + 0.1, maxSec)}
              step={0.1}
              value={durationSec}
              onChange={(e) => {
                const targetMs = Number(e.target.value) * 1000;
                const solved = solveSpeedForTargetDuration(plan, targetMs);
                if (solved !== null) {
                  updateSettings({ speed: solved });
                }
              }}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span>Speed</span>
              <strong>{settings.speed.toFixed(2)}×</strong>
            </div>
            <input
              type="range"
              aria-label="Travel speed"
              min={0.5}
              max={4.0}
              step={0.05}
              value={settings.speed}
              onChange={(e) => updateSettings({ speed: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span>Camera Mode</span>
              <strong style={{ textTransform: 'capitalize' }}>{settings.cameraMode ?? 'auto'}</strong>
            </div>
            <select
              aria-label="Camera tracking mode"
              value={settings.cameraMode ?? 'auto'}
              onChange={(e) => updateSettings({ cameraMode: e.target.value as CameraMode })}
              style={{
                width: '100%',
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
              }}
            >
              <option value="auto">Auto Cinematic</option>
              <option value="follow">Follow Route</option>
              <option value="chase">Chase Cam</option>
              <option value="orbit">Orbit</option>
              <option value="overhead">Overhead</option>
              <option value="overview">Full Overview</option>
            </select>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span>Camera angle</span>
              <strong>{settings.pitchStep > 0 ? `+${settings.pitchStep}` : settings.pitchStep}</strong>
            </div>
            <input
              type="range"
              aria-label="Camera angle"
              disabled={settings.mode === 'flat'}
              min={-5}
              max={5}
              step={1}
              value={settings.pitchStep}
              onChange={(e) => updateSettings({ pitchStep: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
            {settings.mode === 'flat' && (
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                Switch to Globe or Flyover to adjust camera angle.
              </div>
            )}
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span>Camera distance</span>
              <strong>{settings.distanceStep > 0 ? `+${settings.distanceStep}` : settings.distanceStep}</strong>
            </div>
            <input
              type="range"
              aria-label="Camera distance"
              min={-5}
              max={5}
              step={1}
              value={settings.distanceStep}
              onChange={(e) => updateSettings({ distanceStep: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>Hide watermark</span>
              <Crown size={14} color="var(--pro)" />
            </span>
            <input
              type="checkbox"
              checked={settings.hideLogo}
              onChange={(e) => updateSettings({ hideLogo: e.target.checked })}
            />
          </label>

          <button
            type="button"
            className="btn"
            onClick={() => openDialog({ type: 'audio' })}
            style={{ justifyContent: 'space-between' }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {settings.audioId ? <Music2 size={16} color="var(--active)" /> : <VolumeX size={16} color="var(--muted)" />}
              <span>Background music</span>
            </span>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              {settings.audioId ? 'Track active' : 'Silent'}
            </span>
          </button>
        </section>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: 0 }} />

        {/* LABELS SECTION */}
        <section ref={labelsSecRef} aria-labelledby="sec-labels" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 id="sec-labels" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            Labels & Route
          </h3>

          <div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>Route color</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {LINE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Route color ${c}`}
                  onClick={() => updateSettings({ lineColor: c })}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    background: c,
                    border:
                      settings.lineColor.toUpperCase() === c
                        ? '2px solid var(--active)'
                        : '1px solid var(--border)',
                    cursor: 'pointer',
                  }}
                />
              ))}
              <input
                type="color"
                aria-label="Custom route color"
                value={settings.lineColor}
                onChange={(e) => updateSettings({ lineColor: e.target.value })}
                style={{ width: 28, height: 24, border: 'none', padding: 0, background: 'transparent' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>Dashed route</span>
            <input
              type="checkbox"
              aria-label="Dashed route"
              checked={settings.dashed}
              onChange={(e) => updateSettings({ dashed: e.target.checked })}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span>Route width</span>
              <strong>{settings.lineWidth.toFixed(1)}×</strong>
            </div>
            <input
              type="range"
              aria-label="Route width"
              min={0.5}
              max={3.0}
              step={0.1}
              value={settings.lineWidth}
              onChange={(e) => updateSettings({ lineWidth: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>Distance HUD</div>
            <div style={{ display: 'flex', gap: 6 }}>
            {(['card', 'bottom-strip'] as RecapLayout[]).map((lay) => (
              <button
                key={lay}
                type="button"
                className="btn"
                onClick={() => updateSettings({ recap: { ...settings.recap, layout: lay } })}
                style={{
                  flex: 1,
                  fontSize: 12,
                  background: (settings.recap.layout ?? 'card') === lay ? 'var(--selected-fill)' : 'var(--bg-card)',
                  borderColor: (settings.recap.layout ?? 'card') === lay ? 'var(--active)' : 'var(--border)',
                }}
              >
                {lay === 'card' ? 'Center Card' : 'Bottom Strip'}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {(
                [
                  ['km', 'Kilometers'],
                  ['mi', 'Miles'],
                  ['off', 'Off'],
                ] as const
              ).map(([u, lbl]) => (
                <button
                  key={u}
                  type="button"
                  className="btn"
                  onClick={() => updateSettings({ units: u })}
                  style={{
                    fontSize: 12,
                    background: settings.units === u ? 'var(--selected-fill)' : 'var(--bg-card)',
                    borderColor: settings.units === u ? 'var(--active)' : 'var(--border)',
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>Region highlight</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <select
                aria-label="Region highlight mode"
                value={settings.highlight}
                onChange={(e) =>
                  updateSettings({ highlight: Number(e.target.value) as 0 | 1 | 2 })
                }
                style={{
                  flex: 1,
                  padding: '6px 8px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <option value={0}>Off</option>
                <option value={1}>Country</option>
                <option value={2}>State / Region</option>
              </select>
              <input
                type="color"
                aria-label="Region highlight color"
                value={settings.highlightColor}
                onChange={(e) => updateSettings({ highlightColor: e.target.value })}
                style={{ width: 32, height: 28, border: 'none', background: 'transparent' }}
              />
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
            <span>Elevation profile</span>
            <input
              type="checkbox"
              checked={settings.elevation}
              disabled={!plan.hasElevationSamples}
              onChange={(e) => updateSettings({ elevation: e.target.checked })}
            />
          </label>
          {!plan.hasElevationSamples && (
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: -8 }}>
              Requires elevation samples (e.g. from a GPX track).
            </div>
          )}

          <div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>Place labels</div>
            <select
              aria-label="Place labels style"
              value={settings.label}
              onChange={(e) =>
                updateSettings({
                  label: e.target.value as 'none' | 'name' | 'flagName',
                })
              }
              style={{
                width: '100%',
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
                marginBottom: 6,
              }}
            >
              <option value="flagName">Flag + name</option>
              <option value="name">Name only</option>
              <option value="none">Off</option>
            </select>
            <select
              aria-label="Label visibility timing"
              value={settings.visibility}
              onChange={(e) =>
                updateSettings({
                  visibility: e.target.value as 'always' | 'passed' | 'passing',
                })
              }
              style={{
                width: '100%',
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
              }}
            >
              <option value="passing">While passing</option>
              <option value="passed">Once passed</option>
              <option value="always">Always visible</option>
            </select>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
            <span>Visited flags</span>
            <input
              type="checkbox"
              checked={settings.flags}
              onChange={(e) => updateSettings({ flags: e.target.checked })}
            />
          </label>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span>Sign size</span>
              <strong>{settings.signScale.toFixed(2)}×</strong>
            </div>
            <input
              type="range"
              aria-label="Sign size"
              min={0.25}
              max={3.0}
              step={0.05}
              value={settings.signScale}
              onChange={(e) => updateSettings({ signScale: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </div>
        </section>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: 0 }} />

        {/* RECAP SECTION */}
        <section ref={recapSecRef} aria-labelledby="sec-recap" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h3 id="sec-recap" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              Ending Recap
            </h3>
            <input
              type="checkbox"
              aria-label="Enable ending recap"
              checked={settings.recap.enabled}
              onChange={(e) =>
                updateSettings({
                  recap: { ...settings.recap, enabled: e.target.checked },
                })
              }
            />
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            {(['card', 'bottom-strip'] as RecapLayout[]).map((lay) => (
              <button
                key={lay}
                type="button"
                className="btn"
                onClick={() => updateSettings({ recap: { ...settings.recap, layout: lay } })}
                style={{
                  flex: 1,
                  fontSize: 12,
                  background: (settings.recap.layout ?? 'card') === lay ? 'var(--selected-fill)' : 'var(--bg-card)',
                  borderColor: (settings.recap.layout ?? 'card') === lay ? 'var(--active)' : 'var(--border)',
                }}
              >
                {lay === 'card' ? 'Center Card' : 'Bottom Strip'}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {(['glass', 'magazine', 'neon', 'quest', 'timeline'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className="btn"
                onClick={() =>
                  updateSettings({ recap: { ...settings.recap, theme: t } })
                }
                style={{
                  textTransform: 'capitalize',
                  fontSize: 12,
                  background: settings.recap.theme === t ? 'var(--selected-fill)' : 'var(--bg-card)',
                  borderColor: settings.recap.theme === t ? 'var(--active)' : 'var(--border)',
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <div>
            <label style={{ fontSize: 12, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
              Recap title
            </label>
            <input
              type="text"
              placeholder="Travel Recap"
              value={settings.recap.title}
              onChange={(e) =>
                updateSettings({
                  recap: { ...settings.recap, title: e.target.value },
                })
              }
              style={{
                width: '100%',
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn"
              style={{ flex: 1, fontSize: 12 }}
              onClick={() =>
                updateSettings({ recap: { ...settings.recap, custom: undefined } })
              }
            >
              <RotateCcw size={14} />
              <span>Auto ({isCustomRecap ? 'Reset' : 'Active'})</span>
            </button>
            <button
              type="button"
              className="btn"
              style={{ flex: 1, fontSize: 12 }}
              onClick={() => {
                if (!isCustomRecap) {
                  updateSettings({
                    recap: { ...settings.recap, custom: autoRecapStats },
                  });
                }
              }}
            >
              <span>Customize</span>
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {(settings.recap.custom ?? autoRecapStats).map((st, idx) => (
              <div key={idx} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="text"
                  aria-label={`Recap stat ${idx + 1} value`}
                  value={st.value}
                  disabled={!isCustomRecap}
                  onChange={(e) => {
                    const next = [...(settings.recap.custom ?? autoRecapStats)];
                    next[idx] = { ...next[idx]!, value: e.target.value };
                    updateSettings({ recap: { ...settings.recap, custom: next } });
                  }}
                  style={{
                    width: 82,
                    padding: '5px 7px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-subtle)',
                    fontSize: 12,
                  }}
                />
                <input
                  type="text"
                  aria-label={`Recap stat ${idx + 1} label`}
                  value={st.label}
                  disabled={!isCustomRecap}
                  onChange={(e) => {
                    const next = [...(settings.recap.custom ?? autoRecapStats)];
                    next[idx] = { ...next[idx]!, label: e.target.value };
                    updateSettings({ recap: { ...settings.recap, custom: next } });
                  }}
                  style={{
                    flex: 1,
                    padding: '5px 7px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-subtle)',
                    fontSize: 12,
                  }}
                />
                {isCustomRecap && (
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={`Remove stat ${idx + 1}`}
                    onClick={() => {
                      const next = (settings.recap.custom ?? []).filter((_, i) => i !== idx);
                      updateSettings({ recap: { ...settings.recap, custom: next } });
                    }}
                    style={{ minWidth: 28, minHeight: 28 }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
            {isCustomRecap && (
              <button
                type="button"
                className="btn"
                style={{ fontSize: 12 }}
                onClick={() => {
                  const next = [
                    ...(settings.recap.custom ?? []),
                    { value: '1', label: 'Highlight' },
                  ];
                  updateSettings({ recap: { ...settings.recap, custom: next } });
                }}
              >
                <Plus size={14} />
                <span>Add stat</span>
              </button>
            )}
          </div>
        </section>
      </div>
    </aside>
  );
};
