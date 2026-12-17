"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, FileText, MessageSquarePlus, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import { useFiltrosDaUrl } from "@/lib/navegacao";
import { consumirRascunhoDoChat } from "@/lib/navegacao-chat";
import { NOMES_PERFIS } from "@/lib/tipos";
import { useAuth } from "@/auth/AuthContext";
import { AreaCidadao } from "@/auth/Protegida";
import { ChatPrevia } from "@/components/PreviaWidget";
import { EtapasSolicitacao, LinhaDoTempo, ListaDocumentos, SeletorArquivos, SituacaoBadge } from "@/components/dominio";
import { Pagina } from "@/components/layout";
import { Alerta, Badge, Button, Campo, Card, CardContent, CardDescription, CardHeader, CardTitle, Carregando, Input, Paginacao, Select, Tabela, Td, Textarea, Th, Vazio, LinkButton } from "@/components/ui";
import { useServicos } from "@/screens/publico";
import { api, baixar, mensagemErro } from "@/lib/api";
import type { AnexoResultado, CampoServico, Historico, Notificacao, Pagina as PaginaT, RespostaPublica, Servico, SolicitacaoDetalhe, SolicitacaoResumo } from "@/lib/tipos";
import { data, dataHora, rotuloOpcao } from "@/lib/utils";

type RegistroSolicitacao = { id: string; anexos: AnexoResultado[] };
const chaveRegistro = (id: string) => ["registro-solicitacao", id];

// ------------------------------------------------------------------ minhas solicitações
export function MinhasSolicitacoes() {
  return <AreaCidadao><ListaSolicitacoesCidadao /></AreaCidadao>;
}

function ListaSolicitacoesCidadao() {
  const [params, setParams] = useFiltrosDaUrl();
  const busca = params.get("busca") ?? "";
  const situacao = params.get("situacao") ?? "";
  const pagina = Number(params.get("pagina") ?? 1);
  const q = useQuery({
    queryKey: ["minhas", busca, situacao, pagina],
    queryFn: () => api<PaginaT<SolicitacaoResumo>>(`/solicitacoes?pagina=${pagina}&tamanho=10${busca ? `&busca=${encodeURIComponent(busca)}` : ""}${situacao ? `&situacao=${situacao}` : ""}`),
  });
  const atualizar = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    if (k !== "pagina") p.delete("pagina");
    setParams(p);
  };
  return (
    <Pagina titulo="Minhas solicitações" acoes={<LinkButton href="/solicitacoes/nova" variante="destaque">Nova solicitação</LinkButton>}>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Campo id="f-busca" rotulo="Protocolo ou texto">
          <Input id="f-busca" defaultValue={busca} onKeyDown={(e) => e.key === "Enter" && atualizar("busca", (e.target as HTMLInputElement).value)} onBlur={(e) => atualizar("busca", e.target.value)} placeholder="MTP-2026-000001" />
        </Campo>
        <Campo id="f-sit" rotulo="Situação">
          <Select id="f-sit" value={situacao} onChange={(e) => atualizar("situacao", e.target.value)}>
            <option value="">Todas</option>
            <option value="AGUARDANDO_COMPLEMENTACAO">Aguardando complementação</option>
            <option value="AGUARDANDO_REVISAO">Aguardando revisão</option>
            <option value="RESPONDIDA">Respondida</option>
            <option value="REPROVADA">Reprovada</option>
            <option value="EM_CORRECAO">Em correção</option>
          </Select>
        </Campo>
      </div>
      {q.isLoading && <Carregando />}
      {q.isError && <Alerta tipo="erro">{mensagemErro(q.error)}</Alerta>}
      {q.data && !q.data.itens.length && (
        <Vazio titulo="Nenhuma solicitação encontrada.">
          <Link href="/servicos" className="text-mt-azul underline">Conheça os serviços</Link> e registre seu primeiro pedido.
        </Vazio>
      )}
      {!!q.data?.itens.length && (
        <>
          <Tabela legenda="Minhas solicitações">
            <thead><tr><Th>Protocolo</Th><Th>Serviço</Th><Th>Situação</Th><Th>Pendências</Th><Th>Atualizada em</Th></tr></thead>
            <tbody>
              {q.data.itens.map((s) => (
                <tr key={s.id}>
                  <Td><Link className="font-semibold text-mt-azul underline" href={`/solicitacoes/${s.id}`}>{s.protocolo}</Link></Td>
                  <Td>{s.servico_nome}</Td>
                  <Td><SituacaoBadge situacao={s.situacao} rotulo={s.situacao_rotulo} /></Td>
                  <Td>{s.pendencias_abertas ? <Badge tom="amarelo">{s.pendencias_abertas} aberta(s)</Badge> : "—"}</Td>
                  <Td>{dataHora(s.atualizado_em)}</Td>
                </tr>
              ))}
            </tbody>
          </Tabela>
          <Paginacao pagina={pagina} total={q.data.total} tamanho={10} onMudar={(p) => atualizar("pagina", String(p))} />
        </>
      )}
    </Pagina>
  );
}

