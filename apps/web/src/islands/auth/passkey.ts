/**
 * Passkey ceremonies for the sign-in and account pages. @simplewebauthn/browser is imported lazily, so
 * it is only downloaded when a passkey action actually starts (never on other pages).
 */
import { postJson } from "../../lib/account";

export type PasskeyOutcome = { ok: true } | { ok: false; code: string };

const lib = () => import("@simplewebauthn/browser");

/** True when this browser can do WebAuthn at all. */
export async function passkeysSupported(): Promise<boolean> {
  try {
    return (await lib()).browserSupportsWebAuthn();
  } catch {
    return false;
  }
}

/** Map browser errors: user cancel/timeout → passkey_cancelled; aborted (superseded) → aborted. */
function browserError(e: unknown): PasskeyOutcome {
  const name = (e as { name?: string; cause?: { name?: string } })?.name;
  const cause = (e as { cause?: { name?: string } })?.cause?.name;
  if (name === "AbortError" || cause === "AbortError") return { ok: false, code: "aborted" };
  if (name === "InvalidStateError" || (e as { code?: string })?.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") {
    return { ok: false, code: "passkey_exists" };
  }
  return { ok: false, code: "passkey_cancelled" };
}

/** Create a passkey: signs up a new account when signed out, adds a passkey when signed in. */
export async function registerPasskey(name?: string): Promise<PasskeyOutcome> {
  const { startRegistration } = await lib();
  const opts = await postJson<Parameters<typeof startRegistration>[0]["optionsJSON"]>(
    "/api/auth/passkey/register/options",
    name ? { name } : {},
  );
  if (!opts.ok) return { ok: false, code: opts.code };
  let response;
  try {
    response = await startRegistration({ optionsJSON: opts.data });
  } catch (e) {
    return browserError(e);
  }
  const v = await postJson("/api/auth/passkey/register/verify", response);
  return v.ok ? { ok: true } : { ok: false, code: v.code };
}

/**
 * Sign in with a passkey. `autofill` = conditional UI: the browser offers passkeys in the email field's
 * autofill list (needs an input with autocomplete="username webauthn") and the promise waits until picked.
 */
export async function loginPasskey(autofill = false): Promise<PasskeyOutcome> {
  const { startAuthentication, browserSupportsWebAuthnAutofill } = await lib();
  if (autofill && !(await browserSupportsWebAuthnAutofill())) return { ok: false, code: "aborted" };
  const opts = await postJson<Parameters<typeof startAuthentication>[0]["optionsJSON"]>("/api/auth/passkey/login/options");
  if (!opts.ok) return { ok: false, code: opts.code };
  let response;
  try {
    response = await startAuthentication({ optionsJSON: opts.data, useBrowserAutofill: autofill });
  } catch (e) {
    return browserError(e);
  }
  const v = await postJson("/api/auth/passkey/login/verify", response);
  return v.ok ? { ok: true } : { ok: false, code: v.code };
}
