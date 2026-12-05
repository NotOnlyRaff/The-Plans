interface Point {
  x: number;
  y: number;
}

interface Circle extends Point {
  radius: number;
}

interface SceneSize {
  width: number;
  height: number;
}

interface PlacementInput {
  anchor: Point;
  stage: SceneSize;
  reactor: Circle;
  neighbors: readonly Point[];
  desiredDiameter: number;
}

interface Placement {
  diameter: number;
  offsetX: number;
  offsetY: number;
}

const restRadius = 13;
const edgeGap = 8;
const reactorGap = 8;
const satelliteGap = 6;
const directions = Array.from({ length: 48 }, (_, index) => {
  const angle = index * 2 * Math.PI / 48;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});

function clamp(value: number, lower: number, upper: number) {
  return Math.min(upper, Math.max(lower, value));
}

function clearsExpansion(anchor: Point, center: Point, radius: number, obstacle: Circle, gap: number) {
  const endClearance = obstacle.radius + radius + gap;
  const endX = center.x - obstacle.x;
  const endY = center.y - obstacle.y;
  if (endX * endX + endY * endY < endClearance * endClearance) return false;

  // Width and translation share their easing, so the distance squared minus the
  // changing clearance squared is a quadratic along the entire transition.
  const startX = anchor.x - obstacle.x;
  const startY = anchor.y - obstacle.y;
  const travelX = center.x - anchor.x;
  const travelY = center.y - anchor.y;
  const startClearance = Math.min(Math.hypot(startX, startY), obstacle.radius + restRadius);
  const growth = endClearance - startClearance;
  const quadratic = travelX * travelX + travelY * travelY - growth * growth;
  if (quadratic <= 0) return true;

  const linear = 2 * (startX * travelX + startY * travelY - startClearance * growth);
  const closest = -linear / (2 * quadratic);
  const startDistance = startX * startX + startY * startY - startClearance * startClearance;
  return closest <= 0 || closest >= 1 || startDistance + closest * (linear + closest * quadratic) >= 0;
}

export function placeSatelliteExpansion({ anchor, stage, reactor, neighbors, desiredDiameter }: PlacementInput): Placement {
  const targetRadius = Math.max(restRadius, Math.floor(Math.min(
    desiredDiameter / 2,
    stage.width / 2 - edgeGap,
    stage.height / 2 - edgeGap,
  )));
  const compact = stage.width <= 670;
  const otherSpheres = neighbors.map((neighbor) => ({ ...neighbor, radius: restRadius }));

  function findCenter(radius: number): Point | undefined {
    const inset = radius + edgeGap;
    const constrain = (x: number, y: number): Point => ({
      x: clamp(x, inset, stage.width - inset),
      y: clamp(y, inset, stage.height - inset),
    });
    const fits = (point: Point) => (
      clearsExpansion(anchor, point, radius, reactor, reactorGap)
      && otherSpheres.every((neighbor) => clearsExpansion(anchor, point, radius, neighbor, satelliteGap))
    );
    const nearest = constrain(anchor.x, anchor.y);
    if (fits(nearest)) return nearest;

    // Narrow scenes have less room beside the reactor, so they can trade a
    // slightly longer shift for space to keep the contents legible.
    const maxShift = compact ? Math.min(106, stage.width * 0.32) : Math.max(26, radius * 0.77);
    const rings = Math.ceil(maxShift / 4);
    for (let ring = 1; ring <= rings; ring += 1) {
      const step = ring * maxShift / rings;
      let best: Point | undefined;
      let bestDistance = Infinity;
      for (const direction of directions) {
        const point = constrain(anchor.x + direction.x * step, anchor.y + direction.y * step);
        const distance = Math.hypot(point.x - anchor.x, point.y - anchor.y);
        if (distance < bestDistance && fits(point)) {
          best = point;
          bestDistance = distance;
        }
      }
      if (best) return best;
    }

    return undefined;
  }

  const full = findCenter(targetRadius);
  if (full) {
    return { diameter: targetRadius * 2, offsetX: full.x - anchor.x, offsetY: full.y - anchor.y };
  }

  let minimum = restRadius;
  let maximum = targetRadius;
  let center = anchor;
  while (maximum - minimum > 1) {
    const radius = Math.floor((minimum + maximum) / 2);
    const candidate = findCenter(radius);
    if (candidate) {
      minimum = radius;
      center = candidate;
    } else {
      maximum = radius;
    }
  }

  return { diameter: minimum * 2, offsetX: center.x - anchor.x, offsetY: center.y - anchor.y };
}
