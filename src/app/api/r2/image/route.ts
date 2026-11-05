import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { DeleteObjectsCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { auth } from "@/backend/modules/auth/auth";
import { r2 } from "@/backend/infrastructure/storage/r2";
import { createImageVariants } from "@/backend/infrastructure/storage/image-variants";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.role || !["ADMIN", "AUTHOR"].includes(session.user.role)) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 401 });
  }
  const bucket = process.env.R2_BUCKET_NAME;
  if (!bucket) return NextResponse.json({ error: "Depolama hazır değil" }, { status: 503 });

  const uploadedKeys: string[] = [];
  try {
    const file = (await request.formData()).get("file");
    if (!(file instanceof File) || !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size <= 0 || file.size > 4 * 1024 * 1024) {
      return NextResponse.json({ error: "Geçersiz görsel" }, { status: 400 });
    }
    let variants;
    try {
      variants = await createImageVariants(Buffer.from(await file.arrayBuffer()));
    } catch {
      return NextResponse.json({ error: "Görsel dönüştürülemedi" }, { status: 422 });
    }
    const prefix = `uploads/responsive/${randomUUID()}`;
    // Return a responsive URL only once every advertised size exists.
    for (const variant of variants) {
      const key = `${prefix}/w${variant.width}.webp`;
      uploadedKeys.push(key);
      await r2.send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: variant.body,
        ContentType: "image/webp", CacheControl: "public, max-age=31536000, immutable",
      }));
    }
    const key = `${prefix}/w${variants[variants.length - 1].width}.webp`;
    const base = process.env.R2_PUBLIC_BASE_URL?.replace(/\/$/, "");
    return NextResponse.json({ url: base ? `${base}/${key}` : `/api/r2/file/${key}` });
  } catch (error) {
    if (uploadedKeys.length) {
      await r2.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: uploadedKeys.map(Key => ({ Key })) } }))
        .catch(cleanupError => console.error("Incomplete image cleanup failed:", cleanupError));
    }
    console.error("Responsive image upload failed:", error);
    return NextResponse.json({ error: "Görsel yüklenemedi" }, { status: 500 });
  }
}
