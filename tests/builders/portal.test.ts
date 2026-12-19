import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Material } from 'three';
import type { BuildingEl, BuildState } from '../../src/types/elements';
import { buildPortal } from '../../src/builders/portal';
import { assertDefined } from '../../src/utils/assert';
import { meshOf } from '../utils/meshes';
import {
  makeBuildState, makeOpening, makeOpeningCorners, makePortal, makePortalChild, makeRoom, makeWall
} from '../utils/mocks';

afterEach(() => vi.restoreAllMocks());

// A portal between two openings whose corners the state already holds, as after their rooms built.
const makeBuiltPortal = ({ children = [] as BuildingEl[], recorded = { from: true, to: true } } = {}) => {
  const from = makeOpening();
  const to = makeOpening();
  const fromRoom = makeRoom([makeWall({ openings: [from] }), makeWall({ x: 5 }), makeWall({ x: 5, z: 5 })]);
  const state: BuildState = makeBuildState();
  if (recorded.from) state.cornersOf.set(from, makeOpeningCorners({ x: 0, width: 2, height: 2.5 }));
  if (recorded.to) state.cornersOf.set(to, makeOpeningCorners({ x: 0, width: 2, height: 2.5 }));
  return { portal: makePortal({ from, to, children }), state, from, fromRoom };
};

