export function normalizeAngle(deg: number): number {
  const normalized = ((Math.round(deg) % 360) + 360) % 360;
  return normalized === 360 ? 0 : normalized;
}

export function snapAngle(deg: number, threshold = 3): number {
  const normalized = ((deg % 360) + 360) % 360;
  const targets = [0, 90, 180, 270, 360];
  for (const target of targets) {
    if (Math.abs(normalized - target) <= threshold) {
      return target === 360 ? 0 : target;
    }
  }
  return Math.round(normalized);
}

export interface TextBoxMetrics {
  lines: string[];
  lineHeight: number;
  maxWidth: number;
  totalHeight: number;
}

export function measureTextBox(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize: number,
  bold: boolean,
  scale = 1
): TextBoxMetrics {
  const scaledFontSize = fontSize * scale;
  ctx.font = `${bold ? 'bold' : 'normal'} ${scaledFontSize}px Arial`;
  const lines = text.split('\n');
  const lineHeight = scaledFontSize * 1.2;
  let maxWidth = 0;

  for (const line of lines) {
    const metrics = ctx.measureText(line);
    if (metrics.width > maxWidth) {
      maxWidth = metrics.width;
    }
  }

  return {
    lines,
    lineHeight,
    maxWidth,
    totalHeight: lines.length * lineHeight,
  };
}

export function worldToLocal(
  px: number,
  py: number,
  cx: number,
  cy: number,
  rotationDeg = 0
): { lx: number; ly: number } {
  const dx = px - cx;
  const dy = py - cy;
  if (!rotationDeg) return { lx: dx, ly: dy };
  const rad = (-rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    lx: dx * cos - dy * sin,
    ly: dx * sin + dy * cos,
  };
}

export function localToWorld(
  lx: number,
  ly: number,
  cx: number,
  cy: number,
  rotationDeg = 0
): { x: number; y: number } {
  if (!rotationDeg) return { x: cx + lx, y: cy + ly };
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: cx + lx * cos - ly * sin,
    y: cy + lx * sin + ly * cos,
  };
}

export function getRotatedAABB(
  cx: number,
  cy: number,
  width: number,
  height: number,
  rotationDeg = 0
): { x: number; y: number; width: number; height: number } {
  if (!rotationDeg) {
    return {
      x: cx - width / 2,
      y: cy - height / 2,
      width,
      height,
    };
  }
  const rad = (rotationDeg * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  const aabbW = width * absCos + height * absSin;
  const aabbH = width * absSin + height * absCos;
  return {
    x: cx - aabbW / 2,
    y: cy - aabbH / 2,
    width: aabbW,
    height: aabbH,
  };
}
