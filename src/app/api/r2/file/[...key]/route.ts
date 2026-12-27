import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2 } from "@/backend/infrastructure/storage/r2";

export const runtime = "nodejs";

const DAY_IN_SECONDS = 24 * 60 * 60;
// The redirect may be cached for a day by the CDN and another day by the
// browser, so the signed URL has to outlive both.
const SIGNED_URL_TTL = 7 * DAY_IN_SECONDS;

/**
 * R2'deki dosyaya imzalı adresle yönlendirir. Dosyanın kendisi (Range istekleri
 * dahil) doğrudan R2'den iner; barındırma hizmetinin trafiğini ve işlemcisini
 * harcamaz.
 */
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ key: string[] }> }
) {
    const key = ((await params).key ?? []).join("/");

    // Güvenlik: path traversal önle
    if (!key.startsWith("uploads/") || key.includes("..")) {
        return NextResponse.json({ error: "Geçersiz dosya yolu" }, { status: 400 });
    }

    try {
        const url = await getSignedUrl(
            r2,
            new GetObjectCommand({
                Bucket: process.env.R2_BUCKET_NAME!,
                Key: key,
                ResponseCacheControl: "public, max-age=31536000, immutable",
            }),
            { expiresIn: SIGNED_URL_TTL }
        );

        return new NextResponse(null, {
            status: 302,
            headers: {
                Location: url,
                "Cache-Control": `public, max-age=${DAY_IN_SECONDS}, s-maxage=${DAY_IN_SECONDS}`,
            },
        });
    } catch (error) {
        console.error("R2 redirect error:", error);
        return NextResponse.json({ error: "Dosya yüklenemedi" }, { status: 500 });
    }
}
