import { createHash } from "node:crypto";

export function demoId(key: string) {
  const hash = createHash("sha256").update(`lookthrough-demo:${key}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function demoNumber(key: string) {
  return createHash("sha256").update(key).digest().readUInt32LE() / 0x1_0000_0000;
}
