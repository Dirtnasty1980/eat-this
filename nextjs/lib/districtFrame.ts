// The Berlin polygons use absolute M/L coordinates. Fit the entire outline,
// including disjoint parts, with the same margin in headers and filter icons.
export function districtFrame(path: string) {
  const points = Array.from(path.matchAll(/[ML]([\d.-]+),([\d.-]+)/g),
    point => [Number(point[1]), Number(point[2])]);
  const xs = points.map(point => point[0]);
  const ys = points.map(point => point[1]);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const width = Math.max(...xs) - minX, height = Math.max(...ys) - minY;
  const pad = Math.max(width, height) * .08;
  return {
    ratio: (width + pad * 2) / (height + pad * 2),
    viewBox: `${minX - pad} ${minY - pad} ${width + pad * 2} ${height + pad * 2}`,
  };
}
