import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getRedirectUrl, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MinhasSolicitacoesPage from "@/app/(portal)/(sessao)/minhas-solicitacoes/page";
import NovaSolicitacaoPage from "@/app/(portal)/(sessao)/solicitacoes/nova/page";
import PortalLayout from "@/app/(portal)/layout";
import InicioPage from "@/app/(portal)/page";
import ServicoDetalhePage from "@/app/(portal)/servicos/[codigo]/page";
import ServicosPage from "@/app/(portal)/servicos/page";
import AprovacoesPage from "@/app/painel/aprovacoes/page";
import AuditoriaPage from "@/app/painel/auditoria/page";
import PainelLayout from "@/app/painel/layout";
import RelatorioPage from "@/app/painel/relatorios/[id]/page";
import PedidoPage from "@/app/painel/solicitacoes/[id]/page";
import { useAuth } from "@/auth/AuthContext";
import { api } from "@/lib/api";
import type { Analise, Usuario } from "@/lib/tipos";
import { renderComNavegacao } from "@/test/navegacao";
import config from "../../next.config.mjs";

vi.mock("@/auth/AuthContext", async (original) => ({ ...await original<typeof import("@/auth/AuthContext")>(), useAuth: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), api: vi.fn() }));

const momento = "2026-12-11T12:00:00Z";
const gestor: Usuario = { id: "gestor", nome: "Gestor Exemplo", email: "gestor@demo.mtprev.example", perfis: ["GESTOR"], ativo: true, preferencias: null };
const resumo = { total: 1, aguardando_aprovacao: 1, relatorios_pendentes: 1, em_correcao: 0, aguardando_cidadao: 0, respondidas: 0, por_situacao: { AGUARDANDO_REVISAO: 1 } };
function analise(): Analise {
  const dicionario = { protocolo: "MTP-2026-000001", categoria: "MTP03", servico_nome: "Averbação", dados_extraidos: {}, verificacoes: [], fontes: [], pendencias: [], resultado_proposto: null, minuta_resposta: "Resposta preparada para orientar o cidadão.", versao: 2, modelo: "teste", versao_prompt: "v1", limitacoes: [], aviso: "Protótipo acadêmico" };
  return {
    solicitacao: { id: "sol1", protocolo: dicionario.protocolo, categoria: "MTP03", servico_nome: "Averbação", situacao: "AGUARDANDO_REVISAO", situacao_rotulo: "Aguardando aprovação do gestor", criado_em: momento, atualizado_em: momento, responsavel_nome: null, solicitante_nome: "Diego Exemplo", pendencias_abertas: 0, descricao: "Pedido de orientação para averbação.", dados_informados: {}, documentos: [], pendencias: [], pode_complementar: false, resposta_disponivel: false, possivel_duplicata: false, categoria_sugerida: null },
    acoes: { decidir: true, editar_minuta: true, corrigir_dados: true, reprocessar: false, assumir: true, orientacao: "Confira e decida." },
    minuta_vigente: { id: "minuta2", versao: 2, situacao: "aguardando_revisao", hash_conteudo: "b".repeat(64) },
    dados_extraidos: [], verificacoes: [], minutas: [{ id: "minuta2", versao: 2, situacao: "aguardando_revisao", autoria: "gestor", modelo: "teste", versao_prompt: "v1", cobertura_evidencias: "completa", hash_conteudo: "b".repeat(64), minuta_texto: dicionario.minuta_resposta, dicionario, criado_em: momento, revisoes: [] }],
  };
}

let dados: Analise;
const consultas: QueryClient[] = [];
function montar(rota: string, tela: ReactNode, params?: Record<string, string>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  consultas.push(qc);
  return renderComNavegacao(<QueryClientProvider client={qc}>{tela}</QueryClientProvider>, rota, params);
}

async function destino(rota: string) {
  const url = new URL(rota, "http://localhost:5173");
  const resposta = await unstable_getResponseFromNextConfig({ url: url.href, nextConfig: config });
  const fim = new URL(getRedirectUrl(resposta) ?? url);
  return fim.pathname + fim.search;
}

