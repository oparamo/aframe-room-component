import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireComponentChanged, makeRoomComp, makeSceneEl, makeWallChild, registeredComponent, setMaterial } from '../utils/mocks';
import '../../src/components/room';

afterEach(() => vi.restoreAllMocks());

describe('room', () => {
  describe('init', () => {
    it('asks the building system to hide it until its first build', () => {
      // Arrange
      const hideUntilBuilt = vi.fn();
      const comp = makeRoomComp({ data: {}, sceneEl: makeSceneEl({ building: { hideUntilBuilt } }) });

      // Act
      registeredComponent('room').init.call(comp);

      // Assert
      expect(hideUntilBuilt).toHaveBeenCalledExactlyOnceWith(comp.el);
    });

    it('leaves a room its markup hides to the markup', () => {
      // Arrange: A-Frame applies visible="false" before the room initializes
      const hideUntilBuilt = vi.fn();
      const comp = makeRoomComp({ data: {}, sceneEl: makeSceneEl({ building: { hideUntilBuilt } }) });
      comp.el.object3D.visible = false;

      // Act
      registeredComponent('room').init.call(comp);

      // Assert
      expect(hideUntilBuilt).not.toHaveBeenCalled();
    });

    it('warns about each wall position a width/length room ignores', () => {
      // Arrange
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const positioned = makeWallChild({ positioned: true });
      const children = [positioned, makeWallChild(), makeWallChild(), makeWallChild()];
      const comp = makeRoomComp({ data: { width: 4, length: 6 }, children });

      // Act
      registeredComponent('room').init.call(comp);

      // Assert
      expect(warnSpy).toHaveBeenCalledExactlyOnceWith('<a-room> has WIDTH and LENGTH, so the position of this wall is ignored.', positioned);
    });
  });

  describe('listeners', () => {
    it('queue the room when it moves', () => {
      // Arrange
      const queueRoom = vi.fn();
      const sceneEl = makeSceneEl({ building: { queueRoom } });
      const comp = makeRoomComp({ data: {}, sceneEl });
      registeredComponent('room').init.call(comp);

      // Act
      fireComponentChanged(comp.el, 'position');

      // Assert
      expect(queueRoom).toHaveBeenCalledWith(comp.el);
    });

    it('queue the room when its material is swapped', () => {
      // Arrange
      const queueRoom = vi.fn();
      const sceneEl = makeSceneEl({ building: { queueRoom } });
      const comp = makeRoomComp({ data: {}, sceneEl });
      registeredComponent('room').init.call(comp);

      // Act
      setMaterial(comp.el, new THREE.MeshBasicMaterial());

      // Assert
      expect(queueRoom).toHaveBeenCalledExactlyOnceWith(comp.el);
    });

    it('stop once the room is removed', () => {
      // Arrange
      const queueRoom = vi.fn();
      const sceneEl = makeSceneEl({ building: { queueRoom } });
      const comp = makeRoomComp({ data: {}, sceneEl });
      registeredComponent('room').init.call(comp);
      registeredComponent('room').remove.call(comp);

      // Act
      fireComponentChanged(comp.el, 'position');
      setMaterial(comp.el, new THREE.MeshBasicMaterial());

      // Assert
      expect(queueRoom).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('calls building.queueRoom with el', () => {
      // Arrange
      const queueRoom = vi.fn();
      const sceneEl = makeSceneEl({ building: { queueRoom } });
      const comp = makeRoomComp({ data: {}, sceneEl });
      registeredComponent('room').init.call(comp);

      // Act
      registeredComponent('room').update.call(comp);

      // Assert
      expect(queueRoom).toHaveBeenCalledWith(comp.el);
    });
  });

  describe('rebuild', () => {
    it('queues the room with the building system', () => {
      // Arrange
      const queueRoom = vi.fn();
      const sceneEl = makeSceneEl({ building: { queueRoom } });
      const comp = makeRoomComp({ data: {}, sceneEl });
      registeredComponent('room').init.call(comp);

      // Act
      comp.rebuild();

      // Assert
      expect(queueRoom).toHaveBeenCalledExactlyOnceWith(comp.el);
    });
  });

  describe('tick', () => {
    it.each([
      { moved: true, rebuilds: 1 },
      { moved: false, rebuilds: 0 }
    ])('rebuilds $rebuilds times when the system says moved=$moved', ({ moved, rebuilds }) => {
      // Arrange
      const queueRoom = vi.fn();
      const noticeMove = vi.fn(() => moved);
      const sceneEl = makeSceneEl({ building: { queueRoom, noticeMove } });
      const comp = makeRoomComp({ data: {}, sceneEl });

      // Act
      comp.tick();

      // Assert
      expect(noticeMove).toHaveBeenCalledWith(comp.el);
      expect(queueRoom).toHaveBeenCalledTimes(rebuilds);
    });
  });

  describe('remove', () => {
    it('tells the building system the room is gone', () => {
      // Arrange
      const removeRoom = vi.fn();
      const sceneEl = makeSceneEl({ building: { removeRoom } });
      const comp = makeRoomComp({ data: {}, sceneEl });
      registeredComponent('room').init.call(comp);

      // Act
      registeredComponent('room').remove.call(comp);

      // Assert
      expect(removeRoom).toHaveBeenCalledExactlyOnceWith(comp.el);
    });
  });
});
