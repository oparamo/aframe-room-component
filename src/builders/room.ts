import type { Vector3 } from 'three';
import type { BuildingEl, BuildState, OpeningEl, PortalEl, RoomEl, WallEl } from '../types/elements';
import type { OpeningCorners, OpeningEdges, WallSpan } from '../types/geometry';
import { capGeometry, capInputs } from '../geometry/caps';
import {
  isClockwise, openingEdges, openingFitProblem, openingHeightProblem, openingPlacement, openingsOverlap,
  rectangleCorners, wallAngle, wallGeometry, wallInputs, wallSpan
} from '../geometry/walls';
import { assertDefined } from '../utils/assert';
import { applyMeshFrom } from './helpers/mesh';
import { capOf, dataOf, openingsOf, portalEnds, wallHeight, wallsOf } from './helpers/structure';

interface CapOptions { walls: WallEl[]; capEl: BuildingEl; kind: 'floor' | 'ceiling'; isOutside: boolean }

// A wall being built, with its span to the next wall.
interface WallBuild { wallEl: WallEl; span: WallSpan; state: BuildState }

// Walls form a closed loop, so the last wall's neighbor is the first.
const nextWallOf = (walls: WallEl[], index: number) => assertDefined(walls[(index + 1) % walls.length], 'next wall');

// Returns the walls in build order, reversed from document order when needed. A width/length room
// places its corners in document order, so the reversal never feeds back into the next build.
const wallsInBuildOrder = (authored: WallEl[], isOutside: boolean) => {
  const walls = [...authored];
  if (isClockwise(walls.map(wallEl => wallEl.object3D.position)) !== isOutside) walls.reverse();
  return walls;
};

const placeRectangleWalls = (walls: WallEl[], width: number, length: number) => {
  for (const [i, [x, z]] of rectangleCorners(width, length).entries()) {
    assertDefined(walls[i], 'rectangle wall').object3D.position.set(x, 0, z);
  }
};

const capCorner = (wallEl: WallEl, isCeiling: boolean) => {
  const lift = isCeiling ? wallHeight(wallEl) : 0;
  const { x, y, z } = wallEl.object3D.position;
  return new THREE.Vector3(x, y + lift, z);
};

const buildCap = ({ walls, capEl, kind, isOutside }: CapOptions) => {
  const isCeiling = kind === 'ceiling';
  const corners = walls.map(wallEl => capCorner(wallEl, isCeiling));
  const cap = { corners, isCeiling, isOutside, uvScale: dataOf(capEl, `room-${kind}`).uvScale };
  applyMeshFrom({ el: capEl, inputs: capInputs(cap), makeGeometry: () => capGeometry(cap) });
};

// Places the opening on the wall where the portal crosses it. The portal is measured in the room's
// local space, the frame buildWall works in, so the room's own position, rotation and scale apply.
const positionOpening = ({ wallEl, span }: WallBuild, openingEl: OpeningEl, portalEl: PortalEl) => {
  const portalAt = portalEl.object3D.getWorldPosition(new THREE.Vector3());
  wallEl.parentEl.object3D.worldToLocal(portalAt);

  const halfWidth = dataOf(portalEl, 'room-portal').width / 2;
  const { x, y } = openingPlacement({ span, wallStart: wallEl.object3D.position, portalAt, halfWidth });
  openingEl.object3D.position.set(x, y, 0);
};

// The opening's corners in world space, in the order OpeningCorners describes, for the portal build
// to join.
const openingCorners = (wallEl: WallEl, { left, right }: OpeningEdges): OpeningCorners => {
  const corner = (ptX: number, y: number): Vector3 => wallEl.object3D.localToWorld(new THREE.Vector3(ptX, y, 0));
  return [corner(left.ptX, left.bottomY), corner(left.ptX, left.topY), corner(right.ptX, right.bottomY), corner(right.ptX, right.topY)];
};

const OVERLAP_PROBLEM = 'overlaps an earlier opening on its wall';

