// Aesthetic defaults only; geometry and measurement remain in application code.
export const defaultOverlapRatio = 0.25;
export const stripPolicy = Object.freeze({
  draw: Object.freeze({ maxItemWidth: 220, minItemWidth: 84, maxOverlapRatio: defaultOverlapRatio, maxGap: 16 }),
  journal: Object.freeze({ maxItemWidth: 50, minItemWidth: 34, maxOverlapRatio: defaultOverlapRatio, maxGap: 8 }),
});
