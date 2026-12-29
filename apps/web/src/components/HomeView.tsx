import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Earth,
  Headset,
  House,
  Link2,
  Monitor,
  Moon,
  Orbit,
  PanelsTopLeft,
  Pause,
  Play,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import {
  GUIDES_CAROUSEL,
  SEASONAL_ARTWORK,
  TEMPLATES_CATALOG,
} from '../templates/presets';
import { useEditorStore } from '../store/editorStore';
import { buildProjectBackup, restoreProjectBackup } from '../db/storage';

export const BrandMark: React.FC<{ size?: number }> = ({ size = 26 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 28 28"
    fill="none"
    aria-hidden="true"
  >
    <rect width="28" height="28" rx="8" fill="#2563C9" />
    <path
      d="M7 20C10.5 14 13 17 16 11.5C17.8 8.2 20 8.5 21.5 7.5"
      stroke="#FFFFFF"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <circle cx="7" cy="20" r="2.2" fill="#F6AF00" />
    <circle cx="21" cy="8" r="2.4" fill="#FFFFFF" />
  </svg>
);

export const HomeView: React.FC<{
  route: 'home' | 'templates' | 'world';
  navigate: (hash: string) => void;
}> = ({ route, navigate }) => {
  const {
    drafts,
    themePreference,
    entitlements,
    setThemePreference,
    refreshDrafts,
    removeDraft,
    openDialog,
    loadDraft,
  } = useEditorStore();

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const [autoplay, setAutoplay] = useState(true);
  const [templateCat, setTemplateCat] = useState<string>('All');
  const [restoreError, setRestoreError] = useState<string | null>(null);

  useEffect(() => {
    void refreshDrafts();
  }, [refreshDrafts]);

  useEffect(() => {
    if (!autoplay || route !== 'home') return;
    const id = window.setInterval(() => {
      const el = carouselRef.current;
      if (!el) return;
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 8) {
        el.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        el.scrollBy({ left: 260, behavior: 'smooth' });
      }
    }, 4500);
    return () => window.clearInterval(id);
  }, [autoplay, route]);

  const handleRestoreFile = async (file: File) => {
    setRestoreError(null);
    try {
      const text = await file.text();
      const restored = await restoreProjectBackup(text);
      await refreshDrafts();
      await loadDraft(restored.id);
      navigate('#editor');
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Invalid backup file.');
    }
  };

  const filteredTemplates =
    templateCat === 'All'
      ? TEMPLATES_CATALOG
      : TEMPLATES_CATALOG.filter((t) => t.category === templateCat);

  return (
    <div className="home-shell">
      {/* Left Navigation Rail (~256px) */}
      <nav className="home-rail" aria-label="Workspace navigation" data-testid="home-rail">
        {/* Horizontal brand lockup */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 6px' }}>
          <BrandMark />
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <strong style={{ fontSize: 16, fontWeight: 700 }}>AtlasCut</strong>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>Travel Studio</span>
          </div>
        </div>

        {/* Account Card */}
        <button
          type="button"
          className="card"
          onClick={() => openDialog({ type: 'account' })}
          style={{
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              border: '1.5px solid var(--border)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <UserRound size={18} strokeWidth={1.8} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 13 }}>Guest</div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
              {entitlements.unlockAllInDev ? 'Dev Pro Unlocked' : 'Sign in • Free plan'}
            </div>
          </div>
          <ChevronRight size={16} color="var(--muted)" />
        </button>

        {/* Primary Nav Links */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button
            type="button"
            onClick={() => navigate('#')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '9px 12px',
              borderRadius: 10,
              border: 'none',
              cursor: 'pointer',
              background: route === 'home' ? 'var(--selected-fill)' : 'transparent',
              color: route === 'home' ? 'var(--active)' : 'var(--ink)',
              fontWeight: route === 'home' ? 600 : 500,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <House size={18} strokeWidth={1.8} />
              <span>Home</span>
            </span>
            {route === 'home' && (
              <span
                aria-hidden="true"
                style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--active)' }}
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate('#templates')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '9px 12px',
              borderRadius: 10,
              border: 'none',
              cursor: 'pointer',
              background: route === 'templates' ? 'var(--selected-fill)' : 'transparent',
              color: route === 'templates' ? 'var(--active)' : 'var(--ink)',
              fontWeight: route === 'templates' ? 600 : 500,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <PanelsTopLeft size={18} strokeWidth={1.8} />
              <span>Templates</span>
            </span>
            {route === 'templates' && (
              <span
                aria-hidden="true"
                style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--active)' }}
              />
            )}
          </button>
        </div>

        <div style={{ flex: 1 }} />

        {/* Related World Product Card */}
        <button
          type="button"
          className="card"
          onClick={() => navigate('#world')}
          style={{
            padding: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            textAlign: 'left',
            cursor: 'pointer',
            background: route === 'world' ? 'var(--selected-fill)' : 'var(--bg-card)',
          }}
        >
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: 'var(--selected-fill)',
              color: 'var(--active)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Earth size={18} strokeWidth={1.8} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 12 }}>World Map Animator</div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>Separate territory studio</div>
          </div>
        </button>

        {/* System / Light / Dark Theme Switcher */}
        <div
          role="group"
          aria-label="Color theme"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 4,
            padding: 3,
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--bg-card)',
          }}
        >
          {(
            [
              ['system', 'System', Monitor],
              ['light', 'Light', Sun],
              ['dark', 'Dark', Moon],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = themePreference === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                aria-label={`${label} theme`}
                onClick={() => setThemePreference(id)}
                style={{
                  border: 'none',
                  borderRadius: 8,
                  padding: '6px 4px',
                  fontSize: 11,
                  fontWeight: active ? 600 : 500,
                  background: active ? 'var(--selected-fill)' : 'transparent',
                  color: active ? 'var(--active)' : 'var(--muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  cursor: 'pointer',
                }}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="btn"
          onClick={() => openDialog({ type: 'feedback' })}
          style={{ justifyContent: 'flex-start' }}
        >
          <Headset size={16} />
          <span>Help & Feedback</span>
        </button>
      </nav>

      {/* Main Surface */}
      <main className="home-main" data-testid="home-main">
        {route === 'home' && (
          <>
            {/* 140px-tall Seasonal Green Banner */}
            <section
              className="home-banner"
              aria-label="Seasonal featured collection"
              style={{ background: SEASONAL_ARTWORK.gradient }}
            >
              <div style={{ maxWidth: 520 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', opacity: 0.85 }}>
                  {SEASONAL_ARTWORK.eyebrow}
                </div>
                <h1 style={{ margin: '4px 0', fontSize: 22, fontWeight: 700 }}>
                  {SEASONAL_ARTWORK.title}
                </h1>
                <p style={{ margin: 0, fontSize: 13, opacity: 0.9 }}>
                  {SEASONAL_ARTWORK.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(SEASONAL_ARTWORK.ctaHash)}
                style={{
                  background: '#FFFFFF',
                  color: '#14532D',
                  border: 'none',
                  borderRadius: 999,
                  padding: '10px 20px',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                  flexShrink: 0,
                }}
              >
                {SEASONAL_ARTWORK.accentGlyph} {SEASONAL_ARTWORK.ctaLabel}
              </button>
            </section>

            {/* Quick Actions Row: 1 double-width dark Flyover recap + 3 white quick actions */}
            <section className="home-quick-grid" aria-label="Quick start actions">
              <button
                type="button"
                onClick={() => navigate('#editor?new=flyover')}
                style={{
                  borderRadius: 12,
                  border: '1px solid #1E293B',
                  background: 'linear-gradient(135deg, #0F172A 0%, #1E3A5F 100%)',
                  color: '#FFFFFF',
                  padding: '16px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  textAlign: 'left',
                  cursor: 'pointer',
                  minHeight: 88,
                }}
              >
                <div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#38BDF8', fontWeight: 600 }}>
                    <Orbit size={16} />
                    <span>FLYOVER RECAP</span>
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>
                    Annual Travel Recap
                  </div>
                  <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
                    Cinematic pitched 3D flyover across your highlights
                  </div>
                </div>
                <ChevronRight size={20} color="#94A3B8" />
              </button>

              <button
                type="button"
                className="card"
                onClick={() => navigate('#editor')}
                style={{
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    background: 'var(--selected-fill)',
                    color: 'var(--active)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Plus size={18} />
                </span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>New trip</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>Start from cities</div>
                </div>
              </button>

              <button
                type="button"
                className="card"
                onClick={() => navigate('#editor?import=gpx')}
                style={{
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    background: 'var(--selected-fill)',
                    color: 'var(--active)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Upload size={18} />
                </span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>Track file</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>GPX / KML / KMZ</div>
                </div>
              </button>

              <button
                type="button"
                className="card"
                onClick={() => navigate('#editor?import=google')}
                style={{
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    background: 'var(--selected-fill)',
                    color: 'var(--active)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Link2 size={18} />
                </span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>Maps link</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>Paste shared route</div>
                </div>
              </button>
            </section>

            {/* Quick AI Itinerary bar */}
            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn"
                onClick={() => navigate('#editor?import=ai')}
              >
                <Sparkles size={15} color="var(--active)" />
                <span>Open Itinerary Assistant</span>
              </button>
            </div>

            {/* Guides Carousel */}
            <section style={{ marginTop: 24 }} aria-label="Guides and inspiration">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Guides & Inspiration</h2>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={autoplay ? 'Pause guides autoplay' : 'Play guides autoplay'}
                    onClick={() => setAutoplay((v) => !v)}
                  >
                    {autoplay ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label="Scroll guides left"
                    onClick={() => carouselRef.current?.scrollBy({ left: -260, behavior: 'smooth' })}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label="Scroll guides right"
                    onClick={() => carouselRef.current?.scrollBy({ left: 260, behavior: 'smooth' })}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              <div ref={carouselRef} className="carousel-track">
                {GUIDES_CAROUSEL.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className="card"
                    onClick={() => navigate(g.actionHash)}
                    style={{
                      minWidth: 235,
                      padding: 14,
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div
                      style={{
                        height: 68,
                        borderRadius: 9,
                        background: g.gradient,
                        padding: 10,
                        color: '#FFFFFF',
                        display: 'flex',
                        alignItems: 'flex-end',
                        fontWeight: 600,
                        fontSize: 11,
                      }}
                    >
                      {g.tag}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{g.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>{g.description}</div>
                  </button>
                ))}
              </div>
            </section>

            {/* Local Drafts Section */}
            <section style={{ marginTop: 28 }} aria-label="Local drafts">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Local Drafts</h2>
                <label className="btn" style={{ fontSize: 12 }}>
                  <Upload size={14} />
                  <span>Restore backup (.json)</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleRestoreFile(f);
                    }}
                  />
                </label>
              </div>

              {restoreError && (
                <div style={{ padding: 10, borderRadius: 10, background: '#FEE2E2', color: '#991B1B', fontSize: 12, marginBottom: 10 }}>
                  {restoreError}
                </div>
              )}

              {drafts.length === 0 ? (
                <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>
                  No saved journeys on this device yet. Click <strong>New trip</strong> to start and preview your first route.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                  {drafts.map((row) => (
                    <div key={row.id} className="card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                      <div
                        style={{
                          height: 112,
                          background: 'var(--bg-subtle)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderBottom: '1px solid var(--border)',
                        }}
                      >
                        {row.thumbnailDataUrl ? (
                          <img
                            src={row.thumbnailDataUrl}
                            alt={`${row.project.title} preview`}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                            Preview to generate thumbnail
                          </span>
                        )}
                      </div>
                      <div style={{ padding: 12, flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontWeight: 600 }}>{row.project.title || 'Untitled journey'}</div>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {row.project.stops.length} stops • {row.project.settings.ratio}
                        </div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ flex: 1, fontSize: 12 }}
                            onClick={async () => {
                              await loadDraft(row.id);
                              navigate('#editor');
                            }}
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label={`Download backup for ${row.project.title}`}
                            title="Download packaged backup"
                            onClick={async () => {
                              const blob = await buildProjectBackup(row.project);
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `${(row.project.title || 'journey').replace(/[^\w-]+/g, '_')}.atlascut.json`;
                              a.click();
                              window.setTimeout(() => URL.revokeObjectURL(url), 4000);
                            }}
                          >
                            <Download size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label={`Delete ${row.project.title}`}
                            onClick={() => void removeDraft(row.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {route === 'templates' && (
          <section aria-label="Templates gallery">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h1 style={{ margin: 0, fontSize: 22 }}>Templates</h1>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {['All', 'Seasonal', 'Road Trip', 'Rail', 'Flight'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="pill"
                    onClick={() => setTemplateCat(c)}
                    style={{
                      border: '1px solid var(--border)',
                      cursor: 'pointer',
                      background: templateCat === c ? 'var(--selected-fill)' : 'var(--bg-card)',
                      borderColor: templateCat === c ? 'var(--active)' : 'var(--border)',
                      color: templateCat === c ? 'var(--active)' : 'var(--muted)',
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
              {filteredTemplates.map((t) => (
                <div key={t.id} className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div
                    style={{
                      height: 110,
                      borderRadius: 10,
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      position: 'relative',
                    }}
                  >
                    <svg width="180" height="70" viewBox="0 0 180 70">
                      <path
                        d="M 20 50 Q 90 10 160 35"
                        fill="none"
                        stroke={t.accentColor}
                        strokeWidth="3"
                        strokeDasharray="6 4"
                      />
                      <circle cx="20" cy="50" r="5" fill={t.accentColor} />
                      <circle cx="160" cy="35" r="5" fill={t.accentColor} />
                    </svg>
                    <span className="pill" style={{ position: 'absolute', bottom: 8, right: 8, background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
                      {t.ratio} • {t.durationLabel}
                    </span>
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{t.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{t.summary}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      onClick={() => navigate(`#editor?template=${t.id}`)}
                    >
                      Use a copy
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {route === 'world' && (
          <section aria-label="World Map Animator">
            <div className="card" style={{ padding: 28, maxWidth: 640 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <Earth size={24} color="var(--active)" />
                <h1 style={{ margin: 0, fontSize: 20 }}>World Map Animator</h1>
              </div>
              <p style={{ color: 'var(--muted)', lineHeight: 1.5 }}>
                World Map Animator is kept as a separate destination from Travel Studio, as historical territory timelines sit outside the route-based journey workspace.
              </p>
              <button type="button" className="btn btn-primary" onClick={() => navigate('#')}>
                Back to Travel Studio Home
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Floating Right Edge Feedback Pill */}
      <button
        type="button"
        className="feedback-edge-btn"
        onClick={() => openDialog({ type: 'feedback' })}
      >
        Feedback
      </button>
    </div>
  );
};
