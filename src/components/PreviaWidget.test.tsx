import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { usePathname } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "@/auth/AuthContext";
import { ChatPrevia, PreviaWidget } from "@/components/PreviaWidget";
import { api, ErroApi, requisicao } from "@/lib/api";
import type { Mensagem, Usuario } from "@/lib/tipos";
import { NovaSolicitacao } from "@/screens/cidadao";
import { renderComNavegacao } from "@/test/navegacao";

vi.mock("@/auth/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), api: vi.fn(), requisicao: vi.fn() }));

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
  vi.mocked(requisicao).mockReset();
});

afterEach(() => {
  cleanup();
  cache.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("rola apenas o histórico quando o usuário envia e recebe uma mensagem", async () => {
  const retorno = respostaPendente();
  vi.mocked(api).mockImplementation(async (url) => (
    url === "/chat/publico/mensagens" ? retorno.promise : { sugestoes: [] }
  ));

  const campo = montar(null);
  const historico = screen.getByText(/^Olá! Sou o TchapIA/).closest<HTMLElement>('[aria-live="polite"]')!;
  const altura = vi.fn().mockReturnValue(360);
  Object.defineProperty(historico, "scrollHeight", { configurable: true, get: altura });

  fireEvent.change(campo, { target: { value: pergunta } });
  expect(historico.scrollTop).toBe(0);
  fireEvent.keyDown(campo, { key: "Enter" });
  expect(historico.scrollTop).toBe(360);

  altura.mockReturnValue(510);
  await act(async () => retorno.concluir({ conteudo: resposta, acoes: [], sugestoes: [] }));
  expect(await screen.findByText(resposta)).toBeVisible();
  expect(historico.scrollTop).toBe(510);
});

it("retoma o atendimento após o login e mostra o link do protocolo", async () => {
  const protocolo = "MTP-2026-000042";
  vi.mocked(api).mockImplementation(async (url) => {
    if (url === "/chat/publico/mensagens") return {
      conteudo: "Entre com sua conta para registrar a conversa.",
      retomada_encaminhamento: "token-assinado",
      acoes: [], sugestoes: [],
    };
    if (url === "/chat/encaminhamentos/retomar") return {
      conversa_id: conversa.id, solicitacao_id: "pedido-chat", protocolo,
    };
    if (url === "/chat/conversas") return [conversa];
    if (url.endsWith("/mensagens")) return [mensagem("confirmacao", "assistente", `Protocolo ${protocolo}`)];
    return { sugestoes: [] };
  });

  enviar(montar(null));
  expect(await screen.findByRole("link", { name: "Entrar para encaminhar" })).toHaveAttribute("href", "/entrar?proximo=%2Fassistente");
  cleanup();
  montar(cidadao);

  expect(await screen.findByRole("link", { name: `Acompanhar ${protocolo}` })).toHaveAttribute("href", "/solicitacoes/pedido-chat");
  expect(api).toHaveBeenCalledWith("/chat/encaminhamentos/retomar", { method: "POST", json: { token: "token-assinado" } });
  expect(sessionStorage.getItem("tchapia-encaminhamento-pendente")).toBeNull();
});

describe("leitura das respostas do TchapIA", () => {
  function montarLeitura({ usuario = null, audioDisponivel = true }: { usuario?: Usuario | null; audioDisponivel?: boolean } = {}) {
    const conteudo = "### Como consultar\n- Abra **Minhas solicitações** [Fonte: Guia]\n- Entre no [Portal](https://exemplo.com)\n- Confira https://exemplo.com/ajuda.";
    sessionStorage.setItem("tchapia-visitante", JSON.stringify([mensagem("resposta", "assistente", conteudo)]));
    const audios: AudioSimulado[] = [];
    class AudioSimulado {
      src = "";
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      play = vi.fn().mockResolvedValue(undefined);
      pause = vi.fn();
      load = vi.fn();
      removeAttribute = vi.fn();
      constructor() { audios.push(this); }
    }
    const criarUrl = vi.fn().mockReturnValue("blob:narracao");
    const revogarUrl = vi.fn();
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = criarUrl;
      static revokeObjectURL = revogarUrl;
    });
    vi.stubGlobal("Audio", audioDisponivel ? AudioSimulado : undefined);
    const blob = new Blob(["audio"], { type: "audio/wav" });
    vi.mocked(requisicao).mockResolvedValue({ blob: async () => blob } as Response);
    vi.mocked(api).mockImplementation(async (caminho) => caminho === "/chat/conversas" ? [] : { sugestoes: [] });
    montar(usuario);
    return { audios, criarUrl, revogarUrl, conteudo, blob };
  }

  function simularVozNavegador() {
    class FalaSimulada {
      lang = "";
      rate = 1;
      voice: unknown = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(public text: string) {}
    }
    const vozBrasileira = { lang: "pt-BR", localService: true };
    const getVoices = vi.fn().mockReturnValue([
      { lang: "en-US", localService: true },
      { lang: "pt-PT", localService: true },
      { lang: "pt-BR", localService: false },
      vozBrasileira,
    ]);
    const speak = vi.fn<(fala: FalaSimulada) => void>();
    const cancel = vi.fn();
    vi.stubGlobal("SpeechSynthesisUtterance", FalaSimulada);
    vi.stubGlobal("speechSynthesis", { speak, cancel, getVoices });
    return { speak, cancel, getVoices, vozBrasileira };
  }

  it.each([false, true])("permite ouvir e parar a apresentação inicial (com login: %s)", async (comLogin) => {
    montarLeitura({ usuario: comLogin ? cidadao : null });
    const apresentacao = screen.getByText(/^Olá! Sou o TchapIA/).textContent;
    fireEvent.click(screen.getByRole("button", { name: "Ouvir apresentação do TchapIA" }));

    expect(requisicao).toHaveBeenCalledWith("/chat/narracao", expect.objectContaining({ json: { texto: apresentacao } }));
    expect(await screen.findByRole("button", { name: "Parar a leitura da apresentação do TchapIA" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Parar a leitura da apresentação do TchapIA" }));
    expect(screen.getByRole("button", { name: "Ouvir apresentação do TchapIA" })).toBeVisible();
  });

  it("pede a narração ao backend sem alterar o texto exibido e reproduz o áudio recebido", async () => {
    const { speak } = simularVozNavegador();
    const { audios, criarUrl, conteudo, blob } = montarLeitura();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));

    expect(screen.getByText("Gerando narração…")).toBeVisible();
    expect(requisicao).toHaveBeenCalledWith("/chat/narracao", {
      method: "POST",
      json: { texto: "Como consultar. Abra Minhas solicitações. Entre no Portal. Confira link na resposta." },
      signal: expect.any(AbortSignal),
    });
    expect(await screen.findByRole("button", { name: "Parar a leitura desta resposta" })).toBeVisible();
    expect(criarUrl).toHaveBeenCalledWith(blob);
    expect(audios[0]!.src).toBe("blob:narracao");
    expect(audios[0]!.play).toHaveBeenCalledOnce();
    expect(speak).not.toHaveBeenCalled();
    expect(screen.getByText((_texto, elemento) => elemento?.textContent === conteudo)).toBeVisible();
  });

  it("para, libera o áudio e reutiliza a última geração ao ouvir novamente", async () => {
    const { audios, revogarUrl } = montarLeitura();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    const finalAntigo = audios[0]!.onended;
    fireEvent.click(screen.getByRole("button", { name: "Parar a leitura desta resposta" }));
    expect(audios[0]!.pause).toHaveBeenCalledOnce();
    expect(revogarUrl).toHaveBeenCalledWith("blob:narracao");
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });

    act(() => finalAntigo?.());
    expect(screen.getByRole("button", { name: "Parar a leitura desta resposta" })).toBeVisible();
    expect(requisicao).toHaveBeenCalledOnce();

    act(() => audios[1]!.onended?.());
    expect(screen.getByRole("button", { name: "Ouvir esta resposta" })).toBeVisible();
  });

  it("cancela a solicitação pendente e ignora o áudio que chegar depois", async () => {
    const { audios, criarUrl, blob } = montarLeitura();
    const retorno = respostaPendente();
    vi.mocked(requisicao).mockImplementation(() => retorno.promise as Promise<Response>);
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    const signal = vi.mocked(requisicao).mock.calls[0]![1]!.signal;
    fireEvent.click(screen.getByRole("button", { name: "Cancelar a narração desta resposta" }));

    expect(signal?.aborted).toBe(true);
    await act(async () => retorno.concluir({ blob: async () => blob }));
    expect(criarUrl).not.toHaveBeenCalled();
    expect(audios[0]!.play).not.toHaveBeenCalled();
    expect(screen.queryByText("Gerando narração…")).not.toBeInTheDocument();
  });

  it("interrompe a narração anterior ao selecionar outra resposta", async () => {
    const { audios } = montarLeitura();
    cleanup();
    sessionStorage.setItem("tchapia-visitante", JSON.stringify([
      mensagem("primeira", "assistente", "Primeira resposta."),
      mensagem("segunda", "assistente", "Segunda resposta."),
    ]));
    montar(null);
    fireEvent.click(screen.getAllByRole("button", { name: "Ouvir esta resposta" })[0]!);
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });

    expect(audios[0]!.pause).toHaveBeenCalledOnce();
    expect(audios[1]!.play).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("button", { name: "Parar a leitura desta resposta" })).toHaveLength(1);
  });

  it("mostra o erro do backend e permite tentar novamente", async () => {
    montarLeitura();
    vi.mocked(requisicao).mockRejectedValueOnce(new ErroApi(503, "narracao_indisponivel", "Narração indisponível."));
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));

    expect(await screen.findByText(/Narração indisponível\. A leitura alternativa não está disponível/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    expect(await screen.findByRole("button", { name: "Parar a leitura desta resposta" })).toBeVisible();
  });

  it("permite repetir o clique quando o navegador bloqueia a reprodução", async () => {
    const { audios } = montarLeitura();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    audios[0]!.play.mockRejectedValueOnce(new DOMException("Bloqueado", "NotAllowedError"));

    expect(await screen.findByText(/O navegador bloqueou a reprodução/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    expect(await screen.findByRole("button", { name: "Parar a leitura desta resposta" })).toBeVisible();
    expect(requisicao).toHaveBeenCalledOnce();
  });

  it("libera a narração ao fechar o chat", async () => {
    const { audios, revogarUrl } = montarLeitura();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    cleanup();

    expect(audios[0]!.pause).toHaveBeenCalledOnce();
    expect(revogarUrl).toHaveBeenCalledWith("blob:narracao");
  });

  it.each([
    new ErroApi(503, "narracao_indisponivel", "API indisponível."),
    new ErroApi(502, "falha_narracao", "Falha no provedor."),
    new ErroApi(429, "limite_excedido", "Muitas tentativas."),
    new TypeError("Falha de rede"),
  ])("usa automaticamente uma voz brasileira do navegador quando a API falha: %s", async (erro) => {
    const { speak, vozBrasileira } = simularVozNavegador();
    montarLeitura();
    vi.mocked(requisicao).mockRejectedValueOnce(erro);
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));

    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    expect(speak).toHaveBeenCalledOnce();
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({
      text: "Como consultar. Abra Minhas solicitações. Entre no Portal. Confira link na resposta.",
      lang: "pt-BR", rate: 0.9, voice: vozBrasileira,
    }));
    expect(screen.getByText("Usando a voz do navegador para esta leitura.")).toBeVisible();
  });

  it("também usa a voz alternativa para a apresentação inicial", async () => {
    const { speak } = simularVozNavegador();
    montarLeitura();
    vi.mocked(requisicao).mockRejectedValueOnce(new ErroApi(503, "narracao_indisponivel", "API indisponível."));
    fireEvent.click(screen.getByRole("button", { name: "Ouvir apresentação do TchapIA" }));

    await screen.findByRole("button", { name: "Parar a leitura da apresentação do TchapIA" });
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: screen.getByText(/^Olá! Sou o TchapIA/).textContent }));
  });

  it("usa a voz alternativa quando o navegador não consegue reproduzir o arquivo recebido", async () => {
    const { speak } = simularVozNavegador();
    const { audios, revogarUrl } = montarLeitura();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    audios[0]!.play.mockRejectedValueOnce(new DOMException("Formato inválido", "NotSupportedError"));

    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    expect(speak).toHaveBeenCalledOnce();
    expect(revogarUrl).toHaveBeenCalledWith("blob:narracao");
    fireEvent.click(screen.getByRole("button", { name: "Parar a leitura desta resposta" }));
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    expect(requisicao).toHaveBeenCalledTimes(2);
    expect(audios[1]!.play).toHaveBeenCalledOnce();
  });

  it("interrompe a voz alternativa ao clicar em Parar e tenta a OpenAI na próxima leitura", async () => {
    const { speak, cancel } = simularVozNavegador();
    const { audios } = montarLeitura();
    vi.mocked(requisicao).mockRejectedValueOnce(new TypeError("Falha de rede"));
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    fireEvent.click(screen.getByRole("button", { name: "Parar a leitura desta resposta" }));

    expect(cancel).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    expect(requisicao).toHaveBeenCalledTimes(2);
    expect(audios[1]!.play).toHaveBeenCalledOnce();
    expect(speak).toHaveBeenCalledOnce();
  });

  it("usa o navegador após 30 segundos sem resposta e ignora o áudio que chegar depois", async () => {
    const { speak } = simularVozNavegador();
    const { audios, criarUrl, blob } = montarLeitura();
    const retorno = respostaPendente();
    vi.mocked(requisicao).mockImplementation(() => retorno.promise as Promise<Response>);
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    const signal = vi.mocked(requisicao).mock.calls[0]![1]!.signal;

    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(signal?.aborted).toBe(true);
    expect(speak).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Parar a leitura desta resposta" })).toBeVisible();

    await act(async () => retorno.concluir({ blob: async () => blob }));
    expect(criarUrl).not.toHaveBeenCalled();
    expect(audios[0]!.play).not.toHaveBeenCalled();
  });

  it("não inicia a voz alternativa se a solicitação falhar após o usuário cancelar", async () => {
    const { speak } = simularVozNavegador();
    montarLeitura();
    const retorno = respostaPendente();
    vi.mocked(requisicao).mockImplementation(() => retorno.promise as Promise<Response>);
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar a narração desta resposta" }));

    await act(async () => retorno.falhar(new DOMException("Cancelado", "AbortError")));
    expect(speak).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Ouvir esta resposta" })).toBeVisible();
  });

  it("para a voz do navegador ao trocar para a apresentação e ignora eventos da leitura antiga", async () => {
    const { speak, cancel } = simularVozNavegador();
    montarLeitura();
    vi.mocked(requisicao).mockRejectedValueOnce(new TypeError("Falha de rede"));
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    const finalAntigo = speak.mock.calls[0]![0].onend;

    fireEvent.click(screen.getByRole("button", { name: "Ouvir apresentação do TchapIA" }));
    await screen.findByRole("button", { name: "Parar a leitura da apresentação do TchapIA" });
    expect(cancel).toHaveBeenCalledOnce();
    act(() => finalAntigo?.());
    expect(screen.getByRole("button", { name: "Parar a leitura da apresentação do TchapIA" })).toBeVisible();
  });

  it("usa o navegador diretamente quando a reprodução de arquivos não está disponível", () => {
    const { speak } = simularVozNavegador();
    montarLeitura({ audioDisponivel: false });
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));

    expect(speak).toHaveBeenCalledOnce();
    expect(requisicao).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Parar a leitura desta resposta" })).toBeVisible();
  });

  it("conclui a leitura alternativa e informa quando não há voz disponível", async () => {
    const { speak, getVoices } = simularVozNavegador();
    getVoices.mockReturnValue([]);
    montarLeitura();
    vi.mocked(requisicao).mockRejectedValue(new TypeError("Falha de rede"));
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ lang: "pt-BR" }));
    act(() => speak.mock.calls[0]![0].onend?.());
    expect(screen.getByRole("button", { name: "Ouvir esta resposta" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    act(() => speak.mock.calls[1]![0].onerror?.({ error: "voice-unavailable" }));
    expect(screen.getByText(/não encontrou uma voz em português/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Ouvir esta resposta" })).toBeVisible();
  });

  it("interrompe a voz alternativa quando o chat é fechado", async () => {
    const { speak, cancel } = simularVozNavegador();
    montarLeitura();
    vi.mocked(requisicao).mockRejectedValueOnce(new TypeError("Falha de rede"));
    fireEvent.click(screen.getByRole("button", { name: "Ouvir esta resposta" }));
    await screen.findByRole("button", { name: "Parar a leitura desta resposta" });
    cleanup();

    expect(cancel).toHaveBeenCalledOnce();
    expect(speak.mock.calls[0]![0].onend).toBeNull();
    expect(speak.mock.calls[0]![0].onerror).toBeNull();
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
        campos: [
          { nome: "email_contato", rotulo: "E-mail para contato", tipo: "email", obrigatorio: true },
          { nome: "telefone_contato", rotulo: "Telefone para contato", tipo: "telefone", obrigatorio: true },
        ],
      }];
      if (opcoes?.method !== "POST") return [];
      return {
        mensagem_usuario: mensagem("usuario", "usuario", comando),
        resposta: mensagem("resposta", "assistente", "Vou abrir o formulário."),
        sugestoes: [], acoes: [], perfil: [],
        navegacao: {
          destino: "/solicitacoes/nova?servico=MTP01",
          rascunho: { servico: "MTP01", campos: { email_contato: "cidadao@example.com", telefone_contato: "6530000000" },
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
    const telefone = screen.getByLabelText(/telefone para contato/i);
    expect(telefone).toHaveValue("(65) 3000-0000");
    const interacao = userEvent.setup();
    await interacao.clear(telefone);
    await interacao.type(telefone, "65900000000");
    expect(telefone).toHaveValue("(65) 90000-0000");
    await interacao.keyboard("{Backspace}");
    expect(telefone).toHaveValue("(65) 9000-0000");
    await interacao.clear(telefone);
    await interacao.paste("+55 (65) 90000-0000");
    expect(telefone).toHaveValue("+55 (65) 90000-0000");
    expect(screen.getByLabelText(/descreva sua solicitação/i)).toHaveValue("Quero solicitar análise da minha aposentadoria.");

    const seletor = screen.getByLabelText("Selecionar arquivos");
    expect(seletor).toHaveAttribute("accept", ".pdf,.docx,.png,.jpg,.jpeg");
    fireEvent.change(seletor, { target: { files: [new File(["pdf"], "documento.PDF"), new File(["csv"], "planilha.csv")] } });
    expect(screen.getByRole("button", { name: "Remover documento.PDF" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("Formato não permitido: planilha.csv.");
    fireEvent.drop(seletor, { dataTransfer: { files: [new File(["foto"], "foto.jpeg"), new File(["áudio"], "gravacao.mp3")] } });
    expect(screen.getByRole("button", { name: "Remover foto.jpeg" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("Formato não permitido: gravacao.mp3.");
    expect(screen.queryByRole("button", { name: /Remover (planilha|gravacao)/ })).not.toBeInTheDocument();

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
