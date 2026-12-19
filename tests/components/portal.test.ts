import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireComponentChanged, makePortalComp, makeSceneEl, registeredComponent, setMaterial } from '../utils/mocks';
import '../../src/components/portal';

afterEach(() => vi.restoreAllMocks());

describe('room-portal', () => {
  describe('init', () => {
    it.each(['a-scene', 'a-wall', 'a-entity', 'a-room'])('accepts a parent %s', (parentTag) => {
      // Arrange
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const comp = makePortalComp({ parentTag });

      // Act
      registeredComponent('room-portal').init.call(comp);

      // Assert
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('logs a markup error inside an a-opening and never links or queues', () => {
      // Arrange
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const [updatePortal, queuePortal] = [vi.fn(), vi.fn()];
      const sceneEl = makeSceneEl({ building: { updatePortal, queuePortal } });
      const comp = makePortalComp({ parentTag: 'a-opening', sceneEl });
      registeredComponent('room-portal').init.call(comp);

      // Act
      registeredComponent('room-portal').update.call(comp, {});
      comp.rebuild();

      // Assert
      expect(errorSpy).toHaveBeenCalledExactlyOnceWith('<a-portal> can\'t be a child of an <a-opening>; it was skipped.', comp.el);
      expect(updatePortal).not.toHaveBeenCalled();
      expect(queuePortal).not.toHaveBeenCalled();
    });
  });

  describe('listeners', () => {
    it('queue the portal when it moves', () => {
      // Arrange
      const queuePortal = vi.fn();
      const sceneEl = makeSceneEl({ building: { queuePortal } });
      const comp = makePortalComp({ sceneEl });
      registeredComponent('room-portal').init.call(comp);

      // Act
      fireComponentChanged(comp.el, 'position');

      // Assert
      expect(queuePortal).toHaveBeenCalledWith(comp.el);
    });

    it('queue the portal when its material is swapped', () => {
      // Arrange
      const queuePortal = vi.fn();
      const sceneEl = makeSceneEl({ building: { queuePortal } });
      const comp = makePortalComp({ sceneEl });
      registeredComponent('room-portal').init.call(comp);

      // Act
      setMaterial(comp.el, new THREE.MeshBasicMaterial());

      // Assert
      expect(queuePortal).toHaveBeenCalledExactlyOnceWith(comp.el);
    });

    it('stop once the portal is removed', () => {
      // Arrange
      const queuePortal = vi.fn();
      const sceneEl = makeSceneEl({ building: { queuePortal } });
      const comp = makePortalComp({ sceneEl });
      registeredComponent('room-portal').init.call(comp);
      registeredComponent('room-portal').remove.call(comp);

      // Act
      fireComponentChanged(comp.el, 'position');
      setMaterial(comp.el, new THREE.MeshBasicMaterial());

      // Assert
      expect(queuePortal).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('tells the building system what changed', () => {
      // Arrange
      const updatePortal = vi.fn();
      const sceneEl = makeSceneEl({ building: { updatePortal } });
      const comp = makePortalComp({ sceneEl });
      const oldData = { from: null };

      // Act
      registeredComponent('room-portal').update.call(comp, oldData);

      // Assert
      expect(updatePortal).toHaveBeenCalledExactlyOnceWith(comp.el, oldData);
    });
  });

  describe('rebuild', () => {
    it('queues the portal with the building system', () => {
      // Arrange
      const queuePortal = vi.fn();
      const sceneEl = makeSceneEl({ building: { queuePortal } });
      const comp = makePortalComp({ data: {}, sceneEl });
      registeredComponent('room-portal').init.call(comp);

      // Act
      comp.rebuild();

      // Assert
      expect(queuePortal).toHaveBeenCalledExactlyOnceWith(comp.el);
    });
  });

  describe('tick', () => {
    it.each([
      { moved: true, rebuilds: 1 },
      { moved: false, rebuilds: 0 }
    ])('rebuilds $rebuilds times when the system says moved=$moved', ({ moved, rebuilds }) => {
      // Arrange
      const queuePortal = vi.fn();
      const noticeMove = vi.fn(() => moved);
      const sceneEl = makeSceneEl({ building: { queuePortal, noticeMove } });
      const comp = makePortalComp({ data: {}, sceneEl });

      // Act
      comp.tick();

      // Assert
      expect(noticeMove).toHaveBeenCalledWith(comp.el);
      expect(queuePortal).toHaveBeenCalledTimes(rebuilds);
    });
  });

  describe('remove', () => {
    it('tells the building system the portal is gone', () => {
      // Arrange
      const removePortal = vi.fn();
      const sceneEl = makeSceneEl({ building: { removePortal } });
      const comp = makePortalComp({ sceneEl });
      registeredComponent('room-portal').init.call(comp);

      // Act
      registeredComponent('room-portal').remove.call(comp);

      // Assert
      expect(removePortal).toHaveBeenCalledExactlyOnceWith(comp.el);
    });
  });
});
