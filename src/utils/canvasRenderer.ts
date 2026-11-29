import { CaptionCue, CaptionStyleConfig, ClipSegment, WordTiming } from '../types/clip';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r || 15, g || 23, b || 42];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [isNaN(r) ? 15 : r, isNaN(g) ? 23 : g, isNaN(b) ? 42 : b];
  }
  return [15, 23, 42];
}

function lerpColor(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isColorLight(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.72;
}

export function drawVideoFrameCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  width: number,
  height: number
): void {
  const vw = video.videoWidth || width;
  const vh = video.videoHeight || height;
  const scale = Math.max(width / vw, height / vh);
  const drawW = vw * scale;
  const drawH = vh * scale;
  const dx = (width - drawW) / 2;
  const dy = (height - drawH) / 2;
  ctx.drawImage(video, dx, dy, drawW, drawH);
}

export function drawImageCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  currentTime = 0,
  duration = 10
): void {
  const iw = image.naturalWidth || width;
  const ih = image.naturalHeight || height;
  // Subtle Ken Burns 4% drift across clip duration
  const safeDur = Math.max(1, duration);
  const progress = Math.min(1, Math.max(0, currentTime / safeDur));
  const kenBurns = 1 + progress * 0.045;
  const scale = Math.max(width / iw, height / ih) * kenBurns;
  const drawW = iw * scale;
  const drawH = ih * scale;
  const dx = (width - drawW) / 2;
  const dy = (height - drawH) / 2;
  ctx.drawImage(image, dx, dy, drawW, drawH);

  // Subtle bottom contrast gradient so captions remain legible over bright images
  const vig = ctx.createLinearGradient(0, height * 0.52, 0, height);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.58)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, height * 0.52, width, height * 0.48);
}

