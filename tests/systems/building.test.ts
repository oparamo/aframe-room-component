import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { RoomEl } from '../../src/types/elements';
import { wallsOf } from '../../src/builders/helpers/structure';
import { assertDefined } from '../../src/utils/assert';
import {
  immediateAnimationFrame, makeOpening, makeOpeningCorners, makePortal, makeRoom, makeRoomWithOpening, makeSquareRoom, makeSystem,
  makeWall
} from '../utils/mocks';

vi.mock('../../src/builders/room', () => ({
  buildRoom: vi.fn(),
  placeRoom: vi.fn((roomEl: RoomEl) => ({ roomEl, walls: [] }))
}));
vi.mock('../../src/builders/portal', () => ({ buildPortal: vi.fn(() => true) }));

import { buildPortal as mockBuildPortal } from '../../src/builders/portal';
import { buildRoom as mockBuildRoom, placeRoom as mockPlaceRoom } from '../../src/builders/room';
import '../../src/systems/building';

// The room as the mocked placeRoom hands it on to buildRoom.
const placed = (roomEl: RoomEl) => ({ roomEl, walls: [] });

beforeEach(() => {
  vi.clearAllMocks();
  globalThis.requestAnimationFrame = vi.fn();
});

// Two rooms joined by a portal the system has linked, as the portal's first update leaves them.
const makeLinkedPair = () => {
  const system = makeSystem();
  const near = makeRoomWithOpening();
  const far = makeRoomWithOpening();
  const portal = makePortal({ from: near.openingEl, to: far.openingEl });
  system.updatePortal(portal, {});
  vi.mocked(globalThis.requestAnimationFrame).mockClear();
  system.tick();
  vi.clearAllMocks();
  return { system, near, far, portal };
};

