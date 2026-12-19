import type { Vector3 } from 'three';
import type { BuildingEl, BuildState, OpeningEl, PortalEl, RoomEl, WallEl } from '../types/elements';
import type { OpeningCorners, OpeningEdges, OpeningMisfit, WallSpan } from '../types/geometry';
import { capGeometry } from '../geometry/caps';
import {
  isClockwise, openingEdges, openingHasHeight, openingMisfit, openingPlacement, openingsOverlap,
  rectangleCorners, wallAngle, wallGeometry, wallSpan
} from '../geometry/walls';
import { assertDefined } from '../utils/assert';
import { portalUsing } from './helpers/claims';
import { applyMeshFrom, removeMesh } from './helpers/mesh';
import { capOf, dataOf, openingsOf, portalEnds, wallHeight, wallsOf } from './helpers/structure';

interface CapOptions { walls: WallEl[]; capEl: BuildingEl; kind: 'floor' | 'ceiling'; isOutside: boolean }

// A wall whose openings are being placed, with its span to the next wall.
interface WallPlacement { wallEl: WallEl; span: WallSpan; state: BuildState }

// An opening that fits its wall, and the edges of its hole.
interface PlacedOpening { openingEl: OpeningEl; edges: OpeningEdges }
interface PlacedWall { wallEl: WallEl; span: WallSpan; openings: PlacedOpening[] }

// A room whose walls and openings are where they belong, with the walls in build order.
interface PlacedRoom { roomEl: RoomEl; walls: PlacedWall[] }

// Why the room's dimensions and wall count don't fit together, or null when they do.
const roomShapeProblem = (roomEl: RoomEl) => {
  const { width, length } = dataOf(roomEl, 'room');
  const wallCount = wallsOf(roomEl).length;
  const dimensions = [width, length].filter(Boolean).length;
  if (dimensions === 1) return 'WIDTH needs LENGTH, and LENGTH needs WIDTH';
  if (dimensions === 2 && wallCount !== 4) return 'with WIDTH and LENGTH it must have four walls';
  if (dimensions === 0 && wallCount < 3) return 'it needs at least 3 walls';
  return null;
};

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
  applyMeshFrom({ el: capEl, options: cap, makeGeometry: capGeometry });
};

