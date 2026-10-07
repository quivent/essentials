import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.ts";
import { BadRequest, Conflict, NotFound } from "../src/errors.ts";
import { createShortener, isCode, newCode } from "../src/shortener.ts";

function fakeClock(start = new Date("2026-01-01T00:00:00Z")) {
  let t = start.getTime();
  return { now: () => new Date(t), advance: (ms: number) => { t += ms; } };
}

function post(app: ReturnType<typeof createApp>, body: unknown) {
  return app.request("http://short.test/links", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// --- term code -------------------------------------------------------------

test("code is 7 characters from [A-Za-z0-9]", () => {
  for (let i = 0; i < 1000; i++) assert.match(newCode(), /^[A-Za-z0-9]{7}$/);
});

test("codes are random (no repeats in 10k draws)", () => {
  const seen = new Set(Array.from({ length: 10_000 }, newCode));
  assert.equal(seen.size, 10_000);
});

// --- shape Link ------------------------------------------------------------

test("Link defaults: created = now, hits = 0, no expires without ttl", () => {
  const clock = fakeClock();
  const link = createShortener(clock.now).shorten("https://example.com");
  assert.ok(isCode(link.code));
  assert.equal(link.url, "https://example.com");
  assert.deepEqual(link.created, clock.now());
  assert.equal(link.hits, 0);
  assert.equal(link.expires, undefined);
});

test("Link code is unique: a colliding code is retried", () => {
  const codes = ["AAAAAAA", "AAAAAAA", "BBBBBBB"];
  const s = createShortener(undefined, () => codes.shift()!);
  assert.equal(s.shorten("https://a.example").code, "AAAAAAA");
  assert.equal(s.shorten("https://b.example").code, "BBBBBBB");
});

// --- fn shorten ------------------------------------------------------------

test("shorten fails BadRequest for non-http(s) or malformed urls", () => {
  const s = createShortener();
  for (const bad of ["not a url", "ftp://example.com", "javascript:alert(1)", ""]) {
    assert.throws(() => s.shorten(bad), BadRequest);
  }
  assert.doesNotThrow(() => s.shorten("http://example.com"));
  assert.doesNotThrow(() => s.shorten("https://example.com/x?y=1"));
});

test("shorten with ttl sets expires = now + ttl", () => {
  const clock = fakeClock();
  const link = createShortener(clock.now).shorten("https://example.com", 60_000);
  assert.equal(link.expires!.getTime(), clock.now().getTime() + 60_000);
});

test("shorten fails Conflict after 5 colliding attempts", () => {
  let calls = 0;
  const s = createShortener(undefined, () => { calls++; return "AAAAAAA"; });
  s.shorten("https://example.com");
  calls = 0;
  assert.throws(() => s.shorten("https://example.com"), Conflict);
  assert.equal(calls, 5);
});

// --- fn resolve ------------------------------------------------------------

test("resolve gives the url and counts a hit", () => {
  const s = createShortener();
  const { code } = s.shorten("https://example.com");
  assert.equal(s.resolve(code), "https://example.com");
  assert.equal(s.stats(code).hits, 1);
});

test("resolve fails NotFound for a missing code", () => {
  assert.throws(() => createShortener().resolve("zzzzzzz"), NotFound);
});

test("resolve fails NotFound once expired (expires before now), not at expires exactly", () => {
  const clock = fakeClock();
  const s = createShortener(clock.now);
  const { code } = s.shorten("https://example.com", 1000);
  clock.advance(1000);
  assert.equal(s.resolve(code), "https://example.com");
  clock.advance(1);
  assert.throws(() => s.resolve(code), NotFound);
});

test("! increment hits atomically: concurrent hits all count", async () => {
  const app = createApp();
  const { code } = await (await post(app, { url: "https://example.com" })).json();
  const res = await Promise.all(Array.from({ length: 50 }, () => app.request(`http://short.test/${code}`)));
  assert.ok(res.every((r) => r.status === 302));
  const stats = await (await app.request(`http://short.test/links/${code}/stats`)).json();
  assert.equal(stats.hits, 50);
});

// --- on http POST /links ---------------------------------------------------

test("POST /links gives 201 with { code, short: '{origin}/{code}' }", async () => {
  const res = await post(createApp(), { url: "https://example.com" });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.ok(isCode(body.code));
  assert.equal(body.short, `http://short.test/${body.code}`);
});

test("POST /links: ttl_seconds must be an int > 0", async () => {
  const app = createApp();
  for (const ttl_seconds of [0, -1, 1.5, "10"]) {
    assert.equal((await post(app, { url: "https://example.com", ttl_seconds })).status, 400, `ttl_seconds=${ttl_seconds}`);
  }
  assert.equal((await post(app, { url: "https://example.com", ttl_seconds: 1 })).status, 201);
});

test("POST /links: missing/invalid url or body gives 400", async () => {
  const app = createApp();
  assert.equal((await post(app, {})).status, 400);
  assert.equal((await post(app, { url: "ftp://example.com" })).status, 400);
  const raw = await app.request("http://short.test/links", { method: "POST", body: "not json" });
  assert.equal(raw.status, 400);
});

test("POST /links: code exhaustion maps to 503", async () => {
  const app = createApp(createShortener(undefined, () => "AAAAAAA"));
  assert.equal((await post(app, { url: "https://example.com" })).status, 201);
  assert.equal((await post(app, { url: "https://example.com" })).status, 503);
});

// --- on http GET /{code} ---------------------------------------------------

test("GET /{code} gives 302 redirect to the url", async () => {
  const app = createApp();
  const { code } = await (await post(app, { url: "https://example.com/target" })).json();
  const res = await app.request(`http://short.test/${code}`);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "https://example.com/target");
});

test("GET /{code} for an unknown code gives 404", async () => {
  assert.equal((await createApp().request("http://short.test/zzzzzzz")).status, 404);
});

// --- on http GET /links/{code}/stats ---------------------------------------

test("GET /links/{code}/stats gives { url, hits, created, expires }", async () => {
  const clock = fakeClock();
  const app = createApp(createShortener(clock.now));
  const { code } = await (await post(app, { url: "https://example.com", ttl_seconds: 60 })).json();
  const res = await app.request(`http://short.test/links/${code}/stats`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    url: "https://example.com",
    hits: 0,
    created: "2026-01-01T00:00:00.000Z",
    expires: "2026-01-01T00:01:00.000Z",
  });
});

