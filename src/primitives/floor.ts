AFRAME.registerPrimitive('a-floor', {
  defaultComponents: { 'room-floor': {}, 'room-collidable': true },
  mappings: {
    'uv-scale': 'room-floor.uvScale'
  }
});