beforeEach(() => {
  dados = analise();
  vi.mocked(useAuth).mockReturnValue({ usuario: gestor, carregando: false, saindo: false, pode: () => true, tem: (p) => p === "GESTOR", entrar: vi.fn(), sair: vi.fn(), recarregar: vi.fn() });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(async (caminho) => {
    if (caminho === "/solicitacoes/sol1/analise") return dados;
    if (caminho === "/solicitacoes/resumo-gestao") return resumo;
    if (caminho.startsWith("/solicitacoes?")) return { itens: [dados.solicitacao], total: 1, pagina: 1, tamanho: 15 };
    if (caminho === "/relatorios/rel1/versoes") return [{ id: "rel1", versao: 1 }];
    if (caminho === "/relatorios/rel1") return { relatorio: { id: "rel1", titulo: "Relatório de exemplo", versao: 1, situacao: "aguardando_revisao", texto: "Texto do relatório com os indicadores conferidos pelo gestor responsável.", filtros: {}, modelo: "teste", limitacoes: "Dados fictícios." }, snapshot: { hash: "abc", dados: {}, criado_em: momento, versao_formulas: "v1" }, revisoes: [], numeros_fora_do_snapshot: [] };
    return [];
  });
});
afterEach(() => { cleanup(); consultas.splice(0).forEach((qc) => qc.clear()); vi.clearAllMocks(); });

