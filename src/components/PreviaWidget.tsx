import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Brain, ExternalLink, LoaderCircle, Mic, Send, Square, Trash2, UserRound, Volume2, VolumeX, X, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/auth/AuthContext";
import { RoboMascote } from "@/components/RoboMascote";
import { Alerta, Badge, Button, LinkButton, Textarea } from "@/components/ui";
import { api, ErroApi, mensagemErro, requisicao } from "@/lib/api";
import { lerEncaminhamentoPendente, salvarEncaminhamentoPendente } from "@/lib/encaminhamento-chat";
import { destinoDoChat } from "@/lib/navegacao-chat";
import type { Conversa, FonteChat, Mensagem, Troca } from "@/lib/tipos";
import { cn, dataHora } from "@/lib/utils";

const APRESENTACAO =
  "Olá! Sou o TchapIA, assistente virtual do MTPrev Digital (protótipo acadêmico). Respondo com base em fontes institucionais e não tomo decisões sobre casos individuais. Como posso ajudar?";
const ID_APRESENTACAO = "tchapia-apresentacao";
const TEMPO_ESPERA_NARRACAO_MS = 30_000;

function prepararTextoFalado(texto: string) {
  return texto
    .replace(/\[Fonte:[^\]]*\]/gi, " ")
    .replace(/!?\[([^\]\n]+)\]\(https?:\/\/[^\s)]+\)/gi, "$1")
    .replace(/<?https?:\/\/[^\s<>]+>?/gi, (link) => `link na resposta${link.match(/[.,;!?]+$/)?.[0] ?? ""}`)
    .replace(/(\*\*|__|\*|_|\x60)(\S(?:.*?\S)?)\1/g, "$2")
    .split("\n")
    .map((linha) => linha.replace(/^\s*(?:#{1,6}|>|[-*+])\s+/, "").replace(/\s+([,.;:!?])/g, "$1").trim())
    .filter(Boolean)
    .map((linha) => /[.,;:!?…]["”’)]*$/.test(linha) ? linha : `${linha}.`)
    .join(" ");
}

type Leitura = {
  id: string;
  controlador: AbortController;
  audio: HTMLAudioElement | null;
  url: string | null;
  fala: SpeechSynthesisUtterance | null;
  sintese: SpeechSynthesis | null;
  temporizador: ReturnType<typeof setTimeout> | null;
};

function podeReproduzirAudio() {
  return typeof Audio === "function" && typeof URL.createObjectURL === "function";
}

function podeNarrarNoNavegador() {
  return typeof window.SpeechSynthesisUtterance === "function"
    && typeof window.speechSynthesis?.speak === "function";
}

function liberarLeitura(leitura: Leitura) {
  leitura.controlador.abort();
  if (leitura.temporizador !== null) clearTimeout(leitura.temporizador);
  leitura.temporizador = null;
  if (leitura.audio) {
    leitura.audio.onended = null;
    leitura.audio.onerror = null;
    leitura.audio.pause();
    leitura.audio.removeAttribute("src");
    leitura.audio.load();
    leitura.audio = null;
  }
  if (leitura.url) URL.revokeObjectURL(leitura.url);
  leitura.url = null;
  if (leitura.fala) {
    leitura.fala.onend = null;
    leitura.fala.onerror = null;
    leitura.fala = null;
    leitura.sintese?.cancel();
  }
}

function useLeitura() {
  const [falando, setFalando] = useState<string | null>(null);
  const [carregando, setCarregando] = useState<string | null>(null);
  const [suportado, setSuportado] = useState(false);
  const [usandoNavegador, setUsandoNavegador] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const atual = useRef<Leitura | null>(null);
  // Repetir a última narração não exige uma nova geração paga.
  const ultimoAudio = useRef<{ texto: string; blob: Blob } | null>(null);

  useEffect(() => {
    setSuportado(podeReproduzirAudio() || podeNarrarNoNavegador());
    if (podeNarrarNoNavegador()) window.speechSynthesis.getVoices();
    return () => {
      const leitura = atual.current;
      atual.current = null;
      ultimoAudio.current = null;
      if (leitura) liberarLeitura(leitura);
    };
  }, []);

  const parar = useCallback(() => {
    const leitura = atual.current;
    atual.current = null;
    if (leitura) liberarLeitura(leitura);
    setFalando(null);
    setCarregando(null);
    setUsandoNavegador(false);
    setErro(null);
  }, []);

  async function alternar(id: string, texto: string) {
    if (!suportado) return;
    const pararMesmaMensagem = atual.current?.id === id;
    parar();
    if (pararMesmaMensagem) return;

    const textoFalado = prepararTextoFalado(texto);
    if (!textoFalado) return;

    const leitura: Leitura = {
      id, controlador: new AbortController(), audio: null, url: null,
      fala: null, sintese: null, temporizador: null,
    };
    atual.current = leitura;
    setCarregando(id);
    const terminar = (mensagem?: string) => {
      if (atual.current !== leitura) return;
      atual.current = null;
      liberarLeitura(leitura);
      setFalando(null);
      setCarregando(null);
      setUsandoNavegador(false);
      setErro(mensagem ?? null);
    };

    const usarNavegador = (falha?: unknown) => {
      if (atual.current !== leitura || leitura.fala) return;
      liberarLeitura(leitura);
      if (!podeNarrarNoNavegador()) {
        terminar(falha instanceof ErroApi
          ? `${mensagemErro(falha)} A leitura alternativa não está disponível neste navegador.`
          : "A narração está indisponível e este navegador não oferece uma voz alternativa.");
        return;
      }
      try {
        const sintese = window.speechSynthesis;
        const vozes = sintese.getVoices();
        const idioma = (voz: SpeechSynthesisVoice) => voz.lang.toLowerCase().replaceAll("_", "-");
        const voz = vozes.find((v) => idioma(v) === "pt-br" && v.localService)
          ?? vozes.find((v) => idioma(v) === "pt-br")
          ?? vozes.find((v) => /^pt(?:-|$)/.test(idioma(v)) && v.localService)
          ?? vozes.find((v) => /^pt(?:-|$)/.test(idioma(v)));
        const fala = new window.SpeechSynthesisUtterance(textoFalado);
        fala.lang = voz?.lang ?? "pt-BR";
        fala.rate = 0.9;
        if (voz) fala.voice = voz;
        fala.onend = () => terminar();
        fala.onerror = ({ error }) => {
          if (error === "canceled" || error === "interrupted") terminar();
          else if (error === "language-unavailable" || error === "voice-unavailable") {
            terminar("O navegador não encontrou uma voz em português para ler este texto.");
          } else {
            terminar("Não foi possível ler o texto com a voz do navegador. Tente novamente.");
          }
        };
        leitura.fala = fala;
        leitura.sintese = sintese;
        setCarregando(null);
        setFalando(id);
        setUsandoNavegador(true);
        sintese.speak(fala);
      } catch {
        terminar("Não foi possível iniciar a leitura com a voz do navegador.");
      }
    };

    if (!podeReproduzirAudio()) {
      usarNavegador();
      return;
    }
    try {
      leitura.audio = new Audio();
      leitura.audio.onended = () => {
        if (!leitura.fala) terminar();
      };
      leitura.audio.onerror = () => {
        if (atual.current !== leitura || leitura.fala) return;
        ultimoAudio.current = null;
        usarNavegador();
      };
      let blob = ultimoAudio.current?.texto === textoFalado ? ultimoAudio.current.blob : null;
      if (!blob) {
        const baixarAudio = async () => {
          const resposta = await requisicao("/chat/narracao", {
            method: "POST", json: { texto: textoFalado }, signal: leitura.controlador.signal,
          });
          return resposta.blob();
        };
        const limiteEspera = new Promise<never>((_, reject) => {
          leitura.temporizador = setTimeout(() => {
            leitura.controlador.abort();
            reject(new Error("Tempo de espera da narração excedido"));
          }, TEMPO_ESPERA_NARRACAO_MS);
        });
        blob = await Promise.race([baixarAudio(), limiteEspera]);
        if (leitura.temporizador !== null) clearTimeout(leitura.temporizador);
        leitura.temporizador = null;
        if (atual.current !== leitura || leitura.fala) return;
        if (!blob.size || !blob.type.startsWith("audio/")) throw new Error("Áudio inválido");
        ultimoAudio.current = { texto: textoFalado, blob };
      }
      leitura.url = URL.createObjectURL(blob);
      leitura.audio.src = leitura.url;
      await leitura.audio.play();
      if (atual.current !== leitura || leitura.fala) return;
      setCarregando(null);
      setFalando(id);
    } catch (e) {
      if (atual.current !== leitura || leitura.fala) return;
      if (e instanceof DOMException && e.name === "NotAllowedError") {
        terminar("O navegador bloqueou a reprodução. Clique em Ouvir novamente para escutar a narração.");
      } else {
        if (leitura.url) ultimoAudio.current = null;
        usarNavegador(e);
      }
    }
  }

  return { falando, carregando, alternar, parar, suportado, usandoNavegador, erro };
}

/** Resposta do chat sem login (não gravada no servidor). */
interface FormularioChat {
  servico: string;
  campos: Record<string, string>;
  descricao: string;
  adiados: string[];
}

interface RespostaPublica {
  conteudo: string;
  transcricao: string | null;
  intencao: string;
  servico_codigo: string | null;
  fontes: FonteChat[];
  encaminhada_humano: boolean;
  alerta_seguranca: boolean;
  modo_geracao: string | null;
  sugestoes: string[];
  acoes: Troca["acoes"];
  navegacao?: Troca["navegacao"];
  formulario?: FormularioChat | null;
  retomada_encaminhamento?: string | null;
}

type Encaminhamento = { conversa_id: string; solicitacao_id: string; protocolo: string };

const CHAVE_VISITANTE = "tchapia-visitante";
const CHAVE_FORMULARIO = "tchapia-formulario-visitante";

function lerVisitante(): Mensagem[] {
  try {
    return JSON.parse(sessionStorage.getItem(CHAVE_VISITANTE) ?? "[]") as Mensagem[];
  } catch {
    return [];
  }
}

function msgLocal(papel: Mensagem["papel"], conteudo: string, extra: Partial<Mensagem> = {}): Mensagem {
  return {
    id: extra.id ?? crypto.randomUUID(),
    papel,
    conteudo,
    origem: "texto",
    intencao: null,
    servico_codigo: null,
    fontes: null,
    encaminhada_humano: false,
    alerta_seguranca: false,
    modo_geracao: null,
    criado_em: new Date().toISOString(),
    ...extra,
  };
}

/* Reconhecimento de voz do navegador (Chrome/Edge/Safari). Sem ele, o áudio é gravado e transcrito no servidor. */
type Reconhecedor = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
function criarReconhecedor(): Reconhecedor | null {
  const w = window as unknown as Record<string, (new () => Reconhecedor) | undefined>;
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}

type PropsControleLeitura = {
  lendo: boolean;
  carregandoLeitura?: boolean;
  podeLer: boolean;
  onLer: () => void;
  apresentacao?: boolean;
};

function ControleLeitura({ lendo, carregandoLeitura = false, podeLer, onLer, apresentacao = false }: PropsControleLeitura) {
  if (!podeLer) return null;
  const alvo = apresentacao ? "da apresentação do TchapIA" : "desta resposta";
  return (
    <>
      <button
        type="button"
        className={cn("inline-flex items-center gap-1 text-xs hover:underline", lendo || carregandoLeitura ? "font-bold text-red-700" : "text-mt-azul")}
        onClick={onLer}
        aria-label={carregandoLeitura ? `Cancelar a narração ${alvo}` : lendo ? `Parar a leitura ${alvo}` : apresentacao ? "Ouvir apresentação do TchapIA" : "Ouvir esta resposta"}
        aria-pressed={lendo || carregandoLeitura}
        title="Narração da OpenAI, com alternativa de voz do navegador"
      >
        {carregandoLeitura ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden /> : lendo ? <VolumeX className="h-3.5 w-3.5" aria-hidden /> : <Volume2 className="h-3.5 w-3.5" aria-hidden />}
        {carregandoLeitura ? "Cancelar" : lendo ? "Parar" : "Ouvir"}
      </button>
      {carregandoLeitura && <span role="status" className="text-xs text-mt-suave">Gerando narração…</span>}
    </>
  );
}

type PropsBolha = PropsControleLeitura & { m: Mensagem; pendente?: boolean };

function BolhaMensagem({ m, lendo, carregandoLeitura = false, podeLer, onLer, pendente }: PropsBolha) {
  const usuario = m.papel === "usuario";
  return (
    <li className={cn("flex gap-2", usuario && "flex-row-reverse")}>
      <span className={cn("mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full", usuario ? "bg-mt-verde-escuro text-white" : "bg-mt-azul text-white")} aria-hidden>
        {usuario ? <UserRound className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
      </span>
      <div className={cn("max-w-[85%] rounded-xl px-3 py-2 text-sm", usuario ? "bg-mt-verde-escuro text-white" : "border border-mt-borda bg-white text-mt-texto")}>
        <p className="sr-only">{usuario ? "Você disse:" : "TchapIA respondeu:"}</p>
        <p className="whitespace-pre-line">{m.conteudo}</p>
        {m.origem === "audio" && !pendente && <p className="mt-1 text-xs opacity-80">(transcrito de áudio)</p>}
        {!usuario && (
          <>
            {!!m.fontes?.length && (
              <div className="mt-2 border-t border-mt-borda pt-2">
                <p className="text-xs font-bold text-mt-azul">Fontes consultadas</p>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {m.fontes.map((f, i) => (
                    <li key={`${f.identificador}-${i}`}>
                      {f.url ? (
                        <a href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-mt-azul underline">
                          {f.titulo}
                          {f.pagina ? `, p. ${f.pagina}` : ""} <ExternalLink className="h-3 w-3" aria-hidden />
                        </a>
                      ) : (
                        <span>
                          {f.titulo}
                          {f.pagina ? `, p. ${f.pagina}` : ""}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {m.encaminhada_humano && <Badge tom="amarelo">Encaminhado à equipe</Badge>}
              {m.alerta_seguranca && <Badge tom="vermelho">Solicitação recusada por segurança</Badge>}
              {m.modo_geracao && <Badge tom="neutro">modo: {m.modo_geracao}</Badge>}
              <ControleLeitura lendo={lendo} carregandoLeitura={carregandoLeitura} podeLer={podeLer} onLer={onLer} />
            </div>
          </>
        )}
        <p className="mt-1 text-[10px] opacity-70">{dataHora(m.criado_em)}</p>
      </div>
    </li>
  );
}

export function ChatPrevia({ compacto = false, onNavegar }: { compacto?: boolean; onNavegar?: () => void }) {
  const { usuario, carregando } = useAuth();
  const exibirSugestoesDoCidadao = !carregando && (!usuario || usuario.perfis.includes("CIDADAO"));
  const router = useRouter();
  const qc = useQueryClient();
  const [conversaId, setConversaId] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [acoes, setAcoes] = useState<Troca["acoes"]>([]);
  const [perfil, setPerfil] = useState<Troca["perfil"]>([]);
  const [gravando, setGravando] = useState(false);
  const [visitante, setVisitante] = useState<Mensagem[]>([]);
  const [formulario, setFormulario] = useState<FormularioChat | null>(null);
  const [retomada, setRetomada] = useState<string | null>(null);
  const [pendente, setPendente] = useState<Mensagem | null>(null);
  const [historicoLido, setHistoricoLido] = useState(false);
  const [sugestoesResp, setSugestoesResp] = useState<string[]>([]);
  const gravador = useRef<MediaRecorder | null>(null);
  const reconhecedor = useRef<Reconhecedor | null>(null);
  const ditado = useRef("");
  const envioEmAndamento = useRef(false);
  const tentativaRetomada = useRef<string | null>(null);
  const historico = useRef<HTMLDivElement>(null);
  const montado = useRef(false);
  const leitura = useLeitura();

  useEffect(() => {
    montado.current = true;
    setVisitante(lerVisitante());
    setRetomada(lerEncaminhamentoPendente());
    try {
      setFormulario(JSON.parse(sessionStorage.getItem(CHAVE_FORMULARIO) ?? "null") as FormularioChat | null);
    } catch {
      setFormulario(null);
    }
    setHistoricoLido(true);
    return () => { montado.current = false; };
  }, []);

  useEffect(() => {
    if (!historicoLido) return;
    try {
      sessionStorage.setItem(CHAVE_VISITANTE, JSON.stringify(visitante.slice(-40)));
    } catch {
      // A conversa pode continuar em memória quando o armazenamento estiver bloqueado.
    }
  }, [historicoLido, visitante]);

  const { mutate: retomar, isPending: retomando, error: erroRetomada, reset: reiniciarRetomada } = useMutation({
    mutationFn: (token: string) => api<Encaminhamento>("/chat/encaminhamentos/retomar", { method: "POST", json: { token } }),
    onSuccess: (r, token) => {
      if (lerEncaminhamentoPendente() === token) salvarEncaminhamentoPendente(null);
      setRetomada(null);
      setVisitante([]);
      salvarFormulario(null);
      setConversaId(r.conversa_id);
      setAcoes([{ rotulo: `Acompanhar ${r.protocolo}`, link: `/solicitacoes/${r.solicitacao_id}` }]);
      void qc.invalidateQueries({ queryKey: ["conversas"] });
    },
  });

  const cidadao = usuario?.perfis.includes("CIDADAO");
  useEffect(() => {
    if (compacto || carregando || !cidadao || !retomada || tentativaRetomada.current === retomada) return;
    tentativaRetomada.current = retomada;
    retomar(retomada);
  }, [compacto, carregando, cidadao, retomada, retomar]);

  const conversas = useQuery({ queryKey: ["conversas"], queryFn: () => api<Conversa[]>("/chat/conversas"), enabled: !!usuario });
  const sugestoes = useQuery({
    queryKey: ["sugestoes"],
    queryFn: () => api<{ sugestoes: string[] }>("/chat/sugestoes"),
    enabled: exibirSugestoesDoCidadao,
  });
  const ativa = conversas.data?.find((c) => c.id === conversaId) ?? null;
  const mensagens = useQuery({
    queryKey: ["mensagens", conversaId],
    queryFn: () => api<Mensagem[]>(`/chat/conversas/${conversaId}/mensagens`),
    enabled: !!conversaId,
  });

  useEffect(() => {
    if (!conversaId && conversas.data) {
      const aberta = conversas.data.find((c) => c.ativa);
      if (aberta) setConversaId(aberta.id);
    }
  }, [conversas.data, conversaId]);

  useEffect(() => {
    const painel = historico.current;
    if (painel) painel.scrollTop = painel.scrollHeight;
  }, [mensagens.data?.length, visitante.length, pendente]);

  async function garantirConversa(): Promise<string> {
    if (conversaId && ativa?.ativa !== false) return conversaId;
    const c = await api<Conversa>("/chat/conversas", { method: "POST" });
    setConversaId(c.id);
    await qc.invalidateQueries({ queryKey: ["conversas"] });
    return c.id;
  }

  type Entrada = { texto?: string; audio?: Blob; origem?: "texto" | "audio"; limparCampo?: boolean };

  function salvarFormulario(dados: FormularioChat | null) {
    setFormulario(dados);
    try {
      if (dados) sessionStorage.setItem(CHAVE_FORMULARIO, JSON.stringify(dados));
      else sessionStorage.removeItem(CHAVE_FORMULARIO);
    } catch {
      // A conversa continua em memória quando o navegador bloqueia o armazenamento.
    }
  }

  async function enviarVisitante(entrada: Entrada) {
    const origem = entrada.audio ? "audio" : (entrada.origem ?? "texto");
    const anteriores = visitante.filter((m) => m.papel === "usuario").slice(-6).map((m) => m.conteudo);
    let r: RespostaPublica;
    if (entrada.audio) {
      const fd = new FormData();
      fd.append("arquivo", entrada.audio, "mensagem.webm");
      anteriores.forEach((a) => fd.append("anteriores", a));
      if (formulario) fd.append("formulario", JSON.stringify(formulario));
      r = await api<RespostaPublica>("/chat/publico/audio", { method: "POST", form: fd });
    } else {
      r = await api<RespostaPublica>("/chat/publico/mensagens", { method: "POST", json: { conteudo: entrada.texto, origem, anteriores, formulario } });
    }
    const pergunta = msgLocal("usuario", r.transcricao ?? entrada.texto ?? "", { origem });
    const resposta = msgLocal("assistente", r.conteudo, {
      intencao: r.intencao,
      servico_codigo: r.servico_codigo,
      fontes: r.fontes,
      encaminhada_humano: r.encaminhada_humano,
      alerta_seguranca: r.alerta_seguranca,
      modo_geracao: r.modo_geracao,
    });
    setVisitante((v) => [...v, pergunta, resposta]);
    if (r.retomada_encaminhamento) {
      if (salvarEncaminhamentoPendente(r.retomada_encaminhamento)) {
        setRetomada(r.retomada_encaminhamento);
        setAcoes([]);
      } else {
        setAcoes(r.acoes);
        setErro("O navegador bloqueou a retomada automática. Entre na sua conta e envie a pergunta novamente.");
      }
    } else {
      setAcoes(r.acoes);
    }
    setSugestoesResp(r.sugestoes);
    setPerfil([]); // sem login não há memória de perfil
    salvarFormulario(r.formulario ?? null);
    return r.navegacao;
  }

  const enviar = useMutation({
    mutationFn: async (entrada: Entrada) => {
      const origem = window.location.href;
      if (!usuario) return { navegacao: await enviarVisitante(entrada), origem, usuarioId: null };
      const id = await garantirConversa();
      let t: Troca;
      if (entrada.audio) {
        const fd = new FormData();
        fd.append("arquivo", entrada.audio, "mensagem.webm");
        t = await api<Troca>(`/chat/conversas/${id}/audio`, { method: "POST", form: fd });
      } else {
        t = await api<Troca>(`/chat/conversas/${id}/mensagens`, { method: "POST", json: { conteudo: entrada.texto, origem: entrada.origem ?? "texto" } });
      }
      setAcoes(t.acoes);
      setSugestoesResp(t.sugestoes);
      setPerfil(t.perfil ?? []);
      const chaveMensagens = ["mensagens", id];
      await qc.cancelQueries({ queryKey: chaveMensagens, exact: true });
      qc.setQueryData<Mensagem[]>(chaveMensagens, (historico = []) => {
        const novas = [t.mensagem_usuario, t.resposta].filter((m) => !historico.some((anterior) => anterior.id === m.id));
        return [...historico, ...novas];
      });
      void qc.invalidateQueries({ queryKey: chaveMensagens, exact: true });
      return { navegacao: t.navegacao, origem, usuarioId: usuario.id };
    },
    onSuccess: ({ navegacao, origem, usuarioId }) => {
      if (!navegacao || !montado.current || window.location.href !== origem || (usuario?.id ?? null) !== usuarioId) return;
      const destino = destinoDoChat(navegacao, usuarioId);
      if (!destino) return;
      router.push(destino);
      onNavegar?.();
    },
    onError: (e, entrada) => {
      setErro(mensagemErro(e));
      if (entrada.limparCampo) setTexto((rascunho) => rascunho || entrada.texto || "");
    },
    onSettled: () => {
      setPendente(null);
      envioEmAndamento.current = false;
    },
  });

  function enviarEntrada(entrada: Entrada) {
    if (envioEmAndamento.current || retomando || encerrar.isPending || excluir.isPending) return;
    envioEmAndamento.current = true;
    setErro(null);
    setPendente(msgLocal("usuario", entrada.texto ?? "Mensagem de áudio enviada", {
      id: "envio-pendente",
      origem: entrada.audio ? "audio" : (entrada.origem ?? "texto"),
    }));
    if (entrada.limparCampo) setTexto("");
    enviar.mutate(entrada);
  }

  // Atualiza o cache ANTES de soltar a conversa: senão o efeito de "retomar conversa aberta" a reseleciona
  // a partir da lista antiga, e parece que Encerrar/Excluir não fizeram nada.
  function aposFechar(id: string, excluida: boolean) {
    qc.setQueryData<Conversa[]>(["conversas"], (cs) =>
      excluida ? cs?.filter((c) => c.id !== id) : cs?.map((c) => (c.id === id ? { ...c, ativa: false } : c)),
    );
    if (excluida) qc.removeQueries({ queryKey: ["mensagens", id] });
    leitura.parar();
    setConversaId(null);
    setAcoes([]);
    setSugestoesResp([]);
    setPerfil([]);
    setErro(null);
    void qc.invalidateQueries({ queryKey: ["conversas"] });
  }
  const encerrar = useMutation({
    mutationFn: (id: string) => api(`/chat/conversas/${id}/encerrar`, { method: "POST" }).then(() => id),
    onSuccess: (id) => aposFechar(id, false),
    onError: (e) => setErro(mensagemErro(e)),
  });
  const excluir = useMutation({
    mutationFn: (id: string) => api(`/chat/conversas/${id}`, { method: "DELETE" }).then(() => id),
    onSuccess: (id) => aposFechar(id, true),
    onError: (e) => setErro(mensagemErro(e)),
  });

  function limparVisitante() {
    leitura.parar();
    salvarEncaminhamentoPendente(null);
    setRetomada(null);
    setVisitante([]);
    salvarFormulario(null);
    setAcoes([]);
    setSugestoesResp([]);
    setPerfil([]);
  }

  async function alternarGravacao() {
    if (gravando) {
      reconhecedor.current?.stop();
      gravador.current?.stop();
      return;
    }
    leitura.parar(); // o microfone não deve captar a voz do próprio TchapIA
    // 1º: reconhecimento de voz do navegador — o texto aparece na caixa enquanto você fala.
    const rec = criarReconhecedor();
    if (rec) {
      ditado.current = "";
      rec.lang = "pt-BR";
      rec.interimResults = true;
      rec.continuous = true;
      rec.onresult = (e) => {
        const t = Array.from(e.results, (r) => r[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
        ditado.current = t;
        setTexto(t);
      };
      rec.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          setErro("Permita o uso do microfone no navegador para falar com o TchapIA, ou digite sua mensagem.");
        } else if (e.error !== "no-speech" && e.error !== "aborted") {
          setErro("Não consegui entender o áudio. Tente de novo ou digite sua mensagem.");
        }
      };
      rec.onend = () => {
        reconhecedor.current = null;
        setGravando(false);
        const t = ditado.current.trim();
        if (t) enviarEntrada({ texto: t, origem: "audio", limparCampo: true });
      };
      reconhecedor.current = rec;
      setErro(null);
      rec.start();
      setGravando(true);
      return;
    }
    // 2º: grava e envia para transcrição no servidor.
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const partes: Blob[] = [];
      rec.ondataavailable = (e) => partes.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setGravando(false);
        enviarEntrada({ audio: new Blob(partes, { type: rec.mimeType || "audio/webm" }) });
      };
      gravador.current = rec;
      rec.start();
      setGravando(true);
    } catch {
      setErro("Não foi possível acessar o microfone. Verifique a permissão do navegador ou digite sua mensagem.");
    }
  }

  const lista = usuario ? (mensagens.data ?? []) : visitante;
  const chips = lista.length === 0
    ? (exibirSugestoesDoCidadao ? sugestoes.data?.sugestoes ?? [] : [])
    : sugestoesResp;
  const preenchendo = lista.at(-1)?.intencao === "formulario";
  const enviando = pendente !== null || enviar.isPending || retomando;
  return (
    <div className={cn("flex flex-col", compacto ? "min-h-0 flex-1" : "h-[70vh]")}>
      <div className="flex items-center justify-between gap-2 border-b border-mt-borda px-3 py-2 text-xs text-mt-suave">
        {usuario ? (
          <span>{ativa ? `Conversa iniciada em ${dataHora(ativa.criado_em)} · expira em ${dataHora(ativa.expira_em)}` : "Nova conversa"}</span>
        ) : (
          <span>
            Tire dúvidas e prepare um formulário.{" "}
            <Link href="/entrar" className="font-bold text-mt-azul underline">
              Entre
            </Link>{" "}
            para ver seus protocolos e enviar pedidos.
          </span>
        )}
        {!usuario && lista.length > 0 && (
          <Button variante="fantasma" tamanho="p" onClick={limparVisitante} disabled={enviando || gravando} aria-label="Limpar conversa">
            <Trash2 className="h-4 w-4" aria-hidden /> Limpar
          </Button>
        )}
        {usuario && conversaId && (
          <span className="flex gap-1">
            <Button variante="fantasma" tamanho="p" onClick={() => encerrar.mutate(conversaId)} carregando={encerrar.isPending} disabled={enviando || gravando || excluir.isPending} aria-label="Encerrar conversa">
              <XCircle className="h-4 w-4" aria-hidden /> Encerrar
            </Button>
            <Button variante="fantasma" tamanho="p" onClick={() => confirm("Excluir esta conversa e suas mensagens?") && excluir.mutate(conversaId)} carregando={excluir.isPending} disabled={enviando || gravando || encerrar.isPending} aria-label="Excluir conversa">
              <Trash2 className="h-4 w-4" aria-hidden /> Excluir
            </Button>
          </span>
        )}
      </div>
      <div ref={historico} className="flex-1 overflow-y-auto bg-mt-fundo p-3" aria-live="polite">
        <ul className="space-y-3">
          <li className="flex gap-2">
            <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-mt-azul text-white" aria-hidden>
              <Bot className="h-4 w-4" />
            </span>
            <div className="max-w-[85%] rounded-xl border border-mt-borda bg-white px-3 py-2 text-sm">
              <p>{APRESENTACAO}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <ControleLeitura
                  apresentacao
                  lendo={leitura.falando === ID_APRESENTACAO}
                  carregandoLeitura={leitura.carregando === ID_APRESENTACAO}
                  podeLer={leitura.suportado}
                  onLer={() => void leitura.alternar(ID_APRESENTACAO, APRESENTACAO)}
                />
              </div>
            </div>
          </li>
          {lista.map((m) => (
            <BolhaMensagem key={m.id} m={m} lendo={leitura.falando === m.id} carregandoLeitura={leitura.carregando === m.id} podeLer={leitura.suportado} onLer={() => void leitura.alternar(m.id, m.conteudo)} />
          ))}
          {pendente && <BolhaMensagem m={pendente} lendo={false} podeLer={false} onLer={leitura.parar} pendente />}
          {enviando && (
            <li className="text-sm text-mt-suave" role="status">
              Preparando a resposta…
            </li>
          )}
        </ul>
      </div>
      {leitura.suportado && (
        <p className="px-3 pt-1 text-[10px] text-mt-suave" role="status">
          {leitura.usandoNavegador ? "Usando a voz do navegador para esta leitura." : "Narração por IA da OpenAI, com alternativa de voz do navegador."}
        </p>
      )}
      {erro && <Alerta tipo="erro" className="m-2">{erro}</Alerta>}
      {leitura.erro && <Alerta tipo="aviso" className="m-2">{leitura.erro}</Alerta>}
      {!!perfil.length && (
        <div className="mx-3 mt-2 rounded-lg border border-mt-verde-escuro/30 bg-emerald-50/60 px-3 py-2">
          <p className="flex items-center gap-1.5 text-xs font-bold text-mt-verde-escuro">
            <Brain className="h-3.5 w-3.5" aria-hidden /> Memória do atendimento
          </p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Dados que o TchapIA já registrou">
            {perfil.map((p) => (
              <li key={p.rotulo} className="rounded-full border border-mt-verde-escuro/40 bg-white px-2 py-0.5 text-xs text-mt-texto">
                <span className="text-mt-suave">{p.rotulo}:</span> <span className="font-semibold">{p.valor}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {retomando && <p className="px-3 pt-2 text-sm" role="status">Registrando o atendimento humano…</p>}
      {retomada && !usuario && !carregando && (
        <div className="flex flex-wrap gap-2 px-3 pt-2">
          <LinkButton href="/entrar?proximo=%2Fassistente" variante="contorno" tamanho="p">Entrar para encaminhar</LinkButton>
          <LinkButton href="/cadastro" variante="contorno" tamanho="p">Criar conta</LinkButton>
        </div>
      )}
      {retomada && usuario && (erroRetomada || !cidadao) && (
        <div className="space-y-2 px-3 pt-2">
          <Alerta tipo="aviso">{erroRetomada ? mensagemErro(erroRetomada) : "Use uma conta de cidadão para registrar este atendimento."}</Alerta>
          {cidadao && <Button tamanho="p" variante="contorno" onClick={() => retomar(retomada)}>Tentar novamente</Button>}
          <Button tamanho="p" variante="fantasma" onClick={() => {
            salvarEncaminhamentoPendente(null);
            setRetomada(null);
            reiniciarRetomada();
          }}>Descartar encaminhamento</Button>
        </div>
      )}
      {!!acoes.length && (
        <div className="flex flex-wrap gap-2 px-3 pt-2">
          {acoes.map((a) => (
            <LinkButton key={a.link} href={a.link} variante="contorno" tamanho="p">{a.rotulo}</LinkButton>
          ))}
        </div>
      )}
      {!!chips.length && !enviando && !gravando && (
        <div className="flex flex-wrap gap-2 px-3 pt-2" aria-label="Sugestões de mensagem">
          {(preenchendo ? chips : chips.slice(0, compacto ? 3 : 6)).map((s) => (
            <button key={s} className="rounded-full border border-mt-verde-escuro px-3 py-1 text-xs text-mt-verde-escuro hover:bg-emerald-50" onClick={() => enviarEntrada({ texto: s })}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="flex items-end gap-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!gravando && texto.trim()) enviarEntrada({ texto: texto.trim(), limparCampo: true });
        }}
      >
        <label htmlFor={compacto ? "msg-widget" : "msg-pagina"} className="sr-only">
          Mensagem para o TchapIA
        </label>
        <Textarea
          id={compacto ? "msg-widget" : "msg-pagina"}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={4000}
          rows={2}
          className="min-h-0 resize-none"
          placeholder={gravando ? "Pode falar… toque no quadrado para enviar" : "Digite ou toque no microfone para falar"}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (!gravando && texto.trim()) enviarEntrada({ texto: texto.trim(), limparCampo: true });
            }
          }}
        />
        <Button type="button" variante={gravando ? "perigo" : "contorno"} tamanho="icone" onClick={alternarGravacao} disabled={enviando || encerrar.isPending || excluir.isPending} aria-label={gravando ? "Parar gravação e enviar" : "Gravar mensagem de áudio"} aria-pressed={gravando}>
          {gravando ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </Button>
        <Button type="submit" tamanho="icone" carregando={enviando} disabled={gravando || encerrar.isPending || excluir.isPending} aria-label="Enviar mensagem">
          {!enviando && <Send className="h-4 w-4" />}
        </Button>
      </form>
    </div>
  );
}

export function PreviaWidget() {
  const [aberto, setAberto] = useState(false);
  const [altura, setAltura] = useState<number | "100dvh" | null>(null);
  const painel = useRef<HTMLElement>(null);
  const arraste = useRef<{ ponteiro: number; y: number; altura: number } | null>(null);
  const arrastou = useRef(false);
  const pathname = usePathname();
  if (pathname === "/assistente") return null;
  return (
    <div className="fixed bottom-4 right-4 z-40">
      {aberto && (
        <section
          ref={painel}
          aria-label="Assistente TchapIA"
          className="mb-3 flex max-h-[var(--limite-altura-chat)] min-h-[min(15rem,var(--limite-altura-chat))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-mt-borda bg-white shadow-2xl [--limite-altura-chat:max(0px,calc(100dvh-7.75rem))]"
          style={{ height: altura ?? "32rem" }}
        >
          <button
            type="button"
            className="grid h-6 shrink-0 cursor-ns-resize touch-none select-none place-items-center border-b border-mt-borda bg-mt-fundo hover:bg-mt-bloco focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-mt-verde-escuro"
            aria-label="Ajustar altura do chat"
            aria-keyshortcuts="ArrowUp ArrowDown"
            title="Arraste para ajustar a altura do chat"
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary || arraste.current || !painel.current) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              arrastou.current = false;
              arraste.current = { ponteiro: e.pointerId, y: e.clientY, altura: painel.current.getBoundingClientRect().height };
            }}
            onPointerMove={(e) => {
              const inicio = arraste.current;
              if (!inicio || inicio.ponteiro !== e.pointerId) return;
              if (!arrastou.current && Math.abs(inicio.y - e.clientY) < 4) return;
              arrastou.current = true;
              setAltura(Math.max(0, inicio.altura + inicio.y - e.clientY));
            }}
            onLostPointerCapture={(e) => {
              if (arraste.current?.ponteiro === e.pointerId) arraste.current = null;
            }}
            onKeyDown={(e) => {
              if ((e.key !== "ArrowUp" && e.key !== "ArrowDown") || !painel.current) return;
              e.preventDefault();
              const delta = e.key === "ArrowUp" ? 32 : -32;
              setAltura(Math.max(0, painel.current.getBoundingClientRect().height + delta));
            }}
            onClick={(e) => {
              if (e.detail === 0 || !arrastou.current) setAltura((atual) => atual === "100dvh" ? null : "100dvh");
            }}
          >
            <span className="h-1 w-10 rounded-full bg-mt-suave" aria-hidden />
          </button>
          <header className="bg-mt-gradiente flex items-center justify-between px-3 py-2 text-white">
            <span className="flex items-center gap-2 font-bold">
              <Bot className="h-5 w-5 text-mt-verde" aria-hidden /> TchapIA
            </span>
            <button onClick={() => setAberto(false)} aria-label="Fechar assistente" className="rounded p-1 hover:bg-white/10">
              <X className="h-4 w-4" />
            </button>
          </header>
          <ChatPrevia compacto onNavegar={() => setAberto(false)} />
        </section>
      )}
      <div className="group flex items-end justify-end gap-2">
        {!aberto && (
          <span className="pointer-events-none relative mb-10 hidden rounded-2xl rounded-br-sm border border-mt-borda bg-white px-3 py-2 text-sm font-bold text-mt-texto opacity-0 shadow-lg transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100 sm:block">
            Olá! Sou o TchapIA. Posso ajudar?
          </span>
        )}
        <button
          onClick={() => setAberto(!aberto)}
          className="robo-botao relative rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-mt-verde/50"
          aria-expanded={aberto}
          aria-label={aberto ? "Fechar atendimento inteligente" : "Abrir atendimento inteligente (TchapIA)"}
          title={aberto ? "Fechar" : "Atendimento inteligente"}
        >
          <RoboMascote className="h-20 w-20 drop-shadow-lg" />
          {aberto && (
            <span className="absolute -top-1 -right-1 grid h-6 w-6 place-items-center rounded-full bg-mt-verde-escuro text-white shadow">
              <X className="h-4 w-4" aria-hidden />
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
