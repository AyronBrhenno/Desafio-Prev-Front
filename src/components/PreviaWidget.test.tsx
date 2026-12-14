import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "@/auth/AuthContext";
import { ChatPrevia } from "@/components/PreviaWidget";
import { api } from "@/lib/api";
import type { Mensagem, Usuario } from "@/lib/tipos";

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
function montar(usuario: Usuario | null) {
  vi.mocked(useAuth).mockReturnValue({ usuario, carregando: false, saindo: false, pode: () => false, tem: () => false, entrar: vi.fn(), sair: vi.fn(), recarregar: vi.fn() });
  render(<QueryClientProvider client={cache}><ChatPrevia /></QueryClientProvider>);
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
});

describe("envio no TchapIA", () => {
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
