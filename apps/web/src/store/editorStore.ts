import { create } from 'zustand';
import {
  applyProjectCommand,
  AssetRecord,
  createEmptyProject,
  createId,
  DEFAULT_ENTITLEMENTS,
  EntitlementConfig,
  Project,
  ProjectCommand,
} from '@travel-studio/project';
import { compileProject, TimelinePlan } from '@travel-studio/timeline';
import { DecodedMediaMap } from '@travel-studio/render';
import {
  deleteDraft,
  listDrafts,
  loadAssetRow,
  loadProjectRecord,
  saveAssetBlob,
  saveProjectRecord,
  StorageQuotaError,
  StoredProjectRow,
} from '../db/storage';

export type LeftPhase = 'picker' | 'detail';
export type EditorViewMode = 'edit' | 'preview';
export type PreviewState =
  | 'idle'
  | 'validating'
  | 'loading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'ended';
export type MapTool = 'pan' | 'add-stop' | 'draw-path' | 'place-sign';
export type InspectorTab = 'map' | 'motion' | 'labels' | 'recap';
export type ThemePreference = 'system' | 'light' | 'dark';

export type ActiveDialog =
  | null
  | { type: 'model'; legIndex: number }
  | { type: 'import'; tab: 'gpx' | 'google' | 'ai'; initialText?: string }
  | { type: 'media'; target: { kind: 'intro' | 'outro' } | { kind: 'stop'; stopId: string } }
  | { type: 'audio' }
  | { type: 'export' }
  | { type: 'sign'; signId: string }
  | { type: 'feedback' }
  | { type: 'account' };

interface EditorState {
  project: Project;
  plan: TimelinePlan;
  undoStack: Project[];
  redoStack: Project[];
  lastCoalesceKey: string | null;

  leftPhase: LeftPhase;
  expandedStopId: string | null;
  editorMode: EditorViewMode;
  previewState: PreviewState;
  previewTimeMs: number;
  previewError: string | null;

  mapTool: MapTool;
  drawnVertices: Array<[number, number]>;
  pendingSignStyle: string | null;

  activeInspectorTab: InspectorTab;
  activeDialog: ActiveDialog;
  lastFocusedElement: HTMLElement | null;

  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  saveError: string | null;
  drafts: StoredProjectRow[];

  themePreference: ThemePreference;
  entitlements: EntitlementConfig;
  reducedMotion: boolean;
  webglUnavailableSimulated: boolean;
  codecUnavailableSimulated: boolean;
  backendTilesEnabled: boolean;
  detectBackendCapabilities: () => Promise<void>;

  assetRecords: Record<string, AssetRecord>;
  decodedMedia: DecodedMediaMap;

  // Actions
  dispatch: (cmd: ProjectCommand, opts?: { coalesceKey?: string; skipHistory?: boolean }) => void;
  undo: () => void;
  redo: () => void;
  setLeftPhase: (phase: LeftPhase) => void;
  setExpandedStopId: (id: string | null) => void;
  setMapTool: (tool: MapTool, pendingSignStyle?: string | null) => void;
  addDrawnVertex: (pt: [number, number]) => void;
  clearDrawnVertices: () => void;
  setActiveInspectorTab: (tab: InspectorTab) => void;
  openDialog: (dialog: ActiveDialog) => void;
  closeDialog: () => void;

  startPreview: (thumbnailCaptureFn?: () => string | undefined) => void;
  closePreview: () => void;
  setPreviewTimeMs: (ms: number) => void;
  togglePlayPause: () => void;
  resetPreview: () => void;

  newProject: (opts?: { mode?: 'flat' | 'globe' | 'flyover'; templateProject?: Project }) => Promise<void>;
  loadDraft: (id: string) => Promise<void>;
  removeDraft: (id: string) => Promise<void>;
  refreshDrafts: () => Promise<void>;
  flushSave: (thumbnailDataUrl?: string) => Promise<void>;
  uploadAsset: (
    kind: AssetRecord['kind'],
    file: File,
    meta?: Partial<AssetRecord>,
  ) => Promise<AssetRecord>;
  hydrateProjectAssets: (project: Project) => Promise<void>;

