import * as React from "react";
import { setIcon } from "obsidian";

export function TitleIcon({ icon }: { icon: string }) {
  const ref = React.useRef<HTMLSpanElement | null>(null);

  React.useEffect(() => {
    if (!ref.current) return;
    setIcon(ref.current, icon);
  }, [icon]);

  return <span ref={ref} className="smart-notes-title-icon" aria-hidden="true" />;
}
