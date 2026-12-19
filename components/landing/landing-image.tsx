"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";

/** A failed optimized variant doesn't mean the published original is gone. */
export function LandingImage({ src, alt, unoptimized, onError, ...props }: ImageProps & { src: string }) {
  const [retrySrc, setRetrySrc] = useState<string | null>(null);
  if (unoptimized) return <Image {...props} src={src} alt={alt} unoptimized onError={onError} />;
  const direct = retrySrc === src;
  return <Image {...props} key={`${src}:${direct}`} src={src} alt={alt} unoptimized={direct}
    onError={event => {
      if (!direct) setRetrySrc(src);
      else if (onError) onError(event);
      else event.currentTarget.hidden = true;
    }} />;
}