  setThemePreference: (pref: ThemePreference) => void;
  toggleDevProUnlock: () => void;
  setReducedMotion: (val: boolean) => void;
  setWebglUnavailableSimulated: (val: boolean) => void;
  setCodecUnavailableSimulated: (val: boolean) => void;
}

let saveTimer: number | null = null;
let lastSavedRevision = -1;

function scheduleSave(get: () => EditorState, set: (partial: Partial<EditorState>) => void) {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
  }
  set({ saveStatus: 'saving', saveError: null });
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    void get().flushSave();
  }, 350);
}

const initialProject = createEmptyProject();

export const useEditorStore = create<EditorState>((set, get) => ({
  project: initialProject,
  plan: compileProject(initialProject),
  undoStack: [],
  redoStack: [],
  lastCoalesceKey: null,

  leftPhase: 'picker',
  expandedStopId: null,
  editorMode: 'edit',
  previewState: 'idle',
  previewTimeMs: 0,
  previewError: null,

  mapTool: 'pan',
  drawnVertices: [],
  pendingSignStyle: null,

  activeInspectorTab: 'map',
  activeDialog: null,
  lastFocusedElement: null,

  saveStatus: 'idle',
  saveError: null,
  drafts: [],

  themePreference:
    (typeof localStorage !== 'undefined' &&
      (localStorage.getItem('atlascut-theme') as ThemePreference)) ||
    'system',
  entitlements: {
    ...DEFAULT_ENTITLEMENTS,
    unlockAllInDev:
      typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_UNLOCK_ALL_PRO === 'true',
  },
  reducedMotion: false,
  webglUnavailableSimulated: false,
  codecUnavailableSimulated: false,
  backendTilesEnabled: false,
  detectBackendCapabilities: async () => {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) return;
      const data = (await res.json()) as {
        providers?: { mapTiles?: string };
      };
      set({
        backendTilesEnabled: data.providers?.mapTiles === 'maptiler',
      });
    } catch {
      // Offline / no backend API available; keep Natural Earth fallback
    }
  },

  assetRecords: {},
  decodedMedia: {
    images: new Map(),
    videos: new Map(),
  },

  dispatch: (cmd, opts) => {
    const state = get();
    const nextProject = applyProjectCommand(state.project, cmd);
    if (nextProject === state.project) return;

    const nextPlan = compileProject(nextProject);
    let nextUndo = state.undoStack;
    if (!opts?.skipHistory) {
      if (opts?.coalesceKey && opts.coalesceKey === state.lastCoalesceKey && state.undoStack.length > 0) {
        // Keep the snapshot before the drag started
        nextUndo = state.undoStack;
      } else {
        nextUndo = [...state.undoStack.slice(-49), state.project];
      }
    }

    const nextLeftPhase =
      nextProject.stops.length < 2 && state.leftPhase === 'detail'
        ? 'picker'
        : state.leftPhase;

    set({
      project: nextProject,
      plan: nextPlan,
      undoStack: nextUndo,
      redoStack: opts?.skipHistory ? state.redoStack : [],
      lastCoalesceKey: opts?.coalesceKey ?? null,
      leftPhase: nextLeftPhase,
      previewTimeMs: Math.min(state.previewTimeMs, nextPlan.totalDurationMs),
    });

    scheduleSave(get, set);
  },

  undo: () => {
    const state = get();
    const prev = state.undoStack[state.undoStack.length - 1];
    if (!prev) return;
    const nextUndo = state.undoStack.slice(0, -1);
    const nextPlan = compileProject(prev);
    set({
      project: prev,
      plan: nextPlan,
      undoStack: nextUndo,
      redoStack: [...state.redoStack, state.project],
      lastCoalesceKey: null,
      leftPhase: prev.stops.length < 2 ? 'picker' : state.leftPhase,
    });
    scheduleSave(get, set);
  },

  redo: () => {
    const state = get();
    const next = state.redoStack[state.redoStack.length - 1];
    if (!next) return;
    const nextRedo = state.redoStack.slice(0, -1);
    const nextPlan = compileProject(next);
    set({
      project: next,
      plan: nextPlan,
      undoStack: [...state.undoStack, state.project],
      redoStack: nextRedo,
      lastCoalesceKey: null,
    });
    scheduleSave(get, set);
  },

  setLeftPhase: (phase) => set({ leftPhase: phase }),
  setExpandedStopId: (id) =>
    set((s) => ({ expandedStopId: s.expandedStopId === id ? null : id })),

  setMapTool: (tool, pendingSignStyle = null) =>
    set({
      mapTool: tool,
      pendingSignStyle,
      drawnVertices: tool === 'draw-path' ? [] : get().drawnVertices,
    }),

  addDrawnVertex: (pt) =>
    set((s) => ({ drawnVertices: [...s.drawnVertices, pt] })),

  clearDrawnVertices: () => set({ drawnVertices: [] }),

  setActiveInspectorTab: (tab) => set({ activeInspectorTab: tab }),

  openDialog: (dialog) => {
    const active =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    set({ activeDialog: dialog, lastFocusedElement: active });
  },

  closeDialog: () => {
    const prev = get().lastFocusedElement;
    set({ activeDialog: null, lastFocusedElement: null });
    if (prev && typeof prev.focus === 'function') {
      window.setTimeout(() => prev.focus(), 0);
    }
  },

  startPreview: (thumbnailCaptureFn) => {
    const state = get();
    if (state.project.stops.length < 2) {
      set({
        previewState: 'idle',
        previewError: 'Add at least two stops to preview.',
      });
      return;
    }
    const plan = compileProject(state.project);
    const nextProject = applyProjectCommand(state.project, {
      type: 'MARK_PREVIEW_READY',
    });
    const thumb = thumbnailCaptureFn?.();

    set({
      project: nextProject,
      plan,
      editorMode: 'preview',
      previewState: 'playing',
      previewTimeMs: 0,
      previewError: null,
    });

    void get().flushSave(thumb);
  },

  closePreview: () =>
    set({
      editorMode: 'edit',
      previewState: 'ready',
    }),

  setPreviewTimeMs: (ms) => {
    const total = get().plan.totalDurationMs;
    const clamped = Math.max(0, Math.min(total, ms));
    set({
      previewTimeMs: clamped,
      previewState:
        clamped >= total && get().previewState === 'playing'
          ? 'ended'
          : get().previewState,
    });
  },

  togglePlayPause: () => {
    const state = get();
    if (state.previewState === 'playing') {
      set({ previewState: 'paused' });
    } else {
      const restart = state.previewTimeMs >= state.plan.totalDurationMs;
      set({
        previewState: 'playing',
        previewTimeMs: restart ? 0 : state.previewTimeMs,
      });
    }
  },

  resetPreview: () =>
    set({
      previewTimeMs: 0,
      previewState: 'ready',
    }),

  newProject: async (opts) => {
    await get().flushSave();
    const base = opts?.templateProject
      ? {
          ...structuredClone(opts.templateProject),
          id: createId('proj'),
          revision: 0,
          updatedAt: new Date().toISOString(),
        }
      : createEmptyProject(
          opts?.mode
            ? {
                settings: {
                  ...createEmptyProject().settings,
                  mode: opts.mode,
                  styleId:
                    opts.mode === 'flyover' ? 'earth-flyover' : 'sunlit-coast',
                },
              }
            : undefined,
        );
    lastSavedRevision = -1;
    set({
      project: base,
      plan: compileProject(base),
      undoStack: [],
      redoStack: [],
      lastCoalesceKey: null,
      leftPhase: base.stops.length >= 2 ? 'detail' : 'picker',
      expandedStopId: null,
      editorMode: 'edit',
      previewState: 'idle',
      previewTimeMs: 0,
      mapTool: 'pan',
      drawnVertices: [],
    });
    await get().flushSave();
  },

  loadDraft: async (id) => {
    await get().flushSave();
    const row = await loadProjectRecord(id);
    if (!row) return;
    lastSavedRevision = row.project.revision;
    set({
      project: row.project,
      plan: compileProject(row.project),
      undoStack: [],
      redoStack: [],
      leftPhase: row.project.stops.length >= 2 ? 'detail' : 'picker',
      expandedStopId: null,
      editorMode: 'edit',
      previewState: row.project.hasSuccessfulPreview ? 'ready' : 'idle',
      previewTimeMs: 0,
      saveStatus: 'saved',
    });
    await get().hydrateProjectAssets(row.project);
  },

  removeDraft: async (id) => {
    await deleteDraft(id);
    await get().refreshDrafts();
  },

  refreshDrafts: async () => {
    const drafts = await listDrafts();
    set({ drafts });
  },

  flushSave: async (thumbnailDataUrl) => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    const { project } = get();
    // Avoid overwriting storage with an untouched empty project unless user interacted
    if (project.stops.length === 0 && project.revision === 0 && !thumbnailDataUrl) {
      return;
    }
    try {
      const res = await saveProjectRecord(
        project,
        thumbnailDataUrl,
        lastSavedRevision >= 0 ? lastSavedRevision : undefined,
      );
      if (res.conflict) {
        set({
          saveStatus: 'error',
          saveError: `Another tab saved revision ${res.serverRevision}. Reload or export a backup to avoid overwriting.`,
        });
        return;
      }
      lastSavedRevision = project.revision;
      set({ saveStatus: 'saved', saveError: null });
      void get().refreshDrafts();
    } catch (err) {
      const msg =
        err instanceof StorageQuotaError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to save draft locally.';
      set({ saveStatus: 'error', saveError: msg });
    }
  },

  uploadAsset: async (kind, file, meta) => {
    const id = createId('asset');
    const url = URL.createObjectURL(file);
    let width: number | undefined;
    let height: number | undefined;
    let durationMs: number | undefined;

    try {
      if (kind === 'image' || kind === 'avatar') {
        const img = new Image();
        img.src = url;
        await img.decode();
        width = img.naturalWidth;
        height = img.naturalHeight;
        if (width > 8192 || height > 8192) {
          throw new Error('Image dimensions exceed 8192px safety limit.');
        }
        get().decodedMedia.images.set(id, img);
      } else if (kind === 'video') {
        const video = document.createElement('video');
        video.src = url;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        await new Promise<void>((resolve, reject) => {
          video.onloadedmetadata = () => resolve();
          video.onerror = () => reject(new Error('Could not decode video file.'));
        });
        width = video.videoWidth;
        height = video.videoHeight;
        durationMs = Math.round(video.duration * 1000);
        get().decodedMedia.videos.set(id, video);
      }

      const record: AssetRecord = {
        id,
        kind,
        name: file.name,
        mime: file.type || 'application/octet-stream',
        bytes: file.size,
        width,
        height,
        durationMs,
        createdAt: new Date().toISOString(),
        ...meta,
      };
      await saveAssetBlob(record, file);
      set((s) => ({
        assetRecords: { ...s.assetRecords, [id]: record },
      }));
      get().dispatch({ type: 'REGISTER_ASSET', assetId: id }, { skipHistory: true });
      return record;
    } finally {
      if (kind !== 'video') {
        URL.revokeObjectURL(url);
      }
    }
  },

  hydrateProjectAssets: async (project) => {
    for (const id of project.assetIds) {
      const row = await loadAssetRow(id);
      if (!row) continue;
      set((s) => ({
        assetRecords: { ...s.assetRecords, [id]: row.record },
      }));
      if (row.record.kind === 'image' || row.record.kind === 'avatar') {
        const url = URL.createObjectURL(row.blob);
        const img = new Image();
        img.src = url;
        await img.decode().catch(() => undefined);
        get().decodedMedia.images.set(id, img);
        URL.revokeObjectURL(url);
      } else if (row.record.kind === 'video') {
        const url = URL.createObjectURL(row.blob);
        const video = document.createElement('video');
        video.src = url;
        video.muted = true;
        video.playsInline = true;
        await new Promise<void>((resolve) => {
          video.onloadedmetadata = () => resolve();
          video.onerror = () => resolve();
        });
        get().decodedMedia.videos.set(id, video);
      }
    }
  },

  setThemePreference: (pref) => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('atlascut-theme', pref);
    }
    set({ themePreference: pref });
  },

  toggleDevProUnlock: () =>
    set((s) => ({
      entitlements: {
        ...s.entitlements,
        unlockAllInDev: !s.entitlements.unlockAllInDev,
      },
    })),

  setReducedMotion: (val) => set({ reducedMotion: val }),
  setWebglUnavailableSimulated: (val) => set({ webglUnavailableSimulated: val }),
  setCodecUnavailableSimulated: (val) => set({ codecUnavailableSimulated: val }),
}));
