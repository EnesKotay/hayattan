import { cache } from "react";
import { isValidImageSrc, normalizeImageUrl } from "@/shared/media/image";
import { ArticleImage } from "@/frontend/features/articles/ArticleImage";
import Image from "@/frontend/ui/ResponsiveImage";
import Link from "@/frontend/ui/PublicLink";
import { notFound } from "next/navigation";
import { repository } from "@/backend/modules/data/repository";
import { getAdSlots } from "@/backend/modules/advertising/actions";
import { AdSlot } from "@/frontend/features/advertising/AdSlot";
import { AccessibilityControls } from "@/frontend/features/accessibility/AccessibilityControls";
import { SesliOkuButton } from "@/frontend/features/articles/SesliOkuButton";
import { FavoriteButton } from "@/frontend/features/articles/FavoriteButton";
import { ShareButtons } from "@/frontend/features/articles/ShareButtons";
import { ReadingProgressBar } from "@/frontend/features/articles/ReadingProgressBar";
import { SiteBreadcrumb } from "@/frontend/ui/SiteBreadcrumb";
import { ReaderTracker } from "@/frontend/features/articles/ReaderTracker";
import { YaziViewTracker } from "@/frontend/features/articles/YaziViewTracker";
import { NewsletterForm } from "@/frontend/features/newsletter/NewsletterForm";
import { ArticleFeedbackCard } from "@/frontend/features/articles/ArticleFeedbackCard";
import { MostSharedArticles } from "@/frontend/features/articles/MostSharedArticles";
import { AuthorFollowButton } from "@/frontend/features/authors/AuthorFollowButton";
import { addHeadingIds, estimateReadingMinutes, extractHeadings, lazyLoadContentImages } from "@/backend/modules/articles/utils";
import { generateYaziMetadata, generateArticleSchema, generateBreadcrumbSchema, serializeJsonLd } from "@/backend/modules/content/seo";
import { feedbackCountKey, parseCounter } from "@/shared/engagement/counters";

type Props = {
  params: Promise<{ slug: string }>;
};

// Admin edits revalidate articles on demand; this only bounds scheduled changes.
export const revalidate = 3600;

// Build public article pages on first visit and reuse them for the ISR window.
// Editorial previews remain under the authenticated, dynamic admin route.
export async function generateStaticParams() {
  return [];
}

// React.cache deduplicates this read only within one render/request.
const getPublishedArticle = cache((slug: string) =>
  repository.yazi.findFirst({
      where: { slug, publishedAt: { lte: new Date() } },
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        content: true,
        featuredImage: true,
        imageAlt: true,
        publishedAt: true,
        createdAt: true,
        updatedAt: true,
        metaDescription: true,
        metaKeywords: true,
        ogImage: true,
        pdfUrl: true,
        authorId: true,
        author: { select: { name: true, slug: true, photo: true } },
        kategoriler: { select: { id: true, name: true, slug: true } },
        etiketler: { select: { name: true, slug: true } },
      },
    })
);

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const yazi = await getPublishedArticle(slug);

  if (!yazi) return { title: "Yazı Bulunamadı" };

  return generateYaziMetadata(yazi);
}