// ------------------------------------------------------------------ nova solicitação
function formatarTelefone(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  const comDdiBrasil = digitos.startsWith("55") && (digitos.length === 12 || digitos.length === 13);
  const numero = comDdiBrasil ? digitos.slice(2) : digitos;
  if (numero.length <= 2 || numero.length > 11) return valor;

  const ddd = numero.slice(0, 2);
  const assinante = numero.slice(2);
  const antesDoHifen = assinante.length === 9 ? 5 : 4;
  const final = assinante.slice(antesDoHifen);
  const prefixo = comDdiBrasil ? "+55 " : "";
  return `${prefixo}(${ddd}) ${assinante.slice(0, antesDoHifen)}${final ? `-${final}` : ""}`;
}

function CampoDinamico({ c, valor, erro, onChange }: { c: CampoServico; valor: string; erro?: string | undefined; onChange: (v: string) => void }) {
  const id = `campo-${c.nome}`;
  const comum = { id, value: valor, "aria-invalid": !!erro, "aria-describedby": erro ? `${id}-erro` : undefined };
  let controle;
  if (c.tipo === "opcao") {
    controle = (
      <Select {...comum} onChange={(e) => onChange(e.target.value)}>
        <option value="">Selecione…</option>
        {c.opcoes?.map((o) => <option key={o} value={o}>{/^MTP\d+$/.test(o) ? o : rotuloOpcao(o)}</option>)}
      </Select>
    );
  } else if (c.tipo === "booleano") {
    controle = (
      <Select {...comum} onChange={(e) => onChange(e.target.value)}>
        <option value="">Selecione…</option><option value="sim">Sim</option><option value="nao">Não</option>
      </Select>
    );
  } else if (c.tipo === "texto_longo") {
    controle = <Textarea {...comum} onChange={(e) => onChange(e.target.value)} maxLength={2000} />;
  } else if (c.tipo === "telefone") {
    controle = (
      <Input
        {...comum}
        type="tel"
        autoComplete="tel"
        placeholder="(65) 90000-0000"
        value={formatarTelefone(valor)}
        onChange={(e) => onChange(e.currentTarget.value.replace(/\D/g, ""))}
      />
    );
  } else {
    const tipo = { data: "date", email: "email", numero: "number" }[c.tipo as string] ?? "text";
    controle = <Input {...comum} type={tipo} step={c.tipo === "numero" ? "0.1" : undefined} onChange={(e) => onChange(e.target.value)} />;
  }
  return <Campo id={id} rotulo={c.rotulo} erro={erro} obrigatorio={c.obrigatorio}>{controle}</Campo>;
}

