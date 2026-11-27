export function calculateClickRate(views?: number | null, clicks?: number | null): number {
  const safeViews = views ?? 0;
  const safeClicks = clicks ?? 0;
  if (safeViews <= 0) {
    return 0;
  }
  return Number(((safeClicks / safeViews) * 100).toFixed(2));
}

export default calculateClickRate;
