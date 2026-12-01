export const harborStops = ["pilot", "tide", "workshop", "records"] as const;
export const hostedBookChapterIds = ["quay", "hold", ...harborStops, "signal"] as const;
export const hostedBookProvider = "hosted-book";
export const optionLabelPrefix = "option-id.";
export const hostedBookChapterIdPattern = new RegExp(`^(?:${hostedBookChapterIds.join("|")}|survey-log|survey-[0-9]{4})$`);
export const maxHostedBookChapters = 1_000;

export function hostedBookChapterCount(value?: string): number {
  const minimum = hostedBookChapterIds.length;
  if (!value) return minimum;
  const count = Number(value);
  if (!/^\d{1,4}$/.test(value) || count < minimum || count > maxHostedBookChapters) {
    throw new RangeError(`Chapter count must be between ${minimum} and ${maxHostedBookChapters}.`);
  }
  return count;
}
