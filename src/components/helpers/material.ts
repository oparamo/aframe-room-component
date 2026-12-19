import type { Entity } from '../../types/aframe';
import { getMaterial } from '../../builders/helpers/mesh';

const COMPONENT_EVENTS = ['componentinitialized', 'componentchanged', 'componentremoved'];

// Runs the callback whenever the element's material component is added, removed, or makes a new material
// for another shader, since the surfaces that inherit the old one have to be given the new one. Other
// changes, such as a color, keep the same material object and are ignored. Returns what stops it.
const onMaterialSwap = (el: Entity, callback: () => void): (() => void) => {
  let seen = getMaterial(el);
  const check = () => {
    const current = getMaterial(el);
    if (current === seen) return;
    seen = current;
    callback();
  };

  for (const type of COMPONENT_EVENTS) el.addEventListener(type, check);
  return () => {
    for (const type of COMPONENT_EVENTS) el.removeEventListener(type, check);
  };
};

export { onMaterialSwap };
