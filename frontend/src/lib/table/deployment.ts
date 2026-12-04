/**
 * Deployment Zones (same rules as the backend `GameState.Deployment`): STANDARD – belts `depth` deep along the
 * bottom (player 1) and top (player 2) edge; CORNER – quarter circles of `radius` in the bottom-right (player 1)
 * and top-left (player 2) corner.
 */
import type { Vec } from "./geometry.ts";

export type Deployment = "STANDARD" | "CORNER";
export type DeploymentZone = { side: 0 | 1; points: Vec[] };

export const CORNER_RADIUS = 9;
export const STANDARD_DEPTH = 8;

function quarter(corner: Vec, radius: number, fromDeg: number): Vec[] {
  const pts: Vec[] = [corner];
  for (let i = 0; i <= 24; i++) {
    const a = ((fromDeg + (90 * i) / 24) * Math.PI) / 180;
    pts.push({ x: corner.x + radius * Math.cos(a), y: corner.y + radius * Math.sin(a) });
  }
  return pts;
}

export function deploymentZones(width: number, height: number, deployment: Deployment, depth = STANDARD_DEPTH,
  radius = CORNER_RADIUS): DeploymentZone[] {
  if (deployment === "CORNER") {
    // As on the maps of the Competitive Quests (Season 2). y points down: the bottom-right corner opens
    // up-left (180°…270°), the top-left corner opens down-right (0°…90°).
    return [
      { side: 0, points: quarter({ x: width, y: height }, radius, 180) },
      { side: 1, points: quarter({ x: 0, y: 0 }, radius, 0) },
    ];
  }
  return [
    { side: 0, points: [{ x: 0, y: height - depth }, { x: width, y: height - depth }, { x: width, y: height }, { x: 0, y: height }] },
    { side: 1, points: [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: depth }, { x: 0, y: depth }] },
  ];
}
