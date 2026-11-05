import type { _Object as MediaObject } from "@aws-sdk/client-s3";
import { isResponsiveImage } from "@/shared/media/responsive-image";

type MediaPage = { Contents?: MediaObject[]; IsTruncated?: boolean; NextContinuationToken?: string };

/** A responsive bundle can cross an R2 page boundary; never group a partial list. */
export async function listAllMediaObjects(loadPage: (token?: string) => Promise<MediaPage>): Promise<MediaObject[]> {
  const objects: MediaObject[] = [];
  let token: string | undefined;
  const seen = new Set<string>();
  do {
    const page = await loadPage(token);
    objects.push(...page.Contents ?? []);
    if (!page.IsTruncated) break;
    token = page.NextContinuationToken;
    if (!token || seen.has(token)) throw new Error("Invalid media pagination");
    seen.add(token);
  } while (token);
  return objects;
}

export function groupMediaObjects(objects: MediaObject[]): MediaObject[] {
  const bundles = new Map<string, MediaObject>();
  const legacy: MediaObject[] = [];
  for (const item of objects) {
    if (!item.Key || !isResponsiveImage(`/${item.Key}`)) { legacy.push(item); continue; }
    const prefix = item.Key.replace(/w\d+\.webp$/, "");
    const current = bundles.get(prefix);
    const width = Number(item.Key.match(/w(\d+)\.webp$/)?.[1]);
    if (!current || width > Number(current.Key?.match(/w(\d+)\.webp$/)?.[1])) bundles.set(prefix, item);
  }
  return [...legacy, ...bundles.values()];
}
