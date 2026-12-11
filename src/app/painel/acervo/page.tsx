import { Protegida } from "@/auth/Protegida";
import { Acervo } from "@/screens/painel-gestao";

export default function AcervoPage() {
  return <Protegida permissao="acervo:ler"><Acervo /></Protegida>;
}
