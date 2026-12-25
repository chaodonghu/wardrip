import { forwardRef, useState } from "react";
import { ImageBroken } from "@phosphor-icons/react";
import { Image } from "@unpic/react";

const IPX_OPTIONS = { ipx: { baseURL: "/_ipx" } };
const DEFAULT_BREAKPOINTS = [160, 240, 320, 480, 640, 800, 960, 1280];

function sourcePath(src) {
  if (!src || typeof src !== "string") return src;
  return src.split(/[?#]/, 1)[0];
}

export const OptimizedImage = forwardRef(function OptimizedImage({
  src,
  alt = "",
  sizes = "100vw",
  breakpoints = DEFAULT_BREAKPOINTS,
  quality = 80,
  priority = false,
  loading,
  decoding,
  ...props
}, ref) {
  const normalizedSource = sourcePath(src);

  if (!normalizedSource || normalizedSource.startsWith("data:") || normalizedSource.startsWith("blob:") || normalizedSource.startsWith("/api/")) {
    return <img ref={ref} src={src} alt={alt} sizes={sizes} loading={loading || (priority ? "eager" : "lazy")} decoding={decoding || "async"} {...props} />;
  }

  return (
    <Image
      ref={ref}
      src={normalizedSource}
      alt={alt}
      fallback="ipx"
      options={IPX_OPTIONS}
      operations={{ ipx: { quality } }}
      layout="fullWidth"
      unstyled
      sizes={sizes}
      breakpoints={breakpoints}
      priority={priority}
      loading={loading}
      decoding={decoding}
      {...props}
    />
  );
});

// Preserve the version on regenerated frames. Fall back to the original if the preview fails.
export function Thumbnail({ src, ...props }) {
  const [loaded, setLoaded] = useState(null);
  const [failed, setFailed] = useState(null);
  const preview = src?.startsWith("/api/import/library/")
    ? `${src}${src.includes("?") ? "&" : "?"}thumbnail=1`
    : src;
  const source = failed === preview ? src : preview;
  if (!src || failed === src) {
    return <ImageBroken className={props.className} size={24} weight="light" aria-label="Image unavailable" />;
  }
  return (
    <OptimizedImage
      {...props}
      key={source}
      src={source}
      data-loading={loaded !== source || undefined}
      onLoad={() => setLoaded(source)}
      onError={() => setFailed(source)}
    />
  );
}
