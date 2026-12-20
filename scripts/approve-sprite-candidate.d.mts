export type ApproveSpriteCandidateOptions = {
  id: string;
  anchorPixels: readonly [number, number] | number[];
  sceneBehavior?: "live-completion-notice";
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
  sceneBehavior?: "live-completion-notice";
};

export function approveSpriteCandidate(options: ApproveSpriteCandidateOptions): Promise<ApprovedSpriteCandidate>;
