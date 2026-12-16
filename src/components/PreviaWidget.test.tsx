import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "@/auth/AuthContext";
import { ChatPrevia, PreviaWidget } from "@/components/PreviaWidget";
import { api } from "@/lib/api";
import type { Mensagem, Usuario } from "@/lib/tipos";
import { NovaSolicitacao } from "@/screens/cidadao";
import { renderComNavegacao } from "@/test/navegacao";

vi.mock("@/auth/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), api: vi.fn() }));

const pergunta = "Como consultar meu protocolo?";
const resposta = "Acesse Minhas solicitações.";
const momento = "2026-12-14T12:00:00Z";
const conversa = { id: "conversa", ativa: true, titulo: "Atendimento", criado_em: momento, expira_em: momento };
const cidadao: Usuario = { id: "cidadao", nome: "Pessoa Cidadã", email: "cidadao@example.com", perfis: ["CIDADAO"], ativo: true, preferencias: null };

function mensagem(id: string, papel: Mensagem["papel"], conteudo: string): Mensagem {
  return { id, papel, conteudo, origem: "texto", criado_em: momento, fontes: null, intencao: null, servico_codigo: null, encaminhada_humano: false, alerta_seguranca: false, modo_geracao: null };
}

let cache: QueryClient;
function montar(usuario: Usuario | null, flutuante = false) {
  vi.mocked(useAuth).mockReturnValue({ usuario, carregando: false, saindo: false, pode: () => false, tem: () => false, entrar: vi.fn(), sair: vi.fn(), recarregar: vi.fn() });
  if (flutuante) {
    renderComNavegacao(<QueryClientProvider client={cache}><PreviaWidget /></QueryClientProvider>, "/");
    fireEvent.click(screen.getByRole("button", { name: "Abrir atendimento inteligente (TchapIA)" }));
  } else {
    renderComNavegacao(<QueryClientProvider client={cache}><ChatPrevia /></QueryClientProvider>, "/assistente");
  }
  return screen.getByRole("textbox", { name: "Mensagem para o TchapIA" });
}

function enviar(campo: HTMLElement) {
  fireEvent.change(campo, { target: { value: pergunta } });
  fireEvent.click(screen.getByRole("button", { name: "Enviar mensagem" }));
}

function respostaPendente() {
  let concluir!: (valor: unknown) => void;
  let falhar!: (erro: Error) => void;
  const promise = new Promise((resolve, reject) => {
    concluir = resolve;
    falhar = reject;
  });
  return { promise, concluir, falhar };
}

beforeEach(() => {
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(api).mockReset();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});

afterEach(() => {
  cleanup();
  cache.clear();
  sessionStorage.clear();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  vi.unstubAllGlobals();
});

describe("leitura das respostas do TchapIA", () => {
  function montarLeitura() {
    const conteudo = "### Como consultar\n- Abra **Minhas solicitações** [Fonte: Guia]\n- Entre no [Portal](https://exemplo.com)\n- Confira https://exemplo.com/ajuda.";
    sessionStorage.setItem("tchapia-visitante", JSON.stringify([mensagem("resposta", "assistente", conteudo)]));
    const vozPortuguesa = { lang: "pt-PT", localService: true };
    const vozBrasileira = { lang: "pt-BR", localService: true };
    class Fala {
      constructor(public text: string) {}
      onend?: () => void;
      onerror?: (e: { error: string }) => void;
    }
    const speak = vi.fn<(fala: Fala) => void>();
    const cancel = vi.fn();
    vi.stubGlobal("SpeechSynthesisUtterance", Fala);
    vi.stubGlobal("speechSynthesis", { speak, cancel, getVoices: () => [vozPortuguesa, vozBrasileira] });
    vi.mocked(api).mockResolvedValue({ sugestoes: [] });
    montar(null);
    return { speak, cancel, vozBrasileira, conteudo };
  }

  it("lê o texto com voz brasileira, ritmo mais lento e pausas entre os itens", () => {
    const { speak, vozBrasileira, conteudo } = montarLeitura();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));

    expect(speak).toHaveBeenCalledWith(expect.objectContaining({
      text: "Como consultar. Abra Minhas solicitações. Entre no Portal. Confira link na resposta.",
      voice: vozBrasileira,
      lang: "pt-BR",
      rate: 0.9,
    }));
    expect(screen.getByText((_texto, elemento) => elemento?.textContent === conteudo)).toBeVisible();
  });

  it("controla a leitura atual ao parar, tocar novamente ou receber um erro", () => {
    const { speak, cancel } = montarLeitura();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    fireEvent.click(screen.getByRole("button", { name: "Parar a leitura desta resposta" }));
    expect(cancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));

    act(() => speak.mock.calls[0]![0].onend?.());
    expect(screen.getByRole("button", { name: "Parar a leitura desta resposta" })).toBeVisible();

    act(() => speak.mock.calls[1]![0].onerror?.({ error: "language-unavailable" }));
    expect(screen.getByText(/não encontrou uma voz em português/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Ouvir esta resposta" })).toBeVisible();
  });
});

