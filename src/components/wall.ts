import type { Component } from '../types/aframe';
import type { WallData, WallEl } from '../types/elements';
import { removeMesh } from '../builders/helpers/mesh';
import { checkParent, rebuildParent } from './helpers/hierarchy';
import { onMaterialSwap } from './helpers/material';
import { onTransformChange } from './helpers/transforms';

interface WallComponent extends Component<WallData, WallEl> {
  _stopListening: (() => void)[];
}

AFRAME.registerComponent<WallComponent>('room-wall', {
  schema: {
    height: { type: 'number' },
    uvScale: { type: 'number', default: 1 }
  },
  init: function () {
    checkParent(this.el, 'a-room');

    const rebuild = () => {
      rebuildParent(this.el);
    };
    // A removed material component leaves a plain material on the mesh; the rebuild puts the room's back.
    // The surfaces of the wall's portals can inherit its material too.
    this._stopListening = [onTransformChange(this.el, rebuild), onMaterialSwap(this.el, rebuild)];
  },
  update: function () {
    rebuildParent(this.el);
  },
  // Catches moves that bypass setAttribute.
  tick: function () {
    if (this.el.sceneEl.systems['room-building']?.hasWallMoved(this.el)) rebuildParent(this.el);
  },
  // A-Frame calls this when the wall leaves the document, so the room rebuilds without it.
  remove: function () {
    for (const stop of this._stopListening) stop();
    removeMesh(this.el);
    rebuildParent(this.el);
  }
});
