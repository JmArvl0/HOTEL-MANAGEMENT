import type { ImgHTMLAttributes } from "react";
type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { src: string | { src: string }; fill?: boolean; priority?: boolean; preload?: boolean; unoptimized?: boolean; quality?: number; placeholder?: string; blurDataURL?: string; loader?: unknown };
/** next/image without the image server. */
export default function Image({ src, fill, priority, preload, unoptimized, quality, placeholder, blurDataURL, loader, style, alt, ...rest }: Props) {
  void priority; void preload; void unoptimized; void quality; void placeholder; void blurDataURL; void loader;
  return <img src={typeof src === "string" ? src : src.src} alt={alt} {...rest} style={fill ? { position: "absolute", inset: 0, width: "100%", height: "100%", ...style } : style} />;
}