describe("envio no TchapIA", () => {
  it("retoma os campos já coletados ao reabrir a conversa de visitante", async () => {
    const estado = { servico: "MTP03", campos: { regime_origem: "INSS" }, descricao: "", adiados: [] };
    sessionStorage.setItem("tchapia-formulario-visitante", JSON.stringify(estado));
    vi.mocked(api).mockImplementation(async (caminho) => {
      if (caminho === "/chat/sugestoes") return { sugestoes: [] };
      return {
        ...mensagem("resposta", "assistente", "Em que data terminou esse período?"),
        intencao: "formulario", transcricao: null, acoes: [], sugestoes: ["Abrir formulário"],
        formulario: { ...estado, campos: { ...estado.campos, periodo_inicio: "2001-03-01" } },
      };
    });
    const campo = montar(null);
    fireEvent.change(campo, { target: { value: "01/03/2001" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar mensagem" }));

    expect(await screen.findByText("Em que data terminou esse período?")).toBeVisible();
    expect(api).toHaveBeenCalledWith("/chat/publico/mensagens", expect.objectContaining({
      json: expect.objectContaining({ conteudo: "01/03/2001", formulario: estado }),
    }));
    expect(screen.getByRole("button", { name: "Abrir formulário" })).toBeVisible();
  });

  it("abre o formulário do serviço e preenche os campos sem enviar a solicitação", async () => {
    vi.mocked(useAuth).mockReturnValue({ usuario: cidadao, carregando: false, saindo: false, pode: () => false,
      tem: () => false, entrar: vi.fn(), sair: vi.fn(), recarregar: vi.fn() });
    const comando = "Abra o formulário de aposentadoria";
    vi.mocked(api).mockImplementation(async (caminho, opcoes) => {
      if (caminho === "/chat/sugestoes") return { sugestoes: [] };
      if (caminho === "/chat/conversas") return opcoes?.method === "POST" ? conversa : [];
      if (caminho === "/servicos") return [{
        codigo: "MTP01", nome: "Aposentadoria", disponibilidade: "disponivel", gera_protocolo: true, documentos_exigidos: [],
        campos: [{ nome: "email_contato", rotulo: "E-mail para contato", tipo: "email", obrigatorio: true }],
      }];
      if (opcoes?.method !== "POST") return [];
      return {
        mensagem_usuario: mensagem("usuario", "usuario", comando),
        resposta: mensagem("resposta", "assistente", "Vou abrir o formulário."),
        sugestoes: [], acoes: [], perfil: [],
        navegacao: {
          destino: "/solicitacoes/nova?servico=MTP01",
          rascunho: { servico: "MTP01", campos: { email_contato: "cidadao@example.com" },
            descricao: "Quero solicitar análise da minha aposentadoria." },
        },
      };
    });
    function Portal() {
      return usePathname() === "/solicitacoes/nova" ? <NovaSolicitacao /> : <ChatPrevia />;
    }
    const { router } = renderComNavegacao(<QueryClientProvider client={cache}><Portal /></QueryClientProvider>, "/assistente");

    fireEvent.change(screen.getByRole("textbox", { name: "Mensagem para o TchapIA" }), { target: { value: comando } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar mensagem" }));

    expect(await screen.findByRole("heading", { name: "Nova solicitação" })).toBeVisible();
    expect(await screen.findByLabelText(/e-mail para contato/i)).toHaveValue("cidadao@example.com");
    expect(screen.getByLabelText(/descreva sua solicitação/i)).toHaveValue("Quero solicitar análise da minha aposentadoria.");
    expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/solicitacoes\/nova\?servico=MTP01&rascunho=[\da-f-]+$/));
    expect(vi.mocked(api).mock.calls.some(([caminho]) => caminho === "/solicitacoes")).toBe(false);
  });

  it.each(["/minhas-solicitacoes", "https://example.com"])("só navega para destinos do portal (%s)", async (destino) => {
    vi.mocked(api).mockImplementation(async (caminho) => caminho === "/chat/sugestoes" ? { sugestoes: [] } : {
      ...mensagem("resposta", "assistente", resposta), transcricao: null, sugestoes: [], acoes: [], navegacao: { destino },
    });
    const campo = montar(null);
    enviar(campo);
    await screen.findByText(resposta);
    expect(window.location.pathname).toBe(destino.startsWith("/") ? destino : "/assistente");
  });

  it.each([false, true])("exibe a pergunta durante o envio (com login: %s)", async (comLogin) => {
    const mensagens: Mensagem[] = [];
    const retorno = respostaPendente();
    vi.mocked(api).mockImplementation(async (caminho, opcoes) => {
      if (caminho === "/chat/sugestoes") return { sugestoes: [] };
      if (caminho === "/chat/conversas") return opcoes?.method === "POST" ? conversa : [];
      if (opcoes?.method === "POST") return retorno.promise;
      return mensagens.slice();
    });
    const campo = montar(comLogin ? cidadao : null);

    enviar(campo);
    expect(screen.getByText(pergunta, { selector: "p" })).toBeVisible();
    expect(campo).toHaveValue("");
    expect(screen.queryByText(resposta)).not.toBeInTheDocument();

    fireEvent.change(campo, { target: { value: "Próxima pergunta" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    const caminho = comLogin ? "/chat/conversas/conversa/mensagens" : "/chat/publico/mensagens";
    await waitFor(() => expect(vi.mocked(api).mock.calls.filter(([rota, opcoes]) => rota === caminho && opcoes?.method === "POST")).toHaveLength(1));

    const metadados = { sugestoes: [], acoes: [] };
    const mensagemUsuario = mensagem("usuario", "usuario", pergunta);
    const mensagemResposta = mensagem("resposta", "assistente", resposta);
    mensagens.push(mensagemUsuario, mensagemResposta);
    retorno.concluir(comLogin
      ? { ...metadados, mensagem_usuario: mensagemUsuario, resposta: mensagemResposta, perfil: [] }
      : { ...metadados, ...mensagemResposta, transcricao: null });

    expect(await screen.findByText(resposta)).toBeVisible();
    expect(screen.getAllByText(pergunta, { selector: "p" })).toHaveLength(1);
    expect(campo).toHaveValue("Próxima pergunta");
  });

  it("restaura a mensagem no campo quando o envio falha", async () => {
    const retorno = respostaPendente();
    vi.mocked(api).mockImplementation(async (caminho) => caminho === "/chat/sugestoes" ? { sugestoes: [] } : retorno.promise);
    const campo = montar(null);

    enviar(campo);
    expect(screen.getByText(pergunta, { selector: "p" })).toBeVisible();
    await waitFor(() => expect(api).toHaveBeenCalledWith("/chat/publico/mensagens", expect.anything()));
    retorno.falhar(new Error("Falha no envio"));

    expect(await screen.findByText(/Não foi possível concluir a operação/)).toBeVisible();
    expect(screen.queryByText(pergunta, { selector: "p" })).not.toBeInTheDocument();
    expect(campo).toHaveValue(pergunta);
  });
});

describe("altura do chat flutuante", () => {
  it.each(["mouse", "touch"])("permite ampliar e reduzir a janela com %s", (pointerType) => {
    vi.mocked(api).mockResolvedValue({ sugestoes: [] });
    const campo = montar(null, true);
    const painel = screen.getByRole("region", { name: "Assistente TchapIA" });
    const alca = screen.getByRole("button", { name: "Ajustar altura do chat" });
    vi.spyOn(painel, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 380, 450));
    const capturar = vi.fn();
    Object.defineProperty(alca, "setPointerCapture", { value: capturar });
    const ponteiro = { pointerId: 1, pointerType, isPrimary: true };
    fireEvent.change(campo, { target: { value: pergunta } });

    fireEvent.pointerDown(alca, { ...ponteiro, button: 0, clientY: 200 });
    expect(capturar).toHaveBeenCalledWith(1);
    fireEvent.pointerMove(alca, { ...ponteiro, clientY: 100 });
    expect(painel).toHaveStyle({ height: "550px" });
    fireEvent.pointerMove(alca, { ...ponteiro, clientY: 200 });
    expect(painel).toHaveStyle({ height: "450px" });
    fireEvent.pointerMove(alca, { ...ponteiro, clientY: 240 });
    expect(painel).toHaveStyle({ height: "410px" });

    fireEvent.lostPointerCapture(alca, ponteiro);
    fireEvent.click(alca, { detail: 1 });
    expect(painel).toHaveStyle({ height: "410px" });
    expect(campo).toHaveValue(pergunta);
  });

  it("ajusta a altura com as setas do teclado", () => {
    vi.mocked(api).mockResolvedValue({ sugestoes: [] });
    montar(null, true);
    const painel = screen.getByRole("region", { name: "Assistente TchapIA" });
    const alca = screen.getByRole("button", { name: "Ajustar altura do chat" });
    vi.spyOn(painel, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 380, 450));

    fireEvent.keyDown(alca, { key: "ArrowUp" });
    expect(painel).toHaveStyle({ height: "482px" });
    fireEvent.keyDown(alca, { key: "ArrowDown" });
    expect(painel).toHaveStyle({ height: "418px" });
  });
});
