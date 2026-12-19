import { describe, it, expect, vi, afterEach } from 'vitest';
import type { BuildState, RoomEl, WallEl } from '../../src/types/elements';
import { capOf, wallsOf } from '../../src/builders/helpers/structure';
import { buildRoom, placeRoom, roomShapeProblem, takeDownRoom } from '../../src/builders/room';
import { assertDefined } from '../../src/utils/assert';
import { meshOf, worldCenter, worldNormals } from '../utils/meshes';
import {
  makeBuildState, makeOpening, makePortal, makeRoom, makeSquareRoom, makeTransformedRoom, makeWall
} from '../utils/mocks';

afterEach(() => vi.restoreAllMocks());

const floorOf = (room: Parameters<typeof capOf>[0]) => assertDefined(capOf(room, 'floor'), 'floor');
const firstWallOf = (room: Parameters<typeof wallsOf>[0]) => assertDefined(wallsOf(room)[0], 'first wall');

// Places and builds one room, as a pass does when nothing else is queued.
const placeAndBuild = (roomEl: RoomEl, state: BuildState) => {
  buildRoom(placeRoom(roomEl, state), state);
};

// A square room whose first wall holds an opening for a window 1 m wide, with its sill at 0.5 m. The
// opening at the window's other end already has its corners.
const makeWindowRoom = () => {
  const [openingEl, farEl] = [makeOpening(), makeOpening()];
  const portalEl = makePortal({ from: openingEl, to: farEl, at: { x: 2.5 }, height: 1, floorHeight: 0.5 });
  const room = makeRoom([makeWall({ openings: [openingEl] }), makeWall({ x: 5 }), makeWall({ x: 5, z: 5 }), makeWall({ z: 5 })]);
  return { room, openingEl, farEl, portalEl, state: makeBuildState({ links: [[openingEl, portalEl], [farEl, portalEl]], placed: [farEl] }) };
};

const triangleCount = (room: RoomEl) => assertDefined(meshOf(firstWallOf(room)).geometry.getIndex(), 'wall index').count / 3;

