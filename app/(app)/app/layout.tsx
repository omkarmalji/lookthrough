import { AppShell } from "@/components/app-shell";
import { requireWorkspace } from "@/lib/auth/session";
import { flags } from "@/lib/env";
import { publicDemoEnabled } from "@/lib/auth/demo";

export default async function WorkspaceLayout({ children }: LayoutProps<"/app">) {
  const { org, profile } = await requireWorkspace();
  return <AppShell name={org.name} firm={org.type !== "individual"} demo={org.isDemo} publicDemo={org.isDemo && publicDemoEnabled()} admin={profile?.isPlatformAdmin ?? false} prototypePrices={flags.unlicensedPrices()}>{children}</AppShell>;
}
