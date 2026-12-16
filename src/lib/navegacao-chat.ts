import { caminhoInterno } from "@/lib/navegacao";
import type { NavegacaoChat, RascunhoSolicitacaoChat } from "@/lib/tipos";

const CHAVE = "tchapia-rascunho-solicitacao";
const PAGINAS = new Set(["/", "/ajuda", "/acessibilidade", "/assistente", "/privacidade", "/entrar",
  "/cadastro", "/recuperar-senha", "/perfil", "/notificacoes", "/servicos", "/minhas-solicitacoes",
  "/solicitacoes/nova"]);

type RascunhoLocal = RascunhoSolicitacaoChat & { id: string; usuarioId: string | null; expiraEm: number };

export function destinoDoChat(navegacao: NavegacaoChat, usuarioId: string | null) {
  const caminho = caminhoInterno(navegacao.destino, window.location.origin);
  if (!caminho) return null;
  const url = new URL(caminho, window.location.origin);
  if (!PAGINAS.has(url.pathname) && !/^\/servicos\/MTP0[1-5]$/.test(url.pathname)
      && !/^\/solicitacoes\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(url.pathname)) return null;

  const rascunho = navegacao.rascunho;
  if (url.pathname === "/solicitacoes/nova" && rascunho?.servico === url.searchParams.get("servico")) {
    const id = crypto.randomUUID();
    try {
      const dados: RascunhoLocal = { ...rascunho, id, usuarioId, expiraEm: Date.now() + 30 * 60_000 };
      sessionStorage.setItem(CHAVE, JSON.stringify(dados));
      url.searchParams.set("rascunho", id);
    } catch {
      // A abertura do formulário ainda funciona quando o navegador bloqueia o armazenamento.
    }
  }
  return url.pathname + url.search + url.hash;
}

export function consumirRascunhoDoChat(id: string, servico: string, usuarioId: string): RascunhoSolicitacaoChat | null {
  try {
    const dados = JSON.parse(sessionStorage.getItem(CHAVE) ?? "null") as RascunhoLocal | null;
    if (!dados || dados.id !== id) return null;
    sessionStorage.removeItem(CHAVE);
    if (dados.servico !== servico || !(dados.expiraEm > Date.now())
        || !dados.campos || typeof dados.campos !== "object" || typeof dados.descricao !== "string"
        || (dados.usuarioId !== null && dados.usuarioId !== usuarioId)) return null;
    return dados;
  } catch {
    return null;
  }
}
