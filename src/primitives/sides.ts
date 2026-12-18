AFRAME.registerPrimitive('a-sides', {
  defaultComponents: { 'room-sides': {}, 'room-collidable': true },
  mappings: {
    'uv-scale': 'room-sides.uvScale'
  }
});
