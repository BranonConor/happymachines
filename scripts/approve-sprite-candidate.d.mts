export type ApproveSpriteCandidateOptions = {
  id: string;
  anchorPixels: readonly [number, number] | number[];
  manifestFile?: string;
  assetDirectory?: string;
  refreshCatalog?: () => Promise<unknown>;
};

export type ApprovedSpriteCandidate = {
  id: string;
  file: string;
  width: number;
  height: number;
  anchorPixels: readonly [number, number] | number[];
  anchorConvention: string;
  status: string;
  sceneEligible: true;
};

export function approveSpriteCandidate(options: ApproveSpriteCandidateOptions): Promise<ApprovedSpriteCandidate>;
