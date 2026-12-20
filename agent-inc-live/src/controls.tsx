import type { ReactNode } from "react";
import type { ComponentProps } from "react";
import { Button } from "./components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
import { Switch as ShadcnSwitch } from "./components/ui/switch";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./components/ui/collapsible";

type AppButtonProps = Omit<ComponentProps<typeof Button>, "size" | "variant"> & {
  variant?: "icon" | "ghost" | "default" | "outline" | "secondary" | "destructive" | "link";
  size?: "default" | "xs" | "sm" | "lg" | "icon" | "icon-xs" | "icon-sm" | "icon-lg";
};

/** Standard shadcn button for controls inside panels and forms. */
export function AppButton({ variant, size, ...props }: AppButtonProps) {
  const icon = variant === "icon";
  return <Button {...props} variant={icon ? "ghost" : variant ?? "default"}
    size={size ?? (icon ? "icon-sm" : "sm")} />;
}

/** Standard shadcn icon button for inline panel controls. */
export function IconButton(props: ComponentProps<typeof Button>) {
  return <Button {...props} variant={props.variant ?? "ghost"} size={props.size ?? "icon-sm"} />;
}

export type SelectOption<Value extends string | number> = {
  value: Value;
  label: string;
  disabled?: boolean;
};

type SelectFieldProps<Value extends string | number> = {
  label: string;
  options: readonly SelectOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
};

export function SelectField<Value extends string | number>({
  label, options, value, onValueChange, disabled, readOnly, required, name, id,
}: SelectFieldProps<Value>) {
  const stringValue = value === undefined ? null : String(value);
  const items = options.map(option => ({ value: String(option.value), label: option.label }));
  return <Select value={stringValue ?? ""} items={items} onValueChange={next => {
      if (!next) return;
      const option = options.find(item => String(item.value) === next);
      if (option) onValueChange(option.value);
    }} disabled={disabled} readOnly={readOnly} name={name} required={required}>
    <SelectTrigger id={id} aria-label={label} className="w-full" size="sm">
      <SelectValue placeholder={label} />
    </SelectTrigger>
    <SelectContent>
      {options.map(option => <SelectItem key={String(option.value)} value={String(option.value)} disabled={option.disabled}>
        {option.label}
      </SelectItem>)}
    </SelectContent>
  </Select>;
}

export function Toggle({ label, checked, onCheckedChange, disabled, readOnly, name }: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  readOnly?: boolean;
  name?: string;
}) {
  return <ShadcnSwitch aria-label={label} checked={checked}
    onCheckedChange={onCheckedChange} disabled={disabled} readOnly={readOnly} name={name} />;
}

export const Disclosure = {
  Root: Collapsible,
  Panel: CollapsibleContent,
  Trigger: function DisclosureTrigger({ children, className }: { children: ReactNode; className?: string }) {
    return <CollapsibleTrigger className={className}>{children}</CollapsibleTrigger>;
  },
};
