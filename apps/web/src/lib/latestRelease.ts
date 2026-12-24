/** True when `latest` is a higher x.y.z than `current`. */
export function isNewerRelease(latest: string, current: string): boolean {
  const parts = (version: string) => version.split("-")[0]!.split(".").map(Number);
  const a = parts(latest);
  const b = parts(current);
  for (let i = 0; i < 3; i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** The first three bullet points of the release notes, as plain text. */
export function topChanges(notes: string): string[] {
  return notes
    .split("\n")
    .filter((line) => /^[-*] /.test(line))
    .slice(0, 3)
    .map((line) => line.slice(2).replaceAll("**", "").trim());
}
