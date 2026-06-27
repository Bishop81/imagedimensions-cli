// Pure analysis helpers shared by the MCP server and the research batch aggregator.

const FORMAT_RE = /\.(avif|webp|jpe?g|png|gif|svg|bmp|ico|tiff?)(?:[?#]|$)/i;

export function formatFromSrc(src) {
  try {
    const m = FORMAT_RE.exec(new URL(src).pathname);
    if (!m) return 'other';
    const ext = m[1].toLowerCase();
    if (ext === 'jpeg') return 'jpg';
    if (ext === 'tif') return 'tiff';
    return ext;
  } catch {
    const m = FORMAT_RE.exec(src);
    return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'other';
  }
}

// Area-overshoot ratio: how many more pixels were downloaded than displayed.
// Only meaningful for visible HTML images with known natural dimensions.
export function overshoot(img) {
  const nw = img.natural_width ?? img.naturalWidth;
  const nh = img.natural_height ?? img.naturalHeight;
  const rw = img.rendered_width ?? img.renderedWidth;
  const rh = img.rendered_height ?? img.renderedHeight;
  if (!nw || !nh || !rw || !rh) return null;
  const renderedArea = rw * rh;
  if (renderedArea <= 0) return null;
  return (nw * nh) / renderedArea;
}

export function isVisible(img) {
  const v = img.visible;
  return v === true || v === 1;
}

// Returns a normalized analysis of one scan's image list.
// `oversizedThreshold` is the area-overshoot ratio above which an image counts as oversized.
// 4 ≈ 2x in each dimension, which already exceeds a 2x-retina allowance.
export function analyzeImages(images, { oversizedThreshold = 4 } = {}) {
  const visible = images.filter(isVisible);
  const measurable = visible
    .map((img) => ({ img, ratio: overshoot(img) }))
    .filter((x) => x.ratio !== null);

  const oversized = measurable
    .filter((x) => x.ratio >= oversizedThreshold)
    .sort((a, b) => b.ratio - a.ratio)
    .map((x) => {
      const img = x.img;
      return {
        src: img.src,
        format: formatFromSrc(img.src),
        natural: `${img.natural_width ?? img.naturalWidth}x${img.natural_height ?? img.naturalHeight}`,
        rendered: `${img.rendered_width ?? img.renderedWidth}x${img.rendered_height ?? img.renderedHeight}`,
        overshoot: Math.round(x.ratio * 10) / 10,
      };
    });

  const formats = {};
  for (const img of images) {
    const f = formatFromSrc(img.src);
    formats[f] = (formats[f] || 0) + 1;
  }

  const cssBackgrounds = images.filter(
    (img) => (img.image_type ?? img.type) === 'css'
  ).length;

  return {
    totalImages: images.length,
    visibleImages: visible.length,
    measurableImages: measurable.length,
    oversizedCount: oversized.length,
    oversized,
    formats,
    cssBackgrounds,
    modernFormatShare:
      images.length === 0
        ? 0
        : Math.round(
            (((formats.webp || 0) + (formats.avif || 0)) / images.length) * 100
          ),
  };
}
