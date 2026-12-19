import { describe, it, expect } from 'vitest';
import { applyMeshFrom } from '../../../src/builders/helpers/mesh';
import { meshOf } from '../../utils/meshes';
import { makeCap } from '../../utils/mocks';

describe('applyMeshFrom', () => {
  // Options of every shape the generators take: numbers, booleans, points and nested lists.
  const makeOptions = () => ({ uvScale: 1, isCeiling: false, corners: [new THREE.Vector3(1, 2, 3)], holes: [{ left: { ptX: 1 } }] });
  const makeGeometry = () => new THREE.BufferGeometry();

  it('keeps the geometry while the options are equal', () => {
    // Arrange
    const el = makeCap();
    applyMeshFrom({ el, options: makeOptions(), makeGeometry });
    const first = meshOf(el).geometry;

    // Act
    applyMeshFrom({ el, options: makeOptions(), makeGeometry });

    // Assert
    expect(meshOf(el).geometry).toBe(first);
  });

  it.each([
    { case: 'a number changes', change: { uvScale: 2 } },
    { case: 'a boolean changes', change: { isCeiling: true } },
    { case: 'a point moves', change: { corners: [new THREE.Vector3(1, 2, 4)] } },
    { case: 'a nested number changes', change: { holes: [{ left: { ptX: 2 } }] } },
    { case: 'a list gets shorter', change: { holes: [] } }
  ])('makes new geometry when $case', ({ change }) => {
    // Arrange
    const el = makeCap();
    applyMeshFrom({ el, options: makeOptions(), makeGeometry });
    const first = meshOf(el).geometry;

    // Act
    applyMeshFrom({ el, options: { ...makeOptions(), ...change }, makeGeometry });

    // Assert
    expect(meshOf(el).geometry).not.toBe(first);
  });
});
