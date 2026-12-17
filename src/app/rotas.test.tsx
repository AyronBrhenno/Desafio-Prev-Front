import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProtocoloPage from "@/app/(portal)/(sessao)/solicitacoes/[id]/page";
import ComplementarPage from "@/app/(portal)/(sessao)/solicitacoes/[id]/complementar/page";
import AcessibilidadePage from "@/app/(portal)/acessibilidade/page";
import PortalLayout from "@/app/(portal)/layout";
import InicioPage from "@/app/(portal)/page";
import DashboardPage from "@/app/painel/dashboard/page";
import PainelLayout from "@/app/painel/layout";
import { Provedores } from "@/app/provedores";
import { renderComNavegacao } from "@/test/navegacao";

afterEach(() => vi.unstubAllGlobals());

describe("rotas", () => {
  it("redireciona ao login sem sessão e preserva os filtros da rota protegida", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "sem sessão" }), { status: 401, headers: { "Content-Type": "application/json" } })));
    const { router } = renderComNavegacao(
      <Provedores><PainelLayout><DashboardPage /></PainelLayout></Provedores>,
      "/painel/dashboard?inicio=2026-01-01",
    );
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/entrar?proximo=%2Fpainel%2Fdashboard%3Finicio%3D2026-01-01"));
  });

  it("identifica o ambiente acadêmico", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("/auth/") ? new Response("{}", { status: 401 }) : new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }))));
    renderComNavegacao(
      <Provedores><PortalLayout><AcessibilidadePage /></PortalLayout></Provedores>,
      "/acessibilidade",
    );
    expect((await screen.findAllByText(/acadêmic/i)).length).toBeGreaterThan(0);
  });

  it("lista os serviços na página inicial sem exibir o formulário de busca", async () => {
    const averbacao = { codigo: "MTP03", nome: "Averbação", descricao: "Certidão do tempo de contribuição", gera_protocolo: true };
    const aposentadoria = { codigo: "MTP01", nome: "Aposentadoria", descricao: "Orientação para aposentadoria", gera_protocolo: true };
    const fetchCatalogo = vi.fn(async (url: string) => {
      if (url.endsWith("/auth/refresh")) return new Response(null, { status: 401 });
      return Response.json([averbacao, aposentadoria]);
    });
    vi.stubGlobal("fetch", fetchCatalogo);
    renderComNavegacao(<Provedores><InicioPage /></Provedores>, "/");

    await screen.findByRole("heading", { name: "Aposentadoria" });
    expect(screen.getByRole("heading", { name: "Averbação" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver serviços" })).toHaveAttribute("href", "/servicos");
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
    expect(fetchCatalogo.mock.calls.some(([url]) => url.endsWith("/servicos"))).toBe(true);
  });

  it("volta ao início ao encerrar a sessão dentro do painel", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/auth/refresh")) return Response.json({ access_token: "teste" });
      if (url.endsWith("/auth/me")) return Response.json({ id: "gestor", nome: "Gestor de teste", perfis: ["GESTOR"], permissoes: ["dashboard:ver"] });
      if (url.endsWith("/auth/logout")) return new Response(null, { status: 204 });
      return Response.json([]);
    }));
    const { router } = renderComNavegacao(
      <Provedores><PainelLayout><p>Painel carregado</p></PainelLayout></Provedores>,
      "/painel/dashboard",
    );
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("remove apenas o anexo autorizado pela API e atualiza o protocolo", async () => {
    const criado_em = "2026-12-11T12:00:00Z";
    const vidaFuncional = { id: "doc1", nome_original: "vida-funcional.pdf", formato: "pdf", tamanho_bytes: 100,
      tipo_documental: "vida_funcional", status: "processado", sha256: "a", pode_remover: false };
    const imagem = { id: "doc2", nome_original: "imagem.png", formato: "imagem", tamanho_bytes: 100,
      tipo_documental: null, status: "erro", sha256: "b", pode_remover: true };
    const protocolo = { id: "sol1", protocolo: "MTP-2026-000001", servico_nome: "Aposentadoria", criado_em,
      situacao: "AGUARDANDO_COMPLEMENTACAO", situacao_rotulo: "Aguardando complementação", pode_complementar: true,
      documentos: [vidaFuncional, imagem], dados_informados: {}, pendencias: [{ id: "p1", situacao: "aberta", descricao: "Imagem ilegível" }] };
    const fetchProtocolo = vi.fn(async (url: string, opcoes?: RequestInit) => {
      if (url.endsWith("/solicitacoes/sol1")) return Response.json(protocolo);
      if (url.endsWith("/solicitacoes/sol1/documentos/doc2") && opcoes?.method === "DELETE") {
        return Response.json({ ...protocolo, documentos: [vidaFuncional], pendencias: [], pode_complementar: false,
          situacao: "AGUARDANDO_REVISAO", situacao_rotulo: "Aguardando aprovação do gestor" });
      }
      if (url.endsWith("/historico")) return Response.json([]);
      return new Response(null, { status: 401 });
    });
    vi.stubGlobal("fetch", fetchProtocolo);
    vi.stubGlobal("confirm", vi.fn(() => true));
    renderComNavegacao(<Provedores><ProtocoloPage /></Provedores>, "/solicitacoes/sol1", { id: "sol1" });

    const botao = await screen.findByRole("button", { name: "Remover imagem.png" });
    expect(screen.queryByRole("button", { name: "Remover vida-funcional.pdf" })).not.toBeInTheDocument();
    fireEvent.click(botao);
    expect(await screen.findByText("Arquivo removido.")).toBeVisible();
    expect(screen.getByText("Aguardando aprovação do gestor")).toBeVisible();
    expect(screen.queryByText("Imagem ilegível")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "vida-funcional.pdf" })).toBeVisible();
  });

  it("permite desmarcar aposentadoria na complementação de uma averbação", async () => {
    const fetchComplementacao = vi.fn(async (url: string, opcoes?: RequestInit) => {
      if (url.endsWith("/solicitacoes/sol1")) return Response.json({ id: "sol1", protocolo: "MTP-2026-000001",
        categoria: "MTP03", dados_informados: { servicos_adicionais: ["MTP01"] }, pendencias: [], pode_complementar: true });
      if (url.endsWith("/servicos")) return Response.json([
        { codigo: "MTP01", nome: "Aposentadoria", campos: [{ nome: "email_contato", rotulo: "E-mail para contato", tipo: "email" }] },
        { codigo: "MTP03", nome: "Averbação", campos: [{ nome: "regime_origem", rotulo: "Regime de origem", tipo: "texto" }] },
      ]);
      if (url.endsWith("/complementacoes") && opcoes?.method === "POST") return Response.json({ id: "sol1" });
      return new Response(null, { status: 401 });
    });
    vi.stubGlobal("fetch", fetchComplementacao);
    const { router } = renderComNavegacao(<Provedores><ComplementarPage /></Provedores>, "/solicitacoes/sol1/complementar", { id: "sol1" });

    const aposentadoria = await screen.findByRole("checkbox", { name: "Aposentadoria" });
    const enviar = screen.getByRole("button", { name: "Enviar complementação" });
    expect(aposentadoria).toBeChecked();
    expect(enviar).toBeDisabled();
    fireEvent.click(aposentadoria);
    expect(screen.queryByLabelText("E-mail para contato")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Regime de origem")).toBeInTheDocument();
    fireEvent.click(enviar);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/solicitacoes/sol1"));
    const envio = fetchComplementacao.mock.calls.find(([url]) => url.endsWith("/complementacoes"))?.[1]?.body;
    expect((envio as FormData).get("dados")).toBe(JSON.stringify({ servicos_adicionais: [] }));
  });
});
