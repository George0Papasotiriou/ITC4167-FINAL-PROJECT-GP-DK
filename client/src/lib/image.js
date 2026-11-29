/**
 * Downscale a photo on the device before upload.
 * Re-encoding through a canvas drops all EXIF metadata (incl. GPS location):
 * privacy by design / data minimisation (GDPR Art. 5(1)(c), Art. 25).
 */
export async function prepareImage(file, max = 640, quality = 0.82) {
  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, canvas, width: w, height: h, originalBytes: file.size, bytes: Math.round((dataUrl.length * 3) / 4) };
}

async function loadBitmap(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall through */ }
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