describe('buildPortal', () => {
  it('takes its surfaces\' material from the surface, the portal, the from wall, then the from room', () => {
    // Arrange
    const floorChild = makePortalChild({ type: 'floor' });
    const { portal, state, from, fromRoom } = makeBuiltPortal({ children: [floorChild] });
    const owners = [floorChild, portal, assertDefined(from.parentEl, 'from wall'), fromRoom];
    for (const el of owners) el.components.material = { material: new THREE.MeshBasicMaterial() };
    const materials = owners.map(el => el.components.material?.material);

    // Act: each build finds the owners ahead of the next one without a material
    const used = owners.map((el) => {
      buildPortal(portal, state);
      delete el.components.material;
      return meshOf(floorChild).material;
    });

    // Assert
    expect(used.map(material => materials.indexOf(material as Material))).toEqual([0, 1, 2, 3]);
  });

  it('frees the previous surface geometry when rebuilt', () => {
    // Arrange
    const floorChild = makePortalChild({ type: 'floor' });
    const { portal, state } = makeBuiltPortal({ children: [floorChild] });
    buildPortal(portal, state);
    const disposed = vi.fn();
    meshOf(floorChild).geometry.addEventListener('dispose', disposed);

    // Act
    buildPortal(portal, state);

    // Assert
    expect(disposed).toHaveBeenCalledOnce();
  });

  it('keeps the surface mesh when rebuilt', () => {
    // Arrange
    const floorChild = makePortalChild({ type: 'floor' });
    const { portal, state } = makeBuiltPortal({ children: [floorChild] });
    buildPortal(portal, state);
    const firstMesh = meshOf(floorChild);

    // Act
    buildPortal(portal, state);

    // Assert
    expect(meshOf(floorChild)).toBe(firstMesh);
  });

  it.each([
    { type: 'floor', count: 4 },
    { type: 'ceiling', count: 4 },
    { type: 'sides', count: 8 }
  ])('gives a $type child a mesh of $count vertices', ({ type, count }) => {
    // Arrange
    const child = makePortalChild({ type });
    const { portal, state } = makeBuiltPortal({ children: [child] });

    // Act
    buildPortal(portal, state);

    // Assert
    expect(meshOf(child).geometry.getAttribute('position').count).toBe(count);
  });

  it.each([
    { end: 'from', recorded: { from: false, to: true } },
    { end: 'to', recorded: { from: true, to: false } }
  ])('returns a problem and does nothing when the $end corners are missing', ({ end, recorded }) => {
    // Arrange
    const floorChild = makePortalChild({ type: 'floor' });
    const { portal, state } = makeBuiltPortal({ children: [floorChild], recorded });

    // Act
    const problems = buildPortal(portal, state);

    // Assert
    expect(problems).toEqual([`the ${end} opening's room hasn't been built`]);
    expect(floorChild.object3DMap).toEqual({});
  });

  it('returns no problems when it joins both openings', () => {
    // Arrange
    const { portal, state } = makeBuiltPortal();

    // Act / Assert
    expect(buildPortal(portal, state)).toEqual([]);
  });

  it.each([
    { problem: 'from matches no element', from: null },
    { problem: 'from is <a-wall>, not an <a-opening>', from: makeWall() },
    { problem: 'the from opening is no longer in the scene', from: Object.assign(makeOpening(), { isConnected: false }) }
  ])('returns "$problem"', ({ problem, from }) => {
    // Arrange
    const { portal, state } = makeBuiltPortal();
    Object.assign(assertDefined(portal.getAttribute('room-portal'), 'portal data'), { from });

    // Act / Assert
    expect(buildPortal(portal, state)).toEqual([problem]);
  });

  it('returns a problem for each end it cannot join', () => {
    // Arrange
    const { portal, state } = makeBuiltPortal({ recorded: { from: false, to: false } });

    // Act / Assert
    expect(buildPortal(portal, state)).toEqual([
      'the from opening\'s room hasn\'t been built', 'the to opening\'s room hasn\'t been built'
    ]);
  });

  it('returns only the end whose opening its room couldn\'t cut', () => {
    // Arrange: the to opening fits its own wall, so it has corners
    const { portal, state, from } = makeBuiltPortal({ recorded: { from: false, to: true } });
    state.problemOf.set(from, 'is wider than its wall');

    // Act / Assert
    expect(buildPortal(portal, state)).toEqual(['the from opening is wider than its wall']);
  });

  it('leaves an opening to the portal that claimed it first, and names that portal', () => {
    // Arrange
    const floorChild = makePortalChild({ type: 'floor' });
    const { portal, state, from } = makeBuiltPortal({ children: [floorChild] });
    const first = Object.assign(makePortal(), { id: 'first' });
    state.portalsOf.set(from, [first, portal]);

    // Act
    const problems = buildPortal(portal, state);

    // Assert
    expect(problems).toEqual(['the from opening is already used by #first']);
    expect(floorChild.object3DMap).toEqual({});
  });

  it('takes down its surfaces when an opening couldn\'t be cut', () => {
    // Arrange
    const floorChild = makePortalChild({ type: 'floor' });
    const { portal, state, from } = makeBuiltPortal({ children: [floorChild] });
    buildPortal(portal, state);
    state.problemOf.set(from, 'overlaps an earlier opening on its wall');

    // Act
    buildPortal(portal, state);

    // Assert
    expect(floorChild.getObject3D('mesh')).toBeUndefined();
  });

  it('measures its floor\'s UVs in the from room\'s own space', () => {
    // Arrange: the doorway spans world x -1 to 1, which is 9 to 11 in a room moved to x = -10
    const floorChild = makePortalChild({ type: 'floor' });
    const { portal, state, fromRoom } = makeBuiltPortal({ children: [floorChild] });
    fromRoom.object3D.position.x = -10;
    fromRoom.object3D.updateMatrixWorld();

    // Act
    buildPortal(portal, state);

    // Assert: a floor's u runs along -x
    const uv = meshOf(floorChild).geometry.getAttribute('uv');
    const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
    expect([Math.min(...us), Math.max(...us)]).toEqual([-11, -9]);
  });

  it('takes down its surfaces when a rebuild cannot join the openings', () => {
    // Arrange
    const floorChild = makePortalChild({ type: 'floor' });
    const { portal, state } = makeBuiltPortal({ children: [floorChild] });
    buildPortal(portal, state);
    state.cornersOf = new WeakMap();

    // Act
    buildPortal(portal, state);

    // Assert
    expect(floorChild.getObject3D('mesh')).toBeUndefined();
  });

  it('skips a floor whose component hasn\'t initialized', () => {
    // Arrange
    const floorChild = makePortalChild({ type: 'floor' });
    floorChild.components = {};
    const { portal, state } = makeBuiltPortal({ children: [floorChild] });

    // Act
    buildPortal(portal, state);

    // Assert
    expect(floorChild.object3DMap).toEqual({});
  });

  it('skips an entity that has room-floor but isn\'t an a-floor', () => {
    // Arrange
    const entityChild = Object.assign(makePortalChild({ type: 'floor' }), { localName: 'a-entity' });
    const { portal, state } = makeBuiltPortal({ children: [entityChild] });

    // Act
    buildPortal(portal, state);

    // Assert
    expect(entityChild.object3DMap).toEqual({});
  });
});