export default async function YaziDetayPage({ params }: Props) {
  const { slug } = await params;

  const [yaziData, adSlots] = await Promise.all([
    getPublishedArticle(slug),
    getAdSlots(),
  ]);

  if (!yaziData) notFound();

  // Type assertion to ensure TypeScript knows the structure
  const yazi = yaziData as NonNullable<typeof yaziData>;

  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://hayattan.net").replace(/\/$/, "");
  const articleUrl = `${baseUrl}/yazilar/${yazi.slug}`;

  const kategoriIds = yazi.kategoriler
    .filter(category => !["slider", "yazarlar", "genel"].includes(category.slug))
    .map(category => category.id);
  const [ilgiliYaziAdaylari, oncekiYazi, sonrakiYazi, feedbackRows, authorArticles] = await Promise.all([
    repository.yazi.findMany({
      where: {
        id: { not: yazi.id },
        publishedAt: { lte: new Date() },
        author: { ayrilmis: false },
        kategoriler: { some: { id: { in: kategoriIds } } },
      },
      orderBy: [{ publishedAt: "desc" }],
      take: 12,
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        featuredImage: true,
        publishedAt: true,
        viewCount: true,
        authorId: true,
        author: { select: { name: true, slug: true } },
        kategoriler: { select: { id: true } },
      },
    }),
    repository.yazi.findFirst({
      where: {
        id: { not: yazi.id },
        publishedAt: yazi.publishedAt ? { lt: yazi.publishedAt } : { lte: new Date() },
        author: { ayrilmis: false },
      } as any,
      orderBy: { publishedAt: "desc" },
      select: { title: true, slug: true },
    }),
    repository.yazi.findFirst({
      where: {
        id: { not: yazi.id },
        publishedAt: yazi.publishedAt ? { gt: yazi.publishedAt, lte: new Date() } : { lte: new Date() },
        author: { ayrilmis: false },
      } as any,
      orderBy: { publishedAt: "asc" },
      select: { title: true, slug: true },
    }),
    repository.siteSetting.findMany({
      where: {
        key: {
          in: [
            feedbackCountKey(yazi.id, "up"),
            feedbackCountKey(yazi.id, "down"),
          ],
        },
      },
      select: { key: true, value: true },
    }),
    repository.yazi.findMany({
      where: { id: { not: yazi.id }, authorId: yazi.authorId, publishedAt: { lte: new Date() }, author: { ayrilmis: false } },
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      take: 6,
      select: { id: true, title: true, slug: true, excerpt: true, featuredImage: true, publishedAt: true, author: { select: { name: true } } },
    }),
  ]);

  const authorRecommendations = authorArticles.slice(0, 2);
  const ilgiliYazilar = ilgiliYaziAdaylari
    .filter(article => !authorRecommendations.some(other => other.id === article.id))
    .map((aday) => {
      const categoryScore = aday.kategoriler.filter((k) => kategoriIds.includes(k.id)).length * 3;
      const authorScore = aday.authorId === yazi.authorId ? 4 : 0;
      const popularityScore = Math.min(3, Math.floor(aday.viewCount / 100));
      const recencyScore = aday.publishedAt ? Math.max(0, 2 - Math.floor((Date.now() - aday.publishedAt.getTime()) / 86_400_000 / 30)) : 0;
      return { ...aday, score: categoryScore + authorScore + popularityScore + recencyScore };
    })
    .sort((a, b) => b.score - a.score || (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
    .slice(0, 4);


  const upFeedback = parseCounter(
    feedbackRows.find((row) => row.key === feedbackCountKey(yazi.id, "up"))?.value
  );
  const downFeedback = parseCounter(
    feedbackRows.find((row) => row.key === feedbackCountKey(yazi.id, "down"))?.value
  );

  // Generate Schema.org Article structured data
  const articleSchema = generateArticleSchema(yazi);

  const firstKategori = yazi.kategoriler[0];
  const breadcrumbItems = [
    { href: "/", label: "Ana Sayfa" },
    { href: "/yazilar", label: "Yazılar" },
    ...(firstKategori ? [{ href: `/kategoriler/${firstKategori.slug}`, label: firstKategori.name }] : []),
    { href: `/yazilar/${yazi.slug}`, label: yazi.title },
  ];
  const breadcrumbSchema = generateBreadcrumbSchema(
    breadcrumbItems.map((item) => ({ ...item, href: `${baseUrl}${item.href}` }))
  );
  const readingMinutes = estimateReadingMinutes(yazi.content);
  const headings = extractHeadings(yazi.content);
  const contentWithHeadingIds = lazyLoadContentImages(addHeadingIds(yazi.content, headings));

  return (
    <article className="container mx-auto max-w-3xl px-4 py-12">
      <YaziViewTracker slug={yazi.slug} />
      <ReaderTracker key={yazi.id} articleId={yazi.id} readingMinutes={readingMinutes} />
      {/* Schema.org JSON-LD for SEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(articleSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbSchema) }}
      />

      <ReadingProgressBar />

      <SiteBreadcrumb items={breadcrumbItems} />

      <header className="mb-8">
        <div className="mb-4 flex flex-wrap gap-2">
          {yazi.kategoriler.map((k) => (
            <Link
              key={k.slug}
              href={`/kategoriler/${k.slug}`}
              className="text-sm font-medium text-primary hover:underline"
            >
              {k.name}
            </Link>
          ))}
        </div>
        <h1 className="font-serif text-3xl font-bold text-foreground md:text-4xl">
          {yazi.title}
        </h1>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6 text-sm text-muted">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            <Link
              href={`/yazarlar/${yazi.author.slug}`}
              className="flex items-center gap-2 hover:text-primary"
            >
              {yazi.author.photo && isValidImageSrc(yazi.author.photo) ? (
                <Image
                  src={normalizeImageUrl(yazi.author.photo)!}
                  alt={yazi.author.name}
                  width={32}
                  height={32}
                  className="rounded-full object-cover"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-light text-sm font-bold text-primary">
                  {yazi.author.name.charAt(0)}
                </span>
              )}
              {yazi.author.name}
            </Link>
            {yazi.publishedAt && (
              <>
                <span className="text-border">•</span>
                <time dateTime={yazi.publishedAt.toISOString()}>
                  {new Date(yazi.publishedAt).toLocaleDateString("tr-TR", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </time>
              </>
            )}
            <span className="text-border">•</span>
            <span>{readingMinutes} dk okuma</span>

          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:block">
              <AuthorFollowButton authorId={yazi.authorId} authorName={yazi.author.name} className="h-10 px-4 py-0" />
            </div>
            <FavoriteButton id={yazi.id} className="h-10 w-10 flex items-center justify-center rounded-full bg-muted-bg hover:bg-muted-bg/80" />
            <ShareButtons articleId={yazi.id} url={articleUrl} title={yazi.title} className="hidden sm:flex" />
          </div>
        </div>
      </header>

      <div className="sm:hidden mb-6">
        <AuthorFollowButton authorId={yazi.authorId} authorName={yazi.author.name} className="w-full" />
      </div>

      <details className="mb-6 rounded-2xl border border-border p-4">
        <summary className="min-h-11 cursor-pointer py-2 font-semibold text-primary">Okuma ayarları: yazı boyutu ve kontrast</summary>
        <div className="pt-4"><AccessibilityControls variant="inline" /></div>
      </details>

      <SesliOkuButton
        title={yazi.title}
        htmlContent={yazi.content}
        articleId={yazi.id}
        className="mb-6"
        ariaLabel="Görme engelliler için sesli okuma: yazıyı dinle, duraklat veya durdur"
      />

      {yazi.pdfUrl && (
        <div className="mb-6">
          <a
            href={yazi.pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary/5 px-4 py-3 text-sm font-semibold text-primary transition-all duration-200 hover:bg-primary hover:text-white sm:w-auto"
          >
            <svg className="h-4.5 w-4.5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm-1 1.5L18.5 9H13V3.5zM6 20V4h5v7h7v9H6z" />
            </svg>
            PDF Sürümünü İndir / Görüntüle
          </a>
        </div>
      )}

      <div className="relative mb-8 aspect-video overflow-hidden rounded-lg bg-muted-bg">
        <ArticleImage
          src={yazi.featuredImage}
          alt={yazi.imageAlt || yazi.title}
          className="object-cover"
          sizes="(max-width: 768px) 100vw, 672px"
          priority
        />
      </div>

      <div className="sm:hidden mb-6 flex justify-center">
        <ShareButtons articleId={yazi.id} url={articleUrl} title={yazi.title} />
      </div>

      {/* Reklam - Görsel altı, içerik üstü */}
      <div className="mb-8">
        <AdSlot slotId="yazi-top" size="leaderboard" content={adSlots["yazi-top"]} />
      </div>

      {headings.length > 1 && (
        <nav className="mb-8 rounded-2xl border border-border bg-muted-bg/40 p-5" aria-label="Yazı içeriği">
          <h2 className="font-serif text-lg font-bold text-foreground">Bu yazıda</h2>
          <ol className="mt-3 space-y-2 text-sm text-muted">
            {headings.map((heading) => (
              <li key={heading.id} className={heading.level === 3 ? "pl-4" : ""}>
                <a href={`#${heading.id}`} className="hover:text-primary hover:underline">
                  {heading.text}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}

      <div
        id="article-body"
        className="yazi-icerik prose-reading space-y-4 text-foreground scroll-smooth [&_h2]:scroll-mt-28 [&_h2]:font-serif [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:scroll-mt-28 [&_h3]:font-serif [&_h3]:text-xl [&_h3]:font-bold [&_a]:text-primary [&_a]:underline [&_a:hover]:no-underline [&_ul]:list-inside [&_ul]:list-disc [&_ol]:list-inside [&_ol]:list-decimal [&_blockquote]:border-l-4 [&_blockquote]:border-primary [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-muted"
        dangerouslySetInnerHTML={{ __html: contentWithHeadingIds }}
      />

      {/* Etiketler */}
      {(yazi as any).etiketler?.length > 0 && (
        <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-border pt-6">
          <span className="text-sm font-semibold text-muted">Etiketler:</span>
          {(yazi as any).etiketler.map((e: { name: string; slug: string }) => (
            <Link
              key={e.slug}
              href={`/etiketler/${e.slug}`}
              className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary hover:bg-primary hover:text-white transition-colors"
            >
              #{e.name}
            </Link>
          ))}
        </div>
      )}

      {[
        { type: "topic", title: "Bu konuyu okumaya devam et", articles: ilgiliYazilar },
        { type: "author", title: `${yazi.author.name}: diğer yazıları`, articles: authorRecommendations },
      ].filter(group => group.articles.length > 0).map(group => (
        <section key={group.type} className="mt-10 border-t border-border pt-8" aria-label={group.title} data-recommendation-group={group.type}>
          <h2 className="mb-5 font-serif text-2xl font-bold text-foreground">{group.title}</h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {group.articles.map(iy => (
              <li key={iy.id}>
                <Link href={`/yazilar/${iy.slug}`} data-recommendation={group.type}
                  className="group flex h-full gap-4 rounded-xl border border-border bg-background p-4 hover:shadow-md">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-muted-bg">
                    <ArticleImage src={iy.featuredImage} alt="" sizes="80px" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-serif font-bold leading-snug text-foreground group-hover:text-primary">{iy.title}</h3>
                    <p className="mt-2 text-sm text-muted">{iy.author.name}</p>
                    <span className="mt-3 inline-block text-sm font-semibold text-primary">Yazıyı oku <span aria-hidden>→</span></span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <div className="mt-8 flex justify-center">
        <AdSlot slotId="yazi-bottom" size="rectangle" content={adSlots["yazi-bottom"]} />
      </div>

      <div className="mt-12 grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
        <ArticleFeedbackCard
          articleId={yazi.id}
          title={yazi.title}
          initialUpCount={upFeedback}
          initialDownCount={downFeedback}
        />
        <NewsletterForm />
      </div>

      <div className="mt-10">
        <MostSharedArticles excludeId={yazi.id} />
      </div>

      {(oncekiYazi || sonrakiYazi) && (
        <nav className="mt-10 grid gap-4 border-t border-border pt-8 sm:grid-cols-2" aria-label="Önceki ve sonraki yazılar">
          {oncekiYazi ? (
            <Link href={`/yazilar/${oncekiYazi.slug}`} className="rounded-2xl border border-border bg-background p-5 transition-shadow hover:shadow-md">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-muted">Önceki Yazı</span>
              <h2 className="mt-2 font-serif text-lg font-bold text-foreground hover:text-primary">{oncekiYazi.title}</h2>
            </Link>
          ) : <div />}
          {sonrakiYazi && (
            <Link href={`/yazilar/${sonrakiYazi.slug}`} className="rounded-2xl border border-border bg-background p-5 text-right transition-shadow hover:shadow-md">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-muted">Sonraki Yazı</span>
              <h2 className="mt-2 font-serif text-lg font-bold text-foreground hover:text-primary">{sonrakiYazi.title}</h2>
            </Link>
          )}
        </nav>
      )}

      <footer className="mt-12 border-t border-border pt-8">
        <Link
          href={`/yazarlar/${yazi.author.slug}`}
          className="inline-flex items-center gap-2 text-primary hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          ← {yazi.author.name} tüm yazıları
        </Link>
      </footer>
    </article>
  );
}