function validarCampo(c: CampoServico, v: string): string | undefined {
  if (!v.trim()) return c.obrigatorio ? "Campo obrigatório." : undefined;
  if (c.tipo === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return "E-mail inválido.";
  if (c.tipo === "telefone" && !/^\d{10,13}$/.test(v.replace(/\D/g, ""))) return "Telefone inválido (DDD + número).";
  if (c.tipo === "data" && new Date(v) > new Date()) return "A data não pode ser futura.";
  if (c.tipo === "numero" && Number.isNaN(Number(v))) return "Número inválido.";
  return undefined;
}

export function NovaSolicitacao() {
  return <AreaCidadao><NovaSolicitacaoCidadao /></AreaCidadao>;
}

function NovaSolicitacaoCidadao() {
  const params = useSearchParams();
  const codigoInicial = params.get("servico") ?? "";
  const rascunho = params.get("rascunho");
  return <FormularioSolicitacao key={`${codigoInicial}:${rascunho ?? ""}`} codigoInicial={codigoInicial} rascunho={rascunho} />;
}

function FormularioSolicitacao({ codigoInicial, rascunho }: { codigoInicial: string; rascunho: string | null }) {
  const nav = useRouter();
  const qc = useQueryClient();
  const { usuario } = useAuth();
  const servicos = useServicos();
  const [codigo, setCodigo] = useState(codigoInicial);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [adicionais, setAdicionais] = useState<string[]>([]);
  const [descricao, setDescricao] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [preenchidoPeloChat, setPreenchidoPeloChat] = useState(false);
  const [jornadaChat, setJornadaChat] = useState<string | null>(null);
  const rascunhoLido = useRef(false);
  const [chave] = useState(() => crypto.randomUUID()); // Idempotency-Key: reenvio não duplica o protocolo
  const elegiveis = (servicos.data ?? []).filter((s) => s.gera_protocolo && s.disponibilidade !== "indisponivel");
  const servico: Servico | undefined = elegiveis.find((s) => s.codigo === codigo);
  const camposIntegrados = [...new Map((servicos.data ?? []).filter((s) => s.codigo === codigo || adicionais.includes(s.codigo))
    .flatMap((s) => s.campos).map((c) => [c.nome, c])).values()];

  useEffect(() => {
    if (!rascunho || !usuario || !servico || servico.codigo !== codigoInicial || rascunhoLido.current) return;
    rascunhoLido.current = true;
    const dados = consumirRascunhoDoChat(rascunho, servico.codigo, usuario.id);
    if (!dados) return;
    setJornadaChat(dados.jornada_id ?? null);
    const valoresIniciais: Record<string, string> = {};
    for (const campo of servico.campos) {
      const valor = dados.campos[campo.nome];
      if (typeof valor === "string" && valor && !validarCampo(campo, valor)
          && (campo.tipo !== "opcao" || campo.opcoes?.includes(valor))
          && (campo.tipo !== "booleano" || valor === "sim" || valor === "nao")) {
        valoresIniciais[campo.nome] = campo.tipo === "telefone" ? valor.replace(/\D/g, "") : valor;
      }
    }
    setValores((atuais) => ({ ...valoresIniciais, ...atuais }));
    setDescricao((atual) => atual || dados.descricao);
    setPreenchidoPeloChat(Boolean(Object.keys(valoresIniciais).length || dados.descricao));
  }, [codigoInicial, rascunho, servico, usuario]);

  const criar = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append("servico", codigo);
      fd.append("descricao", descricao);
      if (jornadaChat && codigo === codigoInicial) fd.append("jornada_chat_id", jornadaChat);
      const dados = Object.fromEntries(Object.entries(valores).filter(([, v]) => v !== ""));
      fd.append("dados", JSON.stringify({ ...dados, servicos_adicionais: adicionais }));
      arquivos.forEach((a) => fd.append("arquivos", a));
      return api<{ solicitacao: SolicitacaoDetalhe; anexos: AnexoResultado[] }>("/solicitacoes", { method: "POST", form: fd, headers: { "Idempotency-Key": chave } });
    },
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["minhas"] });
      const id = r.solicitacao.id;
      qc.setQueryData<RegistroSolicitacao>(chaveRegistro(id), { id, anexos: r.anexos });
      nav.push(`/solicitacoes/${id}`);
    },
  });

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const novos: Record<string, string> = {};
    if (!servico) novos.servico = "Selecione o serviço.";
    if (descricao.trim().length < 10) novos.descricao = "Descreva o pedido com pelo menos 10 caracteres.";
    camposIntegrados.forEach((c) => {
      const m = validarCampo(c, valores[c.nome] ?? "");
      if (m) novos[c.nome] = m;
    });
    setErros(novos);
    if (!Object.keys(novos).length) criar.mutate();
  }

  return (
    <Pagina titulo="Nova solicitação" descricao="Descreva seu pedido em linguagem natural, preencha os dados e anexe os documentos." largura="max-w-4xl">
      <form onSubmit={enviar} noValidate className="grid gap-5">
        {preenchidoPeloChat && <Alerta tipo="info">O TchapIA preencheu dados da conversa. Confira e complete o formulário antes de enviar.</Alerta>}
        <Card>
          <CardHeader><CardTitle>1. Serviço</CardTitle></CardHeader>
          <CardContent>
            <Campo id="servico" rotulo="Serviço desejado" erro={erros.servico} obrigatorio>
              <Select id="servico" value={codigo} onChange={(e) => { setCodigo(e.target.value); setAdicionais([]); setValores({}); setErros({}); if (preenchidoPeloChat) { setDescricao(""); setPreenchidoPeloChat(false); } }} aria-invalid={!!erros.servico}>
                <option value="">Selecione…</option>
                {elegiveis.map((s) => <option key={s.codigo} value={s.codigo}>{s.nome}</option>)}
              </Select>
              {servico && <fieldset className="mt-4 rounded-lg border border-mt-borda p-3"><legend className="px-1 text-sm font-semibold">Necessidades adicionais (opcional)</legend><p className="mb-2 text-xs text-mt-suave">Marque os outros serviços que deseja incluir na análise deste pedido.</p><div className="grid gap-2 sm:grid-cols-2">{(servicos.data ?? []).filter((s) => s.codigo !== codigo).map((s) => <label key={s.codigo} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={adicionais.includes(s.codigo)} onChange={(e) => setAdicionais((a) => e.target.checked ? [...a, s.codigo] : a.filter((c) => c !== s.codigo))} />{s.nome}</label>)}</div></fieldset>}
            </Campo>
            {servico?.disponibilidade === "orientativo" && <Alerta tipo="aviso" className="mt-3">Serviço em modo orientativo: o pedido recebe orientação, mas o procedimento oficial segue os canais do MTPrev.</Alerta>}
          </CardContent>
        </Card>
        {servico && (
          <>
            <Card>
              <CardHeader><CardTitle>2. Dados do pedido</CardTitle><CardDescription>Use somente dados fictícios.</CardDescription></CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                {camposIntegrados.map((c) => (
                  <CampoDinamico key={c.nome} c={c} valor={valores[c.nome] ?? ""} erro={erros[c.nome]} onChange={(v) => setValores({ ...valores, [c.nome]: v })} />
                ))}
                <div className="md:col-span-2">
                  <Campo id="descricao" rotulo="Descreva sua solicitação" erro={erros.descricao} obrigatorio ajuda="Explique com suas palavras o que precisa.">
                    <Textarea id="descricao" value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={5000} aria-invalid={!!erros.descricao} />
                  </Campo>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>3. Documentos</CardTitle><CardDescription>Documentos exigidos para este serviço:</CardDescription></CardHeader>
              <CardContent className="space-y-4">
                <ul className="grid gap-1 text-sm sm:grid-cols-2">
                  {servico.documentos_exigidos.map((d) => (
                    <li key={d.tipo} className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-mt-verde-escuro" aria-hidden /> {d.rotulo}
                      {d.responsavel === "orgao_origem" && <Badge tom="azul">órgão de origem</Badge>}
                      {d.condicao && <Badge tom="amarelo">conforme o caso</Badge>}
                    </li>
                  ))}
                  {!servico.documentos_exigidos.length && <li className="text-mt-suave">Nenhum documento obrigatório.</li>}
                </ul>
                <SeletorArquivos arquivos={arquivos} onChange={setArquivos} extensoes={[".pdf", ".docx", ".png", ".jpg", ".jpeg"]} />
              </CardContent>
            </Card>
          </>
        )}
        {criar.isError && <Alerta tipo="erro">{mensagemErro(criar.error)}</Alerta>}
        <div className="flex justify-end gap-2">
          <LinkButton href="/minhas-solicitacoes" variante="contorno">Cancelar</LinkButton>
          <Button type="submit" variante="destaque" tamanho="g" carregando={criar.isPending} disabled={!servico}>Registrar solicitação</Button>
        </div>
      </form>
    </Pagina>
  );
}

