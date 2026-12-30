import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  LocateFixed,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Signpost,
  Spline,
  Undo2,
  X,
} from 'lucide-react';
import maplibregl from 'maplibre-gl';
import {
  buildCameraProjection,
  getMapStyle,
  renderProjectFrame,
  resolveMapLibreStyleUrl,
  SIGN_CATALOG,
} from '@travel-studio/render';
import {
  findSignRouteAttachments,
  PlaceCandidate,
  searchLocalPlaces,
} from '@travel-studio/geo';
import { createId, Point } from '@travel-studio/project';
import { sampleTimelineForProject } from '@travel-studio/timeline';
import { useEditorStore } from '../store/editorStore';
import { renderTrackToAudioBuffer } from '../audio/soundEngine';

function unprojectMercator(
  px: number,
  py: number,
  width: number,
  height: number,
  center: [number, number],
  zoom: number,
): [number, number] {
  const worldSize = 512 * Math.pow(2, zoom);
  const cx = ((center[0] + 180) / 360) * worldSize;
  const sinLat = Math.sin((center[1] * Math.PI) / 180);
  const cy =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize;

  const wx = cx + (px - width / 2);
  const wy = cy + (py - height / 2);
  let lng = (wx / worldSize) * 360 - 180;
  while (lng > 180) lng -= 360;
  while (lng < -180) lng += 360;
  const n = Math.PI - (2 * Math.PI * wy) / worldSize;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return [
    Math.max(-180, Math.min(180, lng)),
    Math.max(-85, Math.min(85, lat)),
  ];
}

function fitViewportForBounds(
  bounds: [number, number, number, number],
  width: number,
  height: number,
): { center: [number, number]; zoom: number } {
  const [minLng, minLat, maxLng, maxLat] = bounds;
  const centerLng = (minLng + maxLng) / 2;
  const centerLat = (minLat + maxLat) / 2;
  const spanLng = Math.max(0.5, maxLng - minLng);
  const spanLat = Math.max(0.5, maxLat - minLat);
  const zx = Math.log2((width * 0.72) / ((spanLng / 360) * 512));
  const zy = Math.log2((height * 0.65) / ((spanLat / 170) * 512));
  const zoom = Math.max(-2, Math.min(10, Math.min(zx, zy)));
  return { center: [centerLng, centerLat], zoom };
}

