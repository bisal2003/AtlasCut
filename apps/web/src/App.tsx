import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  CircleAlert,
  Crown,
  Download,
  LoaderCircle,
  MoreVertical,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  Save,
  SlidersHorizontal,
  Square,
  UserRound,
} from 'lucide-react';
import { hasProAccess } from '@travel-studio/project';
import { useEditorStore } from './store/editorStore';
import { TEMPLATES_CATALOG } from './templates/presets';
import { BrandMark, HomeView } from './components/HomeView';

const LazyEditorWorkspace = React.lazy(() => import('./components/EditorWorkspace'));
const LazyDialogHost = React.lazy(() =>
  import('./components/Dialogs').then((m) => ({ default: m.ActiveDialogHost })),
);

type ParsedHash =
  | { view: 'home' | 'templates' | 'world' }
  | {
      view: 'editor';
      mode?: 'flyover';
      importTab?: 'gpx' | 'google' | 'ai';
      templateId?: string;
    };

function parseHash(rawHash: string): ParsedHash {
  const hash = rawHash || '#';
  if (hash === '#' || hash === '#/' || hash === '') {
    return { view: 'home' };
  }
  if (hash.startsWith('#templates')) {
    return { view: 'templates' };
  }
  if (hash.startsWith('#world')) {
    return { view: 'world' };
  }
  if (hash.startsWith('#editor')) {
    const qIdx = hash.indexOf('?');
    const params = new URLSearchParams(qIdx >= 0 ? hash.slice(qIdx + 1) : '');
    const imp = params.get('import');
    return {
      view: 'editor',
      mode: params.get('new') === 'flyover' ? 'flyover' : undefined,
      importTab:
        imp === 'gpx' || imp === 'google' || imp === 'ai' ? imp : undefined,
      templateId: params.get('template') ?? undefined,
    };
  }
  return { view: 'home' };
}

