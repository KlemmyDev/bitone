"use client";

/**
 * Talking to hardware wallets in the browser. BitOne only ever asks for public data: an account's extended public
 * key and its master fingerprint, and to show an address on the device's screen.
 *
 * Trezor: Trezor Connect (a popup from connect.trezor.io that talks to the device over USB or Trezor Bridge).
 * Ledger: WebHID straight to the device, with the Bitcoin app open (Chrome, Edge, Brave and other Chromium browsers).
 */

export type Script = "p2wpkh" | "p2tr" | "p2sh-p2wpkh" | "p2pkh";
export type DeviceKind = "trezor" | "ledger";

export const SCRIPTS: { id: Script; label: string; hint: string; purpose: number }[] = [
  { id: "p2wpkh", label: "Native SegWit", hint: "bc1q… addresses. The usual choice.", purpose: 84 },
  { id: "p2tr", label: "Taproot", hint: "bc1p… addresses.", purpose: 86 },
  { id: "p2sh-p2wpkh", label: "Nested SegWit", hint: "3… addresses, older wallets.", purpose: 49 },
  { id: "p2pkh", label: "Legacy", hint: "1… addresses, oldest wallets.", purpose: 44 },
];

export const accountPath = (script: Script, account: number) => `m/${SCRIPTS.find((s) => s.id === script)!.purpose}'/0'/${account}'`;

export interface Exported {
  xpub: string;
  fingerprint: string;
}

const hex8 = (n: number) => (n >>> 0).toString(16).padStart(8, "0");

// ---- Trezor

let trezorReady: Promise<typeof import("@trezor/connect-web").default> | null = null;

function trezor(email: string) {
  trezorReady ??= (async () => {
    const TrezorConnect = (await import("@trezor/connect-web")).default;
    await TrezorConnect.init({
      manifest: { appName: "BitOne", appUrl: window.location.origin, email },
    });
    return TrezorConnect;
  })().catch((e) => {
    trezorReady = null;
    throw e;
  });
  return trezorReady;
}

function trezorError(err: { message?: string; code?: string }): Error {
  const msg = err.message ?? "The Trezor didn't answer.";
  if (/cancel|denied/i.test(msg)) return Object.assign(new Error("Cancelled on the Trezor."), { name: "Cancelled" });
  if (/popup/i.test(msg)) return new Error("The Trezor popup was blocked or closed. Allow popups for BitOne and try again.");
  return new Error(msg);
}

export async function exportTrezor(script: Script, account: number, email: string): Promise<Exported> {
  const T = await trezor(email);
  const path = accountPath(script, account);
  const res = await T.getPublicKey({ path, coin: "btc", showOnTrezor: false });
  if (!res.success) throw trezorError(res.error);
  let fp = res.payload.rootFingerprint;
  if (fp === undefined) {
    // Older firmware: the parent fingerprint of m/purpose' is the master fingerprint.
    const top = await T.getPublicKey({ path: path.split("/").slice(0, 2).join("/"), coin: "btc", showOnTrezor: false });
    if (!top.success) throw trezorError(top.error);
    fp = top.payload.fingerprint;
  }
  return { xpub: res.payload.xpub, fingerprint: hex8(fp) };
}

export async function verifyTrezor(path: string, address: string, email: string) {
  const T = await trezor(email);
  const res = await T.getAddress({ path, coin: "btc", address, showOnTrezor: true });
  if (!res.success) throw trezorError(res.error);
}

// ---- Ledger

export const ledgerSupported = () => typeof navigator !== "undefined" && "hid" in navigator;

async function ledgerClient() {
  if (!ledgerSupported()) throw new Error("This browser can't talk to a Ledger. Use Chrome, Edge or Brave.");
  const { Buffer } = await import("buffer");
  (globalThis as { Buffer?: unknown }).Buffer ??= Buffer;
  const [{ default: TransportWebHID }, { AppClient }] = await Promise.all([import("@ledgerhq/hw-transport-webhid"), import("@ledgerhq/ledger-bitcoin")]);
  const transport = await TransportWebHID.create().catch((e: Error) => {
    throw new Error(/denied|No device selected/i.test(e.message) ? "No Ledger was chosen. Plug it in, unlock it, and try again." : e.message);
  });
  return { app: new AppClient(transport), close: () => transport.close() };
}

function ledgerError(e: unknown): Error {
  const msg = (e as Error)?.message ?? String(e);
  if (/0x6985|denied|rejected/i.test(msg)) return Object.assign(new Error("Cancelled on the Ledger."), { name: "Cancelled" });
  if (/0x6e01|0x6d02|0x6511|CLA_NOT_SUPPORTED|app.*open/i.test(msg)) return new Error("Open the Bitcoin app on your Ledger, then try again.");
  if (/0x5515|locked/i.test(msg)) return new Error("Unlock your Ledger with its PIN, then try again.");
  return new Error(msg);
}

export async function exportLedger(script: Script, account: number): Promise<Exported> {
  const { app, close } = await ledgerClient();
  try {
    const fingerprint = await app.getMasterFingerprint();
    // display: true asks you to approve sharing the key on the Ledger's screen.
    const xpub = await app.getExtendedPubkey(accountPath(script, account), true);
    return { xpub, fingerprint };
  } catch (e) {
    throw ledgerError(e);
  } finally {
    await close().catch(() => {});
  }
}

const TEMPLATE: Record<Script, string> = { p2wpkh: "wpkh(@0/**)", p2tr: "tr(@0/**)", "p2sh-p2wpkh": "sh(wpkh(@0/**))", p2pkh: "pkh(@0/**)" };

export async function verifyLedger(script: Script, key: string, index: number, address: string) {
  const { app, close } = await ledgerClient();
  try {
    const { DefaultWalletPolicy } = await import("@ledgerhq/ledger-bitcoin");
    const policy = new DefaultWalletPolicy(TEMPLATE[script] as "wpkh(@0/**)", key);
    const shown = await app.getWalletAddress(policy, null, 0, index, true);
    if (shown !== address) throw new Error(`The Ledger shows ${shown}, not ${address}. Don't use this address.`);
  } catch (e) {
    throw ledgerError(e);
  } finally {
    await close().catch(() => {});
  }
}