// Places the opening on the wall where the portal crosses it. The portal is measured in the room's
// local space, the frame its walls are measured in, so the room's own position, rotation and scale apply.
const positionOpening = ({ wallEl, span }: WallPlacement, openingEl: OpeningEl, portalEl: PortalEl) => {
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

// How a portal's log message ends, after "the from opening".
const MISFIT_PROBLEMS: Record<OpeningMisfit, string> = {
  wallHasNoLength: 'is on a wall with no length',
  widerThanWall: 'is wider than its wall'
};
const HEIGHT_PROBLEM = 'has no height below its wall\'s top';
const OVERLAP_PROBLEM = 'overlaps an earlier opening on its wall';

// Why the placed opening can't be cut, or null when it can.
const placedOpeningProblem = (edges: OpeningEdges, kept: OpeningEdges[]) => {
  if (!openingHasHeight(edges)) return HEIGHT_PROBLEM;
  if (kept.some(other => openingsOverlap(edges, other))) return OVERLAP_PROBLEM;
  return null;
};

// Positions the opening and returns its edges, or returns null when it has no portal, or after
// recording why it can't be cut. kept holds the edges of the wall's earlier openings, in markup order.
const placeOpening = (wall: WallPlacement, openingEl: OpeningEl, kept: OpeningEdges[]) => {
  const { state } = wall;
  const portalEl = portalUsing(openingEl, state);
  if (!portalEl) return null;

  const portal = dataOf(portalEl, 'room-portal');
  const misfit = openingMisfit(wall.span, portal.width);
  if (misfit) {
    state.problemOf.set(openingEl, MISFIT_PROBLEMS[misfit]);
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

// Turns the wall toward the next one and places its openings, leaving out those that can't be cut.
const placeWall = (wallEl: WallEl, nextWallEl: WallEl, state: BuildState): PlacedWall => {
  const heights = { start: wallHeight(wallEl), end: wallHeight(nextWallEl) };
  const span = wallSpan(wallEl.object3D.position, nextWallEl.object3D.position, heights);
  wallEl.object3D.rotation.y = wallAngle(span);

  const openings: PlacedOpening[] = [];
  for (const openingEl of openingsOf(wallEl)) {
    const edges = placeOpening({ wallEl, span, state }, openingEl, openings.map(opening => opening.edges));
    if (edges) openings.push({ openingEl, edges });
  }
  return { wallEl, span, openings };
};

const forgetOpenings = (walls: WallEl[], { cornersOf, problemOf }: BuildState) => {
  for (const openingEl of walls.flatMap(openingsOf)) {
    cornersOf.delete(openingEl);
    problemOf.delete(openingEl);
  }
};

// Puts the room's walls and openings where they belong, and records each opening's world corners, or why
// it can't be cut. Corners are recorded last, so a room that fails partway leaves none for a portal to join.
const placeRoom = (roomEl: RoomEl, state: BuildState): PlacedRoom => {
  const authored = wallsOf(roomEl);
  forgetOpenings(authored, state);

  const { outside, length, width } = dataOf(roomEl, 'room');
  if (width && length) placeRectangleWalls(authored, width, length);

  const ordered = wallsInBuildOrder(authored, outside);
  const walls = ordered.map((wallEl, i) => placeWall(wallEl, nextWallOf(ordered, i), state));
  for (const { wallEl, openings } of walls) {
    for (const { openingEl, edges } of openings) state.cornersOf.set(openingEl, openingCorners(wallEl, edges));
  }
  return { roomEl, walls };
};

// Whether the opening's portal can join it to another opening that it uses too. A hole without one would
// show a gap the portal doesn't fill.
const isJoined = (openingEl: OpeningEl, state: BuildState) => {
  const portalEl = assertDefined(portalUsing(openingEl, state), 'opening portal');
  const { from, to } = portalEnds(dataOf(portalEl, 'room-portal'));
  return [from, to].every(endEl => endEl !== null && portalUsing(endEl, state) === portalEl && state.cornersOf.has(endEl));
};

const buildWall = ({ wallEl, span, openings }: PlacedWall, state: BuildState) => {
  const holes = openings.filter(({ openingEl }) => isJoined(openingEl, state)).map(({ edges }) => edges);
  const wall = { span, holes, uvScale: dataOf(wallEl, 'room-wall').uvScale };
  applyMeshFrom({ el: wallEl, options: wall, makeGeometry: wallGeometry });
};

// Builds a placed room's walls, floor and ceiling. The room at each portal's other end must be placed
// first, since an opening is cut only when both ends have corners.
const buildRoom = ({ roomEl, walls }: PlacedRoom, state: BuildState) => {
  for (const wall of walls) buildWall(wall, state);

  const { outside } = dataOf(roomEl, 'room');
  const wallEls = walls.map(({ wallEl }) => wallEl);
  const floorEl = capOf(roomEl, 'floor');
  if (floorEl) buildCap({ walls: wallEls, capEl: floorEl, kind: 'floor', isOutside: outside });
  const ceilingEl = capOf(roomEl, 'ceiling');
  if (ceilingEl) buildCap({ walls: wallEls, capEl: ceilingEl, kind: 'ceiling', isOutside: outside });
};

// Removes the room's walls, floor and ceiling, and leaves its openings nothing for a portal to join.
const takeDownRoom = (roomEl: RoomEl, state: BuildState) => {
  const walls = wallsOf(roomEl);
  forgetOpenings(walls, state);
  for (const el of [...walls, capOf(roomEl, 'floor'), capOf(roomEl, 'ceiling')]) {
    if (el) removeMesh(el);
  }
};

export { buildRoom, placeRoom, roomShapeProblem, takeDownRoom };