// ------------------------------------------------------------------ detalhe do protocolo
export function useSolicitacao(id: string) {
  return useQuery({
    queryKey: ["solicitacao", id],
    queryFn: () => api<SolicitacaoDetalhe>(`/solicitacoes/${id}`),
    refetchInterval: (q) => (["RECEBIDA", "EM_PROCESSAMENTO"].includes(q.state.data?.situacao ?? "") ? 3000 : false),
  });
}

function ResultadoAnexos({ anexos }: { anexos: AnexoResultado[] }) {
  if (!anexos.length) return null;
  const rejeitados = anexos.filter((a) => a.status === "rejeitado");
  return (
    <Alerta tipo={rejeitados.length ? "aviso" : "sucesso"} titulo={`${anexos.length - rejeitados.length} arquivo(s) recebido(s)`}>
      {rejeitados.map((a) => <p key={a.nome}>{a.nome}: {a.mensagem}</p>)}
    </Alerta>
  );
}

export function SolicitacaoDetalhePagina() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [registro, setRegistro] = useState<RegistroSolicitacao | null>(null);
  const q = useSolicitacao(id);
  const hist = useQuery({ queryKey: ["historico", id], queryFn: () => api<Historico[]>(`/solicitacoes/${id}/historico`), refetchInterval: q.data && ["RECEBIDA", "EM_PROCESSAMENTO"].includes(q.data.situacao) ? 3000 : false });
  const remover = useMutation({
    mutationFn: (documentoId: string) => api<SolicitacaoDetalhe>(`/solicitacoes/${id}/documentos/${documentoId}`, { method: "DELETE" }),
    onSuccess: async (solicitacao) => {
      const chave = ["solicitacao", solicitacao.id];
      await qc.cancelQueries({ queryKey: chave });
      qc.setQueryData(chave, solicitacao);
      void qc.invalidateQueries({ queryKey: ["historico", solicitacao.id] });
      void qc.invalidateQueries({ queryKey: ["minhas"] });
    },
  });

  useEffect(() => {
    const recebido = qc.getQueryData<RegistroSolicitacao>(chaveRegistro(id));
    const anterior = window.history.state?.registroSolicitacao as RegistroSolicitacao | undefined;
    if (recebido) {
      // Mantém o recibo na entrada do histórico criada após o envio.
      window.history.replaceState({ ...window.history.state, registroSolicitacao: recebido }, "");
      qc.removeQueries({ queryKey: chaveRegistro(id), exact: true });
    }
    setRegistro(recebido ?? (anterior?.id === id ? anterior : null));
  }, [id, qc]);

  if (q.isLoading) return <Carregando />;
  if (q.isError || !q.data) return <Pagina titulo="Protocolo"><Alerta tipo="erro">{mensagemErro(q.error)}</Alerta></Pagina>;
  const s = q.data;
  const abertas = s.pendencias.filter((p) => p.situacao === "aberta");
  return (
    <Pagina titulo={`Protocolo ${s.protocolo}`} descricao={<span className="flex flex-wrap items-center gap-2">{s.servico_nome} · aberto em {dataHora(s.criado_em)} <SituacaoBadge situacao={s.situacao} rotulo={s.situacao_rotulo} /></span>}>
      <EtapasSolicitacao situacao={s.situacao} />
      {registro?.id === id && (
        <>
          <Alerta tipo="sucesso" className="mb-4" titulo="Solicitação registrada">Guarde o número do protocolo: <strong>{s.protocolo}</strong>.</Alerta>
          <div className="mb-4"><ResultadoAnexos anexos={registro.anexos.filter((a) => !a.documento_id || s.documentos.some((d) => d.id === a.documento_id))} /></div>
        </>
      )}
      {s.resposta_disponivel && (
        <Alerta tipo="sucesso" className="mb-4" titulo="Resposta disponível">
          A resposta foi conferida e aprovada pelo gestor. <Link className="font-bold underline" href={`/solicitacoes/${s.id}/resposta`}>Ver resposta</Link>
        </Alerta>
      )}
      {s.situacao === "AGUARDANDO_REVISAO" && <Alerta tipo="info" className="mb-4">O TchapIA preparou uma resposta para seu pedido, que aguarda aprovação do gestor. Você será avisado quando ela estiver disponível.</Alerta>}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {!!abertas.length && (
            <Card className="border-amber-300">
              <CardHeader><CardTitle>Pendências ({abertas.length})</CardTitle><CardDescription>Envie os itens abaixo para continuar a análise.</CardDescription></CardHeader>
              <CardContent>
                <ul className="list-disc space-y-1 pl-5 text-sm">{abertas.map((p) => <li key={p.id}>{p.descricao}</li>)}</ul>
                {s.pode_complementar && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <LinkButton href={`/solicitacoes/${s.id}/complementar`} variante="destaque"><MessageSquarePlus className="h-4 w-4" aria-hidden /> Complementar informações</LinkButton>
                    <LinkButton href={`/solicitacoes/${s.id}/documentos`} variante="contorno"><Upload className="h-4 w-4" aria-hidden /> Enviar documentos</LinkButton>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader><CardTitle>Seu pedido</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="whitespace-pre-line">{s.descricao}</p>
              {!!Object.keys(s.dados_informados).length && (
                <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  {Object.entries(s.dados_informados).map(([k, v]) => (
                    <div key={k}><dt className="text-xs font-semibold text-mt-suave">{rotuloOpcao(k)}</dt><dd>{String(v)}</dd></div>
                  ))}
                </dl>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between"><CardTitle>Documentos</CardTitle>{s.pode_complementar && <Link className="text-sm text-mt-azul underline" href={`/solicitacoes/${s.id}/documentos`}>Enviar mais</Link>}</CardHeader>
            <CardContent className="space-y-3">
              {remover.isError && <Alerta tipo="erro">{mensagemErro(remover.error)}</Alerta>}
              {remover.data?.id === id && <Alerta tipo="sucesso">Arquivo removido.</Alerta>}
              <ListaDocumentos docs={s.documentos} removendo={remover.isPending}
                aoVisualizar={(d) => void baixar(`/solicitacoes/${s.id}/documentos/${d.id}/arquivo`, d.nome_original)}
                aoRemover={(d) => { if (confirm(`Remover o arquivo "${d.nome_original}" desta solicitação?`)) remover.mutate(d.id); }} />
            </CardContent>
          </Card>
        </div>
        <Card>
          <CardHeader><CardTitle>Acompanhamento</CardTitle></CardHeader>
          <CardContent>{hist.data ? <LinhaDoTempo itens={hist.data} /> : <Carregando />}</CardContent>
        </Card>
      </div>
    </Pagina>
  );
}

export function EnvioDocumentos() {
  const { id } = useParams<{ id: string }>();
  const q = useSolicitacao(id);
  const qc = useQueryClient();
  const [arquivos, setArquivos] = useState<File[]>([]);
  const m = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      arquivos.forEach((a) => fd.append("arquivos", a));
      return api<AnexoResultado[]>(`/solicitacoes/${id}/documentos`, { method: "POST", form: fd });
    },
    onSuccess: () => {
      setArquivos([]);
      void qc.invalidateQueries({ queryKey: ["solicitacao", id] });
    },
  });
  if (q.isLoading) return <Carregando />;
  const s = q.data;
  return (
    <Pagina titulo="Envio de documentos" descricao={s && <>Protocolo <Link href={`/solicitacoes/${id}`} className="underline">{s.protocolo}</Link> · {s.servico_nome}</>} largura="max-w-3xl">
      {s && !s.pode_complementar && <Alerta tipo="aviso">Nesta situação ({s.situacao_rotulo}) não é possível enviar novos documentos.</Alerta>}
      {s?.pode_complementar && (
        <Card>
          <CardContent className="space-y-4 pt-5">
            <SeletorArquivos arquivos={arquivos} onChange={setArquivos} />
            {m.data && <ResultadoAnexos anexos={m.data} />}
            {m.isError && <Alerta tipo="erro">{mensagemErro(m.error)}</Alerta>}
            <div className="flex justify-end gap-2">
              <LinkButton href={`/solicitacoes/${id}`} variante="contorno">Voltar ao protocolo</LinkButton>
              <Button variante="destaque" disabled={!arquivos.length} carregando={m.isPending} onClick={() => m.mutate()}>Enviar arquivos</Button>
            </div>
          </CardContent>
        </Card>
      )}
      {s && <div className="mt-5"><ListaDocumentos docs={s.documentos} /></div>}
    </Pagina>
  );
}

export function Complementacao() {
  const { id } = useParams<{ id: string }>();
  const nav = useRouter();
  const qc = useQueryClient();
  const q = useSolicitacao(id);
  const catalogo = useServicos();
  const [dadosExtras, setDadosExtras] = useState<Record<string, string>>({});
  const [servicosRemovidos, setServicosRemovidos] = useState<string[]>([]);
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const s = q.data;
  const adicionais = (s?.dados_informados.servicos_adicionais as string[] | undefined) ?? [];
  const selecionados = adicionais.filter((codigo) => !servicosRemovidos.includes(codigo));
  const m = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append("texto", texto);
      fd.append("dados", JSON.stringify({ ...dadosExtras, ...(servicosRemovidos.length ? { servicos_adicionais: selecionados } : {}) }));
      arquivos.forEach((a) => fd.append("arquivos", a));
      return api<SolicitacaoDetalhe>(`/solicitacoes/${id}/complementacoes`, { method: "POST", form: fd });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["solicitacao", id] });
      nav.push(`/solicitacoes/${id}`);
    },
  });
  if (q.isLoading) return <Carregando />;
  const abertas = s?.pendencias.filter((p) => p.situacao === "aberta") ?? [];
  const codigos = [s?.categoria, ...selecionados];
  const campos = [...new Map((catalogo.data ?? []).filter((x) => codigos.includes(x.codigo)).flatMap((x) => x.campos)
    .map((c) => [c.nome, c])).values()];
  return (
    <Pagina titulo="Complementação de informações" descricao={s && <>Protocolo <Link href={`/solicitacoes/${id}`} className="underline">{s.protocolo}</Link></>} largura="max-w-3xl">
      {s && !s.pode_complementar ? (
        <Alerta tipo="aviso">Esta solicitação não aceita complementação na situação atual ({s.situacao_rotulo}).</Alerta>
      ) : (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          {!!abertas.length && (
            <Alerta tipo="aviso" titulo="Pendências a resolver">
              <ul className="list-disc pl-5">{abertas.map((p) => <li key={p.id}>{p.descricao}</li>)}</ul>
            </Alerta>
          )}
          {!!adicionais.length && (
            <fieldset className="space-y-2 rounded-xl border border-mt-borda bg-white p-4">
              <legend className="px-1 font-semibold">Serviços adicionais</legend>
              <p className="text-sm text-mt-suave">Desmarque os serviços que não fazem parte deste pedido.</p>
              {adicionais.map((codigo) => (
                <label key={codigo} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={selecionados.includes(codigo)} onChange={(e) => {
                    const marcado = e.currentTarget.checked;
                    setServicosRemovidos((atuais) => marcado ? atuais.filter((item) => item !== codigo) : [...atuais, codigo]);
                  }} />
                  {catalogo.data?.find((servico) => servico.codigo === codigo)?.nome ?? codigo}
                </label>
              ))}
            </fieldset>
          )}
          <Campo id="compl" rotulo="Informações complementares" ajuda="Explique o que está enviando ou corrigindo.">
            <Textarea id="compl" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={5000} />
          </Campo>
          <details className="rounded-xl border border-mt-borda bg-white p-4"><summary className="cursor-pointer font-semibold text-mt-azul">Completar ou corrigir os dados necessários às análises</summary><div className="mt-4 grid gap-3 sm:grid-cols-2">{campos.map((c) => <CampoDinamico key={c.nome} c={{ ...c, obrigatorio: false }} valor={dadosExtras[c.nome] ?? ""} onChange={(v) => setDadosExtras((d) => ({ ...d, [c.nome]: v }))} />)}</div></details>
          <SeletorArquivos arquivos={arquivos} onChange={setArquivos} />
          {m.isError && <Alerta tipo="erro">{mensagemErro(m.error)}</Alerta>}
          <div className="flex justify-end">
            <Button type="submit" variante="destaque" carregando={m.isPending} disabled={!texto.trim() && !arquivos.length && !servicosRemovidos.length && !Object.values(dadosExtras).some(Boolean)}>Enviar complementação</Button>
          </div>
        </form>
      )}
    </Pagina>
  );
}

