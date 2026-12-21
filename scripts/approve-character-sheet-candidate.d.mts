export function approveCharacterSheetCandidate(options: {
  id: string;
  reviewNotes: string;
  manifestFile?: string;
  assetDirectory?: string;
  refreshCatalog?: () => Promise<unknown>;
}): Promise<{
  id: string;
  file: string;
  width: number;
  height: number;
  frameGrid: { frameWidth: number; frameHeight: number; columns: number; rows: number };
  anchorPixels: [number, number];
  status: "approved for authored character packs";
  sceneEligible: true;
  sceneBehavior: "character-sheet";
  alphaMode: "binary";
  opaquePixels: number;
  boundsInclusive: number[];
  sha256: string;
  method: string;
}>;
