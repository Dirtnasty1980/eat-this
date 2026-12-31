import { afterEach, expect, it, vi } from 'vitest';
import { afterStreetFrame } from './afterStreetFrame';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup() {
  let frame: (() => void) | undefined;
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => { frame = callback; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined; });
  const sync = {};
  const gl = {
    TIMEOUT_EXPIRED: 1, SYNC_GPU_COMMANDS_COMPLETE: 2,
    fenceSync: () => sync, flush: vi.fn(), deleteSync: vi.fn(),
    clientWaitSync: vi.fn().mockReturnValueOnce(1).mockReturnValue(0),
  };
  const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement;
  const present = vi.fn();
  const cancel = afterStreetFrame(canvas, present);
  return { gl, sync, present, cancel, tick: () => frame?.() };
}

it('keeps the overview interactive while polling the GPU without a blocking wait', () => {
  const { gl, sync, present, tick } = setup();
  tick();
  expect(gl.clientWaitSync).toHaveBeenCalledWith(sync, 0, 0);
  expect(present).not.toHaveBeenCalled();
  tick();
  expect(present).toHaveBeenCalledOnce();
  expect(gl.deleteSync).toHaveBeenCalledWith(sync);
});

it('discards a superseded frame without revealing it', () => {
  const { gl, present, cancel, tick } = setup();
  cancel?.();
  tick();
  expect(present).not.toHaveBeenCalled();
  expect(gl.deleteSync).toHaveBeenCalledOnce();
});

it('reveals immediately without a WebGL context', () => {
  const present = vi.fn();
  afterStreetFrame({ getContext: () => null } as unknown as HTMLCanvasElement, present);
  expect(present).toHaveBeenCalledOnce();
});

it('releases the frame even if the driver never reports completion', () => {
  const time = vi.spyOn(performance, 'now').mockReturnValue(0);
  const { gl, present, tick } = setup();
  time.mockReturnValue(4001);
  tick();
  expect(present).toHaveBeenCalledOnce();
  expect(gl.deleteSync).toHaveBeenCalledOnce();
});
