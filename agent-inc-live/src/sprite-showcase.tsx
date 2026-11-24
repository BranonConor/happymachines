import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { AppButton } from "./controls";
import { Input } from "./components/ui/input";
import { approvedSpriteUrl, createPixelAsset, loadApprovedSpriteManifest, PIXEL_ASSET_REGISTRY,
  type ApprovedSpriteAsset, type PixelAssetDefinition, type PixelAssetId } from "../../agent-inc/game/asset-registry";
import "../sprite-showcase.css";

type GalleryMode = "proposed" | "current";
type ManifestAsset = ApprovedSpriteAsset;

const categories = ["All", "Plants", "Characters", "Workstations", "Desk accessories", "Furniture", "Books & storage", "Architecture", "Wall decor", "Other"];
const currentEntries = PIXEL_ASSET_REGISTRY;
const proposedToCurrent: Record<string, PixelAssetId> = {
  "floor-plant-01": "plant-floor", "desk-plant-01": "plant-desk", "monitor-front-01": "monitor-game",
  "modern-sleek-monitor-01": "monitor-live",
  "keyboard": "keyboard", "mouse": "mouse", "bookcase-tall": "bookcase", "poster-good-agents": "poster",
  "sofa-green": "sofa", "chair-front-01": "chair-full",
};
const currentToProposed: Record<string, string> = Object.fromEntries(
  Object.entries(proposedToCurrent).map(([proposed, current]) => [current, proposed]),
);

function canvasUrl(definition: PixelAssetDefinition): string {
  const texture = createPixelAsset(definition.id);
  const canvas = texture.image as HTMLCanvasElement;
  const url = canvas.toDataURL("image/png");
  texture.dispose();
  return url;
}

