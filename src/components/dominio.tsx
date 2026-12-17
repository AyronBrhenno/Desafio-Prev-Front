import { CheckCircle2, CircleDot, FileText, Paperclip, Upload, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Badge, Tabela, Td, Th } from "@/components/ui";
import type { Documento, Historico } from "@/lib/tipos";
import { bytes, dataHora } from "@/lib/utils";

type Tom = "neutro" | "azul" | "verde" | "amarelo" | "vermelho" | "roxo";

const TONS: Record<string, Tom> = {
  RECEBIDA: "azul",
  EM_PROCESSAMENTO: "azul",
  AGUARDANDO_COMPLEMENTACAO: "amarelo",
  ERRO_PROCESSAMENTO: "vermelho",
  AGUARDANDO_REVISAO: "roxo",
  APROVADA: "verde",
  REPROVADA: "vermelho",
  EM_CORRECAO: "amarelo",
  RESPONDIDA: "verde",
};

export const ROTULOS_SITUACAO: Record<string, string> = {
  RECEBIDA: "Recebida",
  EM_PROCESSAMENTO: "Em processamento",
  AGUARDANDO_COMPLEMENTACAO: "Aguardando complementação",
  ERRO_PROCESSAMENTO: "Erro de processamento",
  AGUARDANDO_REVISAO: "Aguardando aprovação do gestor",
  APROVADA: "Aprovada",
  REPROVADA: "Reprovada",
  EM_CORRECAO: "Em correção",
  RESPONDIDA: "Respondida",
};

export function SituacaoBadge({ situacao, rotulo }: { situacao: string; rotulo?: string }) {
  return <Badge tom={TONS[situacao] ?? "neutro"}>{rotulo ?? ROTULOS_SITUACAO[situacao] ?? situacao}</Badge>;
}

