import { Hono } from "hono";
import { getPlatformDist } from "../db/repository.js";
import type { Env } from "../domain/types.js";
import { AGENT_GUIDES, LLMS_TXT, REGISTRY } from "../platform-assets.js";

export const publicRoutes = new Hono<{ Bindings: Env }>();

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

publicRoutes.get("/robots.txt", (c) => {
  const origin = new URL(c.req.url).origin;
  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /auth/",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
  c.header("Cache-Control", "public, max-age=3600");
  return c.text(body, 200, { "Content-Type": "text/plain; charset=utf-8" });
});

publicRoutes.get("/sitemap.xml", (c) => {
  const origin = new URL(c.req.url).origin;
  const urls = [
    { loc: `${origin}/`, changefreq: "weekly", priority: "1.0" },
    { loc: `${origin}/contribute`, changefreq: "weekly", priority: "0.8" },
    { loc: `${origin}/llms.txt`, changefreq: "daily", priority: "0.7" },
  ];
  const entries = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
    )
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
  c.header("Cache-Control", "public, max-age=3600");
  return c.body(xml, 200, { "Content-Type": "application/xml; charset=utf-8" });
});

publicRoutes.get("/naver0c6fe6bc6fb31f089174da9033599632.html", (c) => {
  return c.text(
    "naver-site-verification: naver0c6fe6bc6fb31f089174da9033599632.html",
    200,
    { "Content-Type": "text/html; charset=utf-8" },
  );
});

publicRoutes.get("/googleda7c4e6e1e3a26d0.html", (c) => {
  return c.text(
    "google-site-verification: googleda7c4e6e1e3a26d0.html",
    200,
    { "Content-Type": "text/html; charset=utf-8" },
  );
});

publicRoutes.get("/llms.txt", (c) => {
  c.header("Cache-Control", "public, max-age=300");
  return c.text(LLMS_TXT, 200, { "Content-Type": "text/plain; charset=utf-8" });
});

publicRoutes.get("/platforms/registry.json", (c) => {
  c.header("Cache-Control", "public, max-age=300");
  return c.json(REGISTRY);
});

publicRoutes.get("/platforms/:platform/AGENT.md", (c) => {
  const platformId = c.req.param("platform");
  const guide = AGENT_GUIDES[platformId];
  if (!guide) return c.text("Platform guide not found", 404);
  c.header("Cache-Control", "public, max-age=300");
  return c.text(guide, 200, { "Content-Type": "text/markdown; charset=utf-8" });
});

publicRoutes.get("/platforms/:platform/dist/:file", async (c) => {
  const platformId = c.req.param("platform");
  const file = c.req.param("file");
  const cfg = REGISTRY.platforms[platformId];
  if (!cfg) return c.json({ error: "Unknown platform" }, 404);

  if (file !== "summary.json" && file !== "top-50.json" && file !== "full.json") {
    return c.json({ error: "Unknown dist file" }, 404);
  }

  const dist = await getPlatformDist(c.env.DB, platformId, cfg);
  c.header("Cache-Control", "public, max-age=60");

  if (file === "summary.json") return c.json(dist.summary);
  if (file === "top-50.json") return c.json(dist.top50);
  return c.json(dist.full);
});
