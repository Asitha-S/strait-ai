export function kMeans(
  points: { lat: number; lng: number }[],
  k: number,
  maxIter = 15,
): number[] {
  const n = points.length;
  if (k <= 1 || n <= k) {
    return new Array(n).fill(0);
  }

  let minLat = Infinity, maxLat = -Infinity;
  let minLng = Infinity, maxLng = -Infinity;
  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const centroids: { lat: number; lng: number }[] = [];
  for (let i = 0; i < k; i++) {
    const t = k > 1 ? i / (k - 1) : 0;
    centroids.push({
      lat: minLat + t * (maxLat - minLat),
      lng: minLng + t * (maxLng - minLng),
    });
  }

  const assignments = new Array(n).fill(0);

  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;

    for (let i = 0; i < n; i++) {
      const p = points[i];
      let bestDist = Infinity;
      let bestCluster = 0;
      for (let c = 0; c < k; c++) {
        const dlat = p.lat - centroids[c].lat;
        const dlng = p.lng - centroids[c].lng;
        const dist = dlat * dlat + dlng * dlng;
        if (dist < bestDist) {
          bestDist = dist;
          bestCluster = c;
        }
      }
      if (assignments[i] !== bestCluster) {
        assignments[i] = bestCluster;
        changed = true;
      }
    }

    if (!changed) break;

    const sums = new Array(k).fill(null).map(() => ({ lat: 0, lng: 0, count: 0 }));
    for (let i = 0; i < n; i++) {
      const c = assignments[i];
      sums[c].lat += points[i].lat;
      sums[c].lng += points[i].lng;
      sums[c].count++;
    }
    for (let c = 0; c < k; c++) {
      if (sums[c].count > 0) {
        centroids[c] = {
          lat: sums[c].lat / sums[c].count,
          lng: sums[c].lng / sums[c].count,
        };
      }
    }
  }

  return assignments;
}
