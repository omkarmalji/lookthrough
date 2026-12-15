"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DEMO_READ_ONLY, isSampleWorkspace } from "@/lib/auth/demo";
import { requireWorkspace } from "@/lib/auth/session";
import { saveHeldInstrumentQuote } from "@/lib/db/queries/instrument-quotes";
import { saveHeldCompanyProfile } from "@/lib/db/queries/private-markets";
import { parseQuoteSettingsForm } from "@/lib/prices/quote-settings";
import { parseCompanyProfileForm } from "@/lib/private-markets/profile-form";

export async function saveCompanyProfile(id: string, form: FormData) {
  const { user, org, role } = await requireWorkspace();
  if (isSampleWorkspace(org)) return DEMO_READ_ONLY;
  if (role !== "owner") return { ok: false, message: "Only a workspace owner can change this profile." };
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "This holding is unavailable." };

  const profile = parseCompanyProfileForm(form);
  if (!profile.success) return { ok: false, message: profile.error.issues[0].message };

  try {
    const saved = await saveHeldCompanyProfile(user.id, org.id, id, profile.data);
    if (!saved) return { ok: false, message: "This holding is unavailable." };
  } catch {
    return { ok: false, message: "The company profile could not be saved. Try again." };
  }
  revalidatePath("/app/private-markets");
  revalidatePath(`/app/private-markets/${id}`);
  return { ok: true, message: "Company profile saved." };
}

export async function saveQuoteSettings(id: string, form: FormData) {
  const { user, org, role } = await requireWorkspace();
  if (isSampleWorkspace(org)) return DEMO_READ_ONLY;
  if (role !== "owner") return { ok: false, message: "Only a workspace owner can change quote settings." };
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "This holding is unavailable." };

  const settings = parseQuoteSettingsForm(form);
  if (!settings.success) return { ok: false, message: settings.error.issues[0].message };

  try {
    const saved = await saveHeldInstrumentQuote(user.id, org.id, id, settings.data);
    if (!saved) return { ok: false, message: "This holding is unavailable." };
  } catch {
    return { ok: false, message: "The quote settings could not be saved. Try again." };
  }
  revalidatePath("/app", "layout");
  return { ok: true, message: settings.data.quoteSymbol === null ? "Quote settings cleared." : "Quote settings saved." };
}
