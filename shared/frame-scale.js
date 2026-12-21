// Frame dimensions are rounded to whole CSS pixels. Require the same
// shrinkage on both axes to exclude letterboxing and partial resize events.
export function frameScale(box, size) {
  if (!(size?.width > 0 && size.height > 0 && box.width > 0 && box.height > 0)) return 1;
  const scale = (box.width + box.height) / (size.width + size.height);
  if (scale < 1.05 || scale > 6) return 1;
  return Math.abs(box.width / scale - size.width) <= 1.5 &&
    Math.abs(box.height / scale - size.height) <= 1.5 ? scale : 1;
}
