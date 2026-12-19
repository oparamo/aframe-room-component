import type { Material, Vector3 } from 'three';
import type { Entity } from '../types/aframe';
import type { BuildingEl, BuildState, PortalEl, WallEl } from '../types/elements';
import type { OpeningCorners, SurfaceType } from '../types/geometry';
import { surfaceCorners, surfaceGeometry } from '../geometry/surfaces';
import { applyMesh, getMaterial, removeMesh } from './helpers/mesh';
import { childrenNamed, dataOf, isOpening, nameOf } from './helpers/structure';

interface PortalSurfaceContext {
  from: OpeningCorners;
  to: OpeningCorners;
  // The room the from opening is in, whose floor and ceiling pattern the portal's continue.
  fromRoomEl: Entity;
  fallbackMaterial: Material | undefined;
}

const SURFACE_TYPES: SurfaceType[] = ['sides', 'floor', 'ceiling'];

const toChildLocal = (vertex: Vector3, childEl: Entity) => {
  const point = vertex.clone();
  childEl.object3D.worldToLocal(point);
  return [point.x, point.y, point.z];
};

// The portal's floor, ceiling and sides children, each with the surface it makes. One whose component
// hasn't initialized yet is left out, and rebuilds the portal itself once it has.
const surfacesOf = (portalEl: PortalEl) => SURFACE_TYPES.flatMap(type =>
  childrenNamed(portalEl, `a-${type}`)
    .filter(childEl => childEl.components[`room-${type}`])
    .map(childEl => ({ childEl, type })));

const buildPortalSurface = (childEl: BuildingEl, type: SurfaceType, context: PortalSurfaceContext) => {
  const corners = surfaceCorners(type, context.from, context.to);
  const positions = corners.flatMap(vertex => toChildLocal(vertex, childEl));
  const roomCorners = corners.map(vertex => context.fromRoomEl.object3D.worldToLocal(vertex.clone()));
  const { uvScale } = dataOf(childEl, `room-${type}`);
  const geom = surfaceGeometry({ type, roomCorners, positions, uvScale });
  applyMesh({ el: childEl, geom, fallbackMaterial: context.fallbackMaterial });
};

interface PortalEnd { name: 'from' | 'to'; el: Entity | null }
interface JoinableEnd { corners: OpeningCorners; wallEl: WallEl }

// The end's opening, ready to join, or why it can't be.
const resolveEnd = ({ name, el }: PortalEnd, { cornersOf, problemOf }: BuildState): JoinableEnd | { problem: string } => {
  if (!el) return { problem: `${name} matches no element` };
  if (!isOpening(el)) return { problem: `${name} is ${nameOf(el)}, not an <a-opening>` };
  const openingProblem = problemOf.get(el);
  if (openingProblem) return { problem: `the ${name} opening ${openingProblem}` };
  const corners = cornersOf.get(el);
  if (!corners) return { problem: `the ${name} opening's room hasn't been built` };
  return { corners, wallEl: el.parentEl };
};

const removeSurfaces = (portalEl: PortalEl) => {
  for (const { childEl } of surfacesOf(portalEl)) removeMesh(childEl);
};

// Joins the portal's openings and returns true. When either can't be joined, logs why, takes down the
// surfaces of the last build and returns false.
const buildPortal = (portalEl: PortalEl, state: BuildState) => {
  const data = dataOf(portalEl, 'room-portal');
  const from = resolveEnd({ name: 'from', el: data.from }, state);
  const to = resolveEnd({ name: 'to', el: data.to }, state);
  if ('problem' in from || 'problem' in to) {
    const problems = [from, to].flatMap(end => 'problem' in end ? [end.problem] : []);
    for (const problem of problems) console.error(`${nameOf(portalEl)} was not built: ${problem}.`, portalEl);
    removeSurfaces(portalEl);
    return false;
  }

  const fromRoomEl = from.wallEl.parentEl;
  const fallbackMaterial = getMaterial(from.wallEl) ?? getMaterial(fromRoomEl);
  const context = { from: from.corners, to: to.corners, fromRoomEl, fallbackMaterial };

  for (const { childEl, type } of surfacesOf(portalEl)) buildPortalSurface(childEl, type, context);
  return true;
};

export { buildPortal };
