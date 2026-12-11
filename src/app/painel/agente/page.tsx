import { Protegida } from "@/auth/Protegida";
import { Agente } from "@/screens/painel-gestao";

export default function AgentePage() {
  return <Protegida permissao="processamento:monitorar"><Agente /></Protegida>;
}
