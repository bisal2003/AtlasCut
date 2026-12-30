import React, { useState } from 'react';
import { Download, Layers, MapPin, Plane, Play } from 'lucide-react';

interface ShowcaseStep {
  id: 'stops' | 'vehicle' | 'styles' | 'playback' | 'export';
  title: string;
  subtitle: string;
  hash: string;
  icon: typeof MapPin;
}

const SHOWCASE_STEPS: ShowcaseStep[] = [
  {
    id: 'stops',
    title: 'Add Destinations',
    subtitle: 'Search cities, drop coordinates, or paste AI travel descriptions.',
    hash: '#editor',
    icon: MapPin,
  },
  {
    id: 'vehicle',
    title: 'Pick 3D Vehicles',
    subtitle: 'Rotate, color-tint, and scale PBR GLB aircraft, trains, cars & ships.',
    hash: '#editor',
    icon: Plane,
  },
  {
    id: 'styles',
    title: 'Switch Map Styles',
    subtitle: 'Move from Atmospheric 3D Globe to Satellite DEM Terrain or Dark Vector.',
    hash: '#editor?new=flyover',
    icon: Layers,
  },
  {
    id: 'playback',
    title: 'Cinematic Playback',
    subtitle: 'Smooth banking turns, ground shadows, and auto-zooming camera arcs.',
    hash: '#editor',
    icon: Play,
  },
  {
    id: 'export',
    title: 'Export Crisp MP4',
    subtitle: 'Frame-accurate H.264 MP4 up to 4K 60fps with zero missing tiles.',
    hash: '#editor',
    icon: Download,
  },
];

export const HomeGuidesShowcase: React.FC<{ navigate: (hash: string) => void }> = ({
  navigate,
}) => {
  const [activeId, setActiveId] = useState<ShowcaseStep['id']>('stops');

  return (
    <section
      className="home-guides-showcase"
      aria-label="Interactive workflow demonstrations"
      style={{ marginTop: 26 }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            Interactive Studio Walkthrough
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted)' }}>
            Hover or tap any stage to preview how AtlasCut animates your route.
          </p>
        </div>
      </div>

      <div className="guides-demo-grid">
        {SHOWCASE_STEPS.map((step) => {
          const Icon = step.icon;
          const active = activeId === step.id;
          return (
            <button
              key={step.id}
              type="button"
              className={`card guide-demo-card ${active ? 'is-active' : ''}`}
              onMouseEnter={() => setActiveId(step.id)}
              onFocus={() => setActiveId(step.id)}
              onClick={() => navigate(step.hash)}
              style={{
                padding: 14,
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              {/* Animated visual stage */}
              <div className={`guide-stage guide-stage--${step.id}`} aria-hidden="true">
                {step.id === 'stops' && (
                  <svg viewBox="0 0 180 76" width="100%" height="76">
                    <path
                      d="M28 54 Q 90 12 152 38"
                      fill="none"
                      stroke="#2563C9"
                      strokeWidth="2.5"
                      strokeDasharray="6 4"
                      className="guide-anim-dash"
                    />
                    <circle cx="28" cy="54" r="6" fill="#FFFFFF" stroke="#2563C9" strokeWidth="2.5" />
                    <circle cx="90" cy="24" r="5" fill="#F59E0B" className="guide-anim-pulse" />
                    <circle cx="152" cy="38" r="6" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
                  </svg>
                )}
                {step.id === 'vehicle' && (
                  <svg viewBox="0 0 180 76" width="100%" height="76">
                    <g className="guide-anim-float" transform="translate(90, 38)">
                      <path
                        d="M-24 2 L0 -6 L-4 -24 L4 -24 L12 -4 L26 0 L12 4 L4 24 L-4 24 L0 6 Z"
                        fill="#FFFFFF"
                        stroke="#1D4ED8"
                        strokeWidth="1.6"
                      />
                    </g>
                    <rect x="20" y="58" width="42" height="10" rx="5" fill="#1D4ED8" opacity="0.3" />
                    <rect x="69" y="58" width="42" height="10" rx="5" fill="#10B981" opacity="0.5" />
                    <rect x="118" y="58" width="42" height="10" rx="5" fill="#EF4444" opacity="0.5" />
                  </svg>
                )}
                {step.id === 'styles' && (
                  <div className="guide-style-triad">
                    <span style={{ background: '#0F172A', color: '#38BDF8' }}>Dark</span>
                    <span style={{ background: '#1B4B6B', color: '#FFFFFF' }}>Satellite 3D</span>
                    <span style={{ background: '#F2EFE9', color: '#1E293B' }}>Atlas</span>
                  </div>
                )}
                {step.id === 'playback' && (
                  <svg viewBox="0 0 180 76" width="100%" height="76">
                    <path
                      d="M18 52 C 62 12, 118 64, 162 24"
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    <circle r="6" fill="#FFFFFF" stroke="#0284C7" strokeWidth="2" className="guide-anim-travel">
                      <animateMotion
                        dur="2.8s"
                        repeatCount="indefinite"
                        path="M18 52 C 62 12, 118 64, 162 24"
                      />
                    </circle>
                  </svg>
                )}
                {step.id === 'export' && (
                  <div style={{ width: '100%', padding: '0 10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#CBD5E1', marginBottom: 6 }}>
                      <span>1280×720 • 30fps</span>
                      <span>MP4 H.264</span>
                    </div>
                    <div style={{ height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.16)', overflow: 'hidden' }}>
                      <div className="guide-anim-progress" />
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 7,
                    background: active ? 'var(--active)' : 'var(--selected-fill)',
                    color: active ? '#FFFFFF' : 'var(--active)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Icon size={14} />
                </span>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{step.title}</div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
                {step.subtitle}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
