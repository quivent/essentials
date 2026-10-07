import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { BadRequest, Conflict, NotFound } from "./errors.ts";
import { createShortener, type Shortener } from "./shortener.ts";

const CreateLinkBody = z.object({
  url: z.string(),
  ttl_seconds: z.number().int().gt(0).optional(),
});

/** The one place errors become HTTP statuses. */
function statusFor(err: Error): 400 | 404 | 503 | 500 {
  if (err instanceof BadRequest) return 400;
  if (err instanceof NotFound) return 404;
  if (err instanceof Conflict) return 503;
  return 500;
}

export function createApp(shortener: Shortener = createShortener()): Hono {
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse();
    const status = statusFor(err);
    return c.json({ error: status === 500 ? "internal error" : err.message }, status);
  });

  app.post("/links", async (c) => {
    const parsed = CreateLinkBody.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) throw new BadRequest("invalid body");
    const { url, ttl_seconds } = parsed.data;
    const link = shortener.shorten(url, ttl_seconds === undefined ? undefined : ttl_seconds * 1000);
    const origin = new URL(c.req.url).origin;
    return c.json({ code: link.code, short: `${origin}/${link.code}` }, 201);
  });

  app.get("/links/:code/stats", (c) => {
    const { url, hits, created, expires } = shortener.stats(c.req.param("code"));
    return c.json({ url, hits, created: created.toISOString(), expires: expires?.toISOString() ?? null });
  });

  app.get("/:code", (c) => c.redirect(shortener.resolve(c.req.param("code")), 302));

  return app;
}
