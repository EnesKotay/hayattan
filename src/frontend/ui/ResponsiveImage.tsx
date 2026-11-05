"use client";

import Image, { type ImageProps } from "next/image";
import { isResponsiveImage, responsiveImageLoader } from "@/shared/media/responsive-image";

/** Use pre-generated R2 sizes; keep existing images independent of Vercel quotas. */
export default function ResponsiveImage(props: ImageProps) {
  const responsive = typeof props.src === "string" && isResponsiveImage(props.src);
  return <Image {...props} alt={props.alt} loader={responsive ? responsiveImageLoader : undefined} unoptimized={!responsive} />;
}
