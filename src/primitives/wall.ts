AFRAME.registerPrimitive('a-wall', {
  defaultComponents: { 'room-wall': {}, 'room-collidable': true },
  mappings: {
    height: 'room-wall.height',
    'uv-scale': 'room-wall.uvScale',
    collidable: 'room-collidable'
  }
});