describe('room-building system', () => {
  describe('init', () => {
    it('starts with nothing pending or dirty', () => {
      // Act
      const system = makeSystem();

      // Assert
      expect(system.buildPending).toBe(false);
      expect(system.dirtyRooms.size).toBe(0);
      expect(system.dirtyPortals.size).toBe(0);
    });
  });

  describe('queueRoom', () => {
    it('adds the room to dirtyRooms', () => {
      // Arrange
      const system = makeSystem();
      const room = makeSquareRoom();

      // Act
      system.queueRoom(room);

      // Assert
      expect(system.dirtyRooms.has(room)).toBe(true);
    });

    it('schedules a build', () => {
      // Arrange
      const system = makeSystem();

      // Act
      system.queueRoom(makeSquareRoom());

      // Assert
      expect(globalThis.requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('does not schedule a second build if one is already pending', () => {
      // Arrange
      const system = makeSystem();

      // Act
      system.queueRoom(makeSquareRoom());
      system.queueRoom(makeSquareRoom());

      // Assert
      expect(globalThis.requestAnimationFrame).toHaveBeenCalledOnce();
    });
  });

  describe('queuePortal', () => {
    it('adds the portal to dirtyPortals', () => {
      // Arrange
      const system = makeSystem();
      const portal = makePortal();

      // Act
      system.queuePortal(portal);

      // Assert
      expect(system.dirtyPortals.has(portal)).toBe(true);
    });

    it('schedules a build', () => {
      // Arrange
      const system = makeSystem();

      // Act
      system.queuePortal(makePortal());

      // Assert
      expect(globalThis.requestAnimationFrame).toHaveBeenCalledOnce();
    });
  });

  describe('updatePortal', () => {
    it('links the portal to both of its openings', () => {
      // Act
      const { system, near, far, portal } = makeLinkedPair();

      // Assert
      expect(system.state.portalOf.get(near.openingEl)).toBe(portal);
      expect(system.state.portalOf.get(far.openingEl)).toBe(portal);
    });

    it('queues the portal', () => {
      // Arrange
      const system = makeSystem();
      const portal = makePortal();

      // Act
      system.updatePortal(portal, {});

      // Assert
      expect(system.dirtyPortals.has(portal)).toBe(true);
      expect(globalThis.requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('releases the openings it joined before', () => {
      // Arrange
      const { system, near, far, portal } = makeLinkedPair();
      const previous = { from: near.openingEl, to: far.openingEl };
      Object.assign(assertDefined(portal.getAttribute('room-portal'), 'portal data'), { from: makeOpening() });

      // Act
      system.updatePortal(portal, previous);

      // Assert
      expect(system.state.portalOf.has(near.openingEl)).toBe(false);
      expect(system.state.portalOf.get(far.openingEl)).toBe(portal);
    });

    it('queues the rooms of the openings it released, so their holes fill in', () => {
      // Arrange
      const { system, near, far, portal } = makeLinkedPair();
      Object.assign(assertDefined(portal.getAttribute('room-portal'), 'portal data'), { from: makeOpening() });

      // Act
      system.updatePortal(portal, { from: near.openingEl, to: far.openingEl });

      // Assert
      expect([...system.dirtyRooms]).toEqual([near.roomEl]);
    });

    it('leaves an opening another portal has taken since', () => {
      // Arrange
      const { system, near, far, portal } = makeLinkedPair();
      const other = makePortal({ from: near.openingEl });
      system.updatePortal(other, {});
      Object.assign(assertDefined(portal.getAttribute('room-portal'), 'portal data'), { from: makeOpening() });

      // Act
      system.updatePortal(portal, { from: near.openingEl, to: far.openingEl });

      // Assert
      expect(system.state.portalOf.get(near.openingEl)).toBe(other);
    });
  });

  describe('removePortal', () => {
    it('queues the connected rooms and schedules a build', () => {
      // Arrange
      const { system, near, far, portal } = makeLinkedPair();

      // Act
      system.removePortal(portal);

      // Assert
      expect([...system.dirtyRooms]).toEqual([near.roomEl, far.roomEl]);
      expect(globalThis.requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('unlinks its openings, so they build as solid wall', () => {
      // Arrange
      const { system, near, far, portal } = makeLinkedPair();

      // Act
      system.removePortal(portal);

      // Assert
      expect(system.state.portalOf.has(near.openingEl)).toBe(false);
      expect(system.state.portalOf.has(far.openingEl)).toBe(false);
    });

    it('drops a portal whose component data is gone', () => {
      // Arrange
      const system = makeSystem();
      const portal = makePortal();
      system.queuePortal(portal);
      vi.spyOn(portal, 'getAttribute').mockReturnValue(null);

      // Act
      system.removePortal(portal);

      // Assert
      expect(system.dirtyPortals.has(portal)).toBe(false);
    });

    it('drops the portal from the next build', () => {
      // Arrange
      const system = makeSystem();
      const portal = makePortal();
      system.queuePortal(portal);

      // Act
      system.removePortal(portal);

      // Assert
      expect(system.dirtyPortals.has(portal)).toBe(false);
    });
  });

  describe('removeRoom', () => {
    it('drops the room from the next build', () => {
      // Arrange
      const system = makeSystem();
      const room = makeSquareRoom();
      system.queueRoom(room);

      // Act
      system.removeRoom(room);

      // Assert
      expect(system.dirtyRooms.has(room)).toBe(false);
    });

    it('runs a pass, whose room-building-complete lets room-collision drop the room', () => {
      // Arrange
      globalThis.requestAnimationFrame = immediateAnimationFrame();
      const system = makeSystem();
      const emit = vi.spyOn(system.el, 'emit');

      // Act
      system.removeRoom(makeSquareRoom());

      // Assert
      expect(emit).toHaveBeenCalledExactlyOnceWith('room-building-complete', { rooms: [], portals: [] });
    });
  });

  describe('removeOpening', () => {
    it('forgets the opening\'s corners and problem and queues its portal and room', () => {
      // Arrange
      const { system, near, portal } = makeLinkedPair();
      system.state.cornersOf.set(near.openingEl, makeOpeningCorners({ x: 0, width: 1, height: 2 }));
      system.state.problemOf.set(near.openingEl, 'is wider than its wall');

      // Act
      system.removeOpening(near.openingEl);

      // Assert
      expect(system.state.cornersOf.has(near.openingEl)).toBe(false);
      expect(system.state.problemOf.has(near.openingEl)).toBe(false);
      expect([...system.dirtyPortals]).toEqual([portal]);
      expect([...system.dirtyRooms]).toEqual([near.roomEl]);
    });

    it('queues only the portal when its wall has already left the room', () => {
      // Arrange: A-Frame clears the wall's parentEl before it removes the opening
      const { system, near, portal } = makeLinkedPair();
      Object.assign(near.openingEl.parentEl, { parentEl: null });

      // Act
      system.removeOpening(near.openingEl);

      // Assert
      expect([...system.dirtyPortals]).toEqual([portal]);
      expect(system.dirtyRooms.size).toBe(0);
    });

    it('queues nothing for an opening without a portal', () => {
      // Arrange
      const system = makeSystem();

      // Act
      system.removeOpening(makeOpening());

      // Assert
      expect(system.dirtyPortals.size).toBe(0);
    });
  });

  describe('hideUntilBuilt', () => {
    it('hides the room, then shows it once it has built', () => {
      // Arrange
      const system = makeSystem();
      const room = makeSquareRoom();
      system.hideUntilBuilt(room);
      const hidden = room.object3D.visible;
      globalThis.requestAnimationFrame = immediateAnimationFrame();

      // Act
      system.queueRoom(room);

      // Assert
      expect(hidden).toBe(false);
      expect(room.object3D.visible).toBe(true);
    });

    it('keeps a room hidden while its build fails', () => {
      // Arrange
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(mockBuildRoom).mockImplementationOnce(() => {
        throw new Error('bad wall');
      });
      const system = makeSystem();
      const room = makeSquareRoom();
      system.hideUntilBuilt(room);
      globalThis.requestAnimationFrame = immediateAnimationFrame();

      // Act
      system.queueRoom(room);

      // Assert
      expect(room.object3D.visible).toBe(false);
    });
  });

  describe('tick', () => {
    it('runs a pending pass', () => {
      // Arrange
      const system = makeSystem();
      const room = makeSquareRoom();
      system.queueRoom(room);

      // Act
      system.tick();

      // Assert
      expect(mockBuildRoom).toHaveBeenCalledExactlyOnceWith(placed(room), system.state);
    });

    it('leaves nothing for the animation frame once it has taken the pass', () => {
      // Arrange
      const system = makeSystem();
      system.queueRoom(makeSquareRoom());
      system.tick();
      const [[frame]] = vi.mocked(globalThis.requestAnimationFrame).mock.calls as [[FrameRequestCallback]];

      // Act
      frame(0);

      // Assert
      expect(mockBuildRoom).toHaveBeenCalledOnce();
    });
  });

  describe('the build pass', () => {
    it('builds each dirty room with the build state', () => {
      // Arrange
      globalThis.requestAnimationFrame = immediateAnimationFrame();
      const system = makeSystem();
      const room = makeSquareRoom();

      // Act
      system.queueRoom(room);

      // Assert
      expect(mockBuildRoom).toHaveBeenCalledWith(placed(room), system.state);
    });

    it('leaves alone the visibility of a room it did not hide', () => {
      // Arrange
      globalThis.requestAnimationFrame = immediateAnimationFrame();
      const system = makeSystem();
      const room = makeSquareRoom();
      room.object3D.visible = false;

      // Act
      system.queueRoom(room);

      // Assert
      expect(room.object3D.visible).toBe(false);
    });

    it.each([
      { gone: 'left the document', leave: (room: ReturnType<typeof makeSquareRoom>) => Object.assign(room, { isConnected: false }) },
      { gone: 'lost its room component', leave: (room: ReturnType<typeof makeSquareRoom>) => Object.assign(room, { components: {} }) }
    ])('skips a room that has $gone', ({ leave }) => {
      // Arrange
      const system = makeSystem();
      const room = makeSquareRoom();
      system.queueRoom(room);
      leave(room);

      // Act
      system.tick();

      // Assert
      expect(mockBuildRoom).not.toHaveBeenCalled();
    });

    it('logs a room whose build throws and still builds the rest', () => {
      // Arrange
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const error = new Error('bad wall');
      vi.mocked(mockBuildRoom).mockImplementationOnce(() => {
        throw error;
      });
      const system = makeSystem();
      const [broken, fine] = [makeSquareRoom(), makeSquareRoom()];
      const portal = makePortal();
      system.queueRoom(broken);
      system.queueRoom(fine);
      system.queuePortal(portal);

      // Act
      system.tick();

      // Assert
      expect(errorSpy).toHaveBeenCalledExactlyOnceWith('<a-room> failed to build and was skipped.', broken, error);
      expect(mockBuildRoom).toHaveBeenLastCalledWith(placed(fine), system.state);
      expect(mockBuildPortal).toHaveBeenCalledWith(portal, system.state);
    });

    it('logs a room that could not be placed and does not build it', () => {
      // Arrange
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const error = new Error('bad wall');
      vi.mocked(mockPlaceRoom).mockImplementationOnce(() => {
        throw error;
      });
      const system = makeSystem();
      const room = makeSquareRoom();
      system.queueRoom(room);

      // Act
      system.tick();

      // Assert
      expect(errorSpy).toHaveBeenCalledExactlyOnceWith('<a-room> failed to build and was skipped.', room, error);
      expect(mockBuildRoom).not.toHaveBeenCalled();
    });

    it('lists the rooms and portals it built in room-building-complete', () => {
      // Arrange
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(mockBuildRoom).mockImplementationOnce(() => {
        throw new Error('bad wall');
      });
      const system = makeSystem();
      const emit = vi.spyOn(system.el, 'emit');
      const [broken, fine] = [makeSquareRoom(), makeSquareRoom()];
      const portal = makePortal();
      system.queueRoom(broken);
      system.queueRoom(fine);
      system.queuePortal(portal);

      // Act
      system.tick();

      // Assert
      expect(emit).toHaveBeenCalledExactlyOnceWith('room-building-complete', { rooms: [fine], portals: [portal] });
    });

    it('leaves a portal that could not be built out of room-building-complete', () => {
      // Arrange
      vi.mocked(mockBuildPortal).mockReturnValueOnce(false);
      const system = makeSystem();
      const emit = vi.spyOn(system.el, 'emit');
      const [broken, fine] = [makePortal(), makePortal()];
      system.queuePortal(broken);
      system.queuePortal(fine);

      // Act
      system.tick();

      // Assert
      expect(emit).toHaveBeenCalledExactlyOnceWith('room-building-complete', { rooms: [], portals: [fine] });
    });

    it('starts the next pass clean after a build throws', () => {
      // Arrange
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(mockBuildRoom).mockImplementationOnce(() => {
        throw new Error('bad wall');
      });
      const system = makeSystem();
      system.queueRoom(makeSquareRoom());

      // Act
      system.tick();

      // Assert
      expect(system.dirtyRooms.size).toBe(0);
      expect(system.buildPending).toBe(false);
    });

    it('builds each dirty portal with the build state', () => {
      // Arrange
      globalThis.requestAnimationFrame = immediateAnimationFrame();
      const system = makeSystem();
      const portal = makePortal();

      // Act
      system.queuePortal(portal);

      // Assert
      expect(mockBuildPortal).toHaveBeenCalledWith(portal, system.state);
    });

    it('clears dirty sets and resets the scheduled flag after flush', () => {
      // Arrange
      globalThis.requestAnimationFrame = immediateAnimationFrame();
      const system = makeSystem();

      // Act
      system.queueRoom(makeSquareRoom());

      // Assert
      expect(system.dirtyRooms.size).toBe(0);
      expect(system.dirtyPortals.size).toBe(0);
      expect(system.buildPending).toBe(false);
    });

    it('allows a new build to be scheduled after a flush completes', () => {
      // Arrange
      globalThis.requestAnimationFrame = immediateAnimationFrame();
      const system = makeSystem();

      // Act
      system.queueRoom(makeSquareRoom());
      system.queueRoom(makeSquareRoom());

      // Assert
      expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(2);
    });
  });

  describe('what a pass includes', () => {
    const placedRooms = () => vi.mocked(mockPlaceRoom).mock.calls.map(([roomEl]) => roomEl);
    const builtPortals = () => vi.mocked(mockBuildPortal).mock.calls.map(([portalEl]) => portalEl);

    it('takes a queued portal\'s rooms, the other portals in them, and the rooms those lead to', () => {
      // Arrange: the middle room's wall holds an opening to the near room and one to the far room
      const system = makeSystem();
      const [near, far] = [makeRoomWithOpening(), makeRoomWithOpening()];
      const [toNear, toFar] = [makeOpening(), makeOpening()];
      const middle = makeRoom([makeWall({ openings: [toNear, toFar] }), makeWall({ x: 5 }), makeWall({ z: 5 })]);
      const queued = makePortal({ from: near.openingEl, to: toNear });
      const other = makePortal({ from: toFar, to: far.openingEl });
      for (const portalEl of [queued, other]) system.updatePortal(portalEl, {});
      system.tick();
      vi.clearAllMocks();

      // Act
      system.queuePortal(queued);
      system.tick();

      // Assert
      expect(placedRooms()).toEqual([near.roomEl, middle, far.roomEl]);
      expect(builtPortals()).toEqual([queued, other]);
    });

    it('places every room before it builds any', () => {
      // Arrange
      const { system, portal } = makeLinkedPair();

      // Act
      system.queuePortal(portal);
      system.tick();

      // Assert
      const lastPlaced = Math.max(...vi.mocked(mockPlaceRoom).mock.invocationCallOrder);
      const firstBuilt = Math.min(...vi.mocked(mockBuildRoom).mock.invocationCallOrder);
      expect(placedRooms()).toHaveLength(2);
      expect(lastPlaced).toBeLessThan(firstBuilt);
    });

    it('takes no room for an end that is not an opening in a room', () => {
      // Arrange
      const system = makeSystem();
      const portal = makePortal({ from: makeWall(), to: makeOpening() });

      // Act
      system.queuePortal(portal);
      system.tick();

      // Assert
      expect(placedRooms()).toEqual([]);
      expect(builtPortals()).toEqual([portal]);
    });
  });

  describe('noticeMove', () => {
    it('is false before the first build', () => {
      // Arrange
      const system = makeSystem();
      const room = makeSquareRoom();
      room.object3D.position.x = 1;
      room.object3D.updateMatrixWorld();

      // Act / Assert
      expect(system.noticeMove(room)).toBe(false);
    });

    it('is false when the room has not moved since it was built', () => {
      // Arrange
      globalThis.requestAnimationFrame = immediateAnimationFrame();
      const system = makeSystem();
      const room = makeSquareRoom();
      system.queueRoom(room);

      // Act / Assert
      expect(system.noticeMove(room)).toBe(false);
    });

    it('is true once the room has moved since it was built', () => {
      // Arrange
      globalThis.requestAnimationFrame = immediateAnimationFrame();
      const system = makeSystem();
      const room = makeSquareRoom();
      system.queueRoom(room);
      room.object3D.position.x = 1;
      room.object3D.updateMatrixWorld();

      // Act / Assert
      expect(system.noticeMove(room)).toBe(true);
    });

    it('is true on every frame of a move and false once it ends', () => {
      // Arrange
      const system = makeSystem();
      const room = makeSquareRoom();
      system.queueRoom(room);
      system.tick();

      // Act: each frame renders the room where the last one put it, then moves and rebuilds it
      const noticed = [1, 2, 3, 3, 3].map((x) => {
        room.object3D.updateMatrixWorld();
        const moved = system.noticeMove(room);
        room.object3D.position.x = x;
        if (moved) system.queueRoom(room);
        system.tick();
        return moved;
      });

      // Assert: the first frame renders the unmoved room, and the fourth the end of the move
      expect(noticed).toEqual([false, true, true, true, false]);
    });

    it('is true once a portal that could not be built has moved', () => {
      // Arrange
      vi.mocked(mockBuildPortal).mockReturnValueOnce(false);
      const system = makeSystem();
      const portal = makePortal();
      system.queuePortal(portal);
      system.tick();
      portal.object3D.position.x = 1;
      portal.object3D.updateMatrixWorld();

      // Act / Assert
      expect(system.noticeMove(portal)).toBe(true);
    });

    it('measures a portal after the pass, so a wall the pass turned does not count as a move', () => {
      // Arrange: the room build turns the wall the portal hangs on, in the same pass as the portal
      const system = makeSystem();
      const portal = makePortal({ at: { x: 1 } });
      const wall = makeWall({ others: [portal] });
      const room = makeRoom([wall, makeWall({ x: 5 }), makeWall({ x: 5, z: 5 })]);
      vi.mocked(mockBuildRoom).mockImplementationOnce(() => {
        wall.object3D.rotation.y = 1;
      });
      system.queuePortal(portal);
      system.queueRoom(room);
      const [[pass]] = vi.mocked(globalThis.requestAnimationFrame).mock.calls as [[FrameRequestCallback]];
      pass(0);

      // Act: the next frame renders, updating every world matrix
      room.object3D.updateMatrixWorld(true);

      // Assert
      expect(system.noticeMove(portal)).toBe(false);
    });
  });

  describe('hasWallMoved', () => {
    it('is false before the first build', () => {
      // Arrange
      const system = makeSystem();
      const wall = assertDefined(wallsOf(makeSquareRoom())[0], 'wall');

      // Act / Assert
      expect(system.hasWallMoved(wall)).toBe(false);
    });

    it('is true once a wall has moved within its room since the room was built', () => {
      // Arrange
      globalThis.requestAnimationFrame = immediateAnimationFrame();
      const system = makeSystem();
      const room = makeSquareRoom();
      system.queueRoom(room);
      const [moved, still] = wallsOf(room);
      assertDefined(moved, 'wall').object3D.position.x = 1;

      // Act / Assert
      expect(system.hasWallMoved(assertDefined(moved, 'wall'))).toBe(true);
      expect(system.hasWallMoved(assertDefined(still, 'wall'))).toBe(false);
    });
  });
});
