/**
 * next/image placeholder="blur" için hafif bir base64 SVG blur placeholder döner.
 * Sunucu taraflı görsel işleme gerektirmez; boyut bağımsız çalışır.
 */
export function getBlurDataUrl(w = 8, h = 5): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><filter id="b"><feGaussianBlur stdDeviation="1"/></filter><rect width="${w}" height="${h}" fill="#e8e0e8"/><rect width="${w}" height="${h}" fill="#c4b0c0" filter="url(#b)" opacity="0.5"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Harici (http/https) URL'ler Next.js image proxy'sinden geçince timeout olabiliyor; unoptimized ile tarayıcı doğrudan yükler. */
export function isExternalImageUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return false;
  return url.startsWith("http://") || url.startsWith("https://");
}

/** next/image için geçerli src: mutlak URL veya / ile başlayan yol. Geçersiz (örn. "Talas") için false. */
export function isValidImageSrc(src: string | null | undefined): boolean {
  if (!src || typeof src !== "string" || !src.trim()) return false;
  return src.startsWith("/") || src.startsWith("http://") || src.startsWith("https://");
}

/**
 * Eğer URL sitenin kanonik hostname'ini kullanıyorsa (örn: https://hayattan.net/wp-content/...),
 * bunu relative path'e (/wp-content/...) çevirir.
 * Bu, Next.js'in kendi kendine (loopback) istek atıp 502 hatası vermesini engeller.
 */
export function normalizeImageUrl(url: string | null | undefined): string | null | undefined {
  if (!url || typeof url !== "string") return url;

  // Zaten relative ise dokunma
  if (url.startsWith("/")) return url;

  try {
    const urlObj = new URL(url);
    if (
      (urlObj.protocol === "https:" || urlObj.protocol === "http:") &&
      (urlObj.hostname === "hayattan.net" || urlObj.hostname === "www.hayattan.net")
    ) {
      return urlObj.pathname + urlObj.search;
    }
  } catch {
    // URL bozuksa olduğu gibi döndür
    return url;
  }

  return url;
}
