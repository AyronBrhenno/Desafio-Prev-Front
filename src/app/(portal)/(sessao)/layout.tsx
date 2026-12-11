import type { ReactNode } from "react";
import { Protegida } from "@/auth/Protegida";

export default function SessaoLayout({ children }: { children: ReactNode }) {
  return <Protegida>{children}</Protegida>;
}
