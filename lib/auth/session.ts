import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { memberships, orgs, profiles } from "@/lib/db/schema";
import { createSupabaseServer } from "@/lib/supabase/server";

export const getUser = cache(async () => {
  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user;
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

export const getWorkspace = cache(async () => {
  const user = await requireUser();
  return withUser(user.id, async (tx) => {
    const [member] = await tx.select({ org: orgs, role: memberships.role })
      .from(memberships)
      .innerJoin(orgs, eq(orgs.id, memberships.orgId))
      .where(eq(memberships.userId, user.id))
      .orderBy(asc(memberships.createdAt), asc(orgs.id))
      .limit(1);
    const profile = await tx.query.profiles.findFirst({ where: eq(profiles.userId, user.id) });
    return { user, profile, member };
  });
});

export async function requireWorkspace() {
  const { user, profile, member } = await getWorkspace();
  if (!member) redirect("/onboarding");
  return { user, profile, ...member };
}

export async function requireFirm() {
  const workspace = await requireWorkspace();
  if (workspace.org.type === "individual") redirect("/app");
  return workspace;
}

export async function requireAdmin() {
  const { user, profile } = await getWorkspace();
  if (!profile?.isPlatformAdmin) redirect("/app");
  return user;
}
