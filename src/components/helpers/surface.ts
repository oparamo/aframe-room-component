import type { Component, ComponentDefinition } from '../../types/aframe';
import type { BuildingEl, SurfaceData } from '../../types/elements';
import { removeMesh } from '../../builders/helpers/mesh';
import { checkParent, rebuildParent } from './hierarchy';
import { onMaterialSwap } from './material';

interface SurfaceComponent extends Component<SurfaceData, BuildingEl> {
  _stopListening: (() => void)[];
}

// The floor, ceiling and sides components differ only in the parents they accept.
const surfaceComponent = (...parents: string[]): ComponentDefinition<SurfaceComponent> => ({
  schema: {
    uvScale: { type: 'number', default: 1 }
  },
  init: function () {
    checkParent(this.el, ...parents);

    // A removed material component leaves a plain material on the mesh; the rebuild puts the inherited one back.
    const rebuild = () => {
      rebuildParent(this.el);
    };
    this._stopListening = [onMaterialSwap(this.el, rebuild)];
  },
  update: function () {
    rebuildParent(this.el);
  },
  // A-Frame calls this when the element leaves the document, so its parent rebuilds without it.
  remove: function () {
    for (const stop of this._stopListening) stop();
    removeMesh(this.el);
    rebuildParent(this.el);
  }
});

export { surfaceComponent, type SurfaceComponent };
