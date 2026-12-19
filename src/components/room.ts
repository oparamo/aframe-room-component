import type { Component } from '../types/aframe';
import type { RoomData, RoomEl } from '../types/elements';
import { nameOf, wallsOf } from '../builders/helpers/structure';
import { onMaterialSwap } from './helpers/material';
import { onTransformChange } from './helpers/transforms';

interface RoomComponent extends Component<RoomData, RoomEl> {
  _stopListening: (() => void)[];
  rebuild(): void;
}

// A width/length room places its walls itself, so a position written on one has no effect.
const warnAuthoredPositions = (roomEl: RoomEl) => {
  for (const wallEl of wallsOf(roomEl).filter(el => el.hasAttribute('position'))) {
    console.warn(`${nameOf(roomEl)} has WIDTH and LENGTH, so the position of this wall is ignored.`, wallEl);
  }
};

AFRAME.registerComponent<RoomComponent>('room', {
  schema: {
    outside: { type: 'boolean' },
    height: { type: 'number', default: 2.4 },
    width: { type: 'number' },
    length: { type: 'number' }
  },
  init: function () {
    // Markup's visible="false" has already applied, since A-Frame initializes visible first.
    if (this.el.object3D.visible) this.el.sceneEl.systems['room-building']?.hideUntilBuilt(this.el);
    if (this.data.width && this.data.length) warnAuthoredPositions(this.el);

    const rebuild = () => {
      this.rebuild();
    };
    // Walls, floors and ceilings without a material of their own take the room's when it rebuilds.
    this._stopListening = [onTransformChange(this.el, rebuild), onMaterialSwap(this.el, rebuild)];
  },
  update: function () {
    this.rebuild();
  },
  // Catches movement that bypasses setAttribute, such as the animation component since A-Frame 1.7.
  // onTransformChange is for the inspector, which pauses the scene and with it tick.
  tick: function () {
    if (this.el.sceneEl.systems['room-building']?.noticeMove(this.el)) this.rebuild();
  },
  // Public: queues this room, and the portals connected to it, for the next build pass.
  rebuild: function () {
    this.el.sceneEl.systems['room-building']?.queueRoom(this.el);
  },
  remove: function () {
    for (const stop of this._stopListening) stop();
    this.el.sceneEl.systems['room-building']?.removeRoom(this.el);
  }
});
