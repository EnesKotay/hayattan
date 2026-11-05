import { NextResponse } from "next/server";
import { readdir, stat, unlink, realpath } from "fs/promises";
import path from "path";
import { list, del } from "@vercel/blob";
import { auth } from "@/backend/modules/auth/auth";
import { r2 } from "@/backend/infrastructure/storage/r2";
import { ListObjectsV2Command, DeleteObjectCommand, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { groupMediaObjects, listAllMediaObjects } from "@/backend/infrastructure/storage/media-objects";
import { isResponsiveImage, responsiveImageSources } from "@/shared/media/responsive-image";

const UPLOAD_DIR = "public/uploads";

function r2KeyFromUrl(value: string, publicBase: string | undefined): string {
    try {
        if (value.startsWith("/api/r2/file/")) {
            return decodeURIComponent(new URL(value, "http://local").pathname.slice("/api/r2/file/".length));
        }
        if (!publicBase) return "";
        const base = new URL(publicBase);
        const url = new URL(value);
        const prefix = base.pathname.replace(/\/+$/, "") + "/";
        if (url.origin !== base.origin || !url.pathname.startsWith(prefix)) return "";
        return decodeURIComponent(url.pathname.slice(prefix.length));
    } catch {
        return "";
    }
}

export async function GET(request: Request) {
    try {
        const session = await auth();
        if (!session?.user?.role || !["ADMIN", "AUTHOR"].includes(session.user.role)) {
            return NextResponse.json({ error: "Yetkisiz erişim." }, { status: 401 });
        }

        // --- 1. Cloudflare R2 (Preferred) ---
        if (process.env.R2_BUCKET_NAME) {
            try {
                const contents = await listAllMediaObjects(token => r2.send(new ListObjectsV2Command({
                    Bucket: process.env.R2_BUCKET_NAME,
                    Prefix: "uploads/",
                    ContinuationToken: token,
                })));
                const publicBase = process.env.R2_PUBLIC_BASE_URL || "";

                const files = groupMediaObjects(contents).map((item) => {
                    const name = item.Key?.replace("uploads/", "") || "unknown";
                    return {
                        url: publicBase ? `${publicBase.replace(/\/$/, "")}/${item.Key}` : `/api/r2/file/${item.Key}`,
                        name: name,
                        size: item.Size || 0,
                        type: "unknown",
                        date: item.LastModified || new Date(),
                    };
                }).filter(f => f.name && f.name !== "");

                return NextResponse.json({ files });
            } catch (r2Error) {
                console.error("R2 list error:", r2Error);
                // Fallback to bubble up error or try others
            }
        }

        // --- 2. Vercel Blob (Fallback) ---
        if (process.env.BLOB_READ_WRITE_TOKEN) {
            try {
                const { blobs } = await list({ prefix: "uploads/" });
                const files = blobs.map((blob) => ({
                    url: blob.url,
                    name: blob.pathname.replace("uploads/", ""),
                    size: blob.size,
                    type: "unknown",
                    date: blob.uploadedAt,
                }));
                return NextResponse.json({ files });
            } catch (blobError) {
                console.error("Blob list error:", blobError);
            }
        }

        // --- 3. Local Storage (Fallback/Development) ---
        try {
            const dir = path.join(process.cwd(), UPLOAD_DIR);
            try { await stat(dir); } catch { return NextResponse.json({ files: [] }); }
            const filenames = await readdir(dir);
            const files = await Promise.all(
                filenames.map(async (name) => {
                    const filePath = path.join(dir, name);
                    try {
                        const stats = await stat(filePath);
                        if (stats.isDirectory()) return null;
                        const ext = path.extname(name).toLowerCase();
                        return {
                            url: `/api/uploads/${name}`,
                            name: name,
                            size: stats.size,
                            type: "image/" + ext.substring(1), // Basic guess
                            date: stats.mtime,
                        };
                    } catch { return null; }
                })
            );
            const sortedFiles = files
                .filter((f): f is NonNullable<typeof f> => f !== null)
                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            return NextResponse.json({ files: sortedFiles });
        } catch (fsError) {
            console.error("File system error:", fsError);
            return NextResponse.json({ error: "Dosyalar okunamadı." }, { status: 500 });
        }
    } catch (e) {
        console.error("Media list error:", e);
        return NextResponse.json({ error: "Sunucu hatası." }, { status: 500 });
    }
}

export async function DELETE(request: Request) {
    try {
        const session = await auth();
        if (session?.user?.role !== "ADMIN") {
            return NextResponse.json({ error: "Bu işlem için yönetici yetkisi gerekli." }, { status: 403 });
        }

        let body;
        try { body = await request.json(); } catch {
            return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
        }
        if (!body || typeof body !== "object" || Array.isArray(body)) {
            return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
        }
        const { url, filename } = body;

        if ((url !== undefined && typeof url !== "string") ||
            (filename !== undefined && typeof filename !== "string") ||
            (!url && !filename) || url?.includes("\0") || filename?.includes("\0")) {
            return NextResponse.json({ error: "URL veya dosya adı gerekli." }, { status: 400 });
        }

        // --- 1. Cloudflare R2 (Preferred) ---
        if (process.env.R2_BUCKET_NAME) {
            let key = url ? r2KeyFromUrl(url, process.env.R2_PUBLIC_BASE_URL) : "";
            if (!key && filename) {
                key = `uploads/${filename}`;
            }

            if (!key.startsWith("uploads/") || key.includes("..")) {
                return NextResponse.json({ error: "Geçersiz dosya yolu." }, { status: 400 });
            }

            if (key) {
                try {
                    if (isResponsiveImage(`/${key}`)) {
                        const keys = responsiveImageSources(`/${key}`).map(source => source.slice(1));
                        const result = await r2.send(new DeleteObjectsCommand({
                            Bucket: process.env.R2_BUCKET_NAME,
                            Delete: { Objects: keys.map(Key => ({ Key })) },
                        }));
                        if (result.Errors?.length) throw new Error("Görsel boyutları silinemedi");
                        return NextResponse.json({ success: true });
                    }
                    await r2.send(new DeleteObjectCommand({
                        Bucket: process.env.R2_BUCKET_NAME,
                        Key: key,
                    }));
                    return NextResponse.json({ success: true });
                } catch (r2Error) {
                    console.error("R2 delete error:", r2Error);
                }
            }
        }

        // --- 2. Vercel Blob (Fallback) ---
        if (process.env.BLOB_READ_WRITE_TOKEN && url && url.includes("public.blob.vercel-storage.com")) {
            try {
                await del(url);
                return NextResponse.json({ success: true });
            } catch (blobError) {
                console.error("Blob delete error:", blobError);
            }
        }

        // --- 3. Local Storage (Fallback) ---
        try {
            const fileToDelete = filename || path.basename(url);
            const uploadDir = path.resolve(path.join(process.cwd(), UPLOAD_DIR));
            const resolvedPath = path.resolve(uploadDir, fileToDelete);
            const relative = path.relative(uploadDir, resolvedPath);
            if (path.isAbsolute(fileToDelete) || !relative || relative === ".." ||
                relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
                return NextResponse.json({ error: "Geçersiz dosya yolu." }, { status: 400 });
            }
            // A symlinked parent must not turn an in-root path into an outside deletion.
            const actualRoot = await realpath(uploadDir);
            const actualParent = await realpath(path.dirname(resolvedPath));
            const relativeParent = path.relative(actualRoot, actualParent);
            if (relativeParent === ".." || relativeParent.startsWith(".." + path.sep) || path.isAbsolute(relativeParent)) {
                return NextResponse.json({ error: "Geçersiz dosya yolu." }, { status: 400 });
            }
            await unlink(path.join(actualParent, path.basename(resolvedPath)));
            return NextResponse.json({ success: true });
        } catch (fsError) {
            console.error("File delete error:", fsError);
            return NextResponse.json({ error: "Dosya silinemedi." }, { status: 500 });
        }
    } catch (e) {
        console.error("Delete error:", e);
        return NextResponse.json({ error: "Sunucu hatası." }, { status: 500 });
    }
}
