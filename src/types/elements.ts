import type { Matrix4, Vector3 } from 'three';
import type { ComponentMap, Entity, Scene, System } from './aframe';
import type { OpeningCorners, SurfaceType } from './geometry';

interface RoomData {
  outside: boolean;
  height: number;
  width: number;
  length: number;
}

interface WallData {
  height: number;
  uvScale: number;
}

// from and to are whatever their selectors matched; the builders check for an a-opening.
interface PortalData {
  from: Entity | null;
  to: Entity | null;
  height: number;
  width: number;
  floorHeight: number;
}

interface SurfaceData {
  uvScale: number;
}

interface ComponentDataMap extends Record<`room-${SurfaceType}`, SurfaceData> {
  room: RoomData;
  'room-wall': WallData;
  'room-portal': PortalData;
}

// What the builders read and write between passes. The room-building system owns it.
interface BuildState {
  // The portal using each opening, kept current by the portal component.
  portalOf: WeakMap<OpeningEl, PortalEl>;
  // The world-space corners of each opening that fits its wall, as of its room's last build. A portal
  // joins its two openings, and their walls get their holes, only when both have corners.
  cornersOf: WeakMap<OpeningEl, OpeningCorners>;
  // Why an opening couldn't be cut as of its room's last build, such as not fitting its wall.
  problemOf: WeakMap<OpeningEl, string>;
}

interface BuildingSystem extends System<BuildingScene> {
  buildPending: boolean;
  dirtyPortals: Set<PortalEl>;
  dirtyRooms: Set<RoomEl>;
  state: BuildState;
  // Each room's and portal's world matrix when its tick last looked, from its first build on.
  seenMatrixOf: WeakMap<Entity, Matrix4>;
  // Walls' positions as of their room's last build.
  builtPositionOf: WeakMap<WallEl, Vector3>;
  // Rooms the system hid until their first build.
  hiddenRooms: WeakSet<RoomEl>;
  tick(): void;
  hideUntilBuilt(roomEl: RoomEl): void;
  queueRoom(roomEl: RoomEl): void;
  queuePortal(portalEl: PortalEl): void;
  updatePortal(portalEl: PortalEl, previous: Partial<PortalData>): void;
  removeRoom(roomEl: RoomEl): void;
  removePortal(portalEl: PortalEl): void;
  removeOpening(openingEl: OpeningEl): void;
  requestBuild(): void;
  // el is a room or a portal.
  noticeMove(el: BuildingEl): boolean;
  hasWallMoved(wallEl: WallEl): boolean;
  _runPass(): void;
  _takeQueued(): { rooms: RoomEl[]; portals: PortalEl[] };
  _portalsIn(roomEl: RoomEl): PortalEl[];
  _show(roomEl: RoomEl): void;
  _recordPlaces(rooms: RoomEl[], portals: PortalEl[]): void;
}

interface BuildingScene extends Scene {
  systems: { 'room-building'?: BuildingSystem };
}

// The public rebuild() of the room and room-portal components.
interface Rebuildable {
  rebuild(): void;
}

// Any element in a room hierarchy, reading component data by name.
interface BuildingEl extends Entity {
  sceneEl: BuildingScene;
  parentEl: BuildingEl | null;
  components: ComponentMap & { room?: Rebuildable; 'room-portal'?: Rebuildable };
  getAttribute<K extends keyof ComponentDataMap>(name: K): ComponentDataMap[K] | null;
  getAttribute(name: string): string | null;
}

type RoomEl = BuildingEl;
type PortalEl = BuildingEl;

interface WallEl extends BuildingEl {
  parentEl: RoomEl;
}

interface OpeningEl extends BuildingEl {
  parentEl: WallEl;
}

export type {
  BuildingEl,
  BuildingScene,
  BuildingSystem,
  BuildState,
  ComponentDataMap,
  OpeningEl,
  PortalData,
  PortalEl,
  RoomData,
  RoomEl,
  SurfaceData,
  WallData,
  WallEl
};
