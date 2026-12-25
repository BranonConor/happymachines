import type { ReactNode } from "react"
import { AlertCircleIcon, CheckCircle2Icon, InfoIcon, TriangleAlertIcon } from "lucide-react"
import "./banner.css"

export type BannerVariant = "error" | "success" | "info" | "warning"

const icons = {
  error: AlertCircleIcon,
  success: CheckCircle2Icon,
  info: InfoIcon,
  warning: TriangleAlertIcon,
}

export function Banner({ variant, children, actions, className = "" }: {
  variant: BannerVariant
  children: ReactNode
  actions?: ReactNode
  className?: string
}) {
  const Icon = icons[variant]
  return <div className={`hm-banner hm-banner--${variant} ${className}`}>
    <Icon className="hm-banner-icon" aria-hidden="true" />
    <div className="hm-banner-message" role={variant === "error" ? "alert" : "status"}>{children}</div>
    {actions && <div className="hm-banner-actions">{actions}</div>}
  </div>
}

export function BannerStack({ children, fixed = false }: { children: ReactNode; fixed?: boolean }) {
  return <div className={`hm-banner-stack${fixed ? " hm-banner-stack--fixed" : ""}`}
    aria-label="Notifications" role="region" tabIndex={fixed ? 0 : undefined}>{children}</div>
}
