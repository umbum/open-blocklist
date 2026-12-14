import { Hono } from "hono";
import { getPlatformDist } from "../db/repository.js";
import type { Env } from "../domain/types.js";
import { AGENT_GUIDES, LLMS_TXT, REGISTRY } from "../platform-assets.js";

export const publicRoutes = new Hono<{ Bindings: Env }>();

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
