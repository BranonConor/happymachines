import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Banner, BannerStack, type BannerVariant } from "../../agent-inc-live/src/components/ui/banner";

function Fixture() {
  const [notices, setNotices] = useState<BannerVariant[]>(["error", "success", "info", "warning"]);
  return <BannerStack fixed>{notices.map(variant =>
    <Banner key={variant} variant={variant} actions={<>
      <button onClick={() => setNotices(current => current.filter(item => item !== variant))}>Dismiss {variant}</button>
      <button disabled>Unavailable</button>
    </>}>{variant} notice</Banner>)}</BannerStack>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
