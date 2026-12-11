import { Suspense } from "react";
import { Carregando } from "@/components/ui";
import { Entrar } from "@/screens/conta";

export default function EntrarPage() {
  return (
    <Suspense fallback={<Carregando texto="Abrindo a página de login…" />}>
      <Entrar />
    </Suspense>
  );
}
