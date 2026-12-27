// @vitest-environment node
import { describe, it, expect, vi, beforeAll } from "vitest"
import {
  createServiceAccountAssertion,
  getAccessTokenByRefreshToken,
  getAccessTokenByServiceAccount,
  parseServiceAccountKey,
  type ServiceAccountKey,
} from "../auth"

const tokenResponse = () =>
  new Response(JSON.stringify({ access_token: "access", expires_in: 3599 }))

const decodeBase64Url = (s: string) =>
  JSON.parse(atob(s.replace(/-/g, "+").replace(/_/g, "/")))

let key: ServiceAccountKey
let publicKey: CryptoKey

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )
  const der = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", pair.privateKey),
  )
  const b64 = btoa(String.fromCharCode(...der))
  const pem = `-----BEGIN PRIVATE KEY-----\n${b64.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----\n`
  key = { client_email: "sa@example.iam.gserviceaccount.com", private_key: pem }
  publicKey = pair.publicKey
})

describe("getAccessTokenByRefreshToken", () => {
  it("exchanges the refresh token", async () => {
    const fetchFn = vi.fn(async () => tokenResponse())

    const token = await getAccessTokenByRefreshToken(
      { clientId: "id", clientSecret: "secret", refreshToken: "refresh" },
      fetchFn as unknown as typeof fetch,
    )

    expect(token).toBe("access")
    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ]
    expect(url).toBe("https://oauth2.googleapis.com/token")
    const params = new URLSearchParams(init.body as string)
    expect(Object.fromEntries(params)).toEqual({
      client_id: "id",
      client_secret: "secret",
      refresh_token: "refresh",
      grant_type: "refresh_token",
    })
  })

  it("throws on an error response", async () => {
    const fetchFn = vi.fn(
      async () => new Response('{"error":"invalid_grant"}', { status: 400 }),
    )

    await expect(
      getAccessTokenByRefreshToken(
        { clientId: "id", clientSecret: "secret", refreshToken: "bad" },
        fetchFn as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/HTTP 400.*invalid_grant/)
  })
})

describe("createServiceAccountAssertion", () => {
  it("signs a JWT for the Chrome Web Store scope", async () => {
    const jwt = await createServiceAccountAssertion(key, 1_000)
    const [header, claims, signature] = jwt.split(".")

    expect(decodeBase64Url(header)).toEqual({ alg: "RS256", typ: "JWT" })
    expect(decodeBase64Url(claims)).toEqual({
      iss: "sa@example.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/chromewebstore",
      aud: "https://oauth2.googleapis.com/token",
      iat: 1_000,
      exp: 4_600,
    })
    const sig = Uint8Array.from(
      atob(signature.replace(/-/g, "+").replace(/_/g, "/")),
      (c) => c.charCodeAt(0),
    )
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      sig,
      new TextEncoder().encode(`${header}.${claims}`),
    )
    expect(valid).toBe(true)
  })
})

describe("getAccessTokenByServiceAccount", () => {
  it("exchanges the signed assertion", async () => {
    const fetchFn = vi.fn(async () => tokenResponse())

    const token = await getAccessTokenByServiceAccount(
      key,
      fetchFn as unknown as typeof fetch,
    )

    expect(token).toBe("access")
    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ]
    expect(url).toBe("https://oauth2.googleapis.com/token")
    const params = new URLSearchParams(init.body as string)
    expect(params.get("grant_type")).toBe(
      "urn:ietf:params:oauth:grant-type:jwt-bearer",
    )
    expect(params.get("assertion")?.split(".")).toHaveLength(3)
  })
})

describe("parseServiceAccountKey", () => {
  it("reads client_email and private_key", () => {
    expect(
      parseServiceAccountKey(
        JSON.stringify({
          type: "service_account",
          client_email: "a@b",
          private_key: "pem",
          token_uri: "https://example.com/token",
        }),
      ),
    ).toEqual({ client_email: "a@b", private_key: "pem" })
  })

  it.each(["not json", "{}"])("rejects %s", (json) => {
    expect(() => parseServiceAccountKey(json)).toThrow()
  })
})
