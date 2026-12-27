/**
 * Keeps Ridge private. Ridge is for one person, and the Bureau's terms allow its
 * content for personal use only, so the desk is not left open to the public.
 *
 * Set RIDGE_ACCESS_CODE in the Vercel project (Production). With it set, every
 * page and server call needs a cookie that only the access code can make. Enter
 * the code once per browser at /__access. Changing the code signs every browser
 * out. With it unset (local development) the gate is off.
 *
 * /outlook stays open on purpose: the berowra-weather station page reads it from
 * the browser. It carries only the six-day model median, nothing from the Bureau.
 *
 * Files in public/ (icons, robots.txt) are served by Vercel's CDN and never reach
 * this middleware. Nitro runs server/middleware in file-name order, so the "1."
 * prefix puts this ahead of the PWA head middleware.
 */
import { createHmac, timingSafeEqual } from "node:crypto"

const COOKIE = "ridge_access"
const LOGIN_PATH = "/__access"
const OPEN_PATHS = new Set(["/outlook", "/__grok/manifest.webmanifest", "/__grok/manifest.json"])
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60

interface GateEvent {
  url: URL
  req: Request
}

function accessCode(): string {
  return (process.env.RIDGE_ACCESS_CODE ?? "").trim()
}

function tokenFor(code: string): string {
  return createHmac("sha256", code).update("ridge-access-v1").digest("hex")
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

function cookieValue(header: string | null, name: string): string {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=")
    if (key === name) return rest.join("=")
  }
  return ""
}

/** Only same-site paths, never "//host" or a full URL. */
function safeNext(raw: string | null): string {
  const next = raw ?? "/"
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/"
}

function isHttps(event: GateEvent): boolean {
  return event.req.headers.get("x-forwarded-proto") === "https" || event.url.protocol === "https:"
}

function loginPage(next: string, wrong: boolean): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#10140f">
<title>Ridge</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; background: #10140f; color: #e8e4d8; font: 16px/1.5 system-ui, sans-serif; }
  main { width: min(22rem, calc(100% - 2rem)); }
  p.kicker { font-size: 12px; letter-spacing: .2em; color: #c9a96e; margin: 0; }
  h1 { font: 500 2rem/1.2 Georgia, serif; margin: .5rem 0 1rem; }
  label { display: block; font-size: 14px; color: #a8a596; margin-bottom: .5rem; }
  input { width: 100%; box-sizing: border-box; height: 44px; padding: 0 .75rem; font-size: 16px; color: inherit; background: transparent; border: 1px solid #3a4036; border-radius: 4px; }
  button { margin-top: 1rem; height: 44px; padding: 0 1.25rem; border: 0; border-radius: 999px; background: #c9a96e; color: #10140f; font-size: 15px; }
  .wrong { color: #e3a07a; font-size: 14px; }
</style>
</head>
<body>
<main>
  <p class="kicker">RIDGE</p>
  <h1>Private forecast desk</h1>
  ${wrong ? '<p class="wrong" role="alert">That code did not match.</p>' : ""}
  <form method="post" action="${LOGIN_PATH}?next=${encodeURIComponent(next)}" novalidate>
    <label for="code">Access code</label>
    <input id="code" name="code" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="current-password" required autofocus>
    <button type="submit">Open Ridge</button>
  </form>
</main>
</body>
</html>`
}

function html(body: string, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
      ...extra,
    },
  })
}

function withNoIndex(result: unknown): unknown {
  if (!(result instanceof Response)) return result
  if (result.headers.has("x-robots-tag")) return result
  const headers = new Headers(result.headers)
  headers.set("x-robots-tag", "noindex, nofollow")
  return new Response(result.body, { status: result.status, statusText: result.statusText, headers })
}

export default async function accessGate(
  event: GateEvent,
  next: () => unknown | Promise<unknown>,
): Promise<unknown> {
  const code = accessCode()
  if (!code) return withNoIndex(await next())

  const path = event.url.pathname
  if (OPEN_PATHS.has(path)) return next()

  const method = (event.req.method ?? "GET").toUpperCase()
  const token = tokenFor(code)

  if (path === LOGIN_PATH) {
    const target = safeNext(event.url.searchParams.get("next"))
    if (method === "POST") {
      const form = new URLSearchParams(await event.req.text())
      if (sameText(tokenFor((form.get("code") ?? "").trim()), token)) {
        const secure = isHttps(event) ? "; Secure" : ""
        return new Response(null, {
          status: 303,
          headers: {
            location: target,
            "cache-control": "no-store",
            "set-cookie": `${COOKIE}=${token}; Path=/; Max-Age=${MAX_AGE_SECONDS}; HttpOnly; SameSite=Lax${secure}`,
          },
        })
      }
      // A short pause makes guessing slow without bothering the owner.
      await new Promise((resolve) => setTimeout(resolve, 800))
      return html(loginPage(target, true), 401)
    }
    return html(loginPage(target, false))
  }

  if (sameText(cookieValue(event.req.headers.get("cookie"), COOKIE), token)) {
    return withNoIndex(await next())
  }

  const wantsPage = method === "GET" && (event.req.headers.get("accept") ?? "").includes("text/html")
  if (wantsPage) {
    const back = `${path}${event.url.search}`
    return new Response(null, {
      status: 303,
      headers: {
        location: `${LOGIN_PATH}?next=${encodeURIComponent(back)}`,
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      },
    })
  }
  return new Response("Ridge is private.", {
    status: 401,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  })
}
