/**
 * "cancelled": the person closed the question, or let it wait too long. Say nothing, or offer another way.
 * "exists": this device has a passkey for the account already.
 * "unsupported": this browser or this address cannot do it. "refused": the server did not accept it. "network": no answer.
 */
export type PasskeyErrorKind = "cancelled" | "exists" | "unsupported" | "refused" | "network";
export class PasskeyError extends Error {
  constructor(readonly kind: PasskeyErrorKind, options?: ErrorOptions) { super(`Passkey: ${kind}`, options); }
}
export interface SignInOptions {
  /**
   * Waits until the person chooses a passkey from the suggestions of a field with `autocomplete="username webauthn"`, instead of asking at
   * once. Pass a `signal` that ends it when the page goes away.
   */
  fromSuggestions?: boolean;
  signal?: AbortSignal;
}

const toText = (buffer: ArrayBuffer | null): string | undefined =>
  (buffer ? btoa(Array.from(new Uint8Array(buffer), (byte) => String.fromCharCode(byte)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "") : undefined);
const toBytes = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));

const ask = async (address: string, body: object, signal?: AbortSignal): Promise<any> => {
  let response: Response;
  try {
    response = await fetch(address, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" }, signal });
  } catch (cause) {
    throw new PasskeyError(signal?.aborted ? "cancelled" : "network", { cause });
  }
  if (!response.ok) throw new PasskeyError("refused");
  return response.json();
};
const errorOf = (cause: unknown): PasskeyError => {
  const name = (cause as Error | null)?.name;
  if (name === "InvalidStateError") return new PasskeyError("exists", { cause });
  return new PasskeyError(name === "NotAllowedError" || name === "AbortError" ? "cancelled" : "unsupported", { cause });
};

/** Whether this device can hold a passkey, for showing the button. false on a server and on pages without https. */
export const canUsePasskeys = async (): Promise<boolean> => {
  try {
    return typeof PublicKeyCredential !== "undefined" && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
};

/** Makes a passkey for whoever is signed in. Call it from a press of a button. Throws a PasskeyError. */
export const addPasskey = async (address: string): Promise<{ id: string }> => {
  if (typeof PublicKeyCredential === "undefined") throw new PasskeyError("unsupported");
  const options = await ask(address, { step: "add-options" });
  let made: PublicKeyCredential;
  try {
    made = (await navigator.credentials.create({
      publicKey: {
        ...options, challenge: toBytes(options.challenge), user: { ...options.user, id: toBytes(options.user.id) },
        excludeCredentials: options.excludeCredentials.map((known: { id: string }) => ({ ...known, id: toBytes(known.id) })),
      },
    })) as PublicKeyCredential;
  } catch (error) {
    throw errorOf(error);
  }
  const response = made.response as AuthenticatorAttestationResponse;
  const publicKey = response.getPublicKey?.();
  if (!publicKey) throw new PasskeyError("unsupported");
  return ask(address, {
    step: "add", id: toText(made.rawId), clientDataJSON: toText(response.clientDataJSON), authenticatorData: toText(response.getAuthenticatorData()),
    publicKey: toText(publicKey), algorithm: response.getPublicKeyAlgorithm(),
  });
};

/** Asks for a passkey, without a name or an email address. Afterwards the server knows who it is, so go to another page. Throws a PasskeyError. */
export const signInWithPasskey = async (address: string, { fromSuggestions = false, signal }: SignInOptions = {}): Promise<void> => {
  if (typeof PublicKeyCredential === "undefined") throw new PasskeyError("unsupported");
  if (fromSuggestions && !(await PublicKeyCredential.isConditionalMediationAvailable?.())) throw new PasskeyError("unsupported");
  const options = await ask(address, { step: "sign-in-options" }, signal);
  let used: PublicKeyCredential;
  try {
    used = (await navigator.credentials.get({ publicKey: { ...options, challenge: toBytes(options.challenge) }, signal, ...(fromSuggestions && { mediation: "conditional" as const }) })) as PublicKeyCredential;
  } catch (error) {
    throw errorOf(error);
  }
  const response = used.response as AuthenticatorAssertionResponse;
  await ask(address, {
    step: "sign-in", id: toText(used.rawId), clientDataJSON: toText(response.clientDataJSON), authenticatorData: toText(response.authenticatorData),
    signature: toText(response.signature), userHandle: toText(response.userHandle),
  });
};
