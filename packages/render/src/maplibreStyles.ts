/**
 * Maps AtlasCut style IDs to MapTiler Cloud map style names (resolved server-side)
 * or returns null for chromakey solid backgrounds.
 */
export function resolveMapTilerStyleName(
  styleId: string,
  terrain = false,
): string | null {
  if (styleId === 'chromakey-blue' || styleId === 'chromakey-green') {
    return null;
  }

  switch (styleId) {
    case 'sentinel-earth':
    case 'earth-flyover':
      return terrain ? 'hybrid' : 'satellite';
    case 'ink-atlas':
    case 'mariners-chart':
      return 'toner-v2';
    case 'twilight-harbor':
    case 'midnight-drive':
    case 'neon-grid':
    case 'amber-afterglow':
      return 'dataviz-dark';
    case 'frost-atlas':
    case 'alpine-runs':
      return 'winter-v2';
    case 'ridge-trails':
    case 'greenway-trail':
    case 'field-journal':
      return 'outdoor-v2';
    case 'quiet-streets':
    case 'slate-coast':
    case 'rail-atlas':
      return 'dataviz-light';
    case 'vintage-atlas':
    case 'sand-dunes':
    case 'clay-relief':
      return 'backdrop';
    case 'sunlit-coast':
    case 'daylight-roads':
    case 'illustrated-towns':
    case 'harbor-blue':
    case 'sorbet-streets':
    case 'rose-atlas':
    case 'lilac-atlas':
    default:
      return 'streets-v2';
  }
}

/**
 * Returns a key-free same-origin backend proxy style URL so MapTiler API keys
 * never appear in browser requests or the built frontend JS bundle.
 */
export function resolveMapLibreStyleUrl(
  styleId: string,
  backendTilesEnabled: boolean,
  terrain = false,
  exaggeration = 1.5,
): string | null {
  if (!backendTilesEnabled) return null;
  const mt = resolveMapTilerStyleName(styleId, terrain);
  if (!mt) return null;
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';
  return `${origin}/api/map/style?styleId=${encodeURIComponent(styleId)}&terrain=${terrain ? '1' : '0'}&exaggeration=${encodeURIComponent(String(exaggeration))}`;
}