export function App() {
  const {
    project,
    leftPhase,
    saveStatus,
    saveError,
    themePreference,
    entitlements,
    activeDialog,
    dispatch,
    newProject,
    flushSave,
    startPreview,
    openDialog,

  } = useEditorStore();

  const [hash, setHash] = useState<string>(() => window.location.hash || '#');
  const [ratioMenuOpen, setRatioMenuOpen] = useState(false);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<'none' | 'stops' | 'inspector'>('none');
  const captureThumbRef = useRef<(() => string | undefined) | undefined>(undefined);
  const handledQueryRef = useRef<string>('');

  // Sync theme attribute to <html>
  useEffect(() => {
    const apply = () => {
      const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const effective =
        themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference;
      document.documentElement.setAttribute('data-theme', effective);
    };
    apply();
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', apply);
    return () => mq?.removeEventListener?.('change', apply);
  }, [themePreference]);

  // Listen to hash changes & flush save before navigating
  useEffect(() => {
    const onHashChange = () => {
      void flushSave();
      setHash(window.location.hash || '#');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [flushSave]);

  const navigate = useCallback(
    (nextHash: string) => {
      void flushSave();
      window.location.hash = nextHash;
      setHash(nextHash);
    },
    [flushSave],
  );

  const parsed = parseHash(hash);

  // Handle editor deep-link query intents (?new=flyover, ?import=..., ?template=...)
  useEffect(() => {
    if (parsed.view !== 'editor') {
      handledQueryRef.current = '';
      return;
    }
    if (handledQueryRef.current === hash) return;
    handledQueryRef.current = hash;

    if (parsed.templateId) {
      const tmpl = TEMPLATES_CATALOG.find((t) => t.id === parsed.templateId);
      if (tmpl) {
        void newProject({ templateProject: tmpl.buildProject() });
      }
    } else if (parsed.mode === 'flyover') {
      void newProject({ mode: 'flyover' }).then(() => {
        dispatch({ type: 'APPLY_PRESET', presetId: 'satellite-flyover', updateLegModel: true });
      });
    } else if (parsed.importTab) {
      openDialog({ type: 'import', tab: parsed.importTab });
    }
  }, [parsed, hash, newProject, openDialog]);

  const handleStartPreview = useCallback(() => {
    startPreview(() => captureThumbRef.current?.());
  }, [startPreview]);

  if (parsed.view !== 'editor') {
    return (
      <>
        <HomeView route={parsed.view} navigate={navigate} />
        {activeDialog && (
          <Suspense fallback={null}>
            <LazyDialogHost />
          </Suspense>
        )}
      </>
    );
  }

  const proUnlocked = hasProAccess(entitlements);
  const RatioIcon =
    project.settings.ratio === '9:16'
      ? RectangleVertical
      : project.settings.ratio === '1:1'
        ? Square
        : RectangleHorizontal;

  return (
    <div className="editor-shell">
      {/* Observed Editor Header: y=0..69 */}
      <header className="editor-header" data-testid="editor-header">
        <button
          type="button"
          onClick={() => navigate('#')}
          aria-label="Back to Travel Studio Home"
          style={{
            border: 'none',
            background: 'transparent',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            cursor: 'pointer',
            padding: 4,
          }}
        >
          <BrandMark size={26} />
          <span style={{ fontWeight: 700, fontSize: 15 }}>AtlasCut</span>
        </button>

        <div
          className="header-divider"
          aria-hidden="true"
          style={{ width: 1, height: 28, background: 'var(--border)', margin: '0 2px' }}
        />

        {/* Save Status Indicator */}
        <button
          type="button"
          className="btn header-desktop-only"
          onClick={() => void flushSave()}
          title={saveError ?? 'Save draft locally'}
          style={{ padding: '5px 10px', minHeight: 32, fontSize: 12, borderColor: 'transparent', background: 'var(--bg-subtle)' }}
        >
          {saveStatus === 'saving' ? (
            <LoaderCircle size={15} color="var(--active)" />
          ) : saveStatus === 'error' ? (
            <CircleAlert size={15} color="var(--danger)" />
          ) : saveStatus === 'saved' ? (
            <Check size={15} color="var(--success)" />
          ) : (
            <Save size={15} color="var(--muted)" />
          )}
          <span>
            {saveStatus === 'saving'
              ? 'Saving...'
              : saveStatus === 'error'
                ? 'Save issue'
                : saveStatus === 'saved'
                  ? project.hasSuccessfulPreview
                    ? 'Saved on device'
                    : 'Draft saved (preview for thumb)'
                  : 'Local draft'}
          </span>
        </button>

        {/* Editable Title */}
        <input
          type="text"
          aria-label="Project title"
          value={project.title}
          onChange={(e) =>
            dispatch(
              { type: 'SET_TITLE', title: e.target.value },
              { coalesceKey: 'title' },
            )
          }
          style={{
            border: '1px solid transparent',
            borderRadius: 8,
            padding: '5px 9px',
            fontSize: 14,
            fontWeight: 600,
            background: 'transparent',
            minWidth: 100,
            maxWidth: 230,
            flex: '0 1 180px',
          }}
        />

        {/* Outlined New project button */}
        <button
          type="button"
          className="btn header-desktop-only"
          onClick={() => void newProject()}
          title="Start a new empty project (keeps saved drafts)"
        >
          <Plus size={16} />
          <span>New project</span>
        </button>

        <div style={{ flex: 1 }} />

        {/* Format Dropdown */}
        <div className="header-desktop-only" style={{ position: 'relative' }}>
          <button
            type="button"
            className="btn"
            onClick={() => setRatioMenuOpen((v) => !v)}
            aria-expanded={ratioMenuOpen}
            aria-label="Video aspect ratio"
          >
            <RatioIcon size={16} />
            <span>{project.settings.ratio==='16:9'?'Wide Landscape':project.settings.ratio==='9:16'?'Tall Portrait':'Square'} ({project.settings.ratio})</span>
            <ChevronDown size={14} />
          </button>
          {ratioMenuOpen && (
            <div
              className="floating-control"
              style={{
                position: 'absolute',
                right: 0,
                top: '108%',
                width: 170,
                padding: 4,
                zIndex: 50,
              }}
            >
              {(
                [
                  ['16:9', 'Landscape 16:9', RectangleHorizontal],
                  ['9:16', 'Portrait 9:16', RectangleVertical],
                  ['1:1', 'Square 1:1', Square],
                ] as const
              ).map(([r, label, Icon]) => (
                <button
                  key={r}
                  type="button"
                  className="btn"
                  onClick={() => {
                    dispatch({ type: 'UPDATE_SETTINGS', patch: { ratio: r } });
                    setRatioMenuOpen(false);
                  }}
                  style={{
                    width: '100%',
                    justifyContent: 'flex-start',
                    border: 'none',
                    background:
                      project.settings.ratio === r
                        ? 'var(--selected-fill)'
                        : 'transparent',
                  }}
                >
                  <Icon size={15} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Tablet/Phone Inspector Toggle */}
        <button
          type="button"
          className="btn-icon tablet-inspector-btn"
          aria-label="Toggle inspector"
          onClick={() =>
            setMobileSheet((s) => (s === 'inspector' ? 'none' : 'inspector'))
          }
          title="Inspector"
        >
          <SlidersHorizontal size={17} />
        </button>

        {/* Warm light Export button */}
        <button
          type="button"
          className="btn btn-warm"
          disabled={project.stops.length < 2 && leftPhase === 'picker'}
          onClick={() => openDialog({ type: 'export' })}
        >
          <Download size={16} />
          <span>Export video</span>
        </button>

        {/* Gold Pro Action */}
        <button
          type="button"
          className="btn btn-pro header-desktop-only"
          onClick={() => openDialog({ type: 'account' })}
          title="View workspace settings"
        >
          <Crown size={15} color="#B45309" />
          <span>{proUnlocked ? 'Pro Active' : 'Free plan'}</span>
        </button>

        {/* Account */}
        <button
          type="button"
          className="btn-icon header-desktop-only"
          aria-label="Account and diagnostics"
          onClick={() => openDialog({ type: 'account' })}
        >
          <UserRound size={18} />
        </button>

        {/* Mobile Overflow Menu (<900px) */}
        <div className="header-mobile-only" style={{ position: 'relative' }}>
          <button
            type="button"
            className="btn-icon"
            aria-label="More project actions"
            aria-expanded={overflowMenuOpen}
            onClick={() => setOverflowMenuOpen((v) => !v)}
          >
            <MoreVertical size={18} />
          </button>
          {overflowMenuOpen && (
            <div
              className="floating-control"
              style={{
                position: 'absolute',
                right: 0,
                top: '108%',
                width: 210,
                padding: 6,
                zIndex: 60,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <button
                type="button"
                className="btn"
                style={{ justifyContent: 'flex-start', border: 'none' }}
                onClick={() => {
                  setOverflowMenuOpen(false);
                  void newProject();
                }}
              >
                <Plus size={15} />
                <span>New project</span>
              </button>
              <button
                type="button"
                className="btn"
                style={{ justifyContent: 'flex-start', border: 'none' }}
                onClick={() => {
                  const nextRatio =
                    project.settings.ratio === '16:9'
                      ? '9:16'
                      : project.settings.ratio === '9:16'
                        ? '1:1'
                        : '16:9';
                  dispatch({ type: 'UPDATE_SETTINGS', patch: { ratio: nextRatio } });
                }}
              >
                <RatioIcon size={15} />
                <span>Aspect: {project.settings.ratio}</span>
              </button>
              <button
                type="button"
                className="btn"
                style={{ justifyContent: 'flex-start', border: 'none' }}
                onClick={() => {
                  openDialog({ type: 'account' });
                  setOverflowMenuOpen(false);
                }}
              >
                <Crown size={15} color="#B45309" />
                <span>{proUnlocked ? 'Pro Active' : 'Free plan'}</span>
              </button>
              <button
                type="button"
                className="btn"
                style={{ justifyContent: 'flex-start', border: 'none' }}
                onClick={() => {
                  setOverflowMenuOpen(false);
                  openDialog({ type: 'account' });
                }}
              >
                <UserRound size={15} />
                <span>Account & Diagnostics</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {saveError && (
        <div style={{ padding: '6px 16px', background: '#FEE2E2', color: '#991B1B', fontSize: 12 }}>
          {saveError}
        </div>
      )}

      {/* 3-Column Workspace (lazy code-split) */}
      <Suspense
        fallback={
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)' }}>
            Loading 3D map workspace…
          </div>
        }
      >
        <LazyEditorWorkspace
          onStartPreview={handleStartPreview}
          mobileSheet={mobileSheet}
          registerThumbnailCapture={(fn) => {
            captureThumbRef.current = fn;
          }}
        />
      </Suspense>

      {/* Mobile bottom sheet quick bar (<900px) */}
      <style>{`
        .tablet-inspector-btn { display: none; }
        .mobile-sheet-bar { display: none; }
        .header-mobile-only { display: none; }
        @media (max-width: 1199px) and (min-width: 900px) {
          .tablet-inspector-btn { display: inline-flex; }
        }
        @media (max-width: 899px) {
          .header-desktop-only, .header-divider { display: none !important; }
          .header-mobile-only { display: inline-flex; }
          .mobile-sheet-bar {
            display: flex;
            height: 52px;
            background: var(--bg-card);
            border-top: 1px solid var(--border);
            justify-content: space-around;
            align-items: center;
            z-index: 50;
          }
        }
      `}</style>
      <div className="mobile-sheet-bar">
        <button
          type="button"
          className="btn"
          onClick={() => setMobileSheet((s) => (s === 'stops' ? 'none' : 'stops'))}
        >
          Stops ({project.stops.length})
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            setMobileSheet((s) => (s === 'inspector' ? 'none' : 'inspector'))
          }
        >
          Inspector
        </button>
      </div>
    </div>
  );
}
export default App;
