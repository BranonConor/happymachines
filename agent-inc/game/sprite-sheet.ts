import * as THREE from "three";

/** A regular grid of equally-sized frames in an authored PNG spritesheet. */
export type SpriteSheetGrid = {
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
};

export type SpriteSheetFrames = {
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  frames: readonly (readonly THREE.CanvasTexture[])[];
  dispose: () => void;
};

const MAX_FRAME_DIMENSION = 512;
const MAX_FRAME_COUNT = 256;

/**
 * Check the content contract before allocating per-frame canvases. This is
 * intentionally independent of character definitions so props and UI art can
 * use the same predictable sprite-sheet path later.
 */
export function validateSpriteSheetGrid(grid: SpriteSheetGrid): void {
  const positiveInteger = (value: number) => Number.isInteger(value) && value > 0;
  if (!grid || !positiveInteger(grid.frameWidth) || !positiveInteger(grid.frameHeight) ||
      !positiveInteger(grid.columns) || !positiveInteger(grid.rows) ||
      grid.frameWidth > MAX_FRAME_DIMENSION || grid.frameHeight > MAX_FRAME_DIMENSION ||
      grid.columns * grid.rows > MAX_FRAME_COUNT) {
    throw new RangeError("Sprite sheet grid must use positive integer dimensions and contain at most 256 frames.");
  }
}

/**
 * Slice a decoded image into nearest-neighbour canvas frames. Each cell is
 * copied at native pixel size so sprite art stays crisp and individual frames
 * can be disposed with the world that owns them.
 */
export function sliceSpriteSheet(image: CanvasImageSource, imageWidth: number, imageHeight: number,
  grid: SpriteSheetGrid): SpriteSheetFrames {
  validateSpriteSheetGrid(grid);
  if (imageWidth !== grid.frameWidth * grid.columns || imageHeight !== grid.frameHeight * grid.rows) {
    throw new RangeError(`Sprite sheet is ${imageWidth}×${imageHeight}px; expected ` +
      `${grid.frameWidth * grid.columns}×${grid.frameHeight * grid.rows}px for its frame grid.`);
  }

  const frames: THREE.CanvasTexture[][] = [];
  try {
    for (let row = 0; row < grid.rows; row += 1) {
      const rowFrames: THREE.CanvasTexture[] = [];
      frames.push(rowFrames);
      for (let column = 0; column < grid.columns; column += 1) {
        const canvas = document.createElement("canvas");
        canvas.width = grid.frameWidth;
        canvas.height = grid.frameHeight;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas 2D is required to load sprite sheet frames.");
        context.imageSmoothingEnabled = false;
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, column * grid.frameWidth, row * grid.frameHeight,
          grid.frameWidth, grid.frameHeight, 0, 0, grid.frameWidth, grid.frameHeight);

        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        rowFrames.push(texture);
      }
    }
  } catch (error) {
    frames.flat().forEach(frame => frame.dispose());
    throw error;
  }

  let disposed = false;
  return {
    ...grid,
    frames,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      frames.flat().forEach(frame => frame.dispose());
    },
  };
}

/** Load and slice an authored sheet without adding it to the live asset catalog. */
export async function loadSpriteSheet(url: string, grid: SpriteSheetGrid): Promise<SpriteSheetFrames> {
  validateSpriteSheetGrid(grid);
  const source = await new THREE.TextureLoader().loadAsync(url);
  try {
    const image = source.image as CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
    const width = image.naturalWidth ?? image.width ?? 0;
    const height = image.naturalHeight ?? image.height ?? 0;
    if (!width || !height) throw new RangeError(`Sprite sheet ${url} has no readable dimensions.`);
    return sliceSpriteSheet(image, width, height, grid);
  } finally {
    source.dispose();
  }
}
