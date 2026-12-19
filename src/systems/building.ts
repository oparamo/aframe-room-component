import type { Entity } from '../types/aframe';
import type { BuildingEl, BuildingSystem, OpeningEl, PortalEl, RoomEl } from '../types/elements';
import { nameOf, openingsOf, portalEnds, wallsOf } from '../builders/helpers/structure';
import { buildPortal } from '../builders/portal';
import { buildRoom, placeRoom } from '../builders/room';

// The openings a portal joins, leaving out ends that aren't openings.
const openingsJoinedBy = (portalEl: PortalEl) => {
  const { from, to } = portalEnds(portalEl.getAttribute('room-portal') ?? {});
  return [from, to].flatMap(openingEl => openingEl ? [openingEl] : []);
};

// The room the opening is in, or null once it has left it. A-Frame clears an element's parentEl as it
// leaves the document, a room before its walls and a wall before its openings.
const roomOf = (openingEl: BuildingEl): RoomEl | null => openingEl.parentEl?.parentEl ?? null;

const roomsHolding = (openings: OpeningEl[]) => openings.flatMap(openingEl => roomOf(openingEl) ?? []);

// The rooms whose walls hold the portal's openings.
const roomsOf = (portalEl: PortalEl) => roomsHolding(openingsJoinedBy(portalEl));

// Whether the element is still in the document with the component that queued it.
const isLive = (el: Entity, component: 'room' | 'room-portal') => el.isConnected && component in el.components;

// Returns what the step returns, or logs the error and returns null, so one bad element never stops the rest.
const buildSafely = <T>(el: Entity, step: () => T): T | null => {
  try {
    return step();
  } catch (error) {
    console.error(`${nameOf(el)} failed to build and was skipped.`, el, error);
    return null;
  }
};

