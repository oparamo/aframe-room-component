import { describe, it, expect, vi } from 'vitest';
import { onTransformChange } from '../../../src/components/helpers/transforms';
import { fireComponentChanged, makeEl } from '../../utils/mocks';

describe('onTransformChange', () => {
  it.each([
    { name: 'position', calls: 1 },
    { name: 'rotation', calls: 1 },
    { name: 'scale', calls: 1 },
    { name: 'material', calls: 0 }
  ])('runs the callback $calls times when $name changes', ({ name, calls }) => {
    // Arrange
    const callback = vi.fn();
    const el = makeEl();
    onTransformChange(el, callback);

    // Act
    fireComponentChanged(el, name);

    // Assert
    expect(callback).toHaveBeenCalledTimes(calls);
  });

  it('stops when told to', () => {
    // Arrange
    const callback = vi.fn();
    const el = makeEl();
    const stop = onTransformChange(el, callback);

    // Act
    stop();
    fireComponentChanged(el, 'position');

    // Assert
    expect(callback).not.toHaveBeenCalled();
  });
});
