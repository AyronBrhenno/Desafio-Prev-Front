import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Sparkles } from "lucide-react";
import { useState } from "react";
import { Alerta, Button, Campo, Card, CardContent, CardDescription, CardHeader, CardTitle, Dialog, Input, Textarea } from "@/components/ui";
import { api, mensagemErro } from "@/lib/api";
import { atualizarAtendimento } from "@/lib/atendimento";
import type { MinutaInfo } from "@/lib/tipos";

export function EditarMinuta({ solicitacaoId, minuta, retificacao = false }: { solicitacaoId: string; minuta: MinutaInfo; retificacao?: boolean }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState(minuta.minuta_texto);
  const rotulo = retificacao ? "Retificar resposta" : minuta.minuta_texto ? "Editar resposta" : "Redigir resposta";
  const [just, setJust] = useState("");
  const [orientacoes, setOrientacoes] = useState("");
  const sugestao = useMutation({
    mutationFn: () => api<{ texto: string }>(`/revisoes/individuais/${solicitacaoId}/minuta/sugestao`, {
      method: "POST", json: { orientacoes: orientacoes.trim(), versao_base: minuta.versao },
    }),
  });
  const m = useMutation({
    mutationFn: () => api(`/revisoes/individuais/${solicitacaoId}/minuta`, { method: "POST", json: { minuta_texto: texto, versao_base: minuta.versao, justificativa: just } }),
    onSuccess: async () => { setAberto(false); await atualizarAtendimento(qc); },
    onError: () => { void atualizarAtendimento(qc); },
  });
  const ocupado = m.isPending || sugestao.isPending;
  const podeSalvar = !ocupado && just.trim().length >= 5 && texto.trim().length >= 20;
  function abrir(valor: boolean) {
    if (ocupado) return;
    if (valor) {
      setTexto(minuta.minuta_texto);
      setJust("");
      setOrientacoes("");
      m.reset();
      sugestao.reset();
    }
    setAberto(valor);
  }
  return (
    <>
      <Button variante="contorno" aria-haspopup="dialog" onClick={() => abrir(true)}><Pencil className="h-4 w-4" aria-hidden />{rotulo}</Button>
      <Dialog aberto={aberto} onFechar={() => abrir(false)} largura="md"
        titulo={retificacao ? "Retificar resposta enviada" : `${rotulo} ao cidadão`}
        descricao="Ao salvar, uma nova versão será criada e precisará da aprovação do gestor."
      >
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (podeSalvar) m.mutate(); }}>
          {retificacao && <Alerta tipo="aviso">A resposta anterior deixará de ficar disponível ao cidadão até a aprovação da nova versão.</Alerta>}
          <div className="grid gap-2 rounded-lg border p-3">
            <Campo id="orientacoes-minuta" rotulo="Orientações para a IA"
              ajuda="A OpenAI recebe o que você escrever neste campo. Informe o que deve ser comunicado, sem dados pessoais.">
              <Textarea id="orientacoes-minuta" rows={3} maxLength={4000} disabled={ocupado}
                placeholder="Ex.: A certidão foi recebida. Oriente o cidadão a acompanhar a análise pelo portal."
                value={orientacoes} onChange={(e) => { setOrientacoes(e.target.value); sugestao.reset(); }} />
            </Campo>
            <Button type="button" variante="contorno" className="justify-self-start" carregando={sugestao.isPending}
              disabled={ocupado || orientacoes.trim().length < 10} onClick={() => sugestao.mutate()}>
              <Sparkles className="h-4 w-4" aria-hidden /> Gerar sugestão com IA
            </Button>
            {sugestao.isError && <Alerta tipo="erro">{mensagemErro(sugestao.error)}</Alerta>}
            {sugestao.data && (
              <div className="grid gap-2" aria-live="polite">
                <p className="text-sm font-bold">Sugestão de resposta</p>
                <p className="max-h-44 overflow-y-auto whitespace-pre-wrap text-sm">{sugestao.data.texto}</p>
                <Button type="button" variante="contorno" className="justify-self-start" disabled={ocupado}
                  onClick={() => { setTexto(sugestao.data.texto); sugestao.reset(); }}>Usar sugestão na resposta</Button>
              </div>
            )}
          </div>
          <Campo id="txt-minuta" rotulo="Resposta" obrigatorio><Textarea id="txt-minuta" disabled={m.isPending} maxLength={20000} value={texto} onChange={(e) => setTexto(e.target.value)} className="min-h-48" /></Campo>
          <Campo id="just-minuta" rotulo="Motivo da alteração" obrigatorio ajuda="Informe pelo menos 5 caracteres."><Input id="just-minuta" disabled={m.isPending} value={just} onChange={(e) => setJust(e.target.value)} /></Campo>
          {m.isError && <Alerta tipo="erro">{mensagemErro(m.error)}</Alerta>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" carregando={m.isPending} disabled={!podeSalvar}>Salvar nova versão</Button>
            <Button type="button" variante="contorno" disabled={ocupado} onClick={() => abrir(false)}>Cancelar</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

export function DecisaoSolicitacao({ solicitacaoId, minuta }: { solicitacaoId: string; minuta: MinutaInfo }) {
  const qc = useQueryClient();
  const [just, setJust] = useState("");
  const m = useMutation({
    mutationFn: (acao: "aprovar" | "reprovar" | "solicitar-correcao") => api(`/revisoes/individuais/${solicitacaoId}/${acao}`, {
      method: "POST", json: { justificativa: just.trim(), versao: minuta.versao, hash_conteudo: minuta.hash_conteudo },
    }),
    onSuccess: async () => { setJust(""); await atualizarAtendimento(qc); },
    onError: () => { void atualizarAtendimento(qc); },
  });
  const bloqueado = m.isPending || just.trim().length < 5;
  return (
    <Card className="border-mt-verde ring-1 ring-mt-verde/20">
      <CardHeader><CardTitle>Aprovação do gestor</CardTitle><CardDescription>Confira a resposta da versão {minuta.versao} e registre o motivo da sua decisão.</CardDescription></CardHeader>
      <CardContent className="grid gap-3">
        <Campo id="just-decisao" rotulo="Justificativa da decisão" obrigatorio ajuda="Informe pelo menos 5 caracteres. O motivo fica registrado no histórico.">
          <Textarea id="just-decisao" disabled={m.isPending} placeholder="Ex.: Documentos e fontes conferidos. Resposta adequada ao pedido." value={just} onChange={(e) => setJust(e.target.value)} />
        </Campo>
        {m.isError && <Alerta tipo="erro">{mensagemErro(m.error)}</Alerta>}
        <Button variante="destaque" className="h-auto min-h-12 whitespace-normal py-3" disabled={bloqueado} carregando={m.isPending && m.variables === "aprovar"} onClick={() => m.mutate("aprovar")}>Aprovar e enviar ao cidadão</Button>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
          <Button variante="contorno" disabled={bloqueado} onClick={() => m.mutate("solicitar-correcao")}>Solicitar correção</Button>
          <Button variante="perigo" disabled={bloqueado} onClick={() => m.mutate("reprovar")}>Reprovar resposta</Button>
        </div>
        <p className="text-xs text-mt-suave">Aprovar libera esta resposta no portal do cidadão. Correção e reprovação mantêm o envio bloqueado.</p>
      </CardContent>
    </Card>
  );
}
