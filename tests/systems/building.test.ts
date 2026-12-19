import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PortalEl, RoomEl } from '../../src/types/elements';
import { portalUsing } from '../../src/builders/helpers/claims';
import { wallsOf } from '../../src/builders/helpers/structure';
import { assertDefined } from '../../src/utils/assert';
import {
  immediateAnimationFrame, makeOpening, makeOpeningCorners, makePortal, makeRoom, makeRoomWithOpening, makeSquareRoom, makeSystem,
  makeWall
} from '../utils/mocks';

vi.mock('../../src/builders/room', () => ({
  buildRoom: vi.fn(),
  placeRoom: vi.fn((roomEl: RoomEl) => ({ roomEl, walls: [] })),
  roomShapeProblem: vi.fn(() => null),
  takeDownRoom: vi.fn()
}));
vi.mock('../../src/builders/portal', () => ({ buildPortal: vi.fn(() => []) }));

import { buildPortal as mockBuildPortal } from '../../src/builders/portal';
import {
  buildRoom as mockBuildRoom, placeRoom as mockPlaceRoom, roomShapeProblem as mockShapeProblem, takeDownRoom as mockTakeDownRoom
} from '../../src/builders/room';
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
      expect(portalUsing(near.openingEl, system.state)).toBe(portal);
      expect(portalUsing(far.openingEl, system.state)).toBe(portal);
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
      expect(portalUsing(near.openingEl, system.state)).toBeNull();
      expect(portalUsing(far.openingEl, system.state)).toBe(portal);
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

    it('leaves an opening with the portal that claimed it first, however often that one updates', () => {
      // Arrange
      const { system, near, far, portal } = makeLinkedPair();
      const second = makePortal({ from: near.openingEl });
      system.updatePortal(second, {});

      // Act
      system.updatePortal(portal, { from: near.openingEl, to: far.openingEl });

      // Assert
      expect(portalUsing(near.openingEl, system.state)).toBe(portal);
    });

    it('claims an opening once, however often the portal updates', () => {
      // Arrange
      const { system, near, far, portal } = makeLinkedPair();

      // Act
      system.updatePortal(portal, { from: near.openingEl, to: far.openingEl });

      // Assert
      expect(system.state.portalsOf.get(near.openingEl)).toEqual([portal]);
    });

    it('hands a released opening to the next portal that claims it', () => {
      // Arrange
      const { system, near, far, portal } = makeLinkedPair();
      const second = makePortal({ from: near.openingEl });
      system.updatePortal(second, {});
      Object.assign(assertDefined(portal.getAttribute('room-portal'), 'portal data'), { from: makeOpening() });

      // Act
      system.updatePortal(portal, { from: near.openingEl, to: far.openingEl });

      // Assert
      expect(portalUsing(near.openingEl, system.state)).toBe(second);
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
      expect(portalUsing(near.openingEl, system.state)).toBeNull();
      expect(portalUsing(far.openingEl, system.state)).toBeNull();
    });

    it('leaves an opening it was waiting for with the portal that uses it', () => {
      // Arrange
      const { system, near, portal } = makeLinkedPair();
      const second = makePortal({ from: near.openingEl });
      system.updatePortal(second, {});

      // Act
      system.removePortal(second);

      // Assert
      expect(portalUsing(near.openingEl, system.state)).toBe(portal);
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

    it.each([
      { failure: 'throws', fail: () => vi.mocked(mockBuildRoom).mockImplementationOnce(() => { throw new Error('bad wall'); }) },
      { failure: 'finds its shape wrong', fail: () => vi.mocked(mockShapeProblem).mockReturnValueOnce('it needs at least 3 walls') }
    ])('shows the room when its build $failure', ({ fail }) => {
      // Arrange
      vi.spyOn(console, 'error').mockImplementation(() => {});
      fail();
      const system = makeSystem();
      const room = makeSquareRoom();
      system.hideUntilBuilt(room);
      globalThis.requestAnimationFrame = immediateAnimationFrame();

      // Act
      system.queueRoom(room);

      // Assert
      expect(room.object3D.visible).toBe(true);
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

    it('takes down a room whose shape is wrong, says why and builds the rest', () => {
      // Arrange
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(mockShapeProblem).mockReturnValueOnce('it needs at least 3 walls');
      const system = makeSystem();
      const emit = vi.spyOn(system.el, 'emit');
      const [broken, fine] = [makeSquareRoom(), makeSquareRoom()];
      system.queueRoom(broken);
      system.queueRoom(fine);

      // Act
      system.tick();

      // Assert
      expect(mockTakeDownRoom).toHaveBeenCalledExactlyOnceWith(broken, system.state);
      expect(errorSpy).toHaveBeenCalledExactlyOnceWith('<a-room> was not built: it needs at least 3 walls.', broken);
      expect(vi.mocked(mockPlaceRoom).mock.calls.map(([roomEl]) => roomEl)).toEqual([fine]);
      expect(emit).toHaveBeenCalledExactlyOnceWith('room-building-complete', { rooms: [fine], portals: [] });
    });

    it('leaves a portal that could not be built out of room-building-complete', () => {
      // Arrange
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(mockBuildPortal).mockReturnValueOnce(['from matches no element']);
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

  describe('logging', () => {
    // Runs one pass over the portal for each list of problems its build returns, and returns what was logged.
    const logsFor = (passes: string[][], between: (system: ReturnType<typeof makeSystem>, portal: PortalEl) => void = () => {}) => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const system = makeSystem();
      const portal = makePortal();
      for (const problems of passes) {
        vi.mocked(mockBuildPortal).mockReturnValueOnce(problems);
        system.queuePortal(portal);
        system.tick();
        between(system, portal);
      }
      return errorSpy.mock.calls.map(([message]) => message as string);
    };

    it('names the portal by id and logs each of its problems', () => {
      // Arrange
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(mockBuildPortal).mockReturnValueOnce(['from matches no element', 'to matches no element']);
      const system = makeSystem();
      const portal = Object.assign(makePortal(), { id: 'my-portal' });
      system.queuePortal(portal);

      // Act
      system.tick();

      // Assert
      expect(errorSpy.mock.calls).toEqual([
        ['#my-portal was not built: from matches no element.', portal],
        ['#my-portal was not built: to matches no element.', portal]
      ]);
    });

    it('logs a problem once while it lasts', () => {
      expect(logsFor([['from matches no element'], ['from matches no element']])).toHaveLength(1);
    });

    it('logs again when the problem changes', () => {
      expect(logsFor([['from matches no element'], ['to matches no element']])).toHaveLength(2);
    });

    it('logs a problem that returns after a build', () => {
      expect(logsFor([['from matches no element'], [], ['from matches no element']])).toHaveLength(2);
    });

    it('logs the problem of a portal removed and added again', () => {
      const logs = logsFor([['from matches no element'], ['from matches no element']], (system, portal) => {
        system.removePortal(portal);
        system.tick();
      });

      expect(logs).toHaveLength(2);
    });

    it('logs a room that keeps throwing the same error once', () => {
      // Arrange
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const system = makeSystem();
      const room = makeSquareRoom();

      // Act
      for (let pass = 0; pass < 2; pass++) {
        vi.mocked(mockBuildRoom).mockImplementationOnce(() => {
          throw new Error('bad wall');
        });
        system.queueRoom(room);
        system.tick();
      }

      // Assert
      expect(errorSpy).toHaveBeenCalledOnce();
    });

    it('logs the problem of a room removed and added again', () => {
      // Arrange
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const system = makeSystem();
      const room = makeSquareRoom();

      // Act
      for (let pass = 0; pass < 2; pass++) {
        vi.mocked(mockShapeProblem).mockReturnValueOnce('it needs at least 3 walls');
        system.queueRoom(room);
        system.tick();
        system.removeRoom(room);
      }

      // Assert
      expect(errorSpy).toHaveBeenCalledTimes(2);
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
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(mockBuildPortal).mockReturnValueOnce(['from matches no element']);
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

    it('is false after a build moved the wall and then failed, so the room isn\'t tried again', () => {
      // Arrange
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const system = makeSystem();
      const room = makeSquareRoom();
      const wall = assertDefined(wallsOf(room)[0], 'wall');
      system.queueRoom(room);
      system.tick();
      vi.mocked(mockBuildRoom).mockImplementationOnce(() => {
        wall.object3D.position.x = 1;
        throw new Error('bad wall');
      });

      // Act
      system.queueRoom(room);
      system.tick();

      // Assert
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
