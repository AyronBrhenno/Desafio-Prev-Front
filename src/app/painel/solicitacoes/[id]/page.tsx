import { Protegida } from "@/auth/Protegida";
import { PedidoGestor } from "@/screens/atendimento-gestor";

export default function PedidoGestorPage() {
  return <Protegida permissao="minuta:ler"><PedidoGestor /></Protegida>;
}