describe('buildRoom', () => {
  describe('with implicit wall positions', () => {
    it('creates a mesh on each wall', () => {
      // Arrange
      const room = makeSquareRoom();

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      for (const wall of wallsOf(room)) {
        expect(meshOf(wall).geometry.getAttribute('position').count).toBeGreaterThan(0);
      }
    });

    it('creates a mesh for the floor', () => {
      // Arrange
      const room = makeSquareRoom();

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect(meshOf(floorOf(room))).toBeDefined();
    });

    it('creates a mesh for the ceiling', () => {
      // Arrange
      const room = makeSquareRoom();

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect(meshOf(assertDefined(capOf(room, 'ceiling'), 'ceiling'))).toBeDefined();
    });

    it('turns the last wall to run back to the first wall', () => {
      // Arrange: the last wall's corner is (0, 0, 5) and the first wall's is (0, 0, 0)
      const room = makeSquareRoom();

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert: running toward -z means a quarter turn
      expect(wallsOf(room).at(-1)?.object3D.rotation.y).toBeCloseTo(Math.PI / 2);
    });
  });

  describe('wall facing', () => {
    const SQUARE: [number, number][] = [[0, 0], [5, 0], [5, 5], [0, 5]];
    const roomCenter = new THREE.Vector3(2.5, 0, 2.5);

    // Whether each wall's front faces the middle of the room.
    const facesCenter = (wallEl: WallEl) => {
      const mesh = meshOf(wallEl);
      const toCenter = roomCenter.clone().sub(worldCenter(mesh)).setY(0);
      return new THREE.Vector3(...assertDefined(worldNormals(mesh)[0], 'wall normal')).dot(toCenter) > 0;
    };

    it.each([
      { outside: false, corners: SQUARE, inward: true },
      { outside: false, corners: SQUARE.toReversed(), inward: true },
      { outside: true, corners: SQUARE, inward: false },
      { outside: true, corners: SQUARE.toReversed(), inward: false }
    ])('faces walls inward=$inward when outside=$outside, corners $corners', ({ outside, corners, inward }) => {
      // Arrange
      const room = makeRoom(corners.map(([x, z]) => makeWall({ x, z })), { outside });

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect(wallsOf(room).map(facesCenter)).toEqual(Array(corners.length).fill(inward));
    });
  });

  describe('with width/length shorthand', () => {
    it('positions the four walls to match width and length', () => {
      // Arrange
      const room = makeRoom([makeWall(), makeWall(), makeWall(), makeWall()], { width: 4, length: 6 });

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect(wallsOf(room).map(wall => [wall.object3D.position.x, wall.object3D.position.z])).toEqual([[0, 0], [4, 0], [4, 6], [0, 6]]);
    });
  });

  describe('outside room', () => {
    it('keeps each wall at the same corner when a width/length room is rebuilt', () => {
      // Arrange
      const room = makeRoom([makeWall(), makeWall(), makeWall(), makeWall()], { width: 4, length: 6, outside: true });
      const corners = () => wallsOf(room).map(wall => ({ x: wall.object3D.position.x, z: wall.object3D.position.z }));
      placeAndBuild(room, makeBuildState());
      const firstBuild = corners();

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect(corners()).toEqual(firstBuild);
    });
  });

  describe('cap corners', () => {
    it('lifts each ceiling corner to its own wall height', () => {
      // Arrange
      const walls = [
        makeWall({ height: 2 }),
        makeWall({ x: 4, height: 2 }),
        makeWall({ x: 4, z: 4, height: 4 }),
        makeWall({ z: 4, y: 1, height: 2 })
      ];
      const room = makeRoom(walls);

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      const pos = meshOf(assertDefined(capOf(room, 'ceiling'), 'ceiling')).geometry.getAttribute('position');
      const heights = Array.from({ length: pos.count }, (_, i) => [pos.getX(i), pos.getY(i), pos.getZ(i)]);
      expect(heights).toEqual(expect.arrayContaining([[0, 2, 0], [4, 2, 0], [4, 4, 4], [0, 3, 4]]));
    });
  });

  describe('openings', () => {
    it('records the corners of an opening with a portal', () => {
      // Arrange
      const { room, openingEl, state } = makeWindowRoom();

      // Act
      placeAndBuild(room, state);

      // Assert: left bottom, left top, right bottom, right top, on the wall at z = 0
      expect(state.cornersOf.get(openingEl)?.map(corner => corner.toArray())).toEqual([
        [2, 0.5, 0], [2, 1.5, 0], [3, 0.5, 0], [3, 1.5, 0]
      ]);
    });

    it('drops the corners once the opening has no portal', () => {
      // Arrange
      const { room, openingEl, state } = makeWindowRoom();
      placeAndBuild(room, state);
      state.portalsOf.delete(openingEl);

      // Act
      placeAndBuild(room, state);

      // Assert
      expect(state.cornersOf.has(openingEl)).toBe(false);
    });
  });

  describe('openings that can\'t be cut', () => {
    // A square room whose first wall, 5 m long, holds the openings.
    const makeRoomWithOpenings = (openings: ReturnType<typeof makeOpening>[]) =>
      makeRoom([makeWall({ openings }), makeWall({ x: 5 }), makeWall({ x: 5, z: 5 }), makeWall({ z: 5 })]);

    it('leaves an opening wider than its wall solid and records why', () => {
      // Arrange
      const openingEl = makeOpening();
      const room = makeRoomWithOpenings([openingEl]);
      const state = makeBuildState({ links: [[openingEl, makePortal({ at: { x: 2.5 }, width: 6 })]] });

      // Act
      placeAndBuild(room, state);

      // Assert: a solid wall is two triangles
      expect(state.cornersOf.has(openingEl)).toBe(false);
      expect(state.problemOf.get(openingEl)).toBe('is wider than its wall');
      expect(triangleCount(room)).toBe(2);
    });

    it('leaves a window whose sill is above its wall top solid and records why', () => {
      // Arrange: the walls are 3 m high
      const openingEl = makeOpening();
      const room = makeRoomWithOpenings([openingEl]);
      const state = makeBuildState({ links: [[openingEl, makePortal({ at: { x: 2.5 }, floorHeight: 3.5 })]] });

      // Act
      placeAndBuild(room, state);

      // Assert
      expect(state.cornersOf.has(openingEl)).toBe(false);
      expect(state.problemOf.get(openingEl)).toBe('has no height below its wall\'s top');
      expect(triangleCount(room)).toBe(2);
    });

    it('skips the later of two overlapping openings in markup', () => {
      // Arrange
      const [first, second] = [makeOpening(), makeOpening()];
      const room = makeRoomWithOpenings([first, second]);
      const state = makeBuildState({
        links: [[first, makePortal({ at: { x: 2.5 } })], [second, makePortal({ at: { x: 2.8 } })]]
      });

      // Act
      placeAndBuild(room, state);

      // Assert
      expect(state.cornersOf.has(first)).toBe(true);
      expect(state.problemOf.has(first)).toBe(false);
      expect(state.cornersOf.has(second)).toBe(false);
      expect(state.problemOf.get(second)).toBe('overlaps an earlier opening on its wall');
    });

    it.each([
      { end: 'has no corners', breakEnd: ({ state, farEl }: ReturnType<typeof makeWindowRoom>) => state.cornersOf.delete(farEl) },
      {
        end: 'matches nothing',
        breakEnd: ({ state, openingEl }: ReturnType<typeof makeWindowRoom>) =>
          state.portalsOf.set(openingEl, [makePortal({ from: openingEl, to: null, at: { x: 2.5 } })])
      },
      {
        end: 'is used by another portal',
        breakEnd: ({ state, farEl, portalEl }: ReturnType<typeof makeWindowRoom>) => state.portalsOf.set(farEl, [makePortal(), portalEl])
      }
    ])('leaves an opening that fits solid when its portal\'s other end $end', ({ breakEnd }) => {
      // Arrange
      const windowRoom = makeWindowRoom();
      const { room, openingEl, state } = windowRoom;
      breakEnd(windowRoom);

      // Act
      placeAndBuild(room, state);

      // Assert
      expect(state.problemOf.has(openingEl)).toBe(false);
      expect(triangleCount(room)).toBe(2);
    });

    it('cuts an opening when both of its portal\'s ends have corners', () => {
      // Arrange
      const { room, state } = makeWindowRoom();

      // Act
      placeAndBuild(room, state);

      // Assert: a window splits the wall's face into more than a solid wall's two triangles
      expect(triangleCount(room)).toBeGreaterThan(2);
    });

    it('records no corners for a room that fails partway, so no portal joins it', () => {
      // Arrange: the last wall has lost its data
      const { room, openingEl, state } = makeWindowRoom();
      placeRoom(room, state);
      vi.spyOn(assertDefined(wallsOf(room)[3], 'last wall'), 'getAttribute').mockReturnValue(null);

      // Act
      const place = () => placeRoom(room, state);

      // Assert
      expect(place).toThrow();
      expect(state.cornersOf.has(openingEl)).toBe(false);
    });

    it('cuts the opening and forgets its problem once it fits', () => {
      // Arrange
      const openingEl = makeOpening();
      const room = makeRoomWithOpenings([openingEl]);
      const state = makeBuildState({ links: [[openingEl, makePortal({ at: { x: 2.5 }, width: 6 })]] });
      placeAndBuild(room, state);
      state.portalsOf.set(openingEl, [makePortal({ at: { x: 2.5 } })]);

      // Act
      placeAndBuild(room, state);

      // Assert
      expect(state.cornersOf.has(openingEl)).toBe(true);
      expect(state.problemOf.has(openingEl)).toBe(false);
    });
  });

  describe('rebuilding', () => {
    it('keeps the wall and floor geometry when nothing changed', () => {
      // Arrange
      const room = makeSquareRoom();
      placeAndBuild(room, makeBuildState());
      const [wallGeom, floorGeom] = [meshOf(firstWallOf(room)).geometry, meshOf(floorOf(room)).geometry];
      const disposed = vi.fn();
      wallGeom.addEventListener('dispose', disposed);
      floorGeom.addEventListener('dispose', disposed);

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect([meshOf(firstWallOf(room)).geometry, meshOf(floorOf(room)).geometry]).toEqual([wallGeom, floorGeom]);
      expect(disposed).not.toHaveBeenCalled();
    });

    it('keeps the mesh and frees the old geometry when a corner moves', () => {
      // Arrange
      const room = makeSquareRoom();
      placeAndBuild(room, makeBuildState());
      const [wallMesh, floorMesh] = [meshOf(firstWallOf(room)), meshOf(floorOf(room))];
      const [wallGeom, floorGeom] = [wallMesh.geometry, floorMesh.geometry];
      const disposed = vi.fn();
      wallGeom.addEventListener('dispose', disposed);
      floorGeom.addEventListener('dispose', disposed);

      // Act: the second wall starts 1 m further along x, so the first wall and the floor grow
      assertDefined(wallsOf(room)[1], 'second wall').object3D.position.x += 1;
      placeAndBuild(room, makeBuildState());

      // Assert
      expect([meshOf(firstWallOf(room)), meshOf(floorOf(room))]).toEqual([wallMesh, floorMesh]);
      expect(wallMesh.geometry).not.toBe(wallGeom);
      expect(floorMesh.geometry).not.toBe(floorGeom);
      expect(disposed).toHaveBeenCalledTimes(2);
    });

    it('rebuilds a wall whose geometry was replaced since the last build', () => {
      // Arrange
      const room = makeSquareRoom();
      placeAndBuild(room, makeBuildState());
      const replaced = new THREE.BufferGeometry();
      meshOf(firstWallOf(room)).geometry = replaced;

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect(meshOf(firstWallOf(room)).geometry).not.toBe(replaced);
    });

    it('rebuilds only the wall whose opening moved when the room moves', () => {
      // Arrange
      const { room, state } = makeWindowRoom();
      placeAndBuild(room, state);
      const [openingWall, plainWall] = wallsOf(room).map(wallEl => meshOf(wallEl).geometry);

      // Act: the portal stays put, so the opening slides along the first wall
      room.object3D.position.x += 0.5;
      room.object3D.updateMatrixWorld(true);
      placeAndBuild(room, state);

      // Assert
      const [rebuiltOpeningWall, rebuiltPlainWall] = wallsOf(room).map(wallEl => meshOf(wallEl).geometry);
      expect(rebuiltOpeningWall).not.toBe(openingWall);
      expect(rebuiltPlainWall).toBe(plainWall);
    });

    it('applies a material the room gained since the last build to kept geometry', () => {
      // Arrange
      const room = makeSquareRoom();
      placeAndBuild(room, makeBuildState());
      const material = new THREE.MeshBasicMaterial();
      room.components.material = { material };

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect(meshOf(floorOf(room)).material).toBe(material);
    });

    it('keeps the mesh material when no material is found', () => {
      // Arrange
      const room = makeSquareRoom();
      placeAndBuild(room, makeBuildState());
      const material = meshOf(firstWallOf(room)).material;

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect(meshOf(firstWallOf(room)).material).toBe(material);
    });
  });

  describe('missing caps', () => {
    it('builds without a floor', () => {
      // Arrange
      const room = makeSquareRoom({ caps: ['ceiling'] });

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect(meshOf(assertDefined(capOf(room, 'ceiling'), 'ceiling'))).toBeDefined();
    });

    it('builds without a ceiling', () => {
      // Arrange
      const room = makeSquareRoom({ caps: ['floor'] });

      // Act
      placeAndBuild(room, makeBuildState());

      // Assert
      expect(meshOf(floorOf(room))).toBeDefined();
    });
  });
});