// Whether the opening at the other end of the opening's portal couldn't be cut.
const partnerHasProblem = (openingEl: OpeningEl, { portalOf, problemOf }: BuildState) => {
  const portalEl = assertDefined(portalOf.get(openingEl), 'opening portal');
  const { from, to } = portalEnds(dataOf(portalEl, 'room-portal'));
  const partnerEl = from === openingEl ? to : from;
  return partnerEl !== null && problemOf.has(partnerEl);
};

// Why the placed opening can't be cut, or null when it can.
const placedOpeningProblem = (edges: OpeningEdges, kept: OpeningEdges[]) => {
  const heightProblem = openingHeightProblem(edges);
  if (heightProblem) return heightProblem;
  if (kept.some(other => openingsOverlap(edges, other))) return OVERLAP_PROBLEM;
  return null;
};

// Positions the opening and returns its edges, or returns null when it has no portal, or after
// recording why it can't be cut. kept holds the edges of the wall's earlier openings, in markup order.
const placeOpening = (wall: WallBuild, openingEl: OpeningEl, kept: OpeningEdges[]) => {
  const { state } = wall;
  state.cornersOf.delete(openingEl);
  state.problemOf.delete(openingEl);
  const portalEl = state.portalOf.get(openingEl);
  if (!portalEl) return null;

  const portal = dataOf(portalEl, 'room-portal');
  const fitProblem = openingFitProblem(wall.span, portal.width);
  if (fitProblem) {
    state.problemOf.set(openingEl, fitProblem);
    return null;
  }

  positionOpening(wall, openingEl, portalEl);
  const edges = openingEdges({ span: wall.span, openingX: openingEl.object3D.position.x, portal });
  const problem = placedOpeningProblem(edges, kept);
  if (problem) {
    state.problemOf.set(openingEl, problem);
    return null;
  }
  return edges;
};

// The edges of the wall's holes, recording each opening's world corners. An opening is left solid
// when it can't be cut, or when the opening at its portal's other end can't, so neither room shows a
// hole the portal doesn't fill.
const cutOpenings = (wall: WallBuild) => {
  const kept: OpeningEdges[] = [];
  const holes: OpeningEdges[] = [];
  for (const openingEl of openingsOf(wall.wallEl)) {
    const edges = placeOpening(wall, openingEl, kept);
    if (!edges) continue;
    kept.push(edges);
    if (partnerHasProblem(openingEl, wall.state)) continue;

    wall.state.cornersOf.set(openingEl, openingCorners(wall.wallEl, edges));
    holes.push(edges);
  }
  return holes;
};

const buildWall = (wallEl: WallEl, nextWallEl: WallEl, state: BuildState) => {
  const heights = { start: wallHeight(wallEl), end: wallHeight(nextWallEl) };
  const span = wallSpan(wallEl.object3D.position, nextWallEl.object3D.position, heights);
  wallEl.object3D.rotation.y = wallAngle(span);

  const wall = { span, holes: cutOpenings({ wallEl, span, state }), uvScale: dataOf(wallEl, 'room-wall').uvScale };
  applyMeshFrom({ el: wallEl, inputs: wallInputs(wall), makeGeometry: () => wallGeometry(wall) });
};

const buildRoom = (roomEl: RoomEl, state: BuildState) => {
  const { outside, length, width } = dataOf(roomEl, 'room');
  const authored = wallsOf(roomEl);
  if (width && length) placeRectangleWalls(authored, width, length);

  const walls = wallsInBuildOrder(authored, outside);

  for (const [i, wallEl] of walls.entries()) {
    buildWall(wallEl, nextWallOf(walls, i), state);
  }

  const floorEl = capOf(roomEl, 'floor');
  if (floorEl) buildCap({ walls, capEl: floorEl, kind: 'floor', isOutside: outside });
  const ceilingEl = capOf(roomEl, 'ceiling');
  if (ceilingEl) buildCap({ walls, capEl: ceilingEl, kind: 'ceiling', isOutside: outside });
};

export { buildRoom };
