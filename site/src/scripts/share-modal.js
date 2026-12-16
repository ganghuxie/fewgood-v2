import { renderSVG } from 'uqr';
import { shareIntents, shareUrlFor, shareUrlForPath } from '../lib/share.mjs';
import { buildPosterModel, wrapPosterLines } from '../lib/share-poster.mjs';
import { showPrompt } from './prompts.js';
import { track } from './analytics.js';

const ICONS = {
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.7 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.2 21H2l7.3-8.4L2 3h6.4l4.4 5.8L17.7 3zm-1.1 16.1h1.7L7.4 4.8H5.6l11 14.3z"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 8.5V6.8c0-.7.5-.9.9-.9h2.2V3h-3c-3.2 0-3.9 2.4-3.9 3.9v1.6H7.5v3h2.7V21H14v-9.5h2.8l.4-3H14z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.5 3.5A11.4 11.4 0 0 0 3.9 17.3L2.5 22l4.9-1.3A11.5 11.5 0 0 0 12 22h.1c6.3 0 11.4-5.1 11.4-11.4 0-3-1.2-5.9-3-7.1zm-8.4 16.9c-1.5 0-3-.4-4.3-1.2l-.3-.2-2.9.8.8-2.8-.2-.3a9.3 9.3 0 1 1 6.9 3.7z"/><path fill="currentColor" d="M16.7 14.3l-1.2-.6c-.2-.1-.3-.1-.4.1l-.5.7c-.1.2-.2.2-.4.1-.4-.2-1.5-.6-2.8-1.8-1-.9-1.2-1.5-1.3-1.7-.1-.2 0-.3.1-.4l.3-.4c.1-.1.1-.2.2-.4.1-.1 0-.3 0-.4l-.6-1.4c-.2-.4-.3-.4-.4-.4h-.4c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 1.9s.8 2.2.9 2.4c.1.2 1.6 2.5 3.9 3.5 2.3 1 2.3.7 2.7.6.4 0 1.3-.5 1.5-1.1.2-.5.2-1 .1-1.1-.1-.1-.2-.1-.4-.2z"/></svg>',
  telegram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.7 4.3 2.9 11.5c-1 .4-1 1.4 0 1.7l4.8 1.5 1.8 5.6c.2.6.4.7 1 .3l2.7-2 5.5 4.1c.7.4 1.2.2 1.4-.6l2.5-11.8c.3-1.2-.4-1.7-1.4-1.3zM8.4 13.9l9.8-6.2c.4-.2.7.1.4.4l-8 7.3-.3 3-1.9-4.5z"/></svg>',
  weibo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.7 19.8c-4.3 0-7.7-2-7.7-4.7 0-1.4.9-3 2.5-4.5 2.2-2 4.8-2.9 5.8-2 .4.4.4 1 .1 1.8-.1.4.1.5.4.3 1.7-.7 3.1-.8 3.6.1.3.5.2 1.2-.1 2 .1.1.3.2.4.3 1.5.6 1.5 2.1.6 3.4-1.3 1.9-4 3.3-5.6 3.3z"/><path fill="#fff" d="M9.1 12.2c-2.3-.2-4.2 1.1-4.5 2.8-.3 1.8 1.2 3.4 3.6 3.6 2.4.2 4.6-1.2 4.9-3 .3-1.8-1.4-3.2-4-3.4zm-.7 4.9c-.9.1-1.7-.4-1.8-1.1-.1-.7.6-1.3 1.5-1.4.9-.1 1.7.4 1.8 1.1.1.7-.6 1.3-1.5 1.4z"/><path fill="currentColor" d="M21.8 9.1a1 1 0 0 0-1 .9c-.1.8-.7 1.4-1.5 1.5a1 1 0 1 0 .2 2c1.8-.2 3.2-1.7 3.3-3.5a1 1 0 0 0-1-.9zm-1.1-3.9a1 1 0 0 0-.1 2c1.6.2 2.8 1.5 2.9 3.1a1 1 0 0 0 2-.1c-.2-2.6-2.2-4.7-4.8-5z"/></svg>',
  email: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm9 8L4 7v10h16V7l-8 6z"/></svg>',
  system: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18 16a3 3 0 0 0-2.4 1.2l-6.2-3.1a3 3 0 0 0 0-2.2l6.2-3.1A3 3 0 1 0 15 6c0 .3 0 .5.1.8L8.9 9.9A3 3 0 1 0 9 14.1l6.1 3.1c-.1.3-.1.5-.1.8a3 3 0 1 0 3-2z"/></svg>',
};

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const POSTER_SERIF = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", Georgia, serif';
const POSTER_SANS = 'Roboto, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';