export function renderMotionGraphicsFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  currentTime: number,
  duration: number,
  segments: ClipSegment[]
): void {
  const safeDuration = Math.max(1, duration);
  const progress = Math.min(0.9999, Math.max(0, currentTime / safeDuration));
  const segList =
    segments.length > 0
      ? segments
      : [
          {
            narration: '',
            sceneVisual: {
              bgStart: '#070B14',
              bgEnd: '#101D38',
              accent: '#3B82F6',
              motionType: 'aurora-wave' as const,
              motif: 'Studio',
              intensity: 6,
            },
          },
        ];

  const exactIdx = progress * segList.length;
  const idxA = Math.min(segList.length - 1, Math.floor(exactIdx));
  const idxB = Math.min(segList.length - 1, idxA + 1);
  const localT = exactIdx - Math.floor(exactIdx);
  const blend = localT > 0.75 ? (localT - 0.75) / 0.25 : 0;

  const visA = segList[idxA].sceneVisual;
  const visB = segList[idxB].sceneVisual;

  const bgTop = lerpColor(visA.bgStart, visB.bgStart, blend);
  const bgBottom = lerpColor(visA.bgEnd, visB.bgEnd, blend);
  const accentHex = visA.accent || '#3B82F6';
  const accentRgb = lerpColor(visA.accent || '#3B82F6', visB.accent || '#3B82F6', blend);
  const energy = ((visA.intensity || 6) + ((visB.intensity || 6) - (visA.intensity || 6)) * blend) / 10;

  // 1. Base vertical gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(0.55, bgBottom);
  grad.addColorStop(1, '#05070B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const t = currentTime;
  const minDim = Math.min(width, height);

  // 2. Ambient radial light bloom
  const bloomX = width * (0.5 + 0.22 * Math.sin(t * 0.65));
  const bloomY = height * (0.38 + 0.12 * Math.cos(t * 0.45));
  const bloom = ctx.createRadialGradient(bloomX, bloomY, 10, bloomX, bloomY, minDim * 0.85);
  bloom.addColorStop(0, rgba(accentHex, 0.34 * (0.6 + energy * 0.5)));
  bloom.addColorStop(0.5, rgba(accentHex, 0.08));
  bloom.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, width, height);

  // 3. Scene-specific kinetic geometry
  const motionType = visA.motionType || 'aurora-wave';
  ctx.save();

  if (motionType === 'orbit' || motionType === 'geometric-drift') {
    const cx = width * 0.5;
    const cy = height * 0.44;
    for (let ring = 0; ring < 4; ring++) {
      const radius = minDim * (0.18 + ring * 0.13) + Math.sin(t * (0.9 + ring * 0.2)) * 12;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(accentHex, 0.16 - ring * 0.025);
      ctx.lineWidth = ring === 1 ? 2.5 : 1.25;
      ctx.stroke();

      const angle = t * (0.45 + ring * 0.18) * (ring % 2 === 0 ? 1 : -1) + ring * 1.4;
      const ox = cx + Math.cos(angle) * radius;
      const oy = cy + Math.sin(angle) * radius;
      ctx.beginPath();
      ctx.arc(ox, oy, 5 + ring * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = accentRgb;
      ctx.fill();
    }
  } else if (motionType === 'pulse-grid' || motionType === 'horizon-glide') {
    const horizonY = height * 0.48;
    ctx.strokeStyle = rgba(accentHex, 0.16);
    ctx.lineWidth = 1.2;
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(width * 0.5 + i * 16, horizonY);
      ctx.lineTo(width * 0.5 + i * (width * 0.24), height);
      ctx.stroke();
    }
    const speed = 0.55 + energy * 0.5;
    for (let j = 0; j < 10; j++) {
      const phase = ((j / 10) + t * speed * 0.25) % 1;
      const y = horizonY + Math.pow(phase, 2.1) * (height - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.strokeStyle = rgba(accentHex, 0.04 + phase * 0.22);
      ctx.stroke();
    }
  } else if (motionType === 'kinetic-rays') {
    const originX = width * 0.5;
    const originY = height * 0.36;
    const maxRayLen = Math.max(width, height);
    for (let i = 0; i < 12; i++) {
      const baseAngle = (i / 12) * Math.PI * 2 + t * 0.18;
      const spread = 0.05 + 0.02 * Math.sin(t * 1.4 + i);
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.lineTo(
        originX + Math.cos(baseAngle - spread) * maxRayLen,
        originY + Math.sin(baseAngle - spread) * maxRayLen
      );
      ctx.lineTo(
        originX + Math.cos(baseAngle + spread) * maxRayLen,
        originY + Math.sin(baseAngle + spread) * maxRayLen
      );
      ctx.closePath();
      ctx.fillStyle = rgba(accentHex, 0.05 + 0.03 * Math.sin(t * 2 + i));
      ctx.fill();
    }
  } else {
    for (let w = 0; w < 4; w++) {
      ctx.beginPath();
      const baseY = height * (0.28 + w * 0.11);
      ctx.moveTo(0, baseY);
      for (let x = 0; x <= width; x += 24) {
        const wave =
          Math.sin(x * 0.008 + t * (0.9 + w * 0.25) + w) * (36 + energy * 24) +
          Math.cos(x * 0.015 - t * 0.6) * 18;
        ctx.lineTo(x, baseY + wave);
      }
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fillStyle = rgba(accentHex, 0.075 - w * 0.012);
      ctx.fill();
    }
  }

  // 4. Floating atmospheric particles
  const particleCount = 28;
  for (let p = 0; p < particleCount; p++) {
    const seed = p * 137.508;
    const px = ((seed * 19 + t * (14 + (p % 5) * 6)) % (width + 40)) - 20;
    const py =
      height -
      (((seed * 31 + t * (28 + (p % 7) * 9)) % (height + 60)) - 30);
    const radius = 1.4 + (p % 4) * 0.9;
    const alpha = 0.22 + 0.25 * Math.sin(t * 1.8 + p);
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(248, 250, 252, ${Math.max(0.06, alpha)})`;
    ctx.fill();
  }

  // 5. Subtle editorial motif watermark label
  if (visA.motif) {
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillText(visA.motif.toUpperCase(), width / 2, height * 0.12);
  }

  ctx.restore();

  // 6. Contrast vignette for caption legibility
  const vig = ctx.createLinearGradient(0, height * 0.55, 0, height);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.68)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, height * 0.55, width, height * 0.45);
}

interface WrappedLine {
  words: WordTiming[];
  width: number;
}

function wrapWordTimings(
  ctx: CanvasRenderingContext2D,
  words: WordTiming[],
  maxWidth: number,
  uppercase: boolean,
  spaceWidth: number
): WrappedLine[] {
  const lines: WrappedLine[] = [];
  let currentLine: WordTiming[] = [];
  let currentWidth = 0;

  for (const wt of words) {
    const label = uppercase ? wt.word.toUpperCase() : wt.word;
    const wWidth = ctx.measureText(label).width;
    const addedWidth = currentLine.length === 0 ? wWidth : spaceWidth + wWidth;

    if (currentLine.length > 0 && currentWidth + addedWidth > maxWidth) {
      lines.push({ words: currentLine, width: currentWidth });
      currentLine = [wt];
      currentWidth = wWidth;
    } else {
      currentLine.push(wt);
      currentWidth += addedWidth;
    }
  }
  if (currentLine.length > 0) {
    lines.push({ words: currentLine, width: currentWidth });
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawCaptionsOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  currentTime: number,
  cues: CaptionCue[],
  style: CaptionStyleConfig
): void {
  const activeCue = cues.find(
    (c) => currentTime >= c.startTime && currentTime <= c.endTime + 0.04
  );
  if (!activeCue || activeCue.words.length === 0) return;

  // Normalize scaleFactor against min(width, height) so both 720x1280 (9:16) and 1280x720 (16:9) stay crisp
  const scaleFactor = Math.min(width, height) / 720;
  const sizeMultiplier = style.fontSize === 'sm' ? 0.84 : style.fontSize === 'lg' ? 1.16 : 1;
  const maxTextWidth = width * 0.84;

  const anchorY =
    style.position === 'top'
      ? height * 0.2
      : style.position === 'middle'
      ? height * 0.5
      : height * 0.8;

  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const accent = style.accentColor || '#3B82F6';
  const accentTextContrast = isColorLight(accent) ? '#0B0D11' : '#FFFFFF';
  const selectedFont = style.fontFamily || 'Plus Jakarta Sans';
  const fontFallback =
    selectedFont === 'JetBrains Mono'
      ? 'monospace'
      : selectedFont === 'Playfair Display'
      ? 'serif'
      : 'system-ui, sans-serif';
  const fontStack = `"${selectedFont}", ${fontFallback}`;
  const isSingleWeightDisplay =
    selectedFont === 'Bebas Neue' ||
    selectedFont === 'Anton' ||
    selectedFont === 'Bangers' ||
    selectedFont === 'Righteous';
  const heavyWeight = isSingleWeightDisplay ? '400' : '800';
  const semiWeight = isSingleWeightDisplay ? '400' : '700';

  if (style.preset === 'kinetic-pop') {
    const fontSize = Math.round(44 * scaleFactor * sizeMultiplier);
    ctx.font = `${heavyWeight} ${fontSize}px ${fontStack}`;
    const spaceW = ctx.measureText(' ').width * 1.15;
    const lines = wrapWordTimings(ctx, activeCue.words, maxTextWidth, false, spaceW);
    const lineHeight = fontSize * 1.38;
    const totalHeight = lines.length * lineHeight;
    let startY = anchorY - totalHeight / 2 + lineHeight / 2;

    for (const line of lines) {
      let cursorX = (width - line.width) / 2;
      for (const wt of line.words) {
        const wWidth = ctx.measureText(wt.word).width;
        const isActive = currentTime >= wt.start && currentTime <= wt.end + 0.03;

        if (isActive) {
          const padX = 11 * scaleFactor;
          const padY = 6 * scaleFactor;
          ctx.fillStyle = accent;
          drawRoundedRect(
            ctx,
            cursorX - padX,
            startY - fontSize * 0.56 - padY * 0.5,
            wWidth + padX * 2,
            fontSize * 1.12 + padY,
            10 * scaleFactor
          );
          ctx.fill();

          ctx.fillStyle = accentTextContrast;
          ctx.fillText(wt.word, cursorX, startY);
        } else {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
          ctx.shadowBlur = 12 * scaleFactor;
          ctx.shadowOffsetY = 3 * scaleFactor;
          ctx.fillStyle = currentTime > wt.end ? '#F8FAFC' : 'rgba(248, 250, 252, 0.88)';
          ctx.fillText(wt.word, cursorX, startY);
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }
        cursorX += wWidth + spaceW;
      }
      startY += lineHeight;
    }
  } else if (style.preset === 'clean-editorial') {
    const fontSize = Math.round(33 * scaleFactor * sizeMultiplier);
    ctx.font = `${semiWeight} ${fontSize}px ${fontStack}`;
    const spaceW = ctx.measureText(' ').width;
    const lines = wrapWordTimings(ctx, activeCue.words, maxTextWidth - 48 * scaleFactor, false, spaceW);
    const lineHeight = fontSize * 1.38;
    const maxLineW = Math.max(...lines.map((l) => l.width));
    const padX = 26 * scaleFactor;
    const padY = 18 * scaleFactor;
    const boxW = maxLineW + padX * 2;
    const boxH = lines.length * lineHeight + padY * 1.6;
    const boxX = (width - boxW) / 2;
    const boxY = anchorY - boxH / 2;

    ctx.fillStyle = 'rgba(11, 13, 17, 0.82)';
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 14 * scaleFactor);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1.5 * scaleFactor;
    ctx.stroke();

    let startY = boxY + padY * 0.8 + lineHeight / 2;
    for (const line of lines) {
      let cursorX = (width - line.width) / 2;
      for (const wt of line.words) {
        const wWidth = ctx.measureText(wt.word).width;
        const isActive = currentTime >= wt.start && currentTime <= wt.end + 0.03;
        ctx.fillStyle = isActive ? accent : '#F4F5F7';
        ctx.fillText(wt.word, cursorX, startY);
        cursorX += wWidth + spaceW;
      }
      startY += lineHeight;
    }
  } else if (style.preset === 'neon-punch') {
    const fontSize = Math.round(46 * scaleFactor * sizeMultiplier);
    ctx.font = `${heavyWeight} ${fontSize}px ${fontStack}`;
    const spaceW = ctx.measureText(' ').width * 1.1;
    const lines = wrapWordTimings(ctx, activeCue.words, maxTextWidth, true, spaceW);
    const lineHeight = fontSize * 1.24;
    const totalHeight = lines.length * lineHeight;
    let startY = anchorY - totalHeight / 2 + lineHeight / 2;

    for (const line of lines) {
      let cursorX = (width - line.width) / 2;
      for (const wt of line.words) {
        const label = wt.word.toUpperCase();
        const wWidth = ctx.measureText(label).width;
        const isActive = currentTime >= wt.start && currentTime <= wt.end + 0.03;

        ctx.lineJoin = 'round';
        ctx.lineWidth = 8 * scaleFactor;
        ctx.strokeStyle = '#07090D';
        ctx.strokeText(label, cursorX, startY);

        ctx.fillStyle = isActive ? accent : '#FFFFFF';
        ctx.fillText(label, cursorX, startY);
        cursorX += wWidth + spaceW;
      }
      startY += lineHeight;
    }
  } else if (style.preset === 'typewriter-minimal') {
    const fontSize = Math.round(28 * scaleFactor * sizeMultiplier);
    ctx.font = `${semiWeight} ${fontSize}px ${fontStack}`;
    const spaceW = ctx.measureText(' ').width;
    const visibleWords = activeCue.words.filter((w) => currentTime >= w.start - 0.02);
    const wordsToShow = visibleWords.length > 0 ? visibleWords : [activeCue.words[0]];
    const lines = wrapWordTimings(ctx, wordsToShow, maxTextWidth - 40 * scaleFactor, false, spaceW);
    const lineHeight = fontSize * 1.42;
    const maxLineW = Math.max(...lines.map((l) => l.width), 80 * scaleFactor);
    const padX = 22 * scaleFactor;
    const padY = 14 * scaleFactor;
    const boxW = maxLineW + padX * 2 + 12 * scaleFactor;
    const boxH = lines.length * lineHeight + padY * 1.5;
    const boxX = (width - boxW) / 2;
    const boxY = anchorY - boxH / 2;

    ctx.fillStyle = 'rgba(12, 15, 22, 0.78)';
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 8 * scaleFactor);
    ctx.fill();

    let startY = boxY + padY * 0.75 + lineHeight / 2;
    lines.forEach((line, lIdx) => {
      let cursorX = (width - line.width) / 2;
      for (const wt of line.words) {
        const wWidth = ctx.measureText(wt.word).width;
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(wt.word, cursorX, startY);
        cursorX += wWidth + spaceW;
      }
      if (lIdx === lines.length - 1) {
        ctx.fillStyle = accent;
        ctx.fillRect(cursorX - spaceW * 0.4, startY - fontSize * 0.48, 3 * scaleFactor, fontSize * 0.96);
      }
      startY += lineHeight;
    });
  } else {
    // karaoke-highlight
    const fontSize = Math.round(38 * scaleFactor * sizeMultiplier);
    ctx.font = `${semiWeight} ${fontSize}px ${fontStack}`;
    const spaceW = ctx.measureText(' ').width * 1.1;
    const lines = wrapWordTimings(ctx, activeCue.words, maxTextWidth, false, spaceW);
    const lineHeight = fontSize * 1.38;
    const totalHeight = lines.length * lineHeight;
    let startY = anchorY - totalHeight / 2 + lineHeight / 2;

    for (const line of lines) {
      let cursorX = (width - line.width) / 2;
      for (const wt of line.words) {
        const wWidth = ctx.measureText(wt.word).width;
        const isSpoken = currentTime >= wt.start;
        const isActive = currentTime >= wt.start && currentTime <= wt.end + 0.03;

        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = 10 * scaleFactor;
        ctx.shadowOffsetY = 2 * scaleFactor;
        ctx.fillStyle = isActive ? accent : isSpoken ? '#FFFFFF' : 'rgba(255, 255, 255, 0.42)';
        ctx.fillText(wt.word, cursorX, startY);
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        if (isActive) {
          const wordProg = Math.min(
            1,
            Math.max(0, (currentTime - wt.start) / Math.max(0.08, wt.end - wt.start))
          );
          ctx.fillStyle = accent;
          ctx.fillRect(
            cursorX,
            startY + fontSize * 0.56,
            wWidth * wordProg,
            3.5 * scaleFactor
          );
        }

        cursorX += wWidth + spaceW;
      }
      startY += lineHeight;
    }
  }

  ctx.restore();
}
