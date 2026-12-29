export type PlanTier = 'guest' | 'free' | 'pro' | 'dev_all_unlocked';

export interface EntitlementConfig {
  tier: PlanTier;
  unlockAllInDev: boolean;
  flyoverFreeStopLimit: number;
  maxPhotosPerStop: number;
  maxClipsPerStop: number;
  maxAudioBytes: number;
  maxGpxBytes: number;
}

export const DEFAULT_ENTITLEMENTS: EntitlementConfig = {
  tier: 'guest',
  // Set via VITE_UNLOCK_ALL_PRO=true or user toggle in settings for local testing
  unlockAllInDev: false,
  flyoverFreeStopLimit: 5,
  maxPhotosPerStop: 8,
  maxClipsPerStop: 3,
  maxAudioBytes: 15 * 1024 * 1024,
  maxGpxBytes: 50 * 1024 * 1024,
};

export function hasProAccess(cfg: EntitlementConfig): boolean {
  return cfg.unlockAllInDev || cfg.tier === 'pro' || cfg.tier === 'dev_all_unlocked';
}

export interface ExportAccessCheck {
  allowed: boolean;
  reason?: string;
  requiresUpgrade?: boolean;
}

export function checkExportEntitlement(
  cfg: EntitlementConfig,
  opts: {
    resolution: '720p' | '1080p' | '1440p' | '2160p';
    fps: 30 | 50 | 60;
    hideLogo: boolean;
    usesProFeatures: boolean;
  },
): ExportAccessCheck {
  if (hasProAccess(cfg)) {
    return { allowed: true };
  }
  if (opts.resolution !== '720p') {
    return {
      allowed: false,
      requiresUpgrade: true,
      reason: `${opts.resolution} export requires Pro plan (720p is available free).`,
    };
  }
  if (opts.fps !== 30) {
    return {
      allowed: false,
      requiresUpgrade: true,
      reason: `${opts.fps} fps export requires Pro plan (30 fps is available free).`,
    };
  }
  if (opts.hideLogo) {
    return {
      allowed: false,
      requiresUpgrade: true,
      reason: 'Removing the brand watermark requires Pro plan.',
    };
  }
  if (opts.usesProFeatures) {
    return {
      allowed: false,
      requiresUpgrade: true,
      reason: 'This project uses Pro clips, audio, or premium models.',
    };
  }
  return { allowed: true };
}
