import { guard, stripDashes } from "@/lib/compliance/guard";
import { hashInput, writeAudit, type AuditSink } from "./audit";

export async function guardedGenerate<T extends Record<string, string>>(args: {
  purpose: string;
  orgId: string | null;
  model: string;
  promptVersion: string;
  input: unknown;
  sourceTitles?: readonly string[];
  generate: (strict: boolean) => Promise<T | null>;
  template: () => T;
  audit?: AuditSink;
}) {
  const audit = args.audit ?? writeAudit;
  const base = {
    orgId: args.orgId, purpose: args.purpose, promptVersion: args.promptVersion,
    inputHash: hashInput(args.input),
  };
  const clean = (fields: T) => Object.fromEntries(
    Object.entries(fields).map(([name, value]) => [name, stripDashes(value).trim()]),
  ) as T;
  const sourceTitles = args.sourceTitles?.map(stripDashes);

  for (const strict of [false, true]) {
    let generated: T | null;
    try {
      generated = await args.generate(strict);
    } catch {
      generated = null;
    }
    if (!generated) break;
    const output = clean(generated);
    const result = guard.checkFields(output, sourceTitles);
    await audit({ ...base, model: args.model, output, ...result, fallbackUsed: strict && !result.passed });
    if (result.passed) return { output, model: args.model, compliancePassed: true, fallbackUsed: false };
  }

  const output = clean(args.template());
  const result = guard.checkFields(output);
  await audit({ ...base, model: "template", output, ...result, fallbackUsed: true });
  if (!result.passed) throw new Error("Narrative template failed its compliance check.");
  return { output, model: "template", compliancePassed: true, fallbackUsed: true };
}
