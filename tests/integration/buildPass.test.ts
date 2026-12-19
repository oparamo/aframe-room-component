import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { BuildingEl, PortalEl, RoomEl, WallEl } from '../../src/types/elements';
import { childrenNamed, dataOf, openingsOf, wallsOf } from '../../src/builders/helpers/structure';
import { assertDefined } from '../../src/utils/assert';
import { meshOf } from '../utils/meshes';
import { makePortal, makePortalChild, makeRoom, makeSystem, makeTwoRooms, makeWall } from '../utils/mocks';
import '../../src/systems/building';

// The building system with the real builders, on two rooms joined by a door at x = 1 and a window at x = 3.
// The door's openings come first on both walls, so where the two overlap the window is the one skipped.

beforeEach(() => {
  globalThis.requestAnimationFrame = vi.fn();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const wallAt = (roomEl: RoomEl, index: number) => assertDefined(wallsOf(roomEl)[index], 'wall');

const makeBuiltScene = () => {
  const { near, far, door, window } = makeTwoRooms();
  const system = makeSystem();
  for (const portalEl of [door, window]) system.updatePortal(portalEl, {});
  system.tick();
  return { system, near, far, door, window, nearWall: wallAt(near, 2), farWall: wallAt(far, 0) };
};

// Ray hits along the wall's normal at the height of the window's middle, at this x in the world. The
// walls here run along x, so a hit means the wall is solid there.
const isSolidAt = (wallEl: WallEl, x: number) => {
  wallEl.object3D.updateWorldMatrix(true, true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 1.3, -50), new THREE.Vector3(0, 0, 1));
  const probe = new THREE.Mesh(meshOf(wallEl).geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  probe.matrixWorld.copy(meshOf(wallEl).matrixWorld);
  return ray.intersectObject(probe).length > 0;
};

const hasTunnel = (portalEl: PortalEl) =>
  assertDefined(childrenNamed(portalEl, 'a-floor')[0], 'portal floor').getObject3D('mesh') !== undefined;

const moveTo = (portalEl: PortalEl, x: number) => {
  portalEl.object3D.position.x = x;
  portalEl.object3D.updateMatrixWorld();
};

// Takes the element and what's in it out of the document the way A-Frame does: from the top down, each
// one's component removed before its parentEl is cleared.
const leaveDocument = (el: BuildingEl, remove: (el: BuildingEl) => void) => {
  remove(el);
  Object.assign(el, { isConnected: false, parentEl: null });
  for (const childEl of [...el.children] as BuildingEl[]) leaveDocument(childEl, remove);
};

describe('two portals on one wall', () => {
  it('cuts both openings while they fit', () => {
    // Act
    const { nearWall, farWall, door, window } = makeBuiltScene();

    // Assert
    expect([nearWall, farWall].flatMap(wallEl => [isSolidAt(wallEl, 1), isSolidAt(wallEl, 3)])).toEqual([false, false, false, false]);
    expect([hasTunnel(door), hasTunnel(window)]).toEqual([true, true]);
  });

  it('takes down the window\'s tunnel when the door moves over its openings', () => {
    // Arrange
    const { system, nearWall, farWall, door, window } = makeBuiltScene();

    // Act
    moveTo(door, 2.2);
    system.queuePortal(door);
    system.tick();

    // Assert: the door's hole ends at x = 2.7, and the window's side of it is solid again
    expect([isSolidAt(nearWall, 3), isSolidAt(farWall, 3)]).toEqual([true, true]);
    expect([hasTunnel(door), hasTunnel(window)]).toEqual([true, false]);
  });

  it('opens the window at both ends again when the door moves back', () => {
    // Arrange
    const { system, nearWall, farWall, door, window } = makeBuiltScene();
    moveTo(door, 2.2);
    system.queuePortal(door);
    system.tick();

    // Act
    moveTo(door, 1);
    system.queuePortal(door);
    system.tick();

    // Assert
    expect([isSolidAt(nearWall, 3), isSolidAt(farWall, 3)]).toEqual([false, false]);
    expect(hasTunnel(window)).toBe(true);
  });

  it('opens the window when the door that overlapped it is removed', () => {
    // Arrange
    const { system, nearWall, farWall, door, window } = makeBuiltScene();
    moveTo(door, 2.2);
    system.queuePortal(door);
    system.tick();

    // Act
    system.removePortal(door);
    system.tick();

    // Assert
    expect([isSolidAt(nearWall, 3), isSolidAt(farWall, 3)]).toEqual([false, false]);
    expect(hasTunnel(window)).toBe(true);
  });
});

describe('a portal with a missing end', () => {
  it('fills in the wall at its other end', () => {
    // Arrange
    const { system, nearWall, farWall, door } = makeBuiltScene();
    const data = dataOf(door, 'room-portal');
    const previous = { ...data };
    Object.assign(data, { to: null });

    // Act
    system.updatePortal(door, previous);
    system.tick();

    // Assert
    expect([isSolidAt(nearWall, 1), isSolidAt(farWall, 1)]).toEqual([true, true]);
    expect(hasTunnel(door)).toBe(false);
  });
});

describe('two portals on one opening', () => {
  // Adds a second portal from the door's near opening to the window's far one, after the window is gone.
  const addSecondPortal = ({ system, door, window }: ReturnType<typeof makeBuiltScene>) => {
    const { to: windowTo } = dataOf(window, 'room-portal');
    const { from: doorFrom } = dataOf(door, 'room-portal');
    system.removePortal(window);
    const second = makePortal({ from: doorFrom, to: windowTo, at: { x: 3, z: 5 }, children: [makePortalChild({ type: 'floor' })] });
    system.updatePortal(second, {});
    system.tick();
    return second;
  };

  it('leaves the opening to the first portal and the second one\'s other end solid', () => {
    // Arrange
    const scene = makeBuiltScene();

    // Act
    const second = addSecondPortal(scene);

    // Assert
    expect([isSolidAt(scene.nearWall, 1), isSolidAt(scene.farWall, 1)]).toEqual([false, false]);
    expect(isSolidAt(scene.farWall, 3)).toBe(true);
    expect([hasTunnel(scene.door), hasTunnel(second)]).toEqual([true, false]);
  });

  it('gives the opening to the second portal when the first is removed', () => {
    // Arrange
    const scene = makeBuiltScene();
    const second = addSecondPortal(scene);

    // Act
    scene.system.removePortal(scene.door);
    scene.system.tick();

    // Assert: the opening has moved from the door at x = 1 to the second portal at x = 3
    expect([isSolidAt(scene.nearWall, 1), isSolidAt(scene.farWall, 1)]).toEqual([true, true]);
    expect([isSolidAt(scene.nearWall, 3), isSolidAt(scene.farWall, 3)]).toEqual([false, false]);
    expect(hasTunnel(second)).toBe(true);
  });

  it('gives the opening to the second portal when the first is pointed elsewhere', () => {
    // Arrange
    const scene = makeBuiltScene();
    const second = addSecondPortal(scene);
    const data = dataOf(scene.door, 'room-portal');
    const previous = { ...data };
    Object.assign(data, { from: null });

    // Act
    scene.system.updatePortal(scene.door, previous);
    scene.system.tick();

    // Assert
    expect([isSolidAt(scene.nearWall, 3), isSolidAt(scene.farWall, 3)]).toEqual([false, false]);
    expect([hasTunnel(scene.door), hasTunnel(second)]).toEqual([false, true]);
  });
});

describe('a room whose shape stops fitting', () => {
  const hasMesh = (el: BuildingEl) => el.getObject3D('mesh') !== undefined;
  const positionsOf = (roomEl: RoomEl) => wallsOf(roomEl).map(wallEl => wallEl.object3D.position.toArray());

  it('comes down and closes the doorways into it when walls are removed', () => {
    // Arrange
    const { system, far, nearWall, door, window } = makeBuiltScene();
    Object.assign(far, { children: [...far.children].filter(childEl => !wallsOf(far).slice(2).includes(childEl as WallEl)) });

    // Act
    system.queueRoom(far);
    system.tick();

    // Assert
    expect([...far.children].filter(childEl => hasMesh(childEl as BuildingEl))).toEqual([]);
    expect([isSolidAt(nearWall, 1), isSolidAt(nearWall, 3)]).toEqual([true, true]);
    expect([hasTunnel(door), hasTunnel(window)]).toEqual([false, false]);
  });

  it('builds again, doorways included, once its walls are back', () => {
    // Arrange
    const { system, far, nearWall, farWall, door, window } = makeBuiltScene();
    const children = [...far.children];
    Object.assign(far, { children: children.slice(0, 2) });
    system.queueRoom(far);
    system.tick();

    // Act
    Object.assign(far, { children });
    system.queueRoom(far);
    system.tick();

    // Assert
    expect(children.every(childEl => hasMesh(childEl as BuildingEl))).toBe(true);
    expect([nearWall, farWall].flatMap(wallEl => [isSolidAt(wallEl, 1), isSolidAt(wallEl, 3)])).toEqual([false, false, false, false]);
    expect([hasTunnel(door), hasTunnel(window)]).toEqual([true, true]);
  });

  it('moves no wall when a three-wall room gets a width and length', () => {
    // Arrange
    const room = makeRoom([makeWall(), makeWall({ x: 4 }), makeWall({ x: 4, z: 4 })]);
    const system = makeSystem();
    system.queueRoom(room);
    system.tick();
    const before = positionsOf(room);
    Object.assign(dataOf(room, 'room'), { width: 5, length: 3 });

    // Act
    system.queueRoom(room);
    system.tick();

    // Assert
    expect(positionsOf(room)).toEqual(before);
    expect(wallsOf(room).some(hasMesh)).toBe(false);
  });
});

describe('leaving the document', () => {
  const removeWith = (system: ReturnType<typeof makeSystem>) => (el: BuildingEl) => {
    if (el.localName === 'a-room') system.removeRoom(el);
    if (el.localName === 'a-opening') system.removeOpening(el as Parameters<typeof system.removeOpening>[0]);
  };

  it('fills in the near room\'s wall when the far room is removed', () => {
    // Arrange
    const { system, far, nearWall, door, window } = makeBuiltScene();

    // Act
    leaveDocument(far, removeWith(system));
    system.tick();

    // Assert
    expect([isSolidAt(nearWall, 1), isSolidAt(nearWall, 3)]).toEqual([true, true]);
    expect([hasTunnel(door), hasTunnel(window)]).toEqual([false, false]);
  });

  it('fills in the near room\'s wall when the far wall holding the openings is removed', () => {
    // Arrange: the far room keeps three walls, so it still builds
    const { system, far, nearWall, farWall, door, window } = makeBuiltScene();

    // Act
    leaveDocument(farWall, removeWith(system));
    Object.assign(far, { children: [...far.children].filter(childEl => childEl !== farWall) });
    system.queueRoom(far);
    system.tick();

    // Assert
    expect([isSolidAt(nearWall, 1), isSolidAt(nearWall, 3)]).toEqual([true, true]);
    expect([hasTunnel(door), hasTunnel(window)]).toEqual([false, false]);
  });

  it('fills in both walls when one opening is removed', () => {
    // Arrange
    const { system, nearWall, farWall, door } = makeBuiltScene();
    const doorOpening = assertDefined(openingsOf(nearWall)[0], 'door opening');

    // Act
    leaveDocument(doorOpening, removeWith(system));
    Object.assign(nearWall, { children: [...nearWall.children].filter(childEl => childEl !== doorOpening) });
    system.tick();

    // Assert
    expect([isSolidAt(nearWall, 1), isSolidAt(farWall, 1)]).toEqual([true, true]);
    expect(hasTunnel(door)).toBe(false);
  });
});
