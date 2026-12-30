import type { Media } from '@travel-studio/project';
import { clamp, type ActiveMediaOverlay, type TimelinePlan } from '@travel-studio/timeline';
import type { CameraProjection } from './renderer';

export interface DecodedMediaSourceMap {
  images: Map<string, CanvasImageSource & { width?: number; height?: number }>;
  videos: Map<string, HTMLVideoElement | ImageBitmap>;
}

function drawRectRounded(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function applyMediaEasing(t: number, easing: Media['easing']): number {
  const c = clamp(t, 0, 1);
  if (easing === 'linear') return c;
  if (easing === 'cubic-out') return 1 - Math.pow(1 - c, 3);
  return c * c * (3 - 2 * c);
}

export function drawCoveredMediaImage(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource & { width?: number; height?: number; videoWidth?: number; videoHeight?: number },
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1,
  panX = 0,
  panY = 0,
) {
  const sw = (src as { videoWidth?: number }).videoWidth ?? Number(src.width ?? w);
  const sh = (src as { videoHeight?: number }).videoHeight ?? Number(src.height ?? h);
  if (!sw || !sh) return;
  const scale = Math.max(w / sw, h / sh) * Math.max(1, zoom);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(
    src,
    x + (w - dw) / 2 + panX * (dw - w) * 0.4,
    y + (h - dh) / 2 + panY * (dh - h) * 0.4,
    dw,
    dh,
  );
}

export function renderMediaOverlaysWithTransitions(
  ctx: CanvasRenderingContext2D,
  plan: TimelinePlan,
  activeMedia: ActiveMediaOverlay[],
  cam: CameraProjection,
  width: number,
  height: number,
  mediaSources?: DecodedMediaSourceMap,
): void {
  for (const active of activeMedia) {
    const m = active.media;
    const src =
      m.kind === 'video'
        ? mediaSources?.videos.get(m.assetId) ??
          mediaSources?.images.get(m.assetId)
        : mediaSources?.images.get(m.assetId);

    const transDurMs = clamp(m.transitionDurationMs ?? 450, 50, active.durationMs * 0.45);
    const inT = applyMediaEasing(active.localTimeMs / transDurMs, m.easing ?? 'ease-in-out');
    const outT = applyMediaEasing(
      (active.durationMs - active.localTimeMs) / transDurMs,
      m.easing ?? 'ease-in-out',
    );
    const envelope = Math.min(inT, outT);
    const baseOpacity = clamp(m.opacity ?? 1, 0, 1);
    const transition = m.transition ?? (m.layout === 'blend' ? 'blend' : 'fade');

    if (m.layout === 'full' || transition === 'fullscreen') {
      ctx.save();
      ctx.globalAlpha = baseOpacity * (transition === 'crossfade' || transition === 'fade' ? envelope : 1);
      if (transition === 'zoom') {
        const z = 0.92 + 0.08 * inT;
        ctx.translate(width / 2, height / 2);
        ctx.scale(z, z);
        ctx.translate(-width / 2, -height / 2);
      } else if (transition === 'slide') {
        ctx.translate((1 - inT) * width * 0.12 - (1 - outT) * width * 0.12, 0);
      }
      ctx.fillStyle = '#0B0F19';
      ctx.fillRect(0, 0, width, height);
      if (src) {
        const kbZoom =
          transition === 'ken-burns' ? m.zoom + active.progress * 0.18 : m.zoom;
        const kbPan = transition === 'ken-burns' ? (active.progress - 0.5) * 0.35 : 0;
        drawCoveredMediaImage(ctx, src, 0, 0, width, height, kbZoom, kbPan, kbPan * 0.4);
      }
      ctx.restore();
      continue;
    }

    if (m.layout === 'blend' || transition === 'split' || transition === 'blend') {
      const edge = m.edge ?? (plan.settings.ratio === '9:16' ? 'top' : 'left');
      const isHoriz = edge === 'left' || edge === 'right';
      const panelW = isHoriz ? Math.round(width * 0.48) : width;
      const panelH = isHoriz ? height : Math.round(height * 0.48);
      const slideShift =
        transition === 'split'
          ? (1 - envelope) * (isHoriz ? panelW : panelH)
          : 0;
      const px =
        edge === 'right'
          ? width - panelW + slideShift
          : edge === 'left'
            ? -slideShift
            : 0;
      const py =
        edge === 'bottom'
          ? height - panelH + slideShift
          : edge === 'top'
            ? -slideShift
            : 0;

      const tmp =
        typeof OffscreenCanvas !== 'undefined'
          ? new OffscreenCanvas(panelW, panelH)
          : document.createElement('canvas');
      if ('width' in tmp) {
        tmp.width = panelW;
        tmp.height = panelH;
      }
      const tctx = tmp.getContext('2d') as CanvasRenderingContext2D | null;
      if (tctx) {
        const kbZoom =
          transition === 'ken-burns' ? m.zoom + active.progress * 0.14 : m.zoom;
        if (src) {
          drawCoveredMediaImage(tctx, src, 0, 0, panelW, panelH, kbZoom);
        } else {
          tctx.fillStyle = '#1E293B';
          tctx.fillRect(0, 0, panelW, panelH);
        }
        if (transition === 'blend' || m.layout === 'blend') {
          tctx.globalCompositeOperation = 'destination-in';
          const grad = isHoriz
            ? tctx.createLinearGradient(
                edge === 'left' ? 0 : panelW,
                0,
                edge === 'left' ? panelW : 0,
                0,
              )
            : tctx.createLinearGradient(
                0,
                edge === 'top' ? 0 : panelH,
                0,
                edge === 'top' ? panelH : 0,
              );
          const fadeSize = isHoriz ? (width * 0.16) / panelW : (height * 0.16) / panelH;
          const stopPos = clamp(1 - fadeSize, 0.35, 0.95);
          grad.addColorStop(0, 'rgba(0,0,0,1)');
          grad.addColorStop(stopPos, 'rgba(0,0,0,1)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          tctx.fillStyle = grad;
          tctx.fillRect(0, 0, panelW, panelH);
        }
        ctx.save();
        ctx.globalAlpha = baseOpacity * (transition === 'split' ? 1 : envelope);
        ctx.drawImage(tmp as CanvasImageSource, px, py);
        ctx.restore();
      }
      continue;
    }

    // 'photo' or 'pip'
    const boxW = Math.round(Math.min(width, height) * (m.layout === 'pip' ? 0.34 : 0.32));
    const boxH = Math.round(boxW * 0.72);
    const inset = Math.round(Math.min(width, height) * 0.05);

    let bx = inset;
    let by = inset;
    if (m.x !== undefined || m.y !== undefined) {
      bx = clamp(width * (0.5 + (m.x ?? 0) * 0.4) - boxW / 2, inset, width - boxW - inset);
      by = clamp(height * (0.5 + (m.y ?? 0) * 0.4) - boxH / 2, inset, height - boxH - inset);
    } else if (
      m.anchor === 'auto' &&
      active.stopIndex !== null &&
      active.stopIndex !== undefined
    ) {
      const stop = plan.stops[active.stopIndex];
      if (stop) {
        const sp = cam.project(stop.point);
        bx = clamp(sp.x - boxW / 2, inset, width - boxW - inset);
        const aboveY = sp.y - boxH - 28;
        by = aboveY >= inset ? aboveY : clamp(sp.y + 24, inset, height - boxH - inset);
      }
    } else if (typeof m.anchor === 'number') {
      const col = m.anchor % 3;
      const row = Math.floor(m.anchor / 3);
      bx = col === 0 ? inset : col === 1 ? (width - boxW) / 2 : width - boxW - inset;
      by = row === 0 ? inset : row === 1 ? (height - boxH) / 2 : height - boxH - inset;
    }

    ctx.save();
    let cardAlpha = baseOpacity * envelope;
    let cardScale = 1;
    const offsetY = 0;
    let offsetX = 0;

    if (transition === 'zoom' || m.effect === 'bounce') {
      cardScale = 0.8 + 0.2 * envelope;
    } else if (transition === 'slide') {
      offsetX = (1 - inT) * 44 - (1 - outT) * 44;
    } else if (m.effect === 'fade' || transition === 'fade' || transition === 'crossfade') {
      cardAlpha = baseOpacity * envelope;
    }

    ctx.globalAlpha = clamp(cardAlpha, 0, 1);
    ctx.translate(bx + boxW / 2 + offsetX, by + boxH / 2 + offsetY);
    ctx.scale(cardScale, cardScale);
    ctx.translate(-(bx + boxW / 2), -(by + boxH / 2));

    ctx.shadowColor = 'rgba(15, 23, 42, 0.38)';
    ctx.shadowBlur = 18;
    drawRectRounded(ctx, bx, by, boxW, boxH, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();

    const kbZoom =
      transition === 'ken-burns' ? m.zoom + active.progress * 0.16 : m.zoom;
    const kbPan = transition === 'ken-burns' ? (active.progress - 0.5) * 0.3 : 0;

    if (src) {
      drawCoveredMediaImage(ctx, src, bx, by, boxW, boxH, kbZoom, kbPan, kbPan * 0.4);
    } else {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.kind === 'video' ? 'Video Clip' : 'Photo', bx + boxW / 2, by + boxH / 2);
    }
    ctx.restore();
  }
}