AFRAME.registerSystem<BuildingSystem>('room-building', {
  init: function () {
    this.buildPending = false;
    this.dirtyPortals = new Set();
    this.dirtyRooms = new Set();
    this.state = { portalOf: new WeakMap(), cornersOf: new WeakMap(), problemOf: new WeakMap() };
    this.seenMatrixOf = new WeakMap();
    this.builtPositionOf = new WeakMap();
    this.hiddenRooms = new WeakSet();
  },
  // Runs a requested pass inside the scene's render loop, which in WebXR is the session's own frame
  // loop, so builds keep up in VR. The animation frame requestBuild asks for covers a paused scene.
  tick: function () {
    this._runPass();
  },
  // Hides the room until its first build, so it never shows with missing walls.
  hideUntilBuilt: function (roomEl) {
    roomEl.object3D.visible = false;
    this.hiddenRooms.add(roomEl);
  },
  queueRoom: function (roomEl) {
    this.dirtyRooms.add(roomEl);
    this.requestBuild();
  },
  queuePortal: function (portalEl) {
    this.dirtyPortals.add(portalEl);
    this.requestBuild();
  },
  // Points the portal's current openings at it, releases the ones it joined before, and queues it. The
  // released openings' rooms rebuild, so the old holes fill back in.
  updatePortal: function (portalEl, previous) {
    const current = openingsJoinedBy(portalEl);
    const { from, to } = portalEnds(previous);
    const released = [from, to].flatMap(openingEl => openingEl ?? [])
      .filter(openingEl => !current.includes(openingEl) && this.state.portalOf.get(openingEl) === portalEl);
    for (const openingEl of released) this.state.portalOf.delete(openingEl);
    for (const roomEl of roomsHolding(released)) this.dirtyRooms.add(roomEl);
    for (const openingEl of current) this.state.portalOf.set(openingEl, portalEl);

    this.queuePortal(portalEl);
  },
  // Rebuilds the portal's rooms. Their openings no longer have a portal, so they build as solid wall.
  removePortal: function (portalEl) {
    for (const openingEl of openingsJoinedBy(portalEl)) this.state.portalOf.delete(openingEl);
    for (const roomEl of roomsOf(portalEl)) this.dirtyRooms.add(roomEl);

    this.dirtyPortals.delete(portalEl);
    this.requestBuild();
  },
  // The pass that follows emits room-building-complete, so listeners see the scene without the room.
  removeRoom: function (roomEl) {
    this.dirtyRooms.delete(roomEl);
    this.requestBuild();
  },
  // Forgets the opening's corners and queues its portal, which then finds that end missing, and its room.
  // The room is queued here because the opening no longer leads to it once it has left the document.
  removeOpening: function (openingEl) {
    this.state.cornersOf.delete(openingEl);
    this.state.problemOf.delete(openingEl);
    const portalEl = this.state.portalOf.get(openingEl);
    if (!portalEl) return;

    const roomEl = roomOf(openingEl);
    if (roomEl) this.queueRoom(roomEl);
    this.queuePortal(portalEl);
  },
  requestBuild: function () {
    if (this.buildPending) return;
    this.buildPending = true;
    requestAnimationFrame(() => {
      this._runPass();
    });
  },
  // Whichever comes first, the system's tick or the animation frame, takes the pending pass.
  _runPass: function () {
    if (!this.buildPending) return;
    this.buildPending = false;

    const { rooms, portals } = this._takeQueued();

    // Every room is placed before any is built, because a wall is cut only where both of a portal's
    // openings fit. Portals come last, to join the corners the placed rooms recorded.
    const placedRooms = rooms.flatMap(roomEl => buildSafely(roomEl, () => placeRoom(roomEl, this.state)) ?? []);
    const builtRooms = placedRooms.flatMap(placed => buildSafely(placed.roomEl, () => {
      buildRoom(placed, this.state);
      return placed.roomEl;
    }) ?? []);
    for (const roomEl of builtRooms) this._show(roomEl);
    const builtPortals = portals.filter(portalEl => buildSafely(portalEl, () => buildPortal(portalEl, this.state)));
    this._recordPlaces(builtRooms, portals);

    this.el.emit('room-building-complete', { rooms: builtRooms, portals: builtPortals });
  },
  // Empties the queue and returns everything the pass must build. A queued portal cuts into its rooms, so
  // they build too. A room's build can change which of its openings fit, so every portal in it builds,
  // and so does the room at each portal's other end, whose wall is cut only when this one's is. Elements
  // that have left the document or lost their component are left out. The queue is emptied first, so a
  // build that queues more work queues it for the next pass.
  _takeQueued: function () {
    const queuedPortals = [...this.dirtyPortals].filter(portalEl => isLive(portalEl, 'room-portal'));
    const changedRooms = new Set([...this.dirtyRooms, ...queuedPortals.flatMap(roomsOf)]);
    this.dirtyRooms.clear();
    this.dirtyPortals.clear();

    const liveRooms = [...changedRooms].filter(roomEl => isLive(roomEl, 'room'));
    const portals = new Set([...queuedPortals, ...liveRooms.flatMap(roomEl => this._portalsIn(roomEl))]);
    const otherRooms = [...portals].flatMap(roomsOf).filter(roomEl => isLive(roomEl, 'room'));
    return { rooms: [...new Set([...liveRooms, ...otherRooms])], portals: [...portals] };
  },
  // The portals that use the room's openings.
  _portalsIn: function (roomEl) {
    return wallsOf(roomEl).flatMap(openingsOf).flatMap(openingEl => this.state.portalOf.get(openingEl) ?? []);
  },
  // Shows a room the system hid, once it has built. A room hidden by its own markup stays hidden.
  _show: function (roomEl) {
    if (!this.hiddenRooms.delete(roomEl)) return;
    roomEl.object3D.visible = true;
  },
  // Records where the pass left walls, and where rooms and portals first stood, for the movement checks.
  // It runs after the whole pass, so a portal on a wall is measured after the room turned that wall. A
  // portal that couldn't be built is recorded too, so that moving it to where it fits builds it.
  _recordPlaces: function (rooms, portals) {
    for (const wallEl of rooms.flatMap(wallsOf)) {
      const position = this.builtPositionOf.get(wallEl) ?? new THREE.Vector3();
      this.builtPositionOf.set(wallEl, position.copy(wallEl.object3D.position));
    }
    for (const el of [...rooms, ...portals]) {
      if (this.seenMatrixOf.has(el)) continue;
      el.object3D.updateWorldMatrix(true, false);
      this.seenMatrixOf.set(el, el.object3D.matrixWorld.clone());
    }
  },
  // Whether a room or portal has moved since this last looked, which it remembers for the next time.
  // Before the first build it hasn't. The matrix is the one last rendered, and the build that follows
  // uses the current one, so an element that keeps moving is rebuilt in place every frame.
  noticeMove: function (el) {
    const seen = this.seenMatrixOf.get(el);
    if (!seen || seen.equals(el.object3D.matrixWorld)) return false;
    seen.copy(el.object3D.matrixWorld);
    return true;
  },
  // Whether a wall has moved within its room since it was built. The build sets each wall's
  // rotation itself, so only position counts.
  hasWallMoved: function (wallEl) {
    const built = this.builtPositionOf.get(wallEl);
    return built !== undefined && !built.equals(wallEl.object3D.position);
  }
});
