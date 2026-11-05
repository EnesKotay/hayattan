export const IMAGE_WIDTHS = [320, 640, 960, 1200] as const;

// Only our completed upload bundles have this path. Legacy URLs pass through.
const RESPONSIVE_PATH = /\/uploads\/responsive\/[a-f0-9-]{36}\/w([1-9]\d{0,3})\.webp$/;

export function isResponsiveImage(src: string): boolean {
  return RESPONSIVE_PATH.test(src.split(/[?#]/, 1)[0]);
}

export function responsiveImageLoader({ src, width }: { src: string; width: number }): string {
  const path = src.split(/[?#]/, 1)[0];
  const match = path.match(RESPONSIVE_PATH);
  if (!match) return src;
  const originalWidth = Number(match[1]);
  const target = IMAGE_WIDTHS.find(size => size >= width && size < originalWidth) ?? originalWidth;
  return src.replace(/\/w\d+\.webp(?=[?#]|$)/, `/w${target}.webp`);
}

export function responsiveImageSources(src: string): string[] {
  const match = src.split(/[?#]/, 1)[0].match(RESPONSIVE_PATH);
  if (!match) return [src];
  const maxWidth = Number(match[1]);
  return [...IMAGE_WIDTHS.filter(width => width < maxWidth), maxWidth]
    .map(width => src.replace(/\/w\d+\.webp(?=[?#]|$)/, `/w${width}.webp`));
}
