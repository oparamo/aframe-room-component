import type { Component } from '../types/aframe';
import type { OpeningEl } from '../types/elements';
import { checkParent } from './helpers/hierarchy';

AFRAME.registerComponent<Component<unknown, OpeningEl>>('room-opening', {
  init: function () {
    checkParent(this.el, 'a-wall');
  },
  // A-Frame calls this when the opening leaves the document. The rooms at both of its portal's ends
  // rebuild as solid wall, and the portal finds that end gone.
  remove: function () {
    this.el.sceneEl.systems['room-building']?.removeOpening(this.el);
  }
});
