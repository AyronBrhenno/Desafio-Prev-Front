import { Protegida } from "@/auth/Protegida";
import { Relatorios } from "@/screens/relatorios-gestor";

export default function RelatoriosPage() {
  return <Protegida permissao="relatorio:ler"><Relatorios /></Protegida>;
}
