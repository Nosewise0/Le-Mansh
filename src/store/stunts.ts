// shared by the component and the 3D scene
export const stunts = {
  // px from the top of the pane to the end of the heading
  head: 0,
  low: false,
  // px
  width: 0,
  height: 0,
  card: 0,
  foot: 0,
  eye: 0,
  // called by the scene, so words and photos move in the same frame
  place: null as (() => void) | null,
  // -1 to 1
  pointer: { x: 0, y: 0 },
  // the photo that fills the screen
  open: null as number | null,
};