describe('roomShapeProblem', () => {
  it.each([
    { shape: 'only width', data: { width: 5 }, wallCount: 4, problem: 'WIDTH needs LENGTH, and LENGTH needs WIDTH' },
    { shape: 'only length', data: { length: 5 }, wallCount: 4, problem: 'WIDTH needs LENGTH, and LENGTH needs WIDTH' },
    { shape: 'two walls', data: {}, wallCount: 2, problem: 'it needs at least 3 walls' },
    { shape: 'three walls', data: {}, wallCount: 3, problem: null },
    {
      shape: 'width, length and three walls', data: { width: 4, length: 6 }, wallCount: 3,
      problem: 'with WIDTH and LENGTH it must have four walls'
    },
    { shape: 'width, length and four walls', data: { width: 4, length: 6 }, wallCount: 4, problem: null }
  ])('is $problem for a room with $shape', ({ data, wallCount, problem }) => {
    // Arrange
    const room = makeRoom(Array.from({ length: wallCount }, () => makeWall()), data);

    // Act / Assert
    expect(roomShapeProblem(room)).toBe(problem);
  });
});

describe('takeDownRoom', () => {
  it('removes the walls, floor and ceiling and frees their geometry', () => {
    // Arrange
    const room = makeSquareRoom();
    const state = makeBuildState();
    placeAndBuild(room, state);
    const surfaces = [...wallsOf(room), floorOf(room), assertDefined(capOf(room, 'ceiling'), 'ceiling')];
    const disposed = vi.fn();
    for (const el of surfaces) meshOf(el).geometry.addEventListener('dispose', disposed);

    // Act
    takeDownRoom(room, state);

    // Assert
    expect(surfaces.map(el => el.getObject3D('mesh'))).toEqual(surfaces.map(() => undefined));
    expect(disposed).toHaveBeenCalledTimes(surfaces.length);
  });

  it('leaves its openings no corners or problem', () => {
    // Arrange
    const { room, openingEl, state } = makeWindowRoom();
    placeAndBuild(room, state);
    state.problemOf.set(openingEl, 'is wider than its wall');

    // Act
    takeDownRoom(room, state);

    // Assert
    expect(state.cornersOf.has(openingEl)).toBe(false);
    expect(state.problemOf.has(openingEl)).toBe(false);
  });

  it('copes with a room that was never built and has no caps', () => {
    // Arrange
    const room = makeSquareRoom({ caps: [] });

    // Act
    const takeDown = () => {
      takeDownRoom(room, makeBuildState());
    };

    // Assert
    expect(takeDown).not.toThrow();
  });
});

