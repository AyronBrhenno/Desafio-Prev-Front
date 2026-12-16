"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";
import { inicioDoPerfil, useAuth } from "@/auth/AuthContext";
import { Alerta, Carregando, LinkButton } from "@/components/ui";

function RedirecionarParaEntrar() {
  const caminho = usePathname();
  const busca = useSearchParams().toString();
  const router = useRouter();

  useEffect(() => {
    const proximo = caminho + (busca ? `?${busca}` : "");
    router.replace(`/entrar?proximo=${encodeURIComponent(proximo)}`);
  }, [busca, caminho, router]);

  return <Carregando texto="Abrindo a página de login…" />;
}

/** A API valida a sessão e as permissões de cada operação. */
export function Protegida({ permissao, children }: { permissao?: string; children: ReactNode }) {
  const { usuario, carregando, saindo, pode } = useAuth();
  if (saindo) return <Carregando texto="Encerrando sessão…" />;
  if (carregando) return <Carregando texto="Verificando sessão…" />;
  if (!usuario) {
    return (
      <Suspense fallback={<Carregando />}>
        <RedirecionarParaEntrar />
      </Suspense>
    );
  }
  if (permissao && !pode(permissao)) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <Alerta tipo="erro" titulo="Acesso exclusivo do gestor">
          Entre com uma conta de Gestor para acessar o painel. Cidadãos acompanham seus pedidos em Minhas solicitações.
        </Alerta>
      </div>
    );
  }
  return <Suspense fallback={<Carregando />}>{children}</Suspense>;
}

export function AreaCidadao({ publica = false, children }: { publica?: boolean; children: ReactNode }) {
  const { usuario, carregando, saindo } = useAuth();
  if (saindo) return <Carregando texto="Encerrando sessão…" />;
  if (carregando) return <Carregando texto="Verificando sessão…" />;
  if (usuario && !usuario.perfis.includes("CIDADAO")) {
    return (
      <div className="mx-auto max-w-xl space-y-4 p-6">
        <Alerta tipo="erro" titulo="Acesso exclusivo do cidadão">
          Entre com uma conta de cidadão para acessar os serviços e registrar solicitações.
        </Alerta>
        <LinkButton href={inicioDoPerfil(usuario)}>Voltar ao painel</LinkButton>
      </div>
    );
  }
  return publica ? children : <Protegida>{children}</Protegida>;
}