test("! stats never resolves, so hits do not change", async () => {
  const app = createApp();
  const { code } = await (await post(app, { url: "https://example.com" })).json();
  for (let i = 0; i < 3; i++) await app.request(`http://short.test/links/${code}/stats`);
  const stats = await (await app.request(`http://short.test/links/${code}/stats`)).json();
  assert.equal(stats.hits, 0);
});

test("GET /links/{code}/stats for an unknown code gives 404", async () => {
  assert.equal((await createApp().request("http://short.test/links/zzzzzzz/stats")).status, 404);
});

// --- test blocks -----------------------------------------------------------

test("expired links are gone", async () => {
  const clock = fakeClock();
  const app = createApp(createShortener(clock.now));
  const { code } = await (await post(app, { url: "https://example.com", ttl_seconds: 1 })).json();
  clock.advance(1001); // advance the clock past 1s (injected clock, no sleeping)
  assert.equal((await app.request(`http://short.test/${code}`)).status, 404);
});

test("hits are counted", async () => {
  const app = createApp();
  const { code } = await (await post(app, { url: "https://example.com" })).json();
  for (let i = 0; i < 3; i++) await app.request(`http://short.test/${code}`);
  const stats = await (await app.request(`http://short.test/links/${code}/stats`)).json();
  assert.equal(stats.hits, 3);
});
