import { Protegida } from "@/auth/Protegida";
import { CentralAprovacoes } from "@/screens/atendimento-gestor";

export default function CentralAprovacoesPage() {
  return <Protegida permissao="revisao_individual:decidir"><CentralAprovacoes /></Protegida>;
}
