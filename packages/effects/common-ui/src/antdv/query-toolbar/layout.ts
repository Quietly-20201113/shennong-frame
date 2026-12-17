export function shouldUseCompactActions(
  containerWidth: number,
  fullActionsWidth: number,
  hasCompactActions: boolean,
): boolean {
  return (
    hasCompactActions &&
    Number.isFinite(containerWidth) &&
    Number.isFinite(fullActionsWidth) &&
    containerWidth > 0 &&
    fullActionsWidth > containerWidth
  );
}
