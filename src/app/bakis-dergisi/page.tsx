import { ArticleImage } from "@/frontend/features/articles/ArticleImage";
import Link from "@/frontend/ui/PublicLink";
import { repository } from "@/backend/modules/data/repository";
import type { Metadata } from "next";

type Props = {
  searchParams: Promise<{ sayfa?: string }>;
};

const YAZILAR_PER_PAGE = 12;

// Sabit kategori slug'ı
const CATEGORY_SLUG = "bakis";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { sayfa } = await searchParams;
  const page = Math.max(1, parseInt(sayfa ?? "1", 10) || 1);
  const pageSuffix = page > 1 ? ` — Sayfa ${page}` : "";
  const canonical = page > 1 ? `/bakis-dergisi?sayfa=${page}` : "/bakis-dergisi";
  const description = "Bakış Dergisi’nde yayımlanan kültür, sanat, edebiyat ve yaşam yazılarını keşfedin.";

  return {
    title: `Bakış Dergisi${pageSuffix}`,
    description,
    alternates: { canonical },
    openGraph: { type: "website", url: canonical, title: `Bakış Dergisi${pageSuffix}`, description },
  };
}

export default async function BakisDergisiPage({ searchParams }: Props) {
  const { sayfa = "1" } = await searchParams;
  const page = Math.max(1, parseInt(sayfa, 10) || 1);
  const skip = (page - 1) * YAZILAR_PER_PAGE;

  // Önce kategori var mı diye kontrol et, yoksa uyar
  const kategori = await repository.kategori.findFirst({
    where: {
      OR: [
        { slug: CATEGORY_SLUG },
        { slug: "bakis-dergisi" },
        { name: "Bakış" },
        { name: "Bakış Dergisi" },
      ],
    },
  });

  if (!kategori) {
    return (
      <div className="container mx-auto px-4 py-12 text-center">
        <h1 className="font-serif text-3xl font-bold text-foreground">Bakış Dergisi</h1>
        <div className="mt-8 rounded-lg border border-red-200 bg-red-50 p-6 text-red-800">
          <p className="font-bold">Kategori Bulunamadı!</p>
          <p className="mt-2 text-sm">
            Bu sayfanın çalışması için Admin panelinden <strong>"Bakış"</strong> veya <strong>"Bakış Dergisi"</strong> adında bir kategori oluşturmalısınız.
          </p>
        </div>
      </div>
    );
  }

  const [yazilar, totalCount] = await Promise.all([
    repository.yazi.findMany({
      where: {
        kategoriler: { some: { id: kategori.id } },
        publishedAt: { lte: new Date() },
        author: { ayrilmis: false },
      } as any,
      orderBy: { publishedAt: "desc" },
      skip,
      take: YAZILAR_PER_PAGE,
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        featuredImage: true,
        pdfUrl: true,
        publishedAt: true,
        author: { select: { name: true, slug: true } },
        kategoriler: { select: { name: true, slug: true } },
      },
    }),
    repository.yazi.count({
      where: {
        kategoriler: { some: { id: kategori.id } },
        publishedAt: { lte: new Date() },
        author: { ayrilmis: false },
      } as any,
    }),
  ]);

  const totalPages = Math.ceil(totalCount / YAZILAR_PER_PAGE);

  return (
    <div className="container mx-auto px-4 py-12">
      <header className="mb-12 border-b border-border pb-8">
        <h1 className="font-serif text-3xl font-bold text-foreground md:text-4xl">
          {kategori.name}
        </h1>
        {kategori.description && (
          <div className="mt-4 max-w-2xl text-muted">
            {kategori.description}
          </div>
        )}
        <p className="mt-4 text-sm text-muted">
          Toplam {totalCount} yazı
        </p>
      </header>

      {yazilar.length === 0 ? (
        <div className="rounded-lg border border-border bg-muted-bg/30 p-12 text-center">
          <p className="text-muted">Bu kategoride henüz yazı bulunmuyor.</p>
        </div>
      ) : (
        <>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {yazilar.map((yazi) => (
              <article
                key={yazi.id}
                className="group flex flex-col overflow-hidden rounded-lg border border-border bg-background transition-shadow hover:shadow-md"
              >
                <Link href={`/yazilar/${yazi.slug}`} className="block">
                  <div className="relative aspect-[16/10] overflow-hidden bg-muted-bg">
                    <ArticleImage
                      src={yazi.featuredImage}
                      alt={yazi.title}
                      className="object-cover transition-transform group-hover:scale-105"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    />
                  </div>
                </Link>
                <div className="flex flex-1 flex-col p-4">
                  <div className="mb-2 flex flex-wrap gap-2">
                    {yazi.kategoriler.slice(0, 2).map((k) => (
                      <Link
                        key={k.slug}
                        href={`/kategoriler/${k.slug}`}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        {k.name}
                      </Link>
                    ))}
                  </div>
                  <Link href={`/yazilar/${yazi.slug}`}>
                    <h3 className="font-serif line-clamp-2 text-lg font-bold text-foreground group-hover:text-primary">
                      {yazi.title}
                    </h3>
                  </Link>
                  {yazi.excerpt && (
                    <div className="mt-2 line-clamp-2 text-sm text-muted">
                      {yazi.excerpt}
                    </div>
                  )}
                  <div className="mt-auto pt-3 text-xs text-muted">
                    <Link
                      href={`/yazarlar/${yazi.author.slug}`}
                      className="hover:text-primary"
                    >
                      {yazi.author.name}
                    </Link>
                    {yazi.publishedAt && (
                      <span className="ml-2">
                        {new Date(yazi.publishedAt).toLocaleDateString("tr-TR")}
                      </span>
                    )}
                  </div>
                  {(yazi as any).pdfUrl && (
                    <a
                      href={(yazi as any).pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-primary px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary hover:text-white"
                    >
                      <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm-1 1.5L18.5 9H13V3.5zM6 20V4h5v7h7v9H6z" />
                      </svg>
                      PDF İndir
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>

          {totalPages > 1 && (
            <nav
              className="mt-12 flex items-center justify-center gap-2"
              aria-label="Sayfa navigasyonu"
            >
              {page > 1 && (
                <Link
                  href={`/bakis-dergisi?sayfa=${page - 1}`}
                  className="rounded-md border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted-bg"
                >
                  ← Önceki
                </Link>
              )}
              <span className="px-4 py-2 text-sm text-muted">
                Sayfa {page} / {totalPages}
              </span>
              {page < totalPages && (
                <Link
                  href={`/bakis-dergisi?sayfa=${page + 1}`}
                  className="rounded-md border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted-bg"
                >
                  Sonraki →
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
