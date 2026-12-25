import type { ModelProfile } from "../../server/providers";
import { RadioGroup, RadioGroupItem } from "./components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";

export type Provider = ModelProfile["kind"] | NonNullable<ModelProfile["engine"]>;
const providers = {
  "chatgpt-plan": ["ChatGPT", "Codex · Plan", "openai"],
  "claude-code": ["Claude Code", "Subscription", "claude-color"],
  copilot: ["GitHub Copilot", "Account", "githubcopilot"],
  "github-copilot": ["GitHub Copilot", "Signed-in account", "githubcopilot"],
  ollama: ["Ollama", "Local", "ollama"],
  openai: ["OpenAI", "Compatible API", "openai"],
  anthropic: ["Anthropic", "API", "anthropic"],
  azure: ["Azure", "Deployment", "azure-color"],
} satisfies Record<Provider, string[]>;

export function newProviderDraft(provider: Provider, id = "") {
  const engine = provider === "chatgpt-plan" || provider === "claude-code" || provider === "github-copilot" ? provider : "";
  const kind = provider === "chatgpt-plan" ? "openai" : provider === "claude-code" ? "anthropic" :
    provider === "github-copilot" ? "copilot" : provider;
  return {
    id, kind: kind as ModelProfile["kind"], engine: engine as "" | NonNullable<ModelProfile["engine"]>,
    model: provider === "claude-code" ? "default" : "", connectionId: "", endpoint: kind === "ollama" ? "http://127.0.0.1:11434/v1" : "",
    credentialEnv: "", wireApi: "completions" as "completions" | "responses", wireModel: "",
    maxPromptTokens: "", maxOutputTokens: "", maxContextWindowTokens: "", azureApiVersion: "",
    supportsVision: false, supportsReasoningEffort: false,
  };
}

export function ProviderMark({ provider }: { provider: Provider }) {
  return <img className="hm-provider-mark" width="24" height="24" alt=""
    src={`/brand/providers/${providers[provider][2]}.svg`} />;
}

export function ProviderPicker({ value, onChange }: { value: Provider; onChange: (provider: Provider) => void }) {
  return <RadioGroup className="hm-provider-grid" aria-label="Provider" value={value}
    onValueChange={next => onChange(next as Provider)}>
    {(Object.keys(providers) as Provider[]).map(key => <label key={key} className="hm-provider-choice">
      <ProviderMark provider={key} />
      <span className="hm-provider-copy"><span>{providers[key][0]}</span><small>{providers[key][1]}</small></span>
      <RadioGroupItem value={key} />
    </label>)}
  </RadioGroup>;
}

export function ModelPicker({ label, profiles, value, onChange, retired, disabled }: {
  label: string; profiles: readonly ModelProfile[]; value: string; onChange: (id: string) => void;
  retired: ReadonlySet<string>; disabled?: boolean;
}) {
  const options = profiles.map(profile => {
    const provider = profile.engine ?? profile.kind;
    const unavailable = provider === "chatgpt-plan" && retired.has(profile.model);
    const detail = [providers[provider][0], profile.id, unavailable && "Retired"].filter(Boolean).join(" · ");
    return { value: profile.id, disabled: unavailable, label:
      <span className="hm-model-option" title={profile.model + " · " + detail}>
        <ProviderMark provider={provider} />
        <span className="hm-provider-copy"><span>{profile.model === "auto" ? "Automatic" : profile.model}</span>
          <small>{detail}</small></span>
      </span> };
  });
  return <div className="hm-model-field"><span>{label}</span>
    <Select items={options} value={value} disabled={disabled} onValueChange={id => { if (id) onChange(id); }}>
      <SelectTrigger aria-label={label} className="hm-model-trigger"><SelectValue /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map(item => <SelectItem key={item.value} value={item.value} disabled={item.disabled}>
          {item.label}
        </SelectItem>)}
      </SelectContent>
    </Select>
  </div>;
}
