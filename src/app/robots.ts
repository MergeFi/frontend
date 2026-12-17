import type { MetadataRoute } from "next";

/**
 * robots.txt — the third surface that has to agree with the indexability
 * policy in src/lib/seo-policy.ts (the other two being the sitemap and the
 * per-page `robots` metadata on /reputation/[handle]).
 *
 * Note what is deliberately NOT here: no `Disallow: /reputation/`. Profiles
 * are public and linkable; the ones that haven't opted into indexing carry
 * `noindex, nofollow` in their own page metadata. Blocking them in robots.txt
 * would prevent crawlers from ever fetching the page, which means they would
 * never see that noindex tag — leaving already-indexed URLs in the index
 * indefinitely. Letting crawlers read the page is what makes de-indexing work.
 *
 * Dashboard/auth routes stay disallowed: they are per-user surfaces with no
 * value in a search index, and /auth/callback carries a short-lived token in
 * its query string.
 *
 * robots.txt is now synchronous and static (issue #715). Previously it
 * awaited sitemapUrls() → getSitemapChunks() → buildSitemapEntries(), which
 * called the backend on a cold module cache and could block for up to 20 s.
 * Crawlers fetch robots.txt first; a timeout or 5xx causes them to back off
 * crawling the entire site. The sitemap index (/sitemap.xml) already performs
 * the dynamic work — pointing to that stable URL here is sufficient.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/dashboard/", "/auth/callback"],
    },
    sitemap: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/sitemap.xml`,
  };
}
