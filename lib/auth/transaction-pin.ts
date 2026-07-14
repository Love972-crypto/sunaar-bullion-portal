import { getPortalPinPepper } from "../supabase/env";

const PIN_PATTERN = /^\d{6,12}$/;
const ITERATIONS = 310_000;

export interface TransactionPinDigest {
  version: 1;
  algorithm: "PBKDF2-SHA-256";
  iterations: number;
  saltBase64: string;
  digestBase64: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const material = new TextEncoder().encode(`${pin}:${getPortalPinPepper()}`);
  const materialBuffer = new Uint8Array(material).buffer;
  const saltBuffer = new Uint8Array(salt).buffer;
  const key = await crypto.subtle.importKey("raw", materialBuffer, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBuffer, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export function validateTransactionPinFormat(pin: string): void {
  if (!PIN_PATTERN.test(pin)) {
    throw new Error("Transaction PIN must contain 6 to 12 digits.");
  }
}

/** Hash server-side; never store or log the supplied PIN. */
export async function hashTransactionPin(pin: string): Promise<TransactionPinDigest> {
  validateTransactionPinFormat(pin);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const digest = await derive(pin, salt, ITERATIONS);
  return {
    version: 1,
    algorithm: "PBKDF2-SHA-256",
    iterations: ITERATIONS,
    saltBase64: bytesToBase64(salt),
    digestBase64: bytesToBase64(digest),
  };
}

export async function verifyTransactionPin(
  pin: string,
  stored: TransactionPinDigest,
): Promise<boolean> {
  if (!PIN_PATTERN.test(pin) || stored.version !== 1 || stored.algorithm !== "PBKDF2-SHA-256") {
    return false;
  }
  if (!Number.isInteger(stored.iterations) || stored.iterations < ITERATIONS) return false;

  let expected: Uint8Array;
  let actual: Uint8Array;
  try {
    expected = base64ToBytes(stored.digestBase64);
    actual = await derive(pin, base64ToBytes(stored.saltBase64), stored.iterations);
  } catch {
    return false;
  }

  if (expected.length !== actual.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected[index] ^ actual[index];
  }
  return difference === 0;
}
