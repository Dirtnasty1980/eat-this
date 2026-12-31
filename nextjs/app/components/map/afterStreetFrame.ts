// MapLibre emits idle when the frame has been submitted. Showing a hidden
// canvas can still block input until the GPU has finished drawing it.
export function afterStreetFrame(canvas: HTMLCanvasElement, present: () => void) {
  const gl = canvas.getContext('webgl2');
  const fence = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!gl || !fence) {
    present();
    return;
  }
  gl.flush();
  // Poll without blocking. A stalled driver must not keep the overview open.
  const deadline = performance.now() + 4000;
  let frame: number;
  const check = () => {
    if (performance.now() < deadline && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
      frame = requestAnimationFrame(check);
      return;
    }
    gl.deleteSync(fence);
    present();
  };
  frame = requestAnimationFrame(check);
  return () => {
    cancelAnimationFrame(frame);
    gl.deleteSync(fence);
  };
}
