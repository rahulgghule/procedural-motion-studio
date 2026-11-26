import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { config } from "../config";

/**
 * API keys are encrypted with AES-256-GCM. The 32-byte master key is created once in
 * studio-data/secrets/master.key (outside Git; included in local backups). Keys are
 * decrypted only inside the server, right before a provider call, and never sent to the browser.
 */
const keyFile = () => join(resolve(config.dataDir, "secrets"), "master.key");
let masterKey: Buffer | undefined;

function key(): Buffer {
  if (masterKey) return masterKey;
  const f = keyFile();
  if (!existsSync(f)) {
    mkdirSync(resolve(config.dataDir, "secrets"), { recursive: true });
    writeFileSync(f, randomBytes(32).toString("base64"), { encoding: "utf8", mode: 0o600 });
  }
  masterKey = Buffer.from(readFileSync(f, "utf8").trim(), "base64");
  if (masterKey.length !== 32) throw new Error("studio-data/secrets/master.key is invalid");
  return masterKey;
}

export function encrypt(plain: string): { ciphertext: string; iv: string; tag: string } {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64") };
}

export function decrypt(s: { ciphertext: string; iv: string; tag: string }): string {
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(s.iv, "base64"));
  d.setAuthTag(Buffer.from(s.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(s.ciphertext, "base64")), d.final()]).toString("utf8");
}
