import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { BuildingEl, PortalEl, RoomEl, WallEl } from '../../src/types/elements';
import { childrenNamed, dataOf, openingsOf, wallsOf } from '../../src/builders/helpers/structure';
import { assertDefined } from '../../src/utils/assert';
import { meshOf } from '../utils/meshes';
import { makeSystem, makeTwoRooms } from '../utils/mocks';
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
