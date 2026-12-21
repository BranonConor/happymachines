type SpriteCandidateBase = {
  sourcePath?: string;
  sourceBytes?: Uint8Array;
  id: string;
  category: string;
  manifestFile?: string;
  assetDirectory?: string;
  createdAt?: string;
};
export type SpriteCandidateOptions = SpriteCandidateBase & (
  { tool: "pxl" | "Pixel Lab"; parameters: string; prompt: string; jobId?: string; characterId?: string;
    frameGrid?: { frameWidth: number; frameHeight: number; columns: number; rows: number }; manualSource?: never } |
  { manualSource: string; tool?: never; parameters?: never; prompt?: never; jobId?: never }
);

export type SpriteCandidateAsset = {
  id: string;
  file: string;
  category: string;
  width: number;
  height: number;
  rgba: true;
  kind: "sprite" | "spritesheet";
  frameGrid?: { frameWidth: number; frameHeight: number; columns: number; rows: number };
  status: string;
  sceneEligible: false;
  anchorConvention: string;
  source: string;
  method: string;
  sha256: string;
  provenance: { tool: "pxl" | "Pixel Lab"; parameters: string; jobId?: string; characterId?: string; prompt: string; createdAt: string } |
    { type: "manual import"; origin: string; importedAt: string };
};

export function createSpriteCandidate(options: SpriteCandidateOptions): Promise<SpriteCandidateAsset>;
export function createSpriteCandidateBundle(options: {
  bundle: unknown;
  manifestFile?: string;
  assetDirectory?: string;
  createdAt?: string;
}): Promise<SpriteCandidateAsset>;
