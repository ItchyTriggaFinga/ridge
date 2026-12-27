import assert from "node:assert/strict"
import { test } from "node:test"
import accessGate from "../server/middleware/1.access-gate.ts"

const PAGE = new Response("<html>desk</html>", { headers: { "content-type": "text/html" } })

function event(path: string, init: RequestInit & { cookie?: string; accept?: string } = {}) {
  const url = new URL(`https://ridge.example${path}`)
  const headers = new Headers({ accept: init.accept ?? "text/html", "x-forwarded-proto": "https" })
  if (init.cookie) headers.set("cookie", init.cookie)
  return { url, req: new Request(url, { method: init.method ?? "GET", headers, body: init.body }) }
}

const next = () => PAGE.clone()

function withCode<T>(code: string | undefined, fn: () => Promise<T>): Promise<T> {
  const previous = process.env.RIDGE_ACCESS_CODE
  if (code === undefined) delete process.env.RIDGE_ACCESS_CODE
  else process.env.RIDGE_ACCESS_CODE = code
  return fn().finally(() => {
    if (previous === undefined) delete process.env.RIDGE_ACCESS_CODE
    else process.env.RIDGE_ACCESS_CODE = previous
  })
}

test("with no access code the desk is open, but not indexed", () =>
  withCode(undefined, async () => {
    const res = (await accessGate(event("/"), next)) as Response
    assert.equal(res.status, 200)
    assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow")
  }))

test("the code field asks for the digits pad but still accepts a phrase", () =>
  withCode("correct horse", async () => {
    const page = (await accessGate(event("/__access"), next)) as Response
    const html = await page.text()
    assert.match(html, /inputmode="numeric"/)
    assert.match(html, /pattern="\[0-9\]\*"/)
    assert.match(html, /novalidate/)

    const phrase = (await accessGate(
      event("/__access", { method: "POST", body: "code=correct+horse" }),
      next,
    )) as Response
    assert.equal(phrase.status, 303)
  }))

test("a page without the cookie goes to the code page and comes back", () =>
  withCode("correct horse", async () => {
    const res = (await accessGate(event("/?place=x"), next)) as Response
    assert.equal(res.status, 303)
    assert.equal(res.headers.get("location"), "/__access?next=%2F%3Fplace%3Dx")
  }))

test("a server call without the cookie is refused, not redirected", () =>
  withCode("correct horse", async () => {
    const res = (await accessGate(event("/_serverFn/abc", { accept: "application/json" }), next)) as Response
    assert.equal(res.status, 401)
  }))

test("/outlook stays open for the station page", () =>
  withCode("correct horse", async () => {
    const res = (await accessGate(event("/outlook", { accept: "application/json" }), next)) as Response
    assert.equal(res.status, 200)
  }))

test("the right code sets a cookie that opens the desk; a wrong one does not", () =>
  withCode("correct horse", async () => {
    const wrong = (await accessGate(
      event("/__access?next=/", { method: "POST", body: "code=nope" }),
      next,
    )) as Response
    assert.equal(wrong.status, 401)
    assert.equal(wrong.headers.get("set-cookie"), null)

    const right = (await accessGate(
      event("/__access?next=%2F%3Fplace%3Dx", { method: "POST", body: "code=correct+horse" }),
      next,
    )) as Response
    assert.equal(right.status, 303)
    assert.equal(right.headers.get("location"), "/?place=x")
    const cookie = right.headers.get("set-cookie") ?? ""
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /Secure/)
    const pair = cookie.split(";")[0]

    const page = (await accessGate(event("/", { cookie: pair }), next)) as Response
    assert.equal(page.status, 200)
    assert.equal(await page.text(), "<html>desk</html>")
  }))

test("changing the code signs old cookies out", async () => {
  const cookie = await withCode("first", async () => {
    const res = (await accessGate(event("/__access", { method: "POST", body: "code=first" }), next)) as Response
    return (res.headers.get("set-cookie") ?? "").split(";")[0]
  })
  await withCode("second", async () => {
    const res = (await accessGate(event("/", { cookie }), next)) as Response
    assert.equal(res.status, 303)
  })
})

test("the return path cannot point at another site", () =>
  withCode("correct horse", async () => {
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example"]) {
      const res = (await accessGate(
        event(`/__access?next=${encodeURIComponent(bad)}`, { method: "POST", body: "code=correct+horse" }),
        next,
      )) as Response
      assert.equal(res.headers.get("location"), "/")
    }
  }))
