import { Protegida } from "@/auth/Protegida";
import { Usuarios } from "@/screens/painel-gestao";

export default function UsuariosPage() {
  return <Protegida permissao="usuario:gerenciar"><Usuarios /></Protegida>;
}
