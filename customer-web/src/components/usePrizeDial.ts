import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  createWheelAnimationPlan,
  targetWheelRotation,
  WHEEL_ANIMATION_DURATION_MS,
  type WheelAnimationPlan,
} from "../services/wheel";

// Only animate an already validated server choice. Each caller owns its transaction.
export function usePrizeDial(scope: string) {
  const [angle, setAngle] = useState(0);
  const [plan, setPlan] = useState<WheelAnimationPlan | null>(null);
  const [landed, setLanded] = useState<number>();
  const wheelRef = useRef<HTMLDivElement>(null);
  const pending = useRef<((completed: boolean) => void) | null>(null);
  useEffect(() => {
    setAngle(0);
    setPlan(null);
    setLanded(undefined);
    return () => pending.current?.(false);
  }, [scope]);

  const rotation = plan?.to ?? angle;
  const style: CSSProperties &
    Record<`--wheel-angle-${number}`, string> & { "--wheel-label-counter": string } = {
    transform: `rotate(${angle}deg)`,
    "--wheel-label-counter": `${-rotation}deg`,
  };
  plan?.angles.forEach((step, index) => {
    style[`--wheel-angle-${index}`] = `${step}deg`;
  });

  function play(index: number, count: number) {
    const to = targetWheelRotation(angle, index, count);
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setAngle(to);
      setLanded(index);
      return Promise.resolve(true);
    }
    const wheel = wheelRef.current;
    setPlan(createWheelAnimationPlan(angle, to));
    return new Promise<boolean>((resolve) => {
      const finish = (completed: boolean) => {
        wheel?.removeEventListener("animationend", end);
        window.clearTimeout(timer);
        pending.current = null;
        if (completed) {
          setPlan(null);
          setAngle(to);
          setLanded(index);
        }
        resolve(completed);
      };
      function end(event: AnimationEvent) {
        if (event.target === wheel) finish(true);
      }
      const timer = window.setTimeout(() => finish(true), WHEEL_ANIMATION_DURATION_MS + 750);
      pending.current = finish;
      wheel?.addEventListener("animationend", end);
    });
  }

  return {
    play,
    dial: {
      wheelRef,
      rotation,
      style,
      animating: !!plan,
      selectedIndex: plan ? undefined : landed,
    },
  };
}
