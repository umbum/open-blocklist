import { Hono } from "hono";
import type { Env } from "./domain/types.js";
import { authRoutes } from "./routes/auth.js";
import { contributeRoutes } from "./routes/contribute.js";
import { publicRoutes } from "./routes/public.js";
import { uiRoutes } from "./routes/ui.js";

export const app = new Hono<{ Bindings: Env }>();

app.route("/", uiRoutes);
app.route("/", authRoutes);
app.route("/", publicRoutes);
app.route("/", contributeRoutes);

export default app;
