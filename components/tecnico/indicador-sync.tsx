"use client";

import { AlertTriangle, CloudOff, CloudUpload, Loader2, LogIn, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EstadoSync } from "@/lib/tecnico/offline/motor";
import { COM_ROTULO, RotuloDaBarra, useRotulosNaBarra } from "@/components/tecnico/rotulo-barra";

/** G10: o rótulo curto embaixo do ícone, na barra da OS (o texto inteiro fica no aria-label) */
export const ROTULO_CURTO_SYNC: Record<EstadoSync["situacao"], string> = {
  sincronizado: "Enviado", sincronizando: "Enviando", pendente: "A enviar", offline: "Sem sinal", erro: "Erro", recusado: "Recusado", sessao: "Entrar",
};

/**
 * Rótulo do indicador (sem sinal / sincronizando / sincronizado + os casos que pedem ação). g4-34: "Sem sinal" (o resto
 * do app diz assim, não "Offline"), a contagem entre parênteses (sem a corrente com "·") e frases curtas, sem travessão.
 */
export function rotuloSync(e: EstadoSync): { texto: string; detalhe: string } {
  const n = e.pendentes;
  const fila = n === 1 ? "1 gravação" : `${n} gravações`;
  switch (e.situacao) {
    case "offline": return { texto: n ? `Sem sinal (${n})` : "Sem sinal", detalhe: n ? `${fila} no celular. Sobe quando o sinal voltar` : "O que for gravado fica no celular" };
    // Celular ruim: com a fila grande no 3G, quantas já foram de quantas (o número do ícone desce junto)
    case "sincronizando": return { texto: "Sincronizando…", detalhe: e.envio?.total ? `Enviadas ${e.envio.enviadas} de ${e.envio.total}` : n ? `Enviando ${fila}` : "Conferindo com o escritório" };
    case "pendente": return { texto: `${n} a enviar`, detalhe: "Envia sozinho em instantes" };
    case "erro": return { texto: e.erros === 1 ? "1 não enviada" : `${e.erros} não enviadas`, detalhe: "Toque para ver o motivo" };
    case "sessao": return { texto: "Entre de novo", detalhe: "Sessão expirada. Nada foi perdido" };
    // B3 (auditoria 05/12): com sinal, o servidor recusou o envio — o motivo, não "Sem sinal"
    case "recusado": return { texto: n ? `Não enviado (${n})` : "Não enviado", detalhe: (e.recusaEnvio ?? "O escritório não recebeu. Toque para ver o motivo").replace(/\.$/, "") };
    default: return { texto: "Sincronizado", detalhe: "Tudo enviado ao escritório" };
  }
}

/**
 * A cor do ícone (só a cor do estado). A18: a fila esperando o envio é escura (o âmbar é só do prazo); o vermelho, do que
 * não foi aceito. Sincronizado: discreto.
 */
export function tomSync(situacao: EstadoSync["situacao"]): string {
  if (situacao === "sincronizado") return "text-ink-subtle";
  if (situacao === "sincronizando") return "text-acento";
  if (situacao === "offline") return "text-previsto-texto";
  if (situacao === "pendente") return "text-ink";
  return "text-atrasado-texto";
}

const ICONE = { offline: CloudOff, sincronizando: Loader2, pendente: CloudUpload, erro: AlertTriangle, sessao: LogIn, sincronizado: CheckCircle2, recusado: AlertTriangle } as const;

/**
 * O indicador sempre visível no topo do app: o técnico sabe se o que gravou já subiu. T1 (19): só o ícone na cor do
 * estado (o texto vai no aria-label), com o número quando há fila. g4-34: a versão em pílula (sem uso) saiu.
 */
export function IndicadorSync({ estado, onClick }: { estado: EstadoSync; onClick?: () => void;
  /** Mantido para quem chama (o indicador é sempre o compacto) */ compacto?: boolean }) {
  const r = rotuloSync(estado);
  const Icone = ICONE[estado.situacao];
  const n = estado.situacao === "erro" ? estado.erros : estado.pendentes;
  const rotulos = useRotulosNaBarra();
  const icone = (
    <>
      <Icone className={cn("w-5 h-5", estado.situacao === "sincronizando" && "animate-spin")} aria-hidden />
      {estado.situacao !== "sincronizado" && n > 0 && <span className="text-xs font-bold tabular-nums">{n}</span>}
    </>
  );
  return (
    <button type="button" onClick={onClick} title={r.detalhe} aria-label={`${r.texto}. ${r.detalhe}.`} data-sync={estado.situacao} data-sync-compacto
      className={cn("relative inline-flex items-center justify-center gap-0.5 rounded-full px-1 touch-target", rotulos && COM_ROTULO, tomSync(estado.situacao))}>
      {rotulos ? <span className="inline-flex items-center gap-0.5">{icone}</span> : icone}
      <RotuloDaBarra texto={ROTULO_CURTO_SYNC[estado.situacao]} />
    </button>
  );
}
