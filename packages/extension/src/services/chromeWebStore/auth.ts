/**
 * Gets an OAuth access token for the Chrome Web Store API.
 *
 * Supported credentials:
 *   - OAuth client + refresh token (the owner's Google account)
 *   - Service account JSON key (registered in the developer dashboard)
 *
 * Uses only fetch and WebCrypto, both available on Node.js 20+.
 */
import { CWS_SCOPE } from "./api"

export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"

/** Lifetime of the service account assertion. Google accepts up to 1 hour. */
const JWT_LIFETIME_SEC = 3600

export class CwsAuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CwsAuthError"
  }
}

type TokenResponse = {
  access_token?: string
}

async function requestToken(
  params: Record<string, string>,
  fetchFn: typeof fetch,
): Promise<string> {
  const res = await fetchFn(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  })
  const text = await res.text()
  if (!res.ok) {
    throw new CwsAuthError(
      `Failed to get an access token (HTTP ${res.status}): ${text}`,
    )
  }
  let json: TokenResponse
  try {
    json = JSON.parse(text) as TokenResponse
  } catch {
    throw new CwsAuthError(
      `The token response is not JSON: ${text.slice(0, 200)}`,
    )
  }
  if (!json.access_token) {
    throw new CwsAuthError(`The token response has no access_token: ${text}`)
  }
  return json.access_token
}

export type RefreshTokenCredentials = {
  clientId: string
  clientSecret: string
  refreshToken: string
}

export function getAccessTokenByRefreshToken(
  { clientId, clientSecret, refreshToken }: RefreshTokenCredentials,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  return requestToken(
    {
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    },
    fetchFn,
  )
}

/** The fields used from a service account JSON key file. */
export type ServiceAccountKey = {
  client_email: string
  private_key: string
}

export function parseServiceAccountKey(json: string): ServiceAccountKey {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new CwsAuthError("The service account key is not valid JSON.")
  }
  const key = parsed as Partial<ServiceAccountKey>
  if (
    typeof key.client_email !== "string" ||
    typeof key.private_key !== "string"
  ) {
    throw new CwsAuthError(
      "The service account key needs client_email and private_key.",
    )
  }
  return {
    client_email: key.client_email,
    private_key: key.private_key,
  }
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) {
    binary += String.fromCharCode(b)
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function base64UrlEncodeJson(value: unknown): string {
  return base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)))
}

/** Converts a PKCS#8 PEM ("BEGIN PRIVATE KEY") to DER bytes. */
function pemToDer(pem: string): Uint8Array {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s+/g, "")
  if (!body) {
    throw new CwsAuthError("The service account private_key is empty.")
  }
  const binary = atob(body)
  const der = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    der[i] = binary.charCodeAt(i)
  }
  return der
}

/**
 * Builds the signed JWT assertion of the OAuth 2.0 service account flow.
 * https://developers.google.com/identity/protocols/oauth2/service-account#authorizingrequests
 */
export async function createServiceAccountAssertion(
  key: ServiceAccountKey,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const header = { alg: "RS256", typ: "JWT" }
  const claims = {
    iss: key.client_email,
    scope: CWS_SCOPE,
    // Always Google's token endpoint, never the key file's token_uri, so the
    // signed assertion cannot be sent anywhere else.
    aud: GOOGLE_TOKEN_URL,
    iat: nowSec,
    exp: nowSec + JWT_LIFETIME_SEC,
  }
  const signingInput = `${base64UrlEncodeJson(header)}.${base64UrlEncodeJson(claims)}`

  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(key.private_key) as BufferSource,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(signingInput),
  )
  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`
}

export async function getAccessTokenByServiceAccount(
  key: ServiceAccountKey,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const assertion = await createServiceAccountAssertion(key)
  return requestToken(
    {
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    },
    fetchFn,
  )
}