let root = null;
let modal = null;
let icons = null;
let linkField = null;
let copyButton = null;
let downloadButton = null;
let scrollButton = null;
let posterCoverBox = null;
let posterCoverBg = null;
let posterCoverImg = null;
let posterMasthead = null;
let posterMastheadLabel = null;
let posterHn = null;
let posterTitle = null;
let posterBlurb = null;
let posterMeta = null;
let qrHost = null;
let closeButton = null;
let currentId = '';
let currentUrl = '';
let currentTitle = '';
let currentModel = null;
let currentQrSvg = '';
let lastFocus = null;
let copyTimer = null;
let downloading = false;

function canonicalIdFromLocation() {
  const match = location.pathname.match(/\/v\/([^/]+)\//);
  return match ? decodeURIComponent(match[1]) : '';
}

function iconMarkup(key, label) {
  return `<span class="share-icon-disc share-icon-${key}" aria-hidden="true">${ICONS[key] || ''}</span><span class="share-icon-label">${label}</span>`;
}

function iconButton(key, label, extraClass = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `share-icon-item share-icon-button ${extraClass}`.trim();
  button.setAttribute('aria-label', label);
  button.innerHTML = iconMarkup(key, label);
  return button;
}

function iconLink(key, label, href) {
  const anchor = document.createElement('a');
  anchor.className = 'share-icon-item';
  anchor.href = href;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.setAttribute('aria-label', label);
  anchor.innerHTML = iconMarkup(key, label);
  return anchor;
}

function updateScrollButton() {
  if (!icons || !scrollButton) return;
  scrollButton.hidden = icons.scrollWidth <= icons.clientWidth + 2;
  scrollButton.classList.toggle('is-at-end', icons.scrollLeft + icons.clientWidth >= icons.scrollWidth - 2);
}

function closeModal() {
  if (!root || root.hidden) return;
  root.hidden = true;
  document.body.classList.remove('share-modal-open');
  if (lastFocus && lastFocus.isConnected) lastFocus.focus();
  lastFocus = null;
}

document.addEventListener('astro:before-swap', closeModal);

async function copyText(value) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const field = document.createElement('textarea');
  field.value = value;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  if (!copied) throw new Error('copy');
}

async function copyCurrentUrl() {
  try {
    await copyText(currentUrl);
    track('share_copy_link', { video_id: currentId });
    copyButton.textContent = '已复制';
    copyButton.classList.add('is-copied');
    showPrompt('已复制', { ttl: 2200 });
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyButton.textContent = '复制链接';
      copyButton.classList.remove('is-copied');
    }, 2200);
  } catch {
    showPrompt('复制失败，请从链接框复制。', { ttl: 5000 });
  }
}

function loadImage(src, { crossOrigin = '', timeoutMs = 2500 } = {}) {
  return new Promise((resolve, reject) => {
    if (!src) {
      reject(new Error('empty-src'));
      return;
    }
    const img = new Image();
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('timeout'));
    }, timeoutMs);

    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error('load-error'));
    };
    if (crossOrigin) img.crossOrigin = crossOrigin;
    img.referrerPolicy = 'no-referrer';
    img.src = src;
  });
}

function roundRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function clampLinesByPixelWidth(ctx, lines, maxWidth, maxLines) {
  return lines.slice(0, maxLines).map((line, index) => {
    let text = line;
    if (ctx.measureText(text).width <= maxWidth) return text;
    while (text.length > 1 && ctx.measureText(`${text}…`).width > maxWidth) {
      text = text.slice(0, -1);
    }
    return index === lines.length - 1 || text !== line ? `${text.trimEnd()}…` : text;
  });
}

