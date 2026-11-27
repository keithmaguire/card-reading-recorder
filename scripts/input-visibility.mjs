// Native scrolling can leave a fractional CSS-pixel edge outside the viewport.
// This allowance does not relax hit testing, focus identity, or editable height.
export function verticalBoundsVisible(top, bottom, height) {
  return Number.isFinite(top) && Number.isFinite(bottom) && Number.isFinite(height)
    && top >= -1 && bottom <= height + 1;
}