export function RespostaAprovada() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ["resposta", id], queryFn: () => api<RespostaPublica>(`/solicitacoes/${id}/resposta`), retry: false });
  if (q.isLoading) return <Carregando />;
  if (q.isError || !q.data)
    return (
      <Pagina titulo="Resposta" largura="max-w-3xl">
        <Alerta tipo="info">A resposta ainda não foi aprovada pela revisão humana. <Link className="underline" href={`/solicitacoes/${id}`}>Voltar ao protocolo</Link></Alerta>
      </Pagina>
    );
  const r = q.data;
  return (
    <div className="resposta-impressao">
      <Pagina titulo="Resposta aprovada" descricao={<>Protocolo {r.protocolo} · {r.servico}</>} largura="max-w-3xl">
        <Card className="print:border-0 print:shadow-none print:ring-0">
          <CardHeader className="print:break-inside-avoid print:border-b print:border-black print:px-0 print:pt-0">
            <CardTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-mt-verde-escuro" aria-hidden /> Revisada e aprovada em {dataHora(r.aprovada_em)}</CardTitle>
            <CardDescription>Versão {r.versao} da resposta</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 print:px-0 print:pt-4">
            <div className="whitespace-pre-line rounded-lg bg-mt-fundo p-4 text-sm leading-relaxed print:p-0 print:text-[11pt]">{r.resposta}</div>
            {!!r.pendencias.length && (
              <div><h2 className="font-bold text-mt-azul print:break-after-avoid">Pendências</h2><ul className="list-disc pl-5 text-sm">{r.pendencias.map((p) => <li key={p}>{p}</li>)}</ul></div>
            )}
            {!!r.fontes.length && (
              <div>
                <h2 className="font-bold text-mt-azul print:break-after-avoid">Fontes</h2>
                <ul className="space-y-1 text-sm">
                  {r.fontes.map((f, i) => (
                    <li key={i}>{f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-mt-azul underline print:inline">{f.titulo}{f.pagina ? `, p. ${f.pagina}` : ""} <ExternalLink className="h-3 w-3" aria-hidden /></a> : <>{f.titulo}{f.pagina ? `, p. ${f.pagina}` : ""}</>}</li>
                  ))}
                </ul>
              </div>
            )}
            <Alerta tipo="aviso" className="print:block print:break-inside-avoid">{r.aviso}</Alerta>
            <Button variante="contorno" className="print:hidden" onClick={() => window.print()}>Imprimir</Button>
          </CardContent>
        </Card>
      </Pagina>
    </div>
  );
}

