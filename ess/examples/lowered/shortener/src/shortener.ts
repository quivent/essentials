import { randomInt } from "node:crypto";
import { BadRequest, Conflict, NotFound } from "./errors.ts";

const CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const CODE_LENGTH = 7;
const MAX_ATTEMPTS = 5;

/** 7 characters from [A-Za-z0-9]; unguessable, so drawn from a CSPRNG. */
export type Code = string;

export interface Link {
  code: Code;
  url: string;
  created: Date;
  expires?: Date;
  hits: number;
}

export type Clock = () => Date;

export function newCode(): Code {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

export function isCode(s: string): s is Code {
  return /^[A-Za-z0-9]{7}$/.test(s);
}

export function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** expired = expires is set and is before now */
export function isExpired(link: Link, now: Date): boolean {
  return link.expires !== undefined && link.expires.getTime() < now.getTime();
}

export interface Shortener {
  shorten(url: string, ttlMs?: number): Link;
  resolve(code: Code): string;
  stats(code: Code): Link;
}

export function createShortener(clock: Clock = () => new Date(), makeCode: () => Code = newCode): Shortener {
  // In-memory store. Node runs this synchronously on one thread, so each
  // read-modify-write below is atomic with respect to other requests.
  const links = new Map<Code, Link>();

  function findLive(code: Code): Link {
    const link = links.get(code);
    if (!link || isExpired(link, clock())) throw new NotFound("not found");
    return link;
  }

  return {
    shorten(url, ttlMs) {
      if (!isHttpUrl(url)) throw new BadRequest("invalid url");
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const code = makeCode();
        if (links.has(code)) continue; // code !unique
        const created = clock();
        const link: Link = { code, url, created, hits: 0 };
        if (ttlMs !== undefined) link.expires = new Date(created.getTime() + ttlMs);
        links.set(code, link);
        return link;
      }
      throw new Conflict("could not allocate a unique code");
    },

    resolve(code) {
      const link = findLive(code);
      link.hits += 1; // atomic: no await between read and write
      return link.url;
    },

    stats(code) {
      return findLive(code);
    },
  };
}
