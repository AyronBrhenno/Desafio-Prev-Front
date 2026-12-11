import type { ReactNode } from "react";
import { Protegida } from "@/auth/Protegida";
import { LayoutPainel } from "@/components/layout";

export default function PainelLayout({ children }: { children: ReactNode }) {
  return (
    <Protegida permissao="dashboard:ver">
      <LayoutPainel>{children}</LayoutPainel>
    </Protegida>
  );
}
