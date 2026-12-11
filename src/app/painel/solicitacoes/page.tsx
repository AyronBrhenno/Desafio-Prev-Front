import { Protegida } from "@/auth/Protegida";
import { SolicitacoesGestor } from "@/screens/atendimento-gestor";

export default function SolicitacoesGestorPage() {
  return <Protegida permissao="solicitacao:ler_todas"><SolicitacoesGestor /></Protegida>;
}
