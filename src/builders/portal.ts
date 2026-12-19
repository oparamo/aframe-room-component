import type { Material, Vector3 } from 'three';
import type { Entity } from '../types/aframe';
import type { BuildingEl, BuildState, OpeningEl, PortalEl, WallEl } from '../types/elements';
import type { OpeningCorners, SurfaceType } from '../types/geometry';
import { surfaceCorners, surfaceGeometry } from '../geometry/surfaces';
import { portalUsing } from './helpers/claims';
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

// Why the portal can't use the opening, or null when nothing is known to stop it.
const openingProblemFor = (portalEl: PortalEl, openingEl: OpeningEl, state: BuildState) => {
  if (!openingEl.isConnected) return 'is no longer in the scene';
  const userEl = portalUsing(openingEl, state);
  if (userEl && userEl !== portalEl) return `is already used by ${nameOf(userEl)}`;
  return state.problemOf.get(openingEl) ?? null;
};

// The end's opening, ready for the portal to join, or why it can't be.
const resolveEnd = (portalEl: PortalEl, { name, el }: PortalEnd, state: BuildState): JoinableEnd | { problem: string } => {
  if (!el) return { problem: `${name} matches no element` };
  if (!isOpening(el)) return { problem: `${name} is ${nameOf(el)}, not an <a-opening>` };
  const openingProblem = openingProblemFor(portalEl, el, state);
  if (openingProblem) return { problem: `the ${name} opening ${openingProblem}` };
  const corners = state.cornersOf.get(el);
  if (!corners) return { problem: `the ${name} opening's room hasn't been built` };
  return { corners, wallEl: el.parentEl };
};

const removeSurfaces = (portalEl: PortalEl) => {
  for (const { childEl } of surfacesOf(portalEl)) removeMesh(childEl);
};

// Joins the portal's openings and returns no problems. When either can't be joined, takes down the
// surfaces of the last build and returns why, one problem for each end.
const buildPortal = (portalEl: PortalEl, state: BuildState): string[] => {
  const data = dataOf(portalEl, 'room-portal');
  const from = resolveEnd(portalEl, { name: 'from', el: data.from }, state);
  const to = resolveEnd(portalEl, { name: 'to', el: data.to }, state);
  if ('problem' in from || 'problem' in to) {
    removeSurfaces(portalEl);
    return [from, to].flatMap(end => 'problem' in end ? [end.problem] : []);
  }

  const fromRoomEl = from.wallEl.parentEl;
  const fallbackMaterial = getMaterial(from.wallEl) ?? getMaterial(fromRoomEl);
  const context = { from: from.corners, to: to.corners, fromRoomEl, fallbackMaterial };

  for (const { childEl, type } of surfacesOf(portalEl)) buildPortalSurface(childEl, type, context);
  return [];
};

export { buildPortal };
