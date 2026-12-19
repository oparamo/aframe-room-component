import { describe, it, expect, vi } from 'vitest';
import { onMaterialSwap } from '../../../src/components/helpers/material';
import { fireComponentChanged, makeEl, setMaterial } from '../../utils/mocks';

const makeMaterial = () => new THREE.MeshBasicMaterial();

describe('onMaterialSwap', () => {
  it('runs the callback when a material is added, replaced and removed', () => {
    // Arrange
    const callback = vi.fn();
    const el = makeEl();
    onMaterialSwap(el, callback);

    // Act
    const calls = [makeMaterial(), makeMaterial(), undefined].map((material) => {
      setMaterial(el, material);
      return callback.mock.calls.length;
    });

    // Assert
    expect(calls).toEqual([1, 2, 3]);
  });

  it('ignores a change that keeps the same material, such as a color', () => {
    // Arrange
    const callback = vi.fn();
    const el = makeEl();
    setMaterial(el, makeMaterial());
    onMaterialSwap(el, callback);

    // Act
    fireComponentChanged(el, 'material');

    // Assert
    expect(callback).not.toHaveBeenCalled();
  });

  it('stops when told to', () => {
    // Arrange
    const callback = vi.fn();
    const el = makeEl();
    const stop = onMaterialSwap(el, callback);

    // Act
    stop();
    for (const material of [makeMaterial(), makeMaterial(), undefined]) setMaterial(el, material);

    // Assert
    expect(callback).not.toHaveBeenCalled();
  });
});