function labelFromId(id: string): string {
  return id.replace(/-\d+$/, "").replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function categoryFor(asset: ApprovedSpriteAsset): string {
  const folder = asset.file.split("/")[0];
  const map: Record<string, string> = {
    plants: "Plants", characters: "Characters", computers: "Workstations", furniture: "Furniture",
    props: "Desk accessories", books: "Books & storage", architecture: "Architecture", surfaces: "Other",
    lighting: "Other", decor: "Wall decor", composites: "Workstations", shadows: "Other", branding: "Other",
  };
  return map[folder] ?? "Props";
}

function Showcase() {
  const [assets, setAssets] = useState<ApprovedSpriteAsset[]>([]);
  const [mode, setMode] = useState<GalleryMode>("proposed");
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("office-monstera-01");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    loadApprovedSpriteManifest().then((manifest) => {
      if (active) setAssets(manifest);
    }).catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : "Sprite library could not be loaded."); });
    return () => { active = false; };
  }, []);

  const currentImageUrls = useMemo<Map<string, string>>(() => new Map(currentEntries.map((entry) => [entry.id, canvasUrl(entry)])), []);
  const visibleItems = useMemo(() => {
    const items = mode === "proposed" ? assets : currentEntries;
    return items.filter((item) => {
      const itemCategory = mode === "proposed" ? categoryFor(item as ManifestAsset) : (item as PixelAssetDefinition).group;
      const name = mode === "proposed" ? labelFromId(item.id) : (item as PixelAssetDefinition).name;
      return (category === "All" || itemCategory.toLowerCase() === category.toLowerCase()) &&
        name.toLowerCase().includes(query.trim().toLowerCase());
    });
  }, [assets, category, currentEntries, mode, query]);

  const selectedProposal = mode === "proposed" ? assets.find((asset) => asset.id === selectedId) :
    assets.find((asset) => asset.id === currentToProposed[selectedId]);
  const selectedCurrent = mode === "current" ? currentEntries.find((entry) => entry.id === selectedId) :
    currentEntries.find((entry) => entry.id === proposedToCurrent[selectedId]);
  const selectedProposalName = selectedProposal ? labelFromId(selectedProposal.id) : "";

  const selectItem = (item: ApprovedSpriteAsset | PixelAssetDefinition) => setSelectedId(item.id);
  const itemName = (item: ApprovedSpriteAsset | PixelAssetDefinition) => mode === "proposed"
    ? labelFromId(item.id) : (item as PixelAssetDefinition).name;
  const itemUrl = (item: ApprovedSpriteAsset | PixelAssetDefinition) => mode === "proposed"
    ? approvedSpriteUrl(item as ApprovedSpriteAsset) : currentImageUrls.get(item.id) ?? "";
  const itemDimensions = (item: ApprovedSpriteAsset | PixelAssetDefinition) => `${item.width} × ${item.height}`;

  return <main className="hm-showcase">
    <header className="hm-showcase-header">
      <a className="hm-showcase-brand" href="/" aria-label="Return to HappyMachines office"><img src="/brand/happymachines-horizontal-dark.svg" alt="HappyMachines" /></a>
      <div className="hm-showcase-title"><span>ASSET LIBRARY</span><h1>Sprite showcase</h1></div>
      <nav className="hm-showcase-scene-links" aria-label="Scene preview">
        <a className="hm-back-office" href="/?assetMode=hd2d">HD-2D office <span aria-hidden="true">↗</span></a>
        <a className="hm-back-office is-quiet" href="/?assetMode=procedural">Compare procedural</a>
      </nav>
    </header>

    <section className="hm-showcase-controls" aria-label="Sprite library filters">
      <div className="hm-showcase-mode" role="tablist" aria-label="Asset version">
        <AppButton role="tab" aria-selected={mode === "proposed"} onClick={() => { setMode("proposed"); setCategory("All"); setSelectedId("office-monstera-01"); }}>Proposed <span>{assets.length || "—"}</span></AppButton>
        <AppButton role="tab" aria-selected={mode === "current"} onClick={() => { setMode("current"); setCategory("All"); setSelectedId("plant-floor"); }}>Current <span>{currentEntries.length}</span></AppButton>
      </div>
      <label className="hm-showcase-search"><span aria-hidden="true">⌕</span><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a sprite" aria-label="Find a sprite" /></label>
      <div className="hm-showcase-categories" aria-label="Sprite categories">
        {categories.map((item) => <AppButton key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</AppButton>)}
      </div>
    </section>

    <div className="hm-showcase-layout">
      <section className="hm-showcase-gallery" aria-label={`${mode} sprites`}>
        <div className="hm-showcase-section-title"><h2>{mode === "proposed" ? "Proposed assets" : "Current assets"}</h2><span>{visibleItems.length} sprites</span></div>
        {loadError && mode === "proposed" ? <p className="hm-showcase-empty">{loadError}</p> : visibleItems.length === 0 ? <p className="hm-showcase-empty">No sprites match this filter.</p> :
          <div className="hm-showcase-grid">{visibleItems.map((item) => {
            const selected = item.id === selectedId;
            const name = itemName(item);
            const isCurrent = mode === "current";
            return <AppButton key={item.id} className={`hm-sprite-card ${selected ? "is-selected" : ""}`} aria-pressed={selected} onClick={() => selectItem(item)}>
              <span className="hm-sprite-card-image"><img src={itemUrl(item)} alt="" loading="lazy" /></span>
              <span className="hm-sprite-card-meta"><strong>{name}</strong><small>{itemDimensions(item)} px · {isCurrent ? "Current" : "Proposed"}</small></span>
            </AppButton>;
          })}</div>}
      </section>

      <aside className="hm-showcase-detail" aria-label="Selected sprite north star and recreation">
        <div className="hm-showcase-detail-heading"><div><span>ASSET RECREATION</span><h2>{selectedProposalName || selectedCurrent?.name || "Choose a sprite"}</h2></div>
          {selectedProposal && <span className="hm-showcase-dimensions">{selectedProposal.width} × {selectedProposal.height} px</span>}
        </div>
        <div className="hm-showcase-comparison">
          <article className="hm-showcase-preview">
            <header><strong>NORTH STAR</strong><span>{selectedProposal ? "Supplied reference PNG" : "No reference PNG mapped"}</span></header>
            {selectedProposal ? <div className="hm-showcase-art"><img src={approvedSpriteUrl(selectedProposal)} alt={`${selectedProposalName}, north star reference`} /></div> :
              <div className="hm-showcase-empty-art"><span>REFERENCE</span><p>Select a proposed PNG to load its north star artwork.</p></div>}
          </article>
          <article className="hm-showcase-preview is-recreation">
            <header><strong>{selectedProposal?.id === "office-monstera-01" || selectedProposal?.id === "modern-sleek-monitor-01" ? "LIVE OFFICE SPRITE · V01" : "PIXELLAB RECREATION · V01"}</strong><span>{selectedProposal?.id === "office-monstera-01" ? "109 × 117 px · transparent PNG" : selectedProposal?.id === "modern-sleek-monitor-01" ? "48 × 48 px · transparent PNG" : selectedProposal?.id === "floor-plant-01" ? "148 × 270 px · transparent PNG" : "Recreation not started"}</span></header>
            {selectedProposal?.id === "office-monstera-01" || selectedProposal?.id === "modern-sleek-monitor-01" ? <div className="hm-showcase-art"><img src={approvedSpriteUrl(selectedProposal)} alt={`${selectedProposalName}, proposed sprite used in the live office`} /></div> :
              selectedProposal?.id === "floor-plant-01" ? <div className="hm-showcase-art"><img src="/design/reviews/floor-plant/pixellab-north-star-v01.png" alt="PixelLab recreation of the north-star floor plant" /></div> :
              <div className="hm-showcase-empty-art"><span>IN QUEUE</span><p>A PixelLab PNG recreation has not been made for this sprite yet.</p></div>}
          </article>
        </div>
        <p className="hm-showcase-note">The supplied north star stays unchanged. This PixelLab pass is a separate transparent PNG, scaled with nearest-neighbor pixels for review.</p>
      </aside>
    </div>
  </main>;
}

export function mountSpriteShowcase(root: HTMLElement) {
  document.documentElement.classList.add("hm-showcase-document");
  createRoot(root).render(<Showcase />);
}