describe('buildRoom in a transformed room', () => {
  const SQUARE: [number, number][] = [[0, 0], [4, 0], [4, 4], [0, 4]];

  it('places the opening at the portal in a scaled room', () => {
    // Arrange: the portal sits halfway along the first wall, which is 8m long in world space
    const { roomEl, openingEl, state } = makeTransformedRoom({ corners: SQUARE, scale: [2, 1, 2], portalAt: [4, 0, 0] });

    // Act
    placeAndBuild(roomEl, state);

    // Assert: halfway along the wall in the room's own units
    expect(openingEl.object3D.position.x).toBeCloseTo(2);
  });

  it('places the opening at the portal in a rotated, moved room', () => {
    // Arrange
    const rotationY = Math.PI / 6;
    const position: [number, number, number] = [10, 0, -5];
    const portal = new THREE.Vector3(1.5, 0, 0)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), rotationY)
      .add(new THREE.Vector3(...position));
    const { roomEl, openingEl, state } = makeTransformedRoom({
      corners: SQUARE, position, rotationY, portalAt: [portal.x, portal.y, portal.z]
    });

    // Act
    placeAndBuild(roomEl, state);

    // Assert: the opening's world corners are centered on the portal
    const corners = assertDefined(state.cornersOf.get(openingEl), 'opening corners');
    const center = corners.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).divideScalar(corners.length);
    expect(center.x).toBeCloseTo(portal.x);
    expect(center.z).toBeCloseTo(portal.z);
  });
});
