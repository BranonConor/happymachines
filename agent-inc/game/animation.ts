import type { Point } from "./geometry";

/** A small, renderer-agnostic animation clip contract shared by authored art and procedural poses. */
export type AnimationClip<TFrame> = {
  frames: readonly TFrame[];
  framesPerSecond: number;
  loop: boolean;
};

export function interpolatePosition(previous: Point | undefined, current: Point, alpha: number): Point {
  if (!previous) return current;
  const blend = Math.max(0, Math.min(1, alpha));
  return {
    x: previous.x + (current.x - previous.x) * blend,
    z: previous.z + (current.z - previous.z) * blend,
  };
}

/** Resolve a clip frame consistently, including reduced-motion and one-shot clips. */
export function animationFrameIndex(frameCount: number, framesPerSecond: number, loop: boolean,
  elapsedSeconds: number, phaseOffset = 0, reducedMotion = false): number {
  if (!Number.isInteger(frameCount) || frameCount < 1 || !Number.isFinite(framesPerSecond) || framesPerSecond <= 0 ||
      !Number.isFinite(elapsedSeconds) || !Number.isFinite(phaseOffset)) {
    throw new RangeError("Animation frame selection requires a non-empty clip and finite timing values.");
  }
  if (reducedMotion) return 0;
  const raw = Math.max(0, Math.floor(elapsedSeconds * framesPerSecond + phaseOffset));
  return loop ? raw % frameCount : Math.min(raw, frameCount - 1);
}

/** Select a frame from a validated clip without coupling content to a renderer. */
export function animationFrameAt<TFrame>(clip: AnimationClip<TFrame>, elapsedSeconds: number,
  phaseOffset = 0, reducedMotion = false): TFrame {
  const index = animationFrameIndex(clip.frames.length, clip.framesPerSecond, clip.loop,
    elapsedSeconds, phaseOffset, reducedMotion);
  return clip.frames[index]!;
}
