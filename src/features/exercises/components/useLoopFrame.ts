import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Steps through a loop of `count` frames that lasts `seconds`, while `running`. Pausing keeps the
 * place; `reset` goes back to the first frame. Frames advance on the display's refresh, so a slow
 * device drops frames instead of slowing the movement down.
 */
export function useLoopFrame(count: number, seconds: number, running: boolean) {
  const [frame, setFrame] = useState(0);
  const frameRef = useRef(0);

  useEffect(() => {
    if (!running || count <= 0 || !(seconds > 0)) return;
    const perFrame = (seconds * 1000) / count;
    let handle = 0;
    let started: number | null = null;
    const tick = (now: number) => {
      started ??= now - frameRef.current * perFrame;
      const index = Math.floor((now - started) / perFrame) % count;
      if (index !== frameRef.current) {
        frameRef.current = index;
        setFrame(index);
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [running, count, seconds]);

  const reset = useCallback(() => {
    frameRef.current = 0;
    setFrame(0);
  }, []);

  return { frame: count > 0 ? frame % count : 0, reset };
}