function drawCoverFitted(ctx, img, x, y, boxW, boxH) {
  const imgRatio = (img.naturalWidth || boxW) / (img.naturalHeight || boxH);
  const boxRatio = boxW / boxH;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth || boxW;
  let sh = img.naturalHeight || boxH;
  if (imgRatio > boxRatio) {
    sw = sh * boxRatio;
    sx = ((img.naturalWidth || boxW) - sw) / 2;
  } else if (imgRatio < boxRatio) {
    sh = sw / boxRatio;
    sy = ((img.naturalHeight || boxH) - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, boxW, boxH);
}

function renderPosterCanvas(model, qrImg, coverImg) {
  const width = 420;
  const dpr = 2;
  const padX = 24;
  const contentW = width - padX * 2;
  const hasCover = Boolean(coverImg);
  const topHeight = hasCover ? Math.round((width * 9) / 16) : 56;

  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `700 22px ${POSTER_SERIF}`;
  const rawLines = wrapPosterLines(model.title, 28, 3);
  const titleLines = clampLinesByPixelWidth(probe, rawLines, contentW, 3);
  probe.font = `400 13px ${POSTER_SANS}`;
  const blurbLines = model.blurb
    ? clampLinesByPixelWidth(probe, wrapPosterLines(model.blurb, 40, 3), contentW, 3)
    : [];

  let yCursor = topHeight + 22;
  if (model.hnBadge) yCursor += 30;
  const titleLineHeight = 32;
  yCursor += Math.max(1, titleLines.length) * titleLineHeight;
  const blurbLineHeight = 20;
  if (blurbLines.length) yCursor += 7 + blurbLines.length * blurbLineHeight;
  if (model.metaLine) yCursor += 26;
  yCursor += 22; // gap before hairline
  const footerHeight = 88;
  const totalHeight = yCursor + footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = totalHeight * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // Warm paper canvas
  ctx.fillStyle = '#faf8f3';
  ctx.fillRect(0, 0, width, totalHeight);

  // Outer hairline border
  ctx.save();
  roundRectPath(ctx, 0.5, 0.5, width - 1, totalHeight - 1, 14);
  ctx.clip();

  if (hasCover) {
    if (model.coverMode === 'square') {
      ctx.fillStyle = '#25231e';
      ctx.fillRect(0, 0, width, topHeight);
      ctx.save();
      if ('filter' in ctx) ctx.filter = 'blur(18px) brightness(0.72)';
      drawCoverFitted(ctx, coverImg, -18, -18, width + 36, topHeight + 36);
      ctx.restore();
      ctx.fillStyle = 'rgba(20, 19, 15, 0.22)';
      ctx.fillRect(0, 0, width, topHeight);

      const sqSize = Math.round(topHeight * 0.8);
      const sqX = Math.round((width - sqSize) / 2);
      const sqY = Math.round((topHeight - sqSize) / 2);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      roundRectPath(ctx, sqX, sqY, sqSize, sqSize, 12);
      ctx.fillStyle = '#e9e4d8';
      ctx.fill();
      ctx.restore();

      ctx.save();
      roundRectPath(ctx, sqX, sqY, sqSize, sqSize, 12);
      ctx.clip();
      drawCoverFitted(ctx, coverImg, sqX, sqY, sqSize, sqSize);
      ctx.restore();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      roundRectPath(ctx, sqX + 0.5, sqY + 0.5, sqSize - 1, sqSize - 1, 12);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#e9e4d8';
      ctx.fillRect(0, 0, width, topHeight);
      drawCoverFitted(ctx, coverImg, 0, 0, width, topHeight);
    }
  } else {
    ctx.fillStyle = '#f0ece2';
    ctx.fillRect(0, 0, width, topHeight);
    ctx.fillStyle = '#2e7d57';
    ctx.fillRect(0, 0, width, 4);
    ctx.fillStyle = '#1f1d1a';
    ctx.font = `700 18px ${POSTER_SERIF}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(model.brand, padX, topHeight / 2 + 1);
    ctx.fillStyle = '#6b665c';
    ctx.font = `500 12px ${POSTER_SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText(model.mastheadLabel || '深度长视频策展', width - padX, topHeight / 2 + 1);
    ctx.textAlign = 'left';
  }

  // Body start
  let y = topHeight + 22;

  if (model.hnBadge) {
    ctx.font = `600 11.5px ${POSTER_SANS}`;
    const badgeW = Math.ceil(ctx.measureText(model.hnBadge).width) + 18;
    const badgeH = 22;
    ctx.fillStyle = '#f6efdd';
    roundRectPath(ctx, padX, y, badgeW, badgeH, 999);
    ctx.fill();
    ctx.strokeStyle = '#e3d5ae';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#5b4a22';
    ctx.textBaseline = 'middle';
    ctx.fillText(model.hnBadge, padX + 9, y + badgeH / 2 + 0.5);
    y += 30;
  }

  // Serif title
  ctx.fillStyle = '#1f1d1a';
  ctx.font = `700 22px ${POSTER_SERIF}`;
  ctx.textBaseline = 'top';
  for (const line of titleLines) {
    ctx.fillText(line, padX, y);
    y += titleLineHeight;
  }

  if (blurbLines.length) {
    y += 7;
    ctx.fillStyle = '#3d3a34';
    ctx.font = `400 13px ${POSTER_SANS}`;
    for (const line of blurbLines) {
      ctx.fillText(line, padX, y);
      y += blurbLineHeight;
    }
  }

  if (model.metaLine) {
    y += 6;
    ctx.fillStyle = '#6b665c';
    ctx.font = `500 13px ${POSTER_SANS}`;
    ctx.fillText(model.metaLine, padX, y, contentW);
    y += 20;
  }

  // Divider
  y += 16;
  ctx.strokeStyle = '#d9d1bf';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  // Footer brand + QR
  const footTop = y + 14;
  ctx.fillStyle = '#1f1d1a';
  ctx.font = `700 15px ${POSTER_SERIF}`;
  ctx.fillText(model.brand, padX, footTop + 12);

  ctx.fillStyle = '#6b665c';
  ctx.font = `400 10.5px ${POSTER_SANS}`;
  ctx.fillText(model.tagline, padX, footTop + 34);

  if (qrImg) {
    const qrSize = 62;
    const qrX = width - padX - qrSize;
    const qrY = footTop - 1;
    ctx.fillStyle = '#ffffff';
    roundRectPath(ctx, qrX - 4, qrY - 4, qrSize + 8, qrSize + 8, 8);
    ctx.fill();
    ctx.strokeStyle = '#d9d1bf';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  }

  ctx.restore();

  // Outer card frame stroke
  ctx.strokeStyle = '#d9d1bf';
  ctx.lineWidth = 1;
  roundRectPath(ctx, 0.5, 0.5, width - 1, totalHeight - 1, 14);
  ctx.stroke();

  return canvas;
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('empty-blob'));
      }, 'image/png');
    } catch (error) {
      reject(error);
    }
  });
}

