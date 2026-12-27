import { type EnvironmentDaylightKeyframe, type EnvironmentDaylightMotion } from "./environment-content";

export const DAY_LENGTH_SECONDS = 240;

/** Advances presentation time only; scheduling uses the real wall clock. */
export function advanceSceneClock(simulationSeconds: number, elapsedSeconds: number): number {
  return simulationSeconds + Math.max(0, elapsedSeconds) * DAY_LENGTH_SECONDS / 480;
}

export function simulationSecondsForClockTime(clockTime: number, motion: EnvironmentDaylightMotion): number {
  const time = clockTime - motion.clockOffset;
  return ((time % 1 + 1) % 1) * DAY_LENGTH_SECONDS;
}

export type Daylight = {
  time: number;
  hour: number;
  label: string;
  sun: number;
  moon: number;
  ambient: number;
  lamp: number;
  warmth: number;
  sunColor: number;
  skyColor: number;
  bounceColor: number;
  sunX: number;
  sunY: number;
};

function blendColor(a: number, b: number, mix: number): number {
  const channel = (shift: number) => Math.round((((a >> shift) & 255) * (1 - mix)) + (((b >> shift) & 255) * mix));
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

export function sampleDaylight(simulationSeconds: number, keys: readonly EnvironmentDaylightKeyframe[],
  motion: EnvironmentDaylightMotion, previewOffset = 0): Daylight {
  const time = (((simulationSeconds / DAY_LENGTH_SECONDS + motion.clockOffset + previewOffset) % 1) + 1) % 1;
  const index = Math.max(0, keys.findIndex((key) => key.time >= time));
  const end = keys[Math.max(index, 1)];
  const start = keys[Math.max(index - 1, 0)];
  const part = (time - start.time) / (end.time - start.time || 1);
  const smooth = part * part * (3 - 2 * part);
  const lerp = (key: "sun" | "ambient" | "lamp" | "warmth") => start[key] + (end[key] - start[key]) * smooth;
  const minutes = Math.floor(time * 1440 + 1e-7);
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const night = Math.max(
    Math.min(1, Math.max(0, (motion.night.morning - time) / motion.night.transition)),
    Math.min(1, Math.max(0, (time - motion.night.evening) / motion.night.transition)),
  );
  return {
    time, hour,
    label: `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`,
    sun: lerp("sun"), moon: night * motion.night.moonIntensity, ambient: lerp("ambient"), lamp: lerp("lamp"), warmth: lerp("warmth"),
    sunColor: blendColor(start.sunColor, end.sunColor, smooth),
    skyColor: blendColor(start.skyColor, end.skyColor, smooth),
    bounceColor: blendColor(start.bounceColor, end.bounceColor, smooth),
    sunX: Math.cos((time - motion.sun.phase) * Math.PI * 2) * motion.sun.radius,
    sunY: motion.sun.baseY + Math.max(0, Math.sin((time - motion.sun.arcStart) / motion.sun.arcSpan * Math.PI)) * motion.sun.arcHeight,
  };
}
