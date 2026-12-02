import { createHash } from "node:crypto";
import { getDb } from "@/lib/db/client";
import { llmAuditLog } from "@/lib/db/schema";

export type AuditEntry = typeof llmAuditLog.$inferInsert;
export type AuditSink = (entry: AuditEntry) => Promise<void>;

export function hashInput(input: unknown) {
  return createHash("sha256").update(JSON.stringify(input) ?? "null").digest("hex");
}

export const writeAudit: AuditSink = async (entry) => {
  await getDb().insert(llmAuditLog).values(entry);
};