// ------------------------------------------------------------------ assistente, perfil, notificações
export function Assistente() {
  return (
    <Pagina titulo="Assistente virtual TchapIA" descricao="Inteligência artificial a serviço do cidadão — respostas com fontes, sem decisões individuais." largura="max-w-4xl">
      <Card className="overflow-hidden"><ChatPrevia /></Card>
      <p className="mt-3 text-xs text-mt-suave">O TchapIA pode errar. Ele não substitui a análise oficial do MTPrev. Conversas expiram automaticamente e podem ser excluídas a qualquer momento.</p>
    </Pagina>
  );
}

export function Perfil() {
  const { usuario, recarregar } = useAuth();
  const p = (usuario?.preferencias ?? {}) as { tamanho_fonte?: number; alto_contraste?: boolean };
  const [fonte, setFonte] = useState(p.tamanho_fonte ?? 100);
  const [contraste, setContraste] = useState(p.alto_contraste ?? false);
  const m = useMutation({
    mutationFn: () => api("/auth/me/preferencias", { method: "PATCH", json: { tamanho_fonte: fonte, alto_contraste: contraste } }),
    onSuccess: () => recarregar(),
  });
  if (!usuario) return null;
  return (
    <Pagina titulo="Meu perfil" largura="max-w-2xl">
      <Card>
        <CardHeader><CardTitle>Dados da conta</CardTitle></CardHeader>
        <CardContent className="grid gap-2 text-sm">
          <p><strong>Nome:</strong> {usuario.nome}</p>
          <p><strong>E-mail:</strong> {usuario.email}</p>
          <p><strong>Perfil:</strong> {usuario.perfis.map((p) => NOMES_PERFIS[p]).join(", ")}</p>
        </CardContent>
      </Card>
      <Card className="mt-5">
        <CardHeader><CardTitle>Preferências de acessibilidade</CardTitle><CardDescription>Aplicadas automaticamente sempre que você entrar.</CardDescription></CardHeader>
        <CardContent className="grid gap-4">
          <Campo id="fonte" rotulo={`Tamanho da fonte: ${fonte}%`}>
            <input id="fonte" type="range" min={90} max={150} step={10} value={fonte} onChange={(e) => setFonte(Number(e.target.value))} className="w-full accent-mt-verde-escuro" />
          </Campo>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={contraste} onChange={(e) => setContraste(e.target.checked)} /> Alto contraste</label>
          {m.isSuccess && <Alerta tipo="sucesso">Preferências salvas.</Alerta>}
          {m.isError && <Alerta tipo="erro">{mensagemErro(m.error)}</Alerta>}
          <div><Button onClick={() => m.mutate()} carregando={m.isPending}>Salvar preferências</Button></div>
        </CardContent>
      </Card>
    </Pagina>
  );
}

