import { Protegida } from "@/auth/Protegida";
import { RelatorioDetalhe } from "@/screens/relatorios-gestor";

export default function RelatorioDetalhePage() {
  return <Protegida permissao="relatorio:ler"><RelatorioDetalhe /></Protegida>;
}
