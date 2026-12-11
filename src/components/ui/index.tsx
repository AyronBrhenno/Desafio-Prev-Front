"use client";

import MuiAlert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import MuiButton from "@mui/material/Button";
import MuiCard from "@mui/material/Card";
import MuiCardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import MuiDialog from "@mui/material/Dialog";
import MuiDialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import InputBase from "@mui/material/InputBase";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import Link from "next/link";
import { forwardRef, useId, useState, type ComponentPropsWithoutRef, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const variantes = {
  primario: {
    variant: "contained", color: "primary",
    classe: "bg-gradient-to-b from-mt-azul-acao to-mt-azul text-white shadow-mt-azul/30 hover:brightness-110",
  },
  destaque: {
    variant: "contained", color: "secondary",
    classe: "bg-gradient-to-b from-mt-verde-4 to-mt-verde-escuro text-white shadow-mt-verde-escuro/30 hover:brightness-110",
  },
  contorno: {
    variant: "outlined", color: "primary",
    classe: "border-mt-azul/60 bg-white text-mt-azul hover:border-mt-azul hover:bg-mt-fundo",
  },
  fantasma: {
    variant: "text", color: "primary",
    classe: "text-mt-azul hover:bg-mt-fundo",
  },
  perigo: {
    variant: "contained", color: "error",
    classe: "bg-gradient-to-b from-red-600 to-red-800 text-white shadow-red-700/30 hover:brightness-110",
  },
} as const;
const tamanhos = { p: "h-8 px-3", m: "h-10 px-4", g: "h-12 px-6 text-base", icone: "h-9 w-9 p-0" };

type EstiloBotao = {
  variante?: keyof typeof variantes;
  tamanho?: keyof typeof tamanhos;
};

function estiloBotao(variante: keyof typeof variantes = "primario", tamanho: keyof typeof tamanhos = "m", className?: string) {
  const { variant, color, classe } = variantes[variante];
  return {
    color,
    variant,
    className: cn("min-w-0 gap-2 rounded-lg text-sm font-semibold active:scale-[0.97] disabled:opacity-50", classe, tamanhos[tamanho], className),
  };
}

interface BotaoProps extends Omit<ComponentPropsWithoutRef<"button">, "color">, EstiloBotao {
  carregando?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, BotaoProps>(
  ({ className, variante, tamanho, carregando, ...p }, ref) => (
    <MuiButton ref={ref} {...p} {...estiloBotao(variante, tamanho, className)} loading={carregando} aria-busy={carregando || undefined} />
  ),
);
Button.displayName = "Button";

type LinkButtonProps = Omit<ComponentPropsWithoutRef<typeof Link>, "color" | "href"> & EstiloBotao & { href: string };

export function LinkButton({ className, variante, tamanho, ...p }: LinkButtonProps) {
  return <MuiButton component={Link} {...p} {...estiloBotao(variante, tamanho, className)} />;
}

export function Card({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <MuiCard elevation={0} className={cn("overflow-visible rounded-2xl border border-mt-borda bg-white shadow-sm ring-1 ring-black/5 transition-shadow", className)} {...p} />;
}

export function CardHeader({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1 p-5 pb-3", className)} {...p} />;
}

export function CardTitle({ className, ...p }: HTMLAttributes<HTMLHeadingElement>) {
  return <Typography component="h2" className={cn("text-lg font-bold text-mt-azul-acao", className)} {...p} />;
}

export function CardDescription({ className, ...p }: HTMLAttributes<HTMLParagraphElement>) {
  return <Typography component="p" className={cn("text-sm text-mt-suave", className)} {...p} />;
}

export function CardContent({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <MuiCardContent className={cn("p-5 pt-0", className)} {...p} />;
}

const campoBase =
  "box-border w-full rounded-lg border border-mt-borda bg-white px-3 py-2 text-sm text-mt-texto placeholder:text-mt-suave/70 transition-shadow focus:border-mt-verde focus:outline-none focus:ring-2 focus:ring-mt-verde/25 disabled:bg-mt-fundo aria-[invalid=true]:border-red-600 aria-[invalid=true]:focus:ring-red-600/25";

export const Input = forwardRef<HTMLInputElement, ComponentPropsWithoutRef<"input">>(({ className, disabled, ...p }, ref) => (
  <InputBase fullWidth disabled={disabled} inputRef={ref} slotProps={{ input: { ...p, className: cn(campoBase, "h-10", className) } }} />
));
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, ComponentPropsWithoutRef<"textarea">>(({ className, disabled, ...p }, ref) => (
  <InputBase fullWidth multiline inputComponent="textarea" disabled={disabled} inputRef={ref}
    inputProps={{ ...p, type: undefined, className: cn(campoBase, "min-h-24 resize-y", className) }}
  />
));
Textarea.displayName = "Textarea";

export const Select = forwardRef<HTMLSelectElement, ComponentPropsWithoutRef<"select">>(({ className, ...p }, ref) => (
  <select ref={ref} className={cn(campoBase, "h-10", className)} {...p} />
));
Select.displayName = "Select";

export function Label({ className, ...p }: ComponentPropsWithoutRef<"label">) {
  return <label className={cn("mb-1 block text-sm font-semibold text-mt-texto", className)} {...p} />;
}

export function Campo({ id, rotulo, erro, ajuda, obrigatorio, children }: { id: string; rotulo: string; erro?: string | undefined; ajuda?: string | undefined; obrigatorio?: boolean | undefined; children: ReactNode }) {
  return (
    <div>
      <Label htmlFor={id}>
        {rotulo}
        {obrigatorio && <span className="text-red-700" aria-hidden> *</span>}
      </Label>
      {children}
      {ajuda && !erro && <p id={`${id}-ajuda`} className="mt-1 text-xs text-mt-suave">{ajuda}</p>}
      {erro && (
        <p id={`${id}-erro`} role="alert" className="mt-1 text-xs font-semibold text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
}

const tonsBadge = {
  neutro: "bg-slate-100 text-slate-800",
  azul: "bg-blue-100 text-mt-azul",
  verde: "bg-emerald-100 text-emerald-900",
  amarelo: "bg-amber-100 text-amber-900",
  vermelho: "bg-red-100 text-red-900",
  roxo: "bg-violet-100 text-violet-900",
};

export function Badge({ className, tom = "neutro", children, ...p }: Omit<HTMLAttributes<HTMLSpanElement>, "color"> & { tom?: keyof typeof tonsBadge }) {
  return (
    <Chip component="span" size="small" label={children} className={cn("h-auto rounded-full text-xs font-semibold", tonsBadge[tom], className)}
      slotProps={{ label: { className: "px-2.5 py-0.5" } }} {...p}
    />
  );
}

const alertas = {
  info: { severidade: "info", Icone: Info, classe: "border-blue-200 bg-blue-50 text-mt-azul" },
  sucesso: { severidade: "success", Icone: CheckCircle2, classe: "border-emerald-200 bg-emerald-50 text-emerald-900" },
  aviso: { severidade: "warning", Icone: AlertTriangle, classe: "border-amber-300 bg-amber-50 text-amber-900" },
  erro: { severidade: "error", Icone: XCircle, classe: "border-red-300 bg-red-50 text-red-900" },
} as const;

export function Alerta({ tipo = "info", titulo, children, className }: { tipo?: keyof typeof alertas; titulo?: string; children?: ReactNode; className?: string }) {
  const { severidade, Icone, classe } = alertas[tipo];
  return (
    <MuiAlert
      severity={severidade}
      variant="outlined"
      role={tipo === "erro" ? "alert" : "status"}
      icon={<Icone className="h-5 w-5" aria-hidden />}
      className={cn("gap-3 rounded-lg p-4 text-sm", classe, className)}
      slotProps={{ icon: { className: "mt-0.5 mr-0 p-0 text-current" }, message: { className: "min-w-0 p-0" } }}
    >
      {titulo && <AlertTitle className="m-0 text-sm font-bold">{titulo}</AlertTitle>}
      {children}
    </MuiAlert>
  );
}

export function Carregando({ texto = "Carregando…" }: { texto?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 p-6 text-mt-suave">
      <CircularProgress color="inherit" size="1.25rem" aria-hidden /> {texto}
    </div>
  );
}

export function Vazio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-mt-borda bg-white p-8 text-center">
      <p className="font-semibold text-mt-azul">{titulo}</p>
      {children && <div className="mt-2 text-sm text-mt-suave">{children}</div>}
    </div>
  );
}

export function Tabela({ legenda, children, className }: { legenda: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-lg border border-mt-borda bg-white", className)}>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{legenda}</caption>
        {children}
      </table>
    </div>
  );
}

export function Th({ className, ...p }: ComponentPropsWithoutRef<"th">) {
  return <th scope="col" className={cn("bg-mt-fundo px-3 py-2 text-xs font-bold uppercase tracking-wide text-mt-azul", className)} {...p} />;
}

export function Td({ className, ...p }: ComponentPropsWithoutRef<"td">) {
  return <td className={cn("border-t border-mt-borda px-3 py-2 align-top", className)} {...p} />;
}

interface DialogProps {
  aberto: boolean;
  onFechar: () => void;
  titulo: string;
  descricao?: string;
  largura?: "sm" | "md";
  children: ReactNode;
}

export function Dialog({ aberto, onFechar, titulo, descricao, largura = "sm", children }: DialogProps) {
  const id = useId();
  return (
    <MuiDialog
      open={aberto}
      onClose={onFechar}
      fullWidth
      maxWidth={largura}
      aria-labelledby={`${id}-titulo`}
      aria-describedby={descricao ? `${id}-descricao` : undefined}
      slotProps={{ paper: { className: "w-[95vw] max-h-[90vh] m-2.5 rounded-xl bg-white" }, backdrop: { className: "bg-mt-noite/60" } }}
    >
      <DialogTitle id={`${id}-titulo`} className="px-6 pt-6 pb-0 pr-14 text-lg font-bold text-mt-azul">{titulo}</DialogTitle>
      <IconButton onClick={onFechar} aria-label="Fechar" className="absolute right-4 top-4 rounded p-1 text-mt-suave hover:bg-mt-fundo">
        <X className="h-5 w-5" aria-hidden />
      </IconButton>
      <MuiDialogContent className="px-6 pb-6">
        {descricao && <DialogContentText id={`${id}-descricao`} className="mb-4 text-sm text-mt-suave">{descricao}</DialogContentText>}
        {children}
      </MuiDialogContent>
    </MuiDialog>
  );
}

interface Aba {
  id: string;
  rotulo: string;
  conteudo: ReactNode;
}

export function Abas({ rotulo, abas, valor, onMudar }: { rotulo: string; abas: Aba[]; valor?: string; onMudar?: (id: string) => void }) {
  const id = useId();
  const [interna, setInterna] = useState(abas[0]?.id);
  const selecionada = valor ?? interna;
  return (
    <>
      <Tabs
        aria-label={rotulo}
        value={selecionada ?? false}
        onChange={(_, aba: string) => {
          if (valor === undefined) setInterna(aba);
          onMudar?.(aba);
        }}
        variant="scrollable"
        scrollButtons="auto"
        className="min-h-0 border-b border-mt-borda"
        slotProps={{ indicator: { className: "bg-mt-verde-escuro" } }}
      >
        {abas.map((aba) => (
          <Tab key={aba.id} id={`${id}-${aba.id}`} aria-controls={`${id}-painel-${aba.id}`}
            value={aba.id} label={aba.rotulo} className="min-h-0 min-w-0 px-4 py-2 text-sm"
          />
        ))}
      </Tabs>
      {abas.map((aba) => (
        <div key={aba.id} role="tabpanel" id={`${id}-painel-${aba.id}`} aria-labelledby={`${id}-${aba.id}`}
          hidden={selecionada !== aba.id} tabIndex={0} className="pt-4"
        >
          {selecionada === aba.id && aba.conteudo}
        </div>
      ))}
    </>
  );
}

export function Paginacao({ pagina, total, tamanho, onMudar }: { pagina: number; total: number; tamanho: number; onMudar: (p: number) => void }) {
  const paginas = Math.max(1, Math.ceil(total / tamanho));
  return (
    <nav aria-label="Paginação" className="mt-3 flex items-center justify-between text-sm text-mt-suave">
      <span>
        {total} registro(s) — página {pagina} de {paginas}
      </span>
      <div className="flex gap-2">
        <Button variante="contorno" tamanho="p" disabled={pagina <= 1} onClick={() => onMudar(pagina - 1)}>
          Anterior
        </Button>
        <Button variante="contorno" tamanho="p" disabled={pagina >= paginas} onClick={() => onMudar(pagina + 1)}>
          Próxima
        </Button>
      </div>
    </nav>
  );
}
