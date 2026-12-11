import { Protegida } from "@/auth/Protegida";
import { IntelligenceCommandCenter } from "@/screens/intelligence-command-center";

export default function IntelligenceCommandCenterPage() {
  return <Protegida permissao="processamento:monitorar"><IntelligenceCommandCenter /></Protegida>;
}
