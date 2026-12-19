import type { Component } from '../types/aframe';
import type { PortalData, PortalEl } from '../types/elements';
import { nameOf } from '../builders/helpers/structure';
import { onMaterialSwap } from './helpers/material';
import { onTransformChange } from './helpers/transforms';

interface PortalComponent extends Component<PortalData, PortalEl> {
  _stopListening: (() => void)[];
  _misplaced: boolean;
  rebuild(): void;
}

AFRAME.registerComponent<PortalComponent>('room-portal', {
  schema: {
    from: { type: 'selector' },
    to: { type: 'selector' },
    height: { type: 'number', default: 2.0 },
    width: { type: 'number', default: 0.8 },
    floorHeight: { type: 'number', default: 0 }
  },
  // A portal can sit anywhere but inside an opening: the build places the opening at the portal, so
  // a portal inside one would move every time it was built.
  init: function () {
    this._misplaced = this.el.parentEl?.localName === 'a-opening';
    if (this._misplaced) console.error(`${nameOf(this.el)} can't be a child of an <a-opening>; it was skipped.`, this.el);

    const rebuild = () => {
      this.rebuild();
    };
    // Surfaces without a material of their own take the portal's when it rebuilds.
    this._stopListening = [onTransformChange(this.el, rebuild), onMaterialSwap(this.el, rebuild)];
  },
  update: function (oldData) {
    if (this._misplaced) return;
    this.el.sceneEl.systems['room-building']?.updatePortal(this.el, oldData);
  },
  // Catches movement that bypasses setAttribute, such as the animation component since A-Frame 1.7.
  // onTransformChange is for the inspector, which pauses the scene and with it tick.
  tick: function () {
    if (this.el.sceneEl.systems['room-building']?.noticeMove(this.el)) this.rebuild();
  },
  // Public: queues this portal, and the rooms it cuts into, for the next build pass.
  rebuild: function () {
    if (this._misplaced) return;
    this.el.sceneEl.systems['room-building']?.queuePortal(this.el);
  },
  remove: function () {
    for (const stop of this._stopListening) stop();
    this.el.sceneEl.systems['room-building']?.removePortal(this.el);
  }
});
