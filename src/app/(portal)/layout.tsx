import type { ReactNode } from "react";
import { LayoutPortal } from "@/components/layout";

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <LayoutPortal>{children}</LayoutPortal>;
}