describe("painel único do gestor", () => {
  it.each(["/painel/solicitacoes/sol1", "/painel/fila/sol1", "/painel/revisao/sol1"])("permite aprovar ao abrir o pedido por %s", async (rota) => {
    const caminho = await destino(rota);
    expect(caminho).toBe("/painel/solicitacoes/sol1");
    montar(caminho, <PainelLayout><PedidoPage /></PainelLayout>, { id: "sol1" });
    const botao = await screen.findByRole("button", { name: "Aprovar e enviar ao cidadão" });
    expect(botao).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: /Justificativa da decisão/ }), { target: { value: "Fontes e documentos conferidos." } });
    expect(botao).toBeEnabled();
    const anterior = vi.mocked(api).getMockImplementation()!;
    let concluir: (valor: unknown) => void = () => undefined;
    vi.mocked(api).mockImplementation((caminho, opcoes) => caminho.endsWith("/aprovar") ? new Promise((resolve) => { concluir = resolve; }) : anterior(caminho, opcoes));
    fireEvent.click(botao);
    await waitFor(() => expect(api).toHaveBeenCalledWith("/revisoes/individuais/sol1/aprovar", { method: "POST", json: { justificativa: "Fontes e documentos conferidos.", versao: 2, hash_conteudo: "b".repeat(64) } }));
    expect(screen.getByRole("button", { name: "Reprovar resposta" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Solicitar correção" })).toBeDisabled();
    dados = { ...dados, solicitacao: { ...dados.solicitacao, situacao: "RESPONDIDA", resposta_disponivel: true }, acoes: { ...dados.acoes, decidir: false } };
    concluir({ decisao: "aprovar" });
    expect(await screen.findByRole("link", { name: "Ver resposta publicada" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aprovar e enviar ao cidadão" })).not.toBeInTheDocument();
  });

  it("exibe a central com solicitações e relatórios e um link direto no menu", async () => {
    montar("/painel/aprovacoes", <PainelLayout><AprovacoesPage /></PainelLayout>);
    expect(await screen.findByRole("heading", { name: "Central de aprovações" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Revisar e aprovar/i })).toHaveAttribute("href", "/painel/solicitacoes/sol1");
    expect(screen.getByRole("link", { name: "Aprovações" })).toHaveAttribute("href", "/painel/aprovacoes");
    expect(screen.getByRole("tab", { name: /Relatórios/ })).toBeInTheDocument();
  });

  it("mostra a orientação da próxima etapa quando os dados precisam ser reprocessados", async () => {
    dados.acoes = { ...dados.acoes, decidir: false, editar_minuta: false, reprocessar: true, orientacao: "Os dados foram corrigidos. Reprocesse o pedido para atualizar a resposta." };
    dados.solicitacao.situacao = "EM_CORRECAO";
    montar("/painel/solicitacoes/sol1", <PainelLayout><PedidoPage /></PainelLayout>, { id: "sol1" });
    expect(await screen.findByRole("button", { name: "Reprocessar pedido" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aprovar e enviar ao cidadão" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar resposta" })).not.toBeInTheDocument();
  });

  it("mostra a contagem retornada pela verificação da auditoria", async () => {
    const anterior = vi.mocked(api).getMockImplementation()!;
    vi.mocked(api).mockImplementation(async (caminho, opcoes) => {
      if (caminho === "/auditoria/integridade") return { integra: true, eventos_verificados: 42, primeiro_inconsistente: null };
      if (caminho.startsWith("/auditoria/eventos")) return { itens: [], total: 0 };
      return anterior(caminho, opcoes);
    });
    montar("/painel/auditoria", <PainelLayout><AuditoriaPage /></PainelLayout>);
    fireEvent.click(await screen.findByRole("button", { name: "Verificar integridade" }));
    expect(await screen.findByText("Cadeia íntegra: 42 eventos verificados.")).toBeInTheDocument();
  });

  it("redige uma sugestão a partir da orientação do gestor e só aplica quando ele escolhe", async () => {
    const anterior = vi.mocked(api).getMockImplementation()!;
    const texto = "Sua certidão foi recebida. Acompanhe a análise pelo portal.";
    vi.mocked(api).mockImplementation(async (caminho, opcoes) =>
      caminho.endsWith("/minuta/sugestao") ? { texto } : anterior(caminho, opcoes));
    montar("/painel/solicitacoes/sol1", <PainelLayout><PedidoPage /></PainelLayout>, { id: "sol1" });
    fireEvent.click(await screen.findByRole("button", { name: "Editar resposta" }));
    const gerar = screen.getByRole("button", { name: "Gerar sugestão com IA" });
    expect(gerar).toBeDisabled();
    const orientacoes = "Certidão recebida. Orientar acompanhamento pelo portal.";
    fireEvent.change(screen.getByRole("textbox", { name: "Orientações para a IA" }), { target: { value: orientacoes } });
    fireEvent.click(gerar);
    const aplicar = await screen.findByRole("button", { name: "Usar sugestão na resposta" });
    const resposta = screen.getByRole("textbox", { name: "Resposta" });
    expect(resposta).toHaveValue("Resposta preparada para orientar o cidadão.");
    expect(api).toHaveBeenCalledWith("/revisoes/individuais/sol1/minuta/sugestao", {
      method: "POST", json: { orientacoes, versao_base: 2 },
    });
    fireEvent.click(aplicar);
    expect(resposta).toHaveValue(texto);
    expect(screen.getByRole("button", { name: "Salvar nova versão" })).toBeDisabled();
    expect(api).not.toHaveBeenCalledWith("/revisoes/individuais/sol1/minuta", expect.anything());
  });

  it("exige salvar ou cancelar uma edição de relatório antes de aprovar", async () => {
    montar("/painel/relatorios/rel1", <PainelLayout><RelatorioPage /></PainelLayout>, { id: "rel1" });
    const aprovar = await screen.findByRole("button", { name: "Aprovar e liberar PDF" });
    fireEvent.change(screen.getByRole("textbox", { name: /Justificativa/ }), { target: { value: "Indicadores conferidos." } });
    expect(aprovar).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Editar texto" }));
    expect(screen.queryByRole("button", { name: "Aprovar e liberar PDF" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar nova versão" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar edição" }));
    expect(screen.getByRole("button", { name: "Aprovar e liberar PDF" })).toBeEnabled();
  });

  it("remove o simulador da navegação pública e encaminha o endereço antigo aos serviços", async () => {
    vi.mocked(useAuth).mockReturnValue({ ...useAuth(), usuario: null });
    const caminho = await destino("/simulador");
    expect(caminho).toBe("/servicos");
    montar(caminho, <PortalLayout><ServicosPage /></PortalLayout>);
    expect(await screen.findByRole("heading", { name: /Serviços/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Simulador" })).not.toBeInTheDocument();
  });

  it("exibe o painel no início para o gestor e oculta a busca e os links de serviços", async () => {
    montar("/", <PortalLayout><InicioPage /></PortalLayout>);
    expect(screen.getByRole("link", { name: "Acessar painel do gestor" })).toHaveAttribute("href", "/painel/dashboard");
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /serviços/i })).not.toBeInTheDocument();
    expect(api).not.toHaveBeenCalledWith("/servicos");
  });

  it.each([
    ["/servicos", ServicosPage],
    ["/servicos/MTP01", ServicoDetalhePage],
    ["/minhas-solicitacoes", MinhasSolicitacoesPage],
    ["/solicitacoes/nova?servico=MTP01", NovaSolicitacaoPage],
  ])("restringe a rota %s ao cidadão", (rota, Tela) => {
    montar(rota, <PortalLayout><Tela /></PortalLayout>);
    expect(screen.getByText("Acesso exclusivo do cidadão")).toBeVisible();
    expect(screen.getByRole("link", { name: "Voltar ao painel" })).toHaveAttribute("href", "/painel/dashboard");
    expect(screen.queryByRole("link", { name: "Nova solicitação" })).not.toBeInTheDocument();
  });

  it("permite abrir a aba de relatórios da central", async () => {
    montar("/painel/aprovacoes", <PainelLayout><AprovacoesPage /></PainelLayout>);
    await userEvent.click(await screen.findByRole("tab", { name: /Relatórios/ }));
    expect(await screen.findByText("Nenhum relatório aguardando aprovação.")).toBeInTheDocument();
  });
});