export function EtapasSolicitacao({ situacao }: { situacao: string }) {
  const atual = ({ RECEBIDA: 0, EM_PROCESSAMENTO: 1, AGUARDANDO_COMPLEMENTACAO: 1, ERRO_PROCESSAMENTO: 1,
    AGUARDANDO_REVISAO: 2, EM_CORRECAO: 2, REPROVADA: 2, APROVADA: 3, RESPONDIDA: 3 } as Record<string, number>)[situacao] ?? 0;
  return <ol aria-label="Etapas da solicitação" className="mb-5 grid gap-2 rounded-xl border border-mt-borda bg-white p-3 text-xs sm:grid-cols-4">
    {["Pedido recebido", "Análise do TchapIA", "Aprovação do gestor", "Resposta ao cidadão"].map((etapa, i) => <li key={etapa} aria-current={i === atual ? "step" : undefined} className={`flex items-center gap-2 rounded-lg p-2 ${i === atual ? "bg-emerald-50 font-bold text-mt-petroleo" : "text-mt-suave"}`}><span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${i <= atual ? "bg-mt-verde-escuro text-white" : "bg-slate-100"}`}>{i < atual ? <CheckCircle2 className="h-4 w-4" aria-label="Concluída" /> : i + 1}</span>{etapa}</li>)}
  </ol>;
}

export function LinhaDoTempo({ itens }: { itens: Historico[] }) {
  return (
    <ol className="relative space-y-4 border-l-2 border-mt-borda pl-5">
      {itens.map((h, i) => (
        <li key={h.id} className="relative">
          <span className="absolute -left-[1.85rem] top-0.5 grid h-5 w-5 place-items-center rounded-full bg-white">
            {i === itens.length - 1 ? <CircleDot className="h-5 w-5 text-mt-verde-escuro" aria-hidden /> : <CheckCircle2 className="h-5 w-5 text-mt-azul" aria-hidden />}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <SituacaoBadge situacao={h.para_situacao} />
            <time className="text-xs text-mt-suave" dateTime={h.criado_em}>
              {dataHora(h.criado_em)}
            </time>
          </div>
          <p className="mt-1 text-sm">{h.descricao}</p>
          <p className="text-xs text-mt-suave">por {h.ator}</p>
        </li>
      ))}
    </ol>
  );
}

const STATUS_DOC: Record<string, Tom> = { recebido: "azul", processando: "azul", processado: "verde", rejeitado: "vermelho", erro: "vermelho" };

export function ListaDocumentos({ docs, aoVisualizar, aoRemover, removendo }: {
  docs: Documento[];
  aoVisualizar?: (d: Documento) => void;
  aoRemover?: (d: Documento) => void;
  removendo?: boolean;
}) {
  if (!docs.length) return <p className="text-sm text-mt-suave">Nenhum documento enviado.</p>;
  return (
    <Tabela legenda="Documentos enviados">
      <thead>
        <tr>
          <Th>Arquivo</Th>
          <Th>Tipo identificado</Th>
          <Th>Situação</Th>
          <Th>Integridade (SHA-256)</Th>
        </tr>
      </thead>
      <tbody>
        {docs.map((d) => (
          <tr key={d.id}>
            <Td>
              <span className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-mt-azul" aria-hidden />
                {aoVisualizar && d.status !== "rejeitado" ? (
                  <button className="text-left text-mt-azul underline" onClick={() => aoVisualizar(d)}>
                    {d.nome_original}
                  </button>
                ) : (
                  d.nome_original
                )}
              </span>
              <span className="text-xs text-mt-suave">
                {d.formato.toUpperCase()} · {bytes(d.tamanho_bytes)}
                {d.paginas ? ` · ${d.paginas} pág.` : ""}
                {d.metodo_extracao ? ` · ${d.metodo_extracao}` : ""}
              </span>
              {aoRemover && d.pode_remover && (
                <button type="button" className="block text-xs font-semibold text-red-700 underline disabled:opacity-50"
                  aria-label={`Remover ${d.nome_original}`} disabled={removendo} onClick={() => aoRemover(d)}>
                  Remover
                </button>
              )}
            </Td>
            <Td>{d.tipo_documental ? d.tipo_documental.replaceAll("_", " ") : "não identificado"}</Td>
            <Td>
              <Badge tom={STATUS_DOC[d.status] ?? "neutro"}>{d.status}</Badge>
              {d.erro && <p className="mt-1 text-xs text-red-800">{d.erro}</p>}
            </Td>
            <Td>
              <code className="break-all text-[11px] text-mt-suave">{d.sha256.slice(0, 16)}…</code>
            </Td>
          </tr>
        ))}
      </tbody>
    </Tabela>
  );
}

export const ACEITOS = ".pdf,.docx,.xlsx,.csv,.json,.txt,.png,.jpg,.jpeg,.mp3,.wav,.ogg,.webm,.m4a";
export const LIMITE_MB = 15;

export function SeletorArquivos({ arquivos, onChange, max = 10, extensoes }: {
  arquivos: File[];
  onChange: (f: File[]) => void;
  max?: number;
  extensoes?: readonly string[];
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  function adicionar(lista: FileList | null) {
    if (!lista) return;
    const novos = [...arquivos];
    const grandes: string[] = [];
    const formatosInvalidos: string[] = [];
    for (const f of Array.from(lista)) {
      const nome = f.name.toLowerCase();
      if (extensoes && !extensoes.some((extensao) => nome.endsWith(extensao))) formatosInvalidos.push(f.name);
      else if (f.size > LIMITE_MB * 1024 * 1024) grandes.push(f.name);
      else if (!novos.some((x) => x.name === f.name && x.size === f.size)) novos.push(f);
    }
    const avisos: string[] = [];
    if (formatosInvalidos.length) avisos.push(`Formato não permitido: ${formatosInvalidos.join(", ")}.`);
    if (grandes.length) avisos.push(`Arquivo(s) acima de ${LIMITE_MB} MB ignorado(s): ${grandes.join(", ")}`);
    setAviso(avisos.join(" ") || null);
    onChange(novos.slice(0, max));
  }
  return (
    <div>
      <div
        className="rounded-lg border-2 border-dashed border-mt-borda bg-white p-5 text-center"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          adicionar(e.dataTransfer.files);
        }}
      >
        <Upload className="mx-auto h-7 w-7 text-mt-verde-escuro" aria-hidden />
        <p className="mt-2 text-sm">
          Arraste os arquivos ou{" "}
          <button type="button" className="font-semibold text-mt-azul underline" onClick={() => ref.current?.click()}>
            selecione no computador
          </button>
        </p>
        <p className="mt-1 text-xs text-mt-suave">
          {extensoes?.join(", ") ?? "PDF (textual ou digitalizado), DOCX, XLSX, CSV, JSON, TXT, imagens e áudio"} · até {LIMITE_MB} MB cada · máximo {max} arquivos
        </p>
        <input id={id} ref={ref} type="file" multiple accept={extensoes?.join(",") ?? ACEITOS} className="sr-only" onChange={(e) => adicionar(e.target.files)} aria-label="Selecionar arquivos" />
      </div>
      {aviso && <p className="mt-2 text-xs font-semibold text-red-700" role="alert">{aviso}</p>}
      {!!arquivos.length && (
        <ul className="mt-3 space-y-1" aria-label="Arquivos selecionados">
          {arquivos.map((f) => (
            <li key={`${f.name}-${f.size}`} className="flex items-center justify-between rounded-md border border-mt-borda bg-white px-3 py-1.5 text-sm">
              <span className="flex items-center gap-2">
                <Paperclip className="h-4 w-4 text-mt-azul" aria-hidden /> {f.name} <span className="text-xs text-mt-suave">({bytes(f.size)})</span>
              </span>
              <button type="button" className="rounded p-1 hover:bg-mt-fundo" aria-label={`Remover ${f.name}`} onClick={() => onChange(arquivos.filter((x) => x !== f))}>
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
