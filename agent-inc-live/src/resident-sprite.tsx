import { useLayoutEffect, useRef } from "react";
import { drawAgent, type CharacterAppearanceRef } from "../../agent-inc/game/character-canvas";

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
      if (!head) {
        canvas.width = source.width; canvas.height = source.height;
        context.drawImage(source, 0, 0);
        return;
      }
      const sourceContext = source.getContext("2d");
      if (!sourceContext) return;
      const pixels = sourceContext.getImageData(0, 0, source.width, source.height).data;
      let left = source.width, right = -1, top = source.height, bottom = -1;
      for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
        if (!pixels[(y * source.width + x) * 4 + 3]) continue;
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
      if (right < left) return;
      const size = Math.min(source.width, source.height, Math.max(right - left + 1, Math.ceil((bottom - top + 1) * .5)));
      const x = Math.max(0, Math.min(source.width - size, Math.round((left + right + 1 - size) / 2)));
      const y = Math.max(0, Math.min(source.height - size, top));
      canvas.width = canvas.height = 32;
      context.imageSmoothingEnabled = false;
      context.drawImage(source, x, y, size, size, 0, 0, 32, 32);
    };
    const fallback = document.createElement("canvas");
    fallback.width = 32; fallback.height = 40;
    const fallbackContext = fallback.getContext("2d");
    if (!fallbackContext) return;
    drawAgent(fallbackContext, appearance, "idle", "right");
    render(fallback);
    if (!characterId) return;
    void Promise.all([import("../../agent-inc/game/character-content"), import("../../agent-inc/game/authored-character-art")])
      .then(async ([{ characterDefinitionById }, { loadAuthoredCharacterArt }]) => {
        const definition = characterDefinitionById(characterId);
        if (!definition.spriteArt) {
          if (!disposed) render(fallback);
          return;
        }
        const art = await loadAuthoredCharacterArt(definition.spriteArt);
        try {
          if (disposed) return;
          const image = (front && art.front ? art.front : art.idle.right).image as HTMLCanvasElement;
          render(image);
        } finally { art.dispose(); }
      }).catch(error => console.warn("Could not load home resident art", error));
    return () => { disposed = true; };
  }, [appearance, characterId, front, head]);
  return <canvas ref={ref} width={32} height={40} className={className} aria-hidden="true" />;
}
