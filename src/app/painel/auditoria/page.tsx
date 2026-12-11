import { Protegida } from "@/auth/Protegida";
import { Auditoria } from "@/screens/painel-gestao";

export default function AuditoriaPage() {
  return <Protegida permissao="auditoria:ler"><Auditoria /></Protegida>;
}
