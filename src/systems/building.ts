import type { Entity } from '../types/aframe';
import type { BuildingEl, BuildingSystem, OpeningEl, PortalData, PortalEl, RoomEl } from '../types/elements';
import { claimOpening, portalUsing, releaseOpening } from '../builders/helpers/claims';
import { nameOf, openingsOf, portalEnds, wallsOf } from '../builders/helpers/structure';
import { buildPortal } from '../builders/portal';
import { buildRoom, placeRoom, roomShapeProblem, takeDownRoom } from '../builders/room';

// The openings a portal's from and to name, leaving out ends that aren't openings.
const openingsIn = (data: Partial<PortalData>) => {
  const { from, to } = portalEnds(data);
  return [from, to].flatMap(openingEl => openingEl ?? []);
};

const openingsJoinedBy = (portalEl: PortalEl) => openingsIn(portalEl.getAttribute('room-portal') ?? {});

// The room the opening is in, or null once it has left it. A-Frame clears an element's parentEl as it
// leaves the document, a room before its walls and a wall before its openings.
const roomOf = (openingEl: BuildingEl): RoomEl | null => openingEl.parentEl?.parentEl ?? null;

const roomsHolding = (openings: OpeningEl[]) => openings.flatMap(openingEl => roomOf(openingEl) ?? []);

// The rooms whose walls hold the portal's openings.
const roomsOf = (portalEl: PortalEl) => roomsHolding(openingsJoinedBy(portalEl));

// Whether the element is still in the document with the component that queued it.
const isLive = (el: Entity, component: 'room' | 'room-portal') => el.isConnected && component in el.components;

AFRAME.registerSystem<BuildingSystem>('room-building', {
  init: function () {
    this.buildPending = false;
    this.dirtyPortals = new Set();
    this.dirtyRooms = new Set();
    this.state = { portalsOf: new WeakMap(), cornersOf: new WeakMap(), problemOf: new WeakMap() };
    this.seenMatrixOf = new WeakMap();
    this.builtPositionOf = new WeakMap();
    this.hiddenRooms = new WeakSet();
    this.loggedOf = new WeakMap();
  },
  // Runs a requested pass inside the scene's render loop, which in WebXR is the session's own frame
  // loop, so builds keep up in VR. The animation frame requestBuild asks for covers a paused scene.
  tick: function () {
    this._runPass();
  },
  // Hides the room until the first pass that takes it, so it doesn't show before its walls.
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
  // Claims the portal's current openings, releases the ones it named before, and queues it. The released
  // openings' rooms rebuild, so each old hole fills in or goes to the next portal that claims it.
  updatePortal: function (portalEl, previous) {
    const current = openingsJoinedBy(portalEl);
    const released = openingsIn(previous).filter(openingEl => !current.includes(openingEl));
    for (const openingEl of released) releaseOpening(openingEl, portalEl, this.state);
    for (const roomEl of roomsHolding(released)) this.dirtyRooms.add(roomEl);
    for (const openingEl of current) claimOpening(openingEl, portalEl, this.state);

    this.queuePortal(portalEl);
  },
  // Releases the portal's openings and rebuilds their rooms, as solid wall where no other portal claims them.
  removePortal: function (portalEl) {
    for (const openingEl of openingsJoinedBy(portalEl)) releaseOpening(openingEl, portalEl, this.state);
    for (const roomEl of roomsOf(portalEl)) this.dirtyRooms.add(roomEl);

    this.dirtyPortals.delete(portalEl);
    this.loggedOf.delete(portalEl);
    this.requestBuild();
  },
  // The pass that follows emits room-building-complete, so listeners see the scene without the room.
  removeRoom: function (roomEl) {
    this.dirtyRooms.delete(roomEl);
    this.loggedOf.delete(roomEl);
    this.requestBuild();
  },
  // Forgets the opening's corners and queues its portal, which then finds that end missing, and its room.
  // The room is queued here because the opening no longer leads to it once it has left the document.
  removeOpening: function (openingEl) {
    this.state.cornersOf.delete(openingEl);
    this.state.problemOf.delete(openingEl);
    const portalEl = portalUsing(openingEl, this.state);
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
    const placedRooms = rooms.flatMap(roomEl => this._buildSafely(roomEl, () => {
      const problem = roomShapeProblem(roomEl);
      if (!problem) return placeRoom(roomEl, this.state);
      takeDownRoom(roomEl, this.state);
      this._logOnce(roomEl, [`${nameOf(roomEl)} was not built: ${problem}.`]);
      return null;
    }) ?? []);
    const builtRooms = placedRooms.flatMap(placed => this._buildSafely(placed.roomEl, () => {
      buildRoom(placed, this.state);
      return placed.roomEl;
    }) ?? []);
    for (const roomEl of rooms) this._show(roomEl);
    const builtPortals = portals.filter(portalEl => this._buildSafely(portalEl, () => this._buildPortal(portalEl)));
    this._recordPlaces(rooms, portals);
    for (const el of [...builtRooms, ...builtPortals]) this.loggedOf.delete(el);

    this.el.emit('room-building-complete', { rooms: builtRooms, portals: builtPortals });
  },
  // Builds the portal and returns whether it could, logging why it couldn't.
  _buildPortal: function (portalEl) {
    const problems = buildPortal(portalEl, this.state);
    if (problems.length === 0) return true;
    this._logOnce(portalEl, problems.map(problem => `${nameOf(portalEl)} was not built: ${problem}.`));
    return false;
  },
  // Returns what the step returns, or logs the error and returns null, so one bad element never stops the rest.
  _buildSafely: function (el, step) {
    try {
      return step();
    } catch (error) {
      this._logOnce(el, [`${nameOf(el)} failed to build and was skipped.`], error);
      return null;
    }
  },
  // Logs the messages unless they are the last ones logged for the element since it last built, so one that
  // stays broken while it moves doesn't fill the console.
  _logOnce: function (el, messages, error) {
    const key = [...messages, String(error)].join('\n');
    if (this.loggedOf.get(el) === key) return;
    this.loggedOf.set(el, key);
    const details = error === undefined ? [] : [error];
    for (const message of messages) console.error(message, el, ...details);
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
    return wallsOf(roomEl).flatMap(openingsOf).flatMap(openingEl => portalUsing(openingEl, this.state) ?? []);
  },
  // Shows a room the system hid, whether or not it could be built, since it may hold other things. A room
  // hidden by its own markup stays hidden.
  _show: function (roomEl) {
    if (!this.hiddenRooms.delete(roomEl)) return;
    roomEl.object3D.visible = true;
  },
  // Records where the pass left walls, and where rooms and portals first stood, for the movement checks.
  // It runs after the whole pass, so a portal on a wall is measured after the room turned that wall. Those
  // that couldn't be built are recorded too: a portal moved to where it fits then builds, and a room that
  // failed after moving its walls isn't tried again on every frame.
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
