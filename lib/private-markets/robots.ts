/** Match wildcard-group rules against the case-sensitive request path. */
export function isRobotsDisallowed(robots: string, path: string): boolean {
  let wildcardGroup = false;
  let inRules = false;
  for (const rawLine of robots.split(/\r?\n/)) {
    const line = rawLine.split("#", 1)[0];
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (inRules) wildcardGroup = false;
      wildcardGroup ||= value === "*";
      inRules = false;
    } else if (field === "disallow" || field === "allow") {
      inRules = true;
      if (wildcardGroup && field === "disallow" && value && matchesPath(value, path)) return true;
    }
  }
  return false;
}

function matchesPath(rule: string, path: string): boolean {
  const anchored = rule.endsWith("$");
  const pattern = anchored ? rule.slice(0, -1) : rule;
  const escaped = pattern.split("*").map((part) => part.replace(/[.+?^$\{}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp("^" + escaped + (anchored ? "$" : "")).test(path);
}
