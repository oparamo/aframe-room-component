import { describe, it, expect } from 'vitest';
import type { Material, MeshBasicMaterial } from 'three';
import { applyMesh, applyMeshFrom } from '../../../src/builders/helpers/mesh';
import { meshOf } from '../../utils/meshes';
import { makeCap } from '../../utils/mocks';

describe('applyMesh', () => {
  const build = (el: ReturnType<typeof makeCap>, fallbackMaterial?: Material) => {
    applyMesh({ el, geom: new THREE.BufferGeometry(), fallbackMaterial });
  };

  it('gives the mesh a plain white material when the one it inherited is gone', () => {
    // Arrange
    const el = makeCap();
    const inherited = new THREE.MeshStandardMaterial({ color: 'red' });
    build(el, inherited);

    // Act
    build(el);

    // Assert
    const { material } = meshOf(el);
    expect(material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect((material as MeshBasicMaterial).color.getHexString()).toBe('ffffff');
  });

  it('leaves a material someone assigned to the mesh when there is none to inherit', () => {
    // Arrange
    const el = makeCap();
    const assigned = new THREE.MeshStandardMaterial();
    build(el, new THREE.MeshStandardMaterial());
    meshOf(el).material = assigned;

    // Act
    build(el);

    // Assert
    expect(meshOf(el).material).toBe(assigned);
  });
});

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