async function exportPosterPng() {
  if (!currentModel || downloading) return;
  downloading = true;
  downloadButton.disabled = true;
  const originalLabel = downloadButton.textContent;
  downloadButton.textContent = '生成海报中…';

  try {
    if (document.fonts?.ready) {
      await Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 600))]);
    }
    const qrUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(currentQrSvg)}`;
    const qrImg = await loadImage(qrUrl, { timeoutMs: 1500 }).catch(() => null);

    let coverImg = null;
    if (currentModel.thumb) {
      coverImg = await loadImage(currentModel.thumb, { crossOrigin: 'anonymous', timeoutMs: 2500 }).catch(() => null);
    }
    if (!coverImg && currentModel.thumbFallback && currentModel.thumbFallback !== currentModel.thumb) {
      coverImg = await loadImage(currentModel.thumbFallback, { crossOrigin: 'anonymous', timeoutMs: 2500 }).catch(() => null);
    }

    let blob = null;
    if (coverImg) {
      try {
        const canvas = renderPosterCanvas(currentModel, qrImg, coverImg);
        blob = await canvasToPngBlob(canvas);
      } catch {
        blob = null;
      }
    }

    if (!blob) {
      const fallbackCanvas = renderPosterCanvas(currentModel, qrImg, null);
      blob = await canvasToPngBlob(fallbackCanvas);
    }

    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = currentModel.filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    track('share_download_poster', { video_id: currentId });
    showPrompt('海报图片已保存', { ttl: 2200 });
  } catch {
    showPrompt('保存图片失败，请截图分享或复制链接。', { ttl: 4000 });
  } finally {
    downloading = false;
    downloadButton.disabled = false;
    downloadButton.textContent = originalLabel;
  }
}

function renderIcons() {
  icons.innerHTML = '';
  shareIntents({ id: currentId, title: currentTitle, url: currentUrl }).forEach(intent => {
    icons.append(iconLink(intent.key, intent.label, intent.href));
  });

  if (typeof navigator.share === 'function') {
    const system = iconButton('system', '系统分享', 'share-icon-system');
    system.addEventListener('click', () => {
      navigator.share({ title: currentTitle, url: currentUrl }).then(() => closeModal()).catch(error => {
        if (error?.name !== 'AbortError') showPrompt('系统分享暂不可用', { ttl: 4000 });
      });
    });
    icons.append(system);
  }

  requestAnimationFrame(updateScrollButton);
}

function renderPosterPreview(model) {
  currentQrSvg = renderSVG(model.url, { border: 2, ecc: 'M' });
  qrHost.innerHTML = currentQrSvg;

  if (model.hnBadge) {
    posterHn.textContent = model.hnBadge;
    posterHn.hidden = false;
  } else {
    posterHn.textContent = '';
    posterHn.hidden = true;
  }

  posterTitle.textContent = model.title;
  if (model.blurb) {
    posterBlurb.textContent = model.blurb;
    posterBlurb.hidden = false;
  } else {
    posterBlurb.textContent = '';
    posterBlurb.hidden = true;
  }
  if (model.metaLine) {
    posterMeta.textContent = model.metaLine;
    posterMeta.hidden = false;
  } else {
    posterMeta.textContent = '';
    posterMeta.hidden = true;
  }

  if (posterMastheadLabel) {
    posterMastheadLabel.textContent = model.mastheadLabel || '深度长视频策展';
  }

  const showMastheadFallback = () => {
    posterCoverBox.classList.remove('is-square-cover');
    posterCoverBox.classList.add('is-fallback');
    posterCoverBg.hidden = true;
    posterCoverBg.removeAttribute('src');
    posterCoverImg.hidden = true;
    posterCoverImg.removeAttribute('src');
    posterMasthead.hidden = false;
  };

  if (model.thumb) {
    const isSquare = model.coverMode === 'square';
    let fallbackTried = false;
    posterCoverBox.classList.remove('is-fallback');
    posterCoverBox.classList.toggle('is-square-cover', isSquare);
    posterMasthead.hidden = true;
    posterCoverImg.hidden = false;
    if (isSquare) {
      posterCoverBg.hidden = false;
      posterCoverBg.src = model.thumb;
    } else {
      posterCoverBg.hidden = true;
      posterCoverBg.removeAttribute('src');
    }
    posterCoverImg.onerror = () => {
      if (!fallbackTried && model.thumbFallback && model.thumbFallback !== model.thumb) {
        fallbackTried = true;
        posterCoverImg.src = model.thumbFallback;
        if (isSquare) posterCoverBg.src = model.thumbFallback;
        return;
      }
      showMastheadFallback();
    };
    posterCoverImg.src = model.thumb;
  } else {
    showMastheadFallback();
  }
}

function trapFocus(event) {
  if (event.key !== 'Tab' || !root || root.hidden) return;
  const nodes = [...modal.querySelectorAll(FOCUSABLE)].filter(node => !node.hidden && node.offsetParent !== null);
  if (!nodes.length) return;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function ensureModal() {
  if (root) {
    if (!root.isConnected) document.body.append(root);
    return root;
  }
  root = document.createElement('div');
  root.className = 'share-modal-root';
  root.setAttribute('data-share-modal-root', '');
  root.hidden = true;
  root.innerHTML = `
    <div class="share-modal-backdrop" data-share-backdrop></div>
    <div class="share-modal" role="dialog" aria-modal="true" aria-labelledby="share-modal-title" tabindex="-1">
      <div class="share-modal-head">
        <h2 id="share-modal-title">分享推荐海报</h2>
        <button class="share-modal-close" type="button" data-share-close aria-label="关闭">×</button>
      </div>
      <div class="share-modal-body" data-share-main>
        <div class="share-poster-stage">
          <article class="share-poster-card" data-share-poster>
            <div class="share-poster-cover" data-poster-cover-box>
              <img class="share-poster-cover-bg" data-poster-cover-bg referrerpolicy="no-referrer" alt="" aria-hidden="true" hidden>
              <img data-poster-cover-img referrerpolicy="no-referrer" alt="">
              <div class="share-poster-masthead" data-poster-masthead hidden>
                <strong>fewgood.</strong>
                <span>深度长视频策展</span>
              </div>
            </div>
            <div class="share-poster-content">
              <span class="share-poster-hn" data-poster-hn hidden></span>
              <h3 class="share-poster-title" data-poster-title></h3>
              <p class="share-poster-blurb" data-poster-blurb hidden></p>
              <p class="share-poster-meta" data-poster-meta></p>
              <div class="share-poster-foot">
                <div class="share-poster-brand">
                  <strong>fewgood.</strong>
                  <span>只看值得花时间的好内容</span>
                </div>
                <div class="share-poster-qr" data-share-qr aria-label="扫码观看二维码"></div>
              </div>
            </div>
          </article>
        </div>
        <div class="share-primary-actions">
          <button class="share-download-btn" type="button" data-share-download>保存图片</button>
        </div>
        <div class="share-link-row">
          <input class="share-link" type="text" readonly aria-label="分享链接" data-share-link>
          <button class="share-copy" type="button" data-share-copy>复制链接</button>
        </div>
        <div class="share-icons-wrap">
          <div class="share-icons" data-share-icons></div>
          <button class="share-scroll" type="button" data-share-scroll aria-label="查看更多分享方式" hidden>›</button>
        </div>
      </div>
    </div>
  `.trim();
  document.body.append(root);

  modal = root.querySelector('.share-modal');
  icons = root.querySelector('[data-share-icons]');
  linkField = root.querySelector('[data-share-link]');
  copyButton = root.querySelector('[data-share-copy]');
  downloadButton = root.querySelector('[data-share-download]');
  scrollButton = root.querySelector('[data-share-scroll]');
  posterCoverBox = root.querySelector('[data-poster-cover-box]');
  posterCoverBg = root.querySelector('[data-poster-cover-bg]');
  posterCoverImg = root.querySelector('[data-poster-cover-img]');
  posterMasthead = root.querySelector('[data-poster-masthead]');
  posterMastheadLabel = root.querySelector('[data-poster-masthead] span');
  posterHn = root.querySelector('[data-poster-hn]');
  posterTitle = root.querySelector('[data-poster-title]');
  posterBlurb = root.querySelector('[data-poster-blurb]');
  posterMeta = root.querySelector('[data-poster-meta]');
  qrHost = root.querySelector('[data-share-qr]');
  closeButton = root.querySelector('[data-share-close]');

  closeButton.addEventListener('click', closeModal);
  root.querySelector('[data-share-backdrop]').addEventListener('click', closeModal);
  copyButton.addEventListener('click', copyCurrentUrl);
  downloadButton.addEventListener('click', exportPosterPng);
  linkField.addEventListener('focus', () => linkField.select());
  linkField.addEventListener('click', () => linkField.select());
  scrollButton.addEventListener('click', () => icons.scrollBy({ left: Math.max(200, icons.clientWidth * 0.8), behavior: 'smooth' }));
  icons.addEventListener('scroll', updateScrollButton, { passive: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(updateScrollButton).observe(icons);

  document.addEventListener('keydown', event => {
    if (!root || root.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
      return;
    }
    trapFocus(event);
  });

  return root;
}

function openModal(trigger) {
  ensureModal();
  lastFocus = trigger || document.activeElement;
  currentId = trigger?.dataset?.shareId || canonicalIdFromLocation();
  const explicitShareUrl = trigger?.dataset?.shareUrl || '';
  currentUrl = explicitShareUrl ? shareUrlForPath(explicitShareUrl) : shareUrlFor(currentId);
  currentTitle = trigger?.dataset?.shareTitle || document.title.replace(/\s*·\s*fewgood\.?\s*$/i, '') || document.title;

  currentModel = buildPosterModel({
    id: currentId,
    title: currentTitle,
    blurb: trigger?.dataset?.shareBlurb || '',
    channel: trigger?.dataset?.shareChannel || '',
    durationLabel: trigger?.dataset?.shareDuration || '',
    recommenders: Number(trigger?.dataset?.shareHn) || 0,
    thumb: trigger?.dataset?.shareThumb || '',
    thumbFallback: trigger?.dataset?.shareThumbFallback || '',
    coverMode: trigger?.dataset?.shareCoverMode || 'wide',
    mastheadLabel: trigger?.dataset?.shareMasthead || '深度长视频策展',
    url: currentUrl,
  });

  track('share_open', { video_id: currentId });

  linkField.value = currentUrl;
  copyButton.textContent = '复制链接';
  copyButton.classList.remove('is-copied');
  renderPosterPreview(currentModel);
  renderIcons();
  root.hidden = false;
  document.body.classList.add('share-modal-open');
  requestAnimationFrame(() => {
    updateScrollButton();
    linkField.value = currentUrl;
    closeButton.focus();
  });
}

export function initShareModal(scope = document) {
  scope.querySelectorAll('[data-share]').forEach(trigger => {
    if (trigger.dataset.shareReady === '1') return;
    trigger.dataset.shareReady = '1';
    trigger.addEventListener('click', event => {
      event.preventDefault();
      openModal(trigger);
    });
  });
}
