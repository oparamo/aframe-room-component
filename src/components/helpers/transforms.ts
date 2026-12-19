import type { Entity } from '../../types/aframe';

const TRANSFORM_PROPS = new Set(['position', 'rotation', 'scale']);

// Runs the callback whenever setAttribute changes the element's position, rotation or scale. Returns
// what stops it.
const onTransformChange = (el: Entity, callback: () => void): (() => void) => {
  // A-Frame dispatches componentchanged as a CustomEvent, but DOM listeners only receive Event.
  const check = (event: Event) => {
    if (TRANSFORM_PROPS.has((event as CustomEvent<{ name: string }>).detail.name)) callback();
  };

  el.addEventListener('componentchanged', check);
  return () => {
    el.removeEventListener('componentchanged', check);
  };
};

export { onTransformChange };