export function Notificacoes() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["notificacoes"], queryFn: () => api<Notificacao[]>("/notificacoes") });
  const lidas = useMutation({ mutationFn: () => api("/notificacoes/marcar-lidas", { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["notificacoes"] }) });
  const naoLidas = useMemo(() => q.data?.filter((n) => !n.lida).length ?? 0, [q.data]);
  return (
    <Pagina titulo="Notificações" largura="max-w-3xl" acoes={naoLidas > 0 && <Button variante="contorno" onClick={() => lidas.mutate()}>Marcar todas como lidas</Button>}>
      {q.isLoading && <Carregando />}
      {q.data && !q.data.length && <Vazio titulo="Nenhuma notificação." />}
      <ul className="space-y-2">
        {q.data?.map((n) => (
          <li key={n.id} className={`rounded-lg border bg-white p-4 ${n.lida ? "border-mt-borda" : "border-mt-verde"}`}>
            <div className="flex items-center justify-between gap-2"><p className="font-semibold text-mt-azul">{n.titulo}</p><time className="text-xs text-mt-suave">{data(n.criado_em)}</time></div>
            <p className="mt-1 text-sm">{n.mensagem}</p>
            {n.link && <Link href={n.link} className="mt-1 inline-block text-sm text-mt-azul underline">Abrir</Link>}
          </li>
        ))}
      </ul>
    </Pagina>
  );
}
