import { requireWorkspace } from "@/lib/auth/session";
import { getToday } from "@/lib/db/queries/events";
import { dailySummary } from "@/lib/events/summary";
import { DISCLAIMER } from "@/lib/compliance/disclaimer";
import { formatLongDate, istDateString } from "@/lib/format/dates";
import { formatInrShort, formatPct } from "@/lib/format/money";
import { documentResponse } from "@/lib/pdf/document";

export async function GET() {
  const workspace = await requireWorkspace();
  const data = await getToday(workspace);
  const sections = data.cards.slice(0, 4).map(({ body }) => ({
    title: body.headline,
    lines: [
      body.what_happened.slice(0, 330),
      `Exposure: ${formatInrShort(body.total_exposure_inr)} (${formatPct(body.total_exposure_pct)})`,
      body.sources.map((source) => source.name).join(", "),
    ],
  }));
  if (data.additional.length) sections.push({ title: "Also happened", lines: data.additional.map((event) => event.title) });
  return documentResponse({
    file: `lookthrough-briefing-${istDateString(data.now)}.pdf`, title: "Daily briefing", date: formatLongDate(data.now),
    intro: dailySummary(workspace.org.type !== "individual", data), sections, footer: [DISCLAIMER],
  });
}
