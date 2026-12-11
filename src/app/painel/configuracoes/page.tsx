import { Protegida } from "@/auth/Protegida";
import { Configuracoes } from "@/screens/painel-gestao";

export default function ConfiguracoesPage() {
  return <Protegida permissao="parametros:configurar"><Configuracoes /></Protegida>;
}