function formatClock(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const CanvasStage: React.FC<{
  registerThumbnailCapture?: (fn: () => string | undefined) => void;
}> = ({ registerThumbnailCapture }) => {
  const {
    project,
    plan,
    editorMode,
    previewState,
    previewTimeMs,
    mapTool,
    drawnVertices,
    pendingSignStyle,
    undoStack,
    redoStack,
    decodedMedia,
    reducedMotion,
    webglUnavailableSimulated,
    backendTilesEnabled,
    detectBackendCapabilities,
    dispatch,
    undo,
    redo,
    setMapTool,
    addDrawnVertex,
    clearDrawnVertices,
    setPreviewTimeMs,
    togglePlayPause,
    resetPreview,
    closePreview,
    openDialog,
  } = useEditorStore();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<maplibregl.Map | null>(null);
  const lastAppliedProjRef = useRef<string>('');
  const lastAppliedTerrainRef = useRef<string>('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 680, height: 820 });
  const [mapReady, setMapReady] = useState(false);
  const [freeViewport, setFreeViewport] = useState<{
    center: [number, number];
    zoom: number;
  }>({ center: [0, 0], zoom: 0.4 });

  useEffect(() => {
    void detectBackendCapabilities();
  }, [detectBackendCapabilities]);

  // WebGL probe (never show raw graphics error as only feedback; always provide crisp 2D engine)
  const [webglStatus, setWebglStatus] = useState<'ok' | 'fallback-2d'>('ok');
  useEffect(() => {
    if (webglUnavailableSimulated) {
      setWebglStatus('fallback-2d');
      return;
    }
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      setWebglStatus(gl ? 'ok' : 'fallback-2d');
    } catch {
      setWebglStatus('fallback-2d');
    }
  }, [webglUnavailableSimulated]);

  // Overlay search & sign palette state
  const [mapSearch, setMapSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [signPaletteOpen, setSignPaletteOpen] = useState(false);
  const [dragState, setDragState] = useState<
    | null
    | { kind: 'pan'; startX: number; startY: number; startCenter: [number, number] }
    | { kind: 'bend'; legId: string; legIndex: number; tHandle: number }
  >(null);

  const searchResults = useMemo(
    () => (mapSearch.trim().length > 0 ? searchLocalPlaces(mapSearch, 6) : []),
    [mapSearch],
  );

  // Measure center stage container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 20 && height > 20) {
          setSize({ width: Math.floor(width), height: Math.floor(height) });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Re-center viewport when stops change from 0 -> 1 or 1 -> 2
  const stopCount = project.stops.length;
  useEffect(() => {
    if (!stopCount) {
      setFreeViewport({center:[0,0], zoom:Math.log2(Math.min(size.width,size.height)/512)});
    } else if (stopCount === 1) {
      const p = project.stops[0]!.point;
      setFreeViewport({ center: [p[0], p[1]], zoom: 4.5 });
    } else if (stopCount >= 2) {
      setFreeViewport(
        fitViewportForBounds(plan.allBounds, size.width, size.height),
      );
    }
  }, [stopCount, project.id, size.width, size.height]);

  // Register thumbnail capture for Draft listing (composites MapLibre + overlay canvas)
  useEffect(() => {
    registerThumbnailCapture?.(() => {
      const c = canvasRef.current;
      if (!c) return undefined;
      try {
        const mc = mapInstanceRef.current?.getCanvas();
        if (mc && mapReady) {
          const tmp = document.createElement('canvas');
          tmp.width = c.width;
          tmp.height = c.height;
          const tctx = tmp.getContext('2d');
          if (tctx) {
            tctx.drawImage(mc, 0, 0, tmp.width, tmp.height);
            tctx.drawImage(c, 0, 0, tmp.width, tmp.height);
            return tmp.toDataURL('image/jpeg', 0.72);
          }
        }
        return c.toDataURL('image/jpeg', 0.72);
      } catch {
        return undefined;
      }
    });
  }, [registerThumbnailCapture, mapReady]);

  // Compute exact movie frame dimensions fitted by contain inside stage
  const frameRect = useMemo(() => {
    if (editorMode === 'edit') {
      return { width: size.width, height: size.height };
    }
    const pad = 28;
    const availW = Math.max(120, size.width - pad * 2);
    const availH = Math.max(120, size.height - 92);
    const targetAspect =
      project.settings.ratio === '9:16'
        ? 9 / 16
        : project.settings.ratio === '1:1'
          ? 1
          : 16 / 9;
    let w = availW;
    let h = w / targetAspect;
    if (h > availH) {
      h = availH;
      w = h * targetAspect;
    }
    return { width: Math.round(w), height: Math.round(h) };
  }, [editorMode, size, project.settings.ratio]);

  // Playback rAF loop
  useEffect(() => {
    if (editorMode !== 'preview' || previewState !== 'playing') return;
    let raf = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      const cur = useEditorStore.getState().previewTimeMs;
      const total = useEditorStore.getState().plan.totalDurationMs;
      const next = cur + dt;
      if (next >= total) {
        setPreviewTimeMs(total);
        return;
      }
      setPreviewTimeMs(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [editorMode, previewState, setPreviewTimeMs]);

  // Optional audio playback during preview
  useEffect(() => {
    const audioId = project.settings.audioId;
    if (editorMode !== 'preview' || previewState !== 'playing' || !audioId) {
      return;
    }
    let cancelled = false;
    let ctx: AudioContext | null = null;
    let src: AudioBufferSourceNode | null = null;

    void (async () => {
      try {
        const durSec = Math.max(1, plan.totalDurationMs / 1000);
        const buf = await renderTrackToAudioBuffer(audioId, durSec);
        if (cancelled || !buf) return;
        ctx = new AudioContext();
        src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        const offsetSec = Math.max(0, Math.min(durSec - 0.1, previewTimeMs / 1000));
        src.start(0, offsetSec);
      } catch {
        // Ignore autoplay restrictions cleanly
      }
    })();

    return () => {
      cancelled = true;
      try {
        src?.stop();
        void ctx?.close();
      } catch {
        // ignore
      }
    };
  }, [editorMode, previewState, project.settings.audioId]);

  const styleUrl = useMemo(
    () =>
      webglStatus === 'ok' && backendTilesEnabled
        ? resolveMapLibreStyleUrl(
            project.settings.styleId,
            true,
            project.settings.terrain,
            project.settings.terrainExaggeration ?? 1.5,
          )
        : null,
    [
      webglStatus,
      backendTilesEnabled,
      project.settings.styleId,
      project.settings.terrain,
      project.settings.terrainExaggeration,
    ],
  );

  // Mount & maintain MapLibre GL JS basemap when MapTiler key & WebGL are active
  useEffect(() => {
    const host = mapHostRef.current;
    if (!host || !styleUrl) {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
      setMapReady(false);
      return;
    }

    setMapReady(false);
    let disposed = false;
    try {
      const map = new maplibregl.Map({
        container: host,
        style: styleUrl,
        center: freeViewport.center,
        zoom: freeViewport.zoom,
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });

      map.on('load', () => {
        if (!disposed) {
          setMapReady(true);
        }
      });
      map.on('styledata', () => {
        if (!disposed && map.isStyleLoaded()) {
          setMapReady(true);
        }
      });
      map.on('error', (ev) => {
        console.warn('MapLibre warning:', ev?.error?.message ?? ev);
        // Only fall back if the style itself never loaded
        if (!disposed && !map.isStyleLoaded()) {
          setMapReady(false);
        }
      });

      mapInstanceRef.current = map;
      return () => {
        disposed = true;
        map.remove();
        mapInstanceRef.current = null;
      };
    } catch (err) {
      console.warn('MapLibre init error:', err);
      setMapReady(false);
      return undefined;
    }
  }, [styleUrl]);

  // Resize MapLibre when frameRect changes
  useEffect(() => {
    mapInstanceRef.current?.resize();
  }, [frameRect.width, frameRect.height]);

  // Draw frame onto canvas whenever project/time/viewport/tiles change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(frameRect.width * dpr);
    canvas.height = Math.round(frameRect.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const timeToRender =
      editorMode === 'preview' ? previewTimeMs : plan.totalDurationMs;

    // Sync MapLibre viewport before compositing
    const sampleForCam = sampleTimelineForProject(project, plan, timeToRender);
    const camForMap = buildCameraProjection(
      plan,
      sampleForCam,
      frameRect.width,
      frameRect.height,
      {
        freeViewport:
          editorMode === 'edit' && project.settings.mode === 'flat'
            ? freeViewport
            : undefined,
      },
    );
    const map = mapInstanceRef.current;
    if (map && camForMap.mapView) {
      const targetProj = camForMap.mode === 'globe' ? 'globe' : 'mercator';
      if (
        lastAppliedProjRef.current !== targetProj &&
        map.isStyleLoaded() &&
        typeof map.setProjection === 'function'
      ) {
        try {
          map.setProjection({ type: targetProj });
          lastAppliedProjRef.current = targetProj;
        } catch {
          // ignore unsupported projection state
        }
      }
      const targetTerrainKey = project.settings.terrain
        ? `on:${project.settings.terrainExaggeration ?? 1.5}`
        : 'off';
      if (
        lastAppliedTerrainRef.current !== targetTerrainKey &&
        map.isStyleLoaded() &&
        project.settings.terrain &&
        map.getSource('atlascut-terrain')
      ) {
        try {
          map.setTerrain({
            source: 'atlascut-terrain',
            exaggeration: project.settings.terrainExaggeration ?? 1.5,
          });
          lastAppliedTerrainRef.current = targetTerrainKey;
        } catch {
          // ignore transient terrain source load
        }
      }
      map.jumpTo({
        center: [camForMap.mapView.centerLng, camForMap.mapView.centerLat],
        zoom: camForMap.mapView.zoom,
        pitch: camForMap.mapView.pitch,
        bearing: camForMap.mapView.bearing,
      });
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    const useLiveMapLayer = Boolean(
      map &&
        mapReady &&
        camForMap.mode !== 'globe' &&
        !getMapStyle(project.settings.styleId).chromakey,
    );

    renderProjectFrame(ctx, project, plan, timeToRender, {
      width: frameRect.width,
      height: frameRect.height,
      reducedMotion,
      mediaSources: decodedMedia,
      isMovieFrame: editorMode === 'preview',
      freeViewport:
        editorMode === 'edit' && project.settings.mode === 'flat'
          ? freeViewport
          : undefined,
      transparentBasemap: useLiveMapLayer,
      projectGround:
        useLiveMapLayer && map && camForMap.mode === 'flyover'
          ? (pt) => {
              const px = map.project([pt[0], pt[1]]);
              return Number.isFinite(px.x) && Number.isFinite(px.y)
                ? { x: px.x, y: px.y }
                : null;
            }
          : undefined,
    });

    // In Edit mode, draw interactive route bend midpoints & in-progress drawn path
    if (editorMode === 'edit' && project.settings.mode === 'flat') {
      const sample = sampleTimelineForProject(project, plan, plan.totalDurationMs);
      const cam = buildCameraProjection(
        plan,
        sample,
        frameRect.width,
        frameRect.height,
        { freeViewport },
      );

      // Multi-point interactive leg bend handles (25%, 50%, 75%)
      for (const leg of plan.compiledLegs) {
        for (const frac of [0.25, 0.5, 0.75]) {
          const idxPt = Math.min(
            leg.sampledPath.length - 1,
            Math.max(0, Math.round((leg.sampledPath.length - 1) * frac)),
          );
          const midPt = leg.sampledPath[idxPt];
          if (!midPt) continue;
          const proj = cam.project(midPt);
          if (!proj.visible) continue;
          const isMid = frac === 0.5;
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, isMid ? 6.5 : 4.5, 0, Math.PI * 2);
          ctx.fillStyle = isMid ? '#FFFFFF' : '#E0F2FE';
          ctx.fill();
          ctx.lineWidth = isMid ? 2.2 : 1.8;
          ctx.strokeStyle = '#2563C9';
          ctx.stroke();
        }
      }

      // Draw-path preview
      if (mapTool === 'draw-path' && drawnVertices.length > 0) {
        ctx.save();
        ctx.strokeStyle = '#159DFF';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        drawnVertices.forEach((pt, idx) => {
          const p = cam.project(pt);
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
        drawnVertices.forEach((pt) => {
          const p = cam.project(pt);
          ctx.beginPath();
          ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#159DFF';
          ctx.fill();
        });
        ctx.restore();
      }
    }

    ctx.restore();
  }, [
    project,
    plan,
    editorMode,
    previewTimeMs,
    frameRect,
    freeViewport,
    mapTool,
    drawnVertices,
    decodedMedia,
    reducedMotion,
    mapReady,
  ]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (editorMode !== 'edit') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const pt = unprojectMercator(
      px,
      py,
      frameRect.width,
      frameRect.height,
      freeViewport.center,
      freeViewport.zoom,
    );

    if (mapTool === 'add-stop') {
      dispatch({
        type: 'ADD_STOP',
        stop: {
          point: pt,
          name: `${pt[1].toFixed(2)}°, ${pt[0].toFixed(2)}°`,
          label: `Pin ${project.stops.length + 1}`,
          iso2: 'XX',
        },
      });
      setMapTool('pan');
      return;
    }

    if (mapTool === 'draw-path') {
      addDrawnVertex(pt);
      return;
    }

    if (mapTool === 'place-sign' && pendingSignStyle) {
      const candidates = findSignRouteAttachments(pt, project.legs);
      const best = candidates[0];
      const signId = createId('sign');
      dispatch({
        type: 'ADD_SIGN',
        sign: {
          id: signId,
          point: pt,
          style: pendingSignStyle,
          show: 'always',
          attachment: best
            ? { legId: best.legId, fraction: best.fraction }
            : undefined,
        },
      });
      setMapTool('pan');
      openDialog({ type: 'sign', signId });
      return;
    }

    // Check if user clicked an existing sign to edit
    const sample = sampleTimelineForProject(project, plan, plan.totalDurationMs);
    const cam = buildCameraProjection(
      plan,
      sample,
      frameRect.width,
      frameRect.height,
      { freeViewport: project.settings.mode === 'flat' ? freeViewport : undefined },
    );
    for (const sign of project.signs) {
      const sp = cam.project(sign.point);
      if (sp.visible && Math.hypot(sp.x - px, sp.y - py) < 22) {
        openDialog({ type: 'sign', signId: sign.id });
        return;
      }
    }

    // Check if user grabbed any interactive curve/bend handle on a leg (25%, 50%, 75%)
    if (project.settings.mode === 'flat') {
      for (let i = 0; i < plan.compiledLegs.length; i++) {
        const leg = plan.compiledLegs[i]!;
        for (const frac of [0.5, 0.25, 0.75]) {
          const idxPt = Math.min(
            leg.sampledPath.length - 1,
            Math.max(0, Math.round((leg.sampledPath.length - 1) * frac)),
          );
          const handlePt = leg.sampledPath[idxPt];
          if (!handlePt) continue;
          const proj = cam.project(handlePt);
          if (proj.visible && Math.hypot(proj.x - px, proj.y - py) < 14) {
            setDragState({ kind: 'bend', legId: leg.id, legIndex: i, tHandle: frac });
            e.currentTarget.setPointerCapture(e.pointerId);
            return;
          }
        }
      }
      setDragState({
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        startCenter: freeViewport.center,
      });
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragState) return;
    if (dragState.kind === 'pan') {
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      const worldSize = 512 * Math.pow(2, freeViewport.zoom);
      const degPerPxLng = 360 / worldSize;
      const degPerPxLat =
        (360 * Math.cos((dragState.startCenter[1] * Math.PI) / 180)) / worldSize;
      setFreeViewport({
        zoom: freeViewport.zoom,
        center: [
          Math.max(-180, Math.min(180, dragState.startCenter[0] - dx * degPerPxLng)),
          Math.max(-80, Math.min(80, dragState.startCenter[1] + dy * degPerPxLat)),
        ],
      });
    } else if (dragState.kind === 'bend') {
      const rect = e.currentTarget.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const pt = unprojectMercator(
        px,
        py,
        frameRect.width,
        frameRect.height,
        freeViewport.center,
        freeViewport.zoom,
      );
      const leg = project.legs[dragState.legIndex];
      if (!leg) return;
      const startPt = leg.path[0]!;
      const endPt = leg.path[leg.path.length - 1]!;
      const th = dragState.tHandle || 0.5;
      const denom = Math.max(0.05, 2 * (1 - th) * th);
      const invTh = 1 - th;
      const cx = (pt[0] - invTh * invTh * startPt[0] - th * th * endPt[0]) / denom;
      const cy = (pt[1] - invTh * invTh * startPt[1] - th * th * endPt[1]) / denom;
      const bentPath: Point[] = [];
      for (let i = 0; i <= 32; i++) {
        const t = i / 32;
        const inv = 1 - t;
        bentPath.push([
          inv * inv * startPt[0] + 2 * inv * t * cx + t * t * endPt[0],
          inv * inv * startPt[1] + 2 * inv * t * cy + t * t * endPt[1],
        ]);
      }
      dispatch(
        {
          type: 'SET_LEG_GEOMETRY',
          legId: dragState.legId,
          kind: 'manual',
          path: bentPath,
          savePrevious: true,
        },
        { coalesceKey: `bend-${dragState.legId}` },
      );
    }
  };

  const handleCanvasPointerUp = () => {
    setDragState(null);
  };

  const commitDrawnPath = useCallback(() => {
    if (drawnVertices.length < 2) return;
    const first = drawnVertices[0]!;
    const last = drawnVertices[drawnVertices.length - 1]!;
    const mid = drawnVertices.slice(1, -1);
    dispatch({
      type: 'APPEND_DRAWN_PATH',
      stops: [
        {
          point: first,
          name: `Drawn Start (${first[1].toFixed(2)}°, ${first[0].toFixed(2)}°)`,
          label: `Start ${project.stops.length + 1}`,
          iso2: 'XX',
        },
        {
          point: last,
          name: `Drawn End (${last[1].toFixed(2)}°, ${last[0].toFixed(2)}°)`,
          label: `End ${project.stops.length + 2}`,
          iso2: 'XX',
        },
      ],
      intermediatePoints: mid,
    });
    clearDrawnVertices();
    setMapTool('pan');
  }, [drawnVertices, dispatch, project.stops.length, clearDrawnVertices, setMapTool]);

  const handleAddSearchPlace = (p: PlaceCandidate) => {
    dispatch({
      type: 'ADD_STOP',
      stop: {
        placeId: p.providerId,
        point: p.point,
        name: p.name,
        label: p.name,
        country: p.country,
        iso2: p.iso2,
        regionId: p.regionId,
      },
    });
    setMapSearch('');
    setSearchOpen(false);
  };

  const style = getMapStyle(project.settings.styleId);

  return (
    <div
      ref={containerRef}
      className="editor-center"
      data-testid="canvas-stage"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: editorMode === 'preview' ? '#0F172A' : style.ocean,
      }}
    >
      {/* Top-left Search + Draw overlay in Edit Mode */}
      {editorMode === 'edit' && (
        <>
          <div
            style={{
              position: 'absolute',
              top: 13,
              left: 13,
              width: 'min(268px, calc(100% - 245px))',
              zIndex: 15,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div className="floating-control geo-search" style={{ padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Search size={16} strokeWidth={1.8} color="var(--muted)" />
              <input
                type="text"
                aria-label="Search map places"
                placeholder="Search city, place, or coordinates"
                value={mapSearch}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setMapSearch(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSearchOpen(false);
                  if (e.key === 'Enter' && searchResults[0]) {
                    handleAddSearchPlace(searchResults[0]);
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

            {searchOpen && searchResults.length > 0 && (
              <div
                className="floating-control"
                role="listbox"
                aria-label="Map search results"
                style={{ padding: 4, maxHeight: 220, overflowY: 'auto' }}
              >
                {searchResults.map((cand) => (
                  <button
                    key={cand.providerId}
                    type="button"
                    role="option"
                    onClick={() => handleAddSearchPlace(cand)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      background: 'transparent',
                      border: 'none',
                      padding: '6px 8px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12,
                    }}
                  >
                    <strong>{cand.name}</strong>
                    <span style={{ color: 'var(--muted)' }}>{cand.country}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Draw button below search */}
            <div style={{ display: 'flex', gap: 6 }}>
              {mapTool !== 'draw-path' ? (
                <button
                  type="button"
                  className="btn floating-control"
                  onClick={() => setMapTool('draw-path')}
                  title="Draw custom path on map"
                >
                  <Spline size={16} strokeWidth={1.8} />
                  <span>Draw path</span>
                </button>
              ) : (
                <div className="floating-control" style={{ display: 'flex', gap: 6, padding: 4 }}>
                  <span style={{ fontSize: 12, padding: '6px 8px', color: 'var(--active)', fontWeight: 600 }}>
                    {drawnVertices.length} pts
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={drawnVertices.length < 2}
                    onClick={commitDrawnPath}
                  >
                    <Check size={16} />
                    <span>Done</span>
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      clearDrawnVertices();
                      setMapTool('pan');
                    }}
                  >
                    <X size={16} />
                    <span>Cancel</span>
                  </button>
                </div>
              )}

              {mapTool === 'add-stop' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setMapTool('pan')}
                >
                  <span>Click map to place stop (Cancel)</span>
                </button>
              )}
              {mapTool === 'place-sign' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setMapTool('pan')}
                >
                  <span>Click map to drop sign (Cancel)</span>
                </button>
              )}
            </div>
          </div>

          {/* Undo / Redo + Signs top-right group (responsive so 390px never overlaps search) */}
          <div
            style={{
              position: 'absolute',
              top: 13,
              right: 13,
              zIndex: 15,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                className="floating-control"
                style={{
                  display: 'flex',
                  padding: 3,
                  gap: 2,
                }}
              >
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Undo"
                  title={undoStack.length > 0 ? 'Undo last edit' : 'Nothing to undo'}
                  disabled={undoStack.length === 0}
                  onClick={undo}
                  style={{ border: 'none' }}
                >
                  <Undo2 size={18} strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Redo"
                  title={redoStack.length > 0 ? 'Redo edit' : 'Nothing to redo'}
                  disabled={redoStack.length === 0}
                  onClick={redo}
                  style={{ border: 'none' }}
                >
                  <Redo2 size={18} strokeWidth={1.8} />
                </button>
              </div>
              <button
                type="button"
                className="btn floating-control"
                onClick={() => setSignPaletteOpen((v) => !v)}
                aria-expanded={signPaletteOpen}
              >
                <Signpost size={18} strokeWidth={1.8} />
                <span>Map signs</span>
              </button>
            </div>

            {signPaletteOpen && (
              <div
                className="floating-control"
                style={{
                  width: 260,
                  maxHeight: 340,
                  overflowY: 'auto',
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 12 }}>Drag or click sign to place</strong>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label="Close sign palette"
                    onClick={() => setSignPaletteOpen(false)}
                    style={{ minWidth: 26, minHeight: 26 }}
                  >
                    <X size={14} />
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {SIGN_CATALOG.map((tmpl) => (
                    <button
                      key={tmpl.style}
                      type="button"
                      draggable
                      onDragStart={(ev) => {
                        ev.dataTransfer.setData('application/x-atlascut-sign', tmpl.style);
                      }}
                      onClick={() => {
                        setMapTool('place-sign', tmpl.style);
                        setSignPaletteOpen(false);
                      }}
                      className="btn"
                      style={{
                        flexDirection: 'column',
                        padding: '6px 4px',
                        fontSize: 11,
                        gap: 2,
                      }}
                      title={`Place ${tmpl.label}`}
                    >
                      <span style={{ fontSize: 16 }}>{tmpl.glyph}</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>
                        {tmpl.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bottom-right Zoom & Center */}
          <div
            className="floating-control"
            style={{
              position: 'absolute',
              bottom: 16,
              right: 14,
              zIndex: 15,
              display: 'flex',
              flexDirection: 'column',
              padding: 3,
              gap: 2,
            }}
          >
            <button
              type="button"
              className="btn-icon"
              aria-label="Zoom in"
              title="Zoom in"
              onClick={() =>
                setFreeViewport((v) => ({ ...v, zoom: Math.min(12, v.zoom + 0.8) }))
              }
              style={{ border: 'none' }}
            >
              <Plus size={18} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label="Zoom out"
              title="Zoom out"
              onClick={() =>
                setFreeViewport((v) => ({ ...v, zoom: Math.max(-2, v.zoom - 0.8) }))
              }
              style={{ border: 'none' }}
            >
              <Minus size={18} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label="Center route"
              title="Fit route to view"
              onClick={() =>
                setFreeViewport(
                  fitViewportForBounds(plan.allBounds, size.width, size.height),
                )
              }
              style={{ border: 'none' }}
            >
              <LocateFixed size={18} strokeWidth={1.8} />
            </button>
          </div>

          {/* 2D fallback / mode badge bottom-left above attribution */}
          {webglStatus === 'fallback-2d' && (
            <div
              className="pill floating-control"
              style={{
                position: 'absolute',
                bottom: 42,
                left: 14,
                zIndex: 15,
                fontSize: 11,
                color: 'var(--muted)',
              }}
            >
              2D Canvas mode active (WebGL unavailable)
            </div>
          )}
        </>
      )}

      {/* Main Shared Canvas + Optional MapLibre WebGL Basemap Layer */}
      <div
        style={{
          position: 'relative',
          width: frameRect.width,
          height: frameRect.height,
          borderRadius: editorMode === 'preview' ? 10 : 0,
          overflow: 'hidden',
          boxShadow:
            editorMode === 'preview'
              ? '0 12px 36px rgba(0, 0, 0, 0.5)'
              : 'none',
        }}
      >
        <div
          ref={mapHostRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 0,
            pointerEvents: 'none',
          }}
        />
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-atlascut-sign')) {
              e.preventDefault();
            }
          }}
          onDrop={(e) => {
            const signStyle = e.dataTransfer.getData('application/x-atlascut-sign');
            if (!signStyle || editorMode !== 'edit') return;
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            const pt = unprojectMercator(
              e.clientX - rect.left,
              e.clientY - rect.top,
              frameRect.width,
              frameRect.height,
              freeViewport.center,
              freeViewport.zoom,
            );
            const best = findSignRouteAttachments(pt, project.legs)[0];
            const signId = createId('sign');
            dispatch({
              type: 'ADD_SIGN',
              sign: {
                id: signId,
                point: pt,
                style: signStyle,
                show: 'always',
                attachment: best
                  ? { legId: best.legId, fraction: best.fraction }
                  : undefined,
              },
            });
            openDialog({ type: 'sign', signId });
          }}
          style={{
            position: 'relative',
            zIndex: 1,
            width: frameRect.width,
            height: frameRect.height,
            display: 'block',
            cursor:
              editorMode === 'edit'
                ? mapTool === 'pan'
                  ? 'grab'
                  : 'crosshair'
                : 'default',
          }}
        />
      </div>

      {/* Preview Transport Controls */}
      {editorMode === 'preview' && (
        <div
          className="floating-control"
          style={{
            marginTop: 12,
            padding: '8px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            width: Math.min(size.width - 24, 620),
          }}
        >
          <button
            type="button"
            className="btn-icon"
            aria-label={previewState === 'playing' ? 'Pause preview' : 'Play preview'}
            onClick={togglePlayPause}
          >
            {previewState === 'playing' ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button
            type="button"
            className="btn-icon"
            aria-label="Restart preview"
            onClick={resetPreview}
          >
            <RotateCcw size={18} />
          </button>

          <input
            type="range"
            aria-label="Preview timeline scrubber"
            min={0}
            max={Math.max(100, plan.totalDurationMs)}
            value={previewTimeMs}
            onChange={(e) => setPreviewTimeMs(Number(e.target.value))}
            style={{ flex: 1 }}
          />

          <span style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', minWidth: 74, textAlign: 'right' }}>
            {formatClock(previewTimeMs)} / {formatClock(plan.totalDurationMs)}
          </span>

          <button
            type="button"
            className="btn-icon"
            aria-label="Fullscreen preview"
            onClick={() => {
              void containerRef.current?.requestFullscreen?.().catch(() => undefined);
            }}
          >
            <Maximize2 size={18} />
          </button>

          <button
            type="button"
            className="btn"
            aria-label="Exit preview to edit map"
            onClick={closePreview}
          >
            <X size={16} />
            <span>Edit</span>
          </button>
        </div>
      )}
    </div>
  );
};
