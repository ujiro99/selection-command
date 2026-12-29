/**
 * Gets an OAuth access token for the Chrome Web Store API with a service
 * account JSON key (registered in the developer dashboard).
 */
import { sign } from "crypto"
import { CWS_SCOPE } from "./api"

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"

/** Lifetime of the service account assertion. Google accepts up to 1 hour. */
const JWT_LIFETIME_SEC = 3600

type TokenResponse = {
  access_token?: string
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
    throw new Error("The service account key is not valid JSON.")
  }
  const key = parsed as Partial<ServiceAccountKey>
  if (
    typeof key.client_email !== "string" ||
    typeof key.private_key !== "string" ||
    !key.private_key.trim()
  ) {
    throw new Error(
      "The service account key needs client_email and private_key.",
    )
  }
  return {
    client_email: key.client_email,
    private_key: key.private_key,
  }
}

function base64UrlEncodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url")
}

/**
 * Builds the signed JWT assertion of the OAuth 2.0 service account flow.
 * https://developers.google.com/identity/protocols/oauth2/service-account#authorizingrequests
 */
export function createServiceAccountAssertion(
  key: ServiceAccountKey,
  nowSec: number = Math.floor(Date.now() / 1000),
): string {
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
  const signature = sign(
    "RSA-SHA256",
    Buffer.from(signingInput),
    key.private_key,
  )
  return `${signingInput}.${signature.toString("base64url")}`
}

export async function getAccessTokenByServiceAccount(
  key: ServiceAccountKey,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchFn(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: createServiceAccountAssertion(key),
    }).toString(),
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(
      `Failed to get an access token (HTTP ${res.status}): ${text}`,
    )
  }
  let json: TokenResponse
  try {
    json = JSON.parse(text) as TokenResponse
  } catch {
    throw new Error(`The token response is not JSON: ${text.slice(0, 200)}`)
  }
  if (!json.access_token) {
    throw new Error(`The token response has no access_token: ${text}`)
  }
  return json.access_token
}
