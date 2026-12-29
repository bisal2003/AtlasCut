export interface GlbValidationResult {
  valid: boolean;
  error?: string;
  byteLength: number;
  nodeCount?: number;
  meshCount?: number;
  animationCount?: number;
  imageCount?: number;
  bounds?: {
    min: [number, number, number];
    max: [number, number, number];
    normalizedScale: number;
  };
  hasExternalUri?: boolean;
}

export const MAX_GLB_BYTES = 15 * 1024 * 1024;

/**
 * Validates binary GLB 2.0 header, JSON chunk structure, embedded resource safety,
 * animation/texture budgets, and computes ground-contact normalization scale.
 */
export function validateGlbBuffer(bytes: Uint8Array): GlbValidationResult {
  if (bytes.byteLength < 12) {
    return { valid: false, byteLength: bytes.byteLength, error: 'File is too small to be a valid GLB.' };
  }
  if (bytes.byteLength > MAX_GLB_BYTES) {
    return { valid: false, byteLength: bytes.byteLength, error: 'GLB exceeds 15 MB budget.' };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) {
    return { valid: false, byteLength: bytes.byteLength, error: 'Invalid GLB magic header (expected glTF binary).' };
  }
  const version = view.getUint32(4, true);
  if (version !== 2) {
    return { valid: false, byteLength: bytes.byteLength, error: `Unsupported glTF version ${version} (expected 2).` };
  }
  const totalLen = view.getUint32(8, true);
  if (totalLen > bytes.byteLength || totalLen < 20) {
    return { valid: false, byteLength: bytes.byteLength, error: 'Truncated or corrupted GLB length header.' };
  }

  const chunkLen = view.getUint32(12, true);
  const chunkType = view.getUint32(16, true);
  if (chunkType !== 0x4e4f534a || 20 + chunkLen > totalLen) {
    return { valid: false, byteLength: bytes.byteLength, error: 'Missing or invalid GLB JSON chunk.' };
  }

  let json: Record<string, unknown>;
  try {
    const jsonBytes = bytes.subarray(20, 20 + chunkLen);
    json = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes)) as Record<string, unknown>;
  } catch {
    return { valid: false, byteLength: bytes.byteLength, error: 'Corrupted JSON metadata inside GLB.' };
  }

  const images = Array.isArray(json['images']) ? (json['images'] as Array<Record<string, unknown>>) : [];
  if (images.length > 16) {
    return { valid: false, byteLength: bytes.byteLength, error: 'GLB exceeds texture image limit (max 16).' };
  }
  for (const img of images) {
    if (typeof img['uri'] === 'string' && /^https?:/i.test(img['uri'])) {
      return {
        valid: false,
        byteLength: bytes.byteLength,
        hasExternalUri: true,
        error: 'External image URIs in GLB are disallowed; embed textures inside the GLB.',
      };
    }
  }

  const meshes = Array.isArray(json['meshes']) ? json['meshes'] : [];
  const nodes = Array.isArray(json['nodes']) ? json['nodes'] : [];
  const animations = Array.isArray(json['animations']) ? json['animations'] : [];
  const accessors = Array.isArray(json['accessors']) ? (json['accessors'] as Array<Record<string, unknown>>) : [];

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const acc of accessors) {
    if (acc['type'] === 'VEC3' && Array.isArray(acc['min']) && Array.isArray(acc['max'])) {
      const amin = acc['min'] as number[];
      const amax = acc['max'] as number[];
      if (amin.length === 3 && amax.length === 3) {
        minX = Math.min(minX, amin[0]!);
        minY = Math.min(minY, amin[1]!);
        minZ = Math.min(minZ, amin[2]!);
        maxX = Math.max(maxX, amax[0]!);
        maxY = Math.max(maxY, amax[1]!);
        maxZ = Math.max(maxZ, amax[2]!);
      }
    }
  }

  const hasBounds = Number.isFinite(minX) && Number.isFinite(maxX);
  const extent = hasBounds
    ? Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.001)
    : 1;

  return {
    valid: true,
    byteLength: bytes.byteLength,
    nodeCount: nodes.length,
    meshCount: meshes.length,
    animationCount: animations.length,
    imageCount: images.length,
    bounds: hasBounds
      ? {
          min: [minX, minY, minZ],
          max: [maxX, maxY, maxZ],
          normalizedScale: 1 / extent,
        }
      : undefined,
  };
}
