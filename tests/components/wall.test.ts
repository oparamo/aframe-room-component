import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireComponentChanged, makeSceneEl, makeWallComp, registeredComponent, setMaterial } from '../utils/mocks';
import '../../src/components/wall';

afterEach(() => vi.restoreAllMocks());

describe('room-wall', () => {
  describe('init', () => {
    it('logs a markup error when its parent is not a-room', () => {
      // Arrange
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const comp = makeWallComp({ parentTag: 'a-scene' });

      // Act
      registeredComponent('room-wall').init.call(comp);

      // Assert
      expect(errorSpy).toHaveBeenCalledOnce();
    });
  });

  describe('update', () => {
    it('rebuilds its room', () => {
      // Arrange
      const rebuild = vi.fn();
      const comp = makeWallComp({ parentComponents: { room: { rebuild } } });

      // Act
      registeredComponent('room-wall').update.call(comp);

      // Assert
      expect(rebuild).toHaveBeenCalledOnce();
    });

    it('does nothing while the room component is missing', () => {
      // Arrange: on first load, children initialize before their parent
      const comp = makeWallComp({ parentComponents: {} });

      // Act / Assert
      expect(() => registeredComponent('room-wall').update.call(comp)).not.toThrow();
    });
  });

  describe('listeners', () => {
    it('rebuild its room when the wall moves', () => {
      // Arrange
      const rebuild = vi.fn();
      const comp = makeWallComp({ parentComponents: { room: { rebuild } } });
      registeredComponent('room-wall').init.call(comp);

      // Act
      fireComponentChanged(comp.el, 'position');

      // Assert
      expect(rebuild).toHaveBeenCalledOnce();
    });

    it('rebuild its room when its material is swapped', () => {
      // Arrange
      const rebuild = vi.fn();
      const comp = makeWallComp({ parentComponents: { room: { rebuild } } });
      registeredComponent('room-wall').init.call(comp);

      // Act
      setMaterial(comp.el, new THREE.MeshBasicMaterial());

      // Assert
      expect(rebuild).toHaveBeenCalledOnce();
    });

    it('stop once the wall is removed', () => {
      // Arrange
      const rebuild = vi.fn();
      const comp = makeWallComp({ parentComponents: { room: { rebuild } } });
      registeredComponent('room-wall').init.call(comp);
      registeredComponent('room-wall').remove.call(comp);
      rebuild.mockClear();

      // Act
      fireComponentChanged(comp.el, 'position');
      setMaterial(comp.el, new THREE.MeshBasicMaterial());

      // Assert
      expect(rebuild).not.toHaveBeenCalled();
    });
  });

  describe('tick', () => {
    it.each([
      { moved: true, rebuilds: 1 },
      { moved: false, rebuilds: 0 }
    ])('rebuilds its room $rebuilds times when the system says moved=$moved', ({ moved, rebuilds }) => {
      // Arrange
      const rebuild = vi.fn();
      const hasWallMoved = vi.fn(() => moved);
      const sceneEl = makeSceneEl({ building: { hasWallMoved } });
      const comp = makeWallComp({ parentComponents: { room: { rebuild } }, sceneEl });

      // Act
      comp.tick();

      // Assert
      expect(hasWallMoved).toHaveBeenCalledWith(comp.el);
      expect(rebuild).toHaveBeenCalledTimes(rebuilds);
    });
  });

  describe('remove', () => {
    it('frees its mesh and rebuilds its room', () => {
      // Arrange
      const rebuild = vi.fn();
      const comp = makeWallComp({ parentComponents: { room: { rebuild } } });
      registeredComponent('room-wall').init.call(comp);
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
      comp.el.setObject3D('mesh', mesh);
      const disposed = vi.fn();
      mesh.geometry.addEventListener('dispose', disposed);

      // Act
      registeredComponent('room-wall').remove.call(comp);

      // Assert
      expect(comp.el.getObject3D('mesh')).toBeUndefined();
      expect(disposed).toHaveBeenCalledOnce();
      expect(rebuild).toHaveBeenCalledOnce();
    });
  });
});
