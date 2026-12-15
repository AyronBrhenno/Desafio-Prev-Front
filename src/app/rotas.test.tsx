import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

  it("consulta o catálogo da API para buscas sem acento na página inicial", async () => {
    const averbacao = { codigo: "MTP03", nome: "Averbação", descricao: "Certidão do tempo de contribuição", gera_protocolo: true };
    const aposentadoria = { codigo: "MTP01", nome: "Aposentadoria", descricao: "Orientação para aposentadoria", gera_protocolo: true };
    const fetchCatalogo = vi.fn(async (url: string) => {
      if (url.endsWith("/auth/refresh")) return new Response(null, { status: 401 });
      if (url.endsWith("/servicos?busca=averbacao")) return Response.json([averbacao]);
      return Response.json([averbacao, aposentadoria]);
    });
    vi.stubGlobal("fetch", fetchCatalogo);
    renderComNavegacao(<Provedores><InicioPage /></Provedores>, "/");

    await screen.findByRole("heading", { name: "Aposentadoria" });
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar serviço" }), { target: { value: " averbacao " } });
    await screen.findByRole("heading", { name: "Averbação" });
    expect(fetchCatalogo.mock.calls.some(([url]) => url.endsWith("/servicos?busca=averbacao"))).toBe(true);
    expect(screen.queryByRole("heading", { name: "Aposentadoria" })).not.toBeInTheDocument();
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
});
