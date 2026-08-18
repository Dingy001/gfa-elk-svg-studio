import { svgToBlob } from './export-svg.js';

export async function exportPNG(svg, options = {}) {
  if (typeof document === 'undefined') throw new Error('exportPNG requires a browser DOM');
  const scale = Number(options.scale) || 2;
  const parser = new DOMParser();
  const root = parser.parseFromString(svg, 'image/svg+xml').documentElement;
  const viewBox = root.viewBox.baseVal;
  const width = Math.max(1, viewBox.width);
  const height = Math.max(1, viewBox.height);
  const url = URL.createObjectURL(svgToBlob(svg));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('Could not rasterize SVG'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const context = canvas.getContext('2d');
    context.scale(scale, scale);
    context.drawImage(image, 0, 0, width, height);
    return await new Promise((resolve, reject) => canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('PNG encoding failed')),
      'image/png'
    ));
  } finally {
    URL.revokeObjectURL(url);
  }
}
