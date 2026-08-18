import { renderSVG } from '../render/svg-renderer.js';

export function exportSVG(graph, layout, options = {}) {
  return renderSVG(graph, layout, options);
}

export function svgToBlob(svg) {
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
}
