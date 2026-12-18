import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireComponentChanged, fireComponentRemoved, makeSceneEl, makeWallComp, registeredComponent } from '../utils/mocks';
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

  describe('componentchanged listener', () => {
    it('rebuilds its room when the position changes', () => {
      // Arrange
      const rebuild = vi.fn();
      const comp = makeWallComp({ parentComponents: { room: { rebuild } } });
      registeredComponent('room-wall').init.call(comp);

      // Act
      fireComponentChanged(comp.el, 'position');

      // Assert
      expect(rebuild).toHaveBeenCalledOnce();
    });

    it('does not rebuild when the material changes', () => {
      // Arrange
      const rebuild = vi.fn();
      const comp = makeWallComp({ parentComponents: { room: { rebuild } } });
      registeredComponent('room-wall').init.call(comp);

      // Act
      fireComponentChanged(comp.el, 'material');

      // Assert
      expect(rebuild).not.toHaveBeenCalled();
    });
  });

  describe('componentremoved listener', () => {
    it.each([
      { removed: 'material', rebuilds: 1 },
      { removed: 'shadow', rebuilds: 0 }
    ])('rebuilds its room $rebuilds times when $removed is removed', ({ removed, rebuilds }) => {
      // Arrange
      const rebuild = vi.fn();
      const comp = makeWallComp({ parentComponents: { room: { rebuild } } });
      registeredComponent('room-wall').init.call(comp);

      // Act
      fireComponentRemoved(comp.el, removed);

      // Assert
      expect(rebuild).toHaveBeenCalledTimes(rebuilds);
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
    it('removes its listeners', () => {
      // Arrange
      const comp = makeWallComp();
      registeredComponent('room-wall').init.call(comp);
      const removeSpy = vi.spyOn(comp.el, 'removeEventListener');

      // Act
      registeredComponent('room-wall').remove.call(comp);

      // Assert
      expect(removeSpy).toHaveBeenCalledWith('componentchanged', comp._onTransformChanged);
      expect(removeSpy).toHaveBeenCalledWith('componentremoved', comp._onMaterialRemoved);
    });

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
