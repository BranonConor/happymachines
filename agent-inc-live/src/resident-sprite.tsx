import { useLayoutEffect, useRef } from "react";
import { drawAgent, type CharacterAppearanceRef } from "../../agent-inc/game/character-canvas";

const cacheLimit = 128;
const fallbackSprites = new Map<string, HTMLCanvasElement>();
const authoredSprites = new Map<string, Promise<HTMLCanvasElement | null>>();

function remember<T>(cache: Map<string, T>, key: string, value: T): T {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > cacheLimit) cache.delete(cache.keys().next().value!);
  return value;
}

function cached<T>(cache: Map<string, T>, key: string): T | undefined {
  const value = cache.get(key);
  return value === undefined ? undefined : remember(cache, key, value);
}

function spriteCanvas(source: HTMLCanvasElement, head: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 32; canvas.height = 40;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is required for resident sprites.");
  if (!head) {
    canvas.width = source.width; canvas.height = source.height;
    context.drawImage(source, 0, 0);
    return canvas;
  }
  const sourceContext = source.getContext("2d");
  if (!sourceContext) throw new Error("Canvas 2D is required for resident sprite crops.");
  const pixels = sourceContext.getImageData(0, 0, source.width, source.height).data;
  let left = source.width, right = -1, top = source.height, bottom = -1;
  for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
    if (!pixels[(y * source.width + x) * 4 + 3]) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (right < left) return canvas;
  const size = Math.min(source.width, source.height, Math.max(right - left + 1, Math.ceil((bottom - top + 1) * .5)));
  const x = Math.max(0, Math.min(source.width - size, Math.round((left + right + 1 - size) / 2)));
  const y = Math.max(0, Math.min(source.height - size, top));
  canvas.width = canvas.height = 32;
  context.imageSmoothingEnabled = false;
  context.drawImage(source, x, y, size, size, 0, 0, 32, 32);
  return canvas;
}

function fallbackSprite(appearance: CharacterAppearanceRef, head: boolean): HTMLCanvasElement {
  const key = JSON.stringify([appearance, head]);
  const existing = cached(fallbackSprites, key);
  if (existing) return existing;
  const source = document.createElement("canvas");
  source.width = 32; source.height = 40;
  const context = source.getContext("2d", { willReadFrequently: head });
  if (!context) throw new Error("Canvas 2D is required for resident sprites.");
  drawAgent(context, appearance, "idle", "right");
  return remember(fallbackSprites, key, spriteCanvas(source, head));
}

function authoredSprite(characterId: string, front: boolean, head: boolean): Promise<HTMLCanvasElement | null> {
  const key = JSON.stringify([characterId, front, head]);
  const existing = cached(authoredSprites, key);
  if (existing) return existing;
  const pending = Promise.all([import("../../agent-inc/game/character-content"), import("../../agent-inc/game/authored-character-art")])
    .then(async ([{ characterDefinitionById }, { loadAuthoredCharacterArt }]) => {
      const definition = characterDefinitionById(characterId);
      if (!definition.spriteArt) return null;
      const art = await loadAuthoredCharacterArt(definition.spriteArt);
      try {
        return spriteCanvas((front && art.front ? art.front : art.idle.right).image as HTMLCanvasElement, head);
      } finally { art.dispose(); }
    }).catch(error => {
      if (authoredSprites.get(key) === pending) authoredSprites.delete(key);
      throw error;
    });
  return remember(authoredSprites, key, pending);
}

export function ResidentSprite({ appearance, characterId, className = "home-resident", front = false, head = false }: {
  appearance: CharacterAppearanceRef; characterId?: string; className?: string; front?: boolean; head?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let disposed = false;
    const render = (source: HTMLCanvasElement) => {
      canvas.width = source.width; canvas.height = source.height;
      context.drawImage(source, 0, 0);
    };
    render(fallbackSprite(appearance, head));
    if (!characterId) return;
    void authoredSprite(characterId, front, head)
      .then(sprite => { if (!disposed && sprite) render(sprite); })
      .catch(error => console.warn("Could not load home resident art", error));
    return () => { disposed = true; };
  }, [appearance, characterId, front, head]);
  return <canvas ref={ref} width={32} height={40} className={className} aria-hidden="true" />;
}
