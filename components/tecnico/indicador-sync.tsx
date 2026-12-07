"use client";

import { AlertTriangle, CloudOff, CloudUpload, Loader2, LogIn, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EstadoSync } from "@/lib/tecnico/offline/motor";

/** Rótulo do indicador (offline / sincronizando / sincronizado + os casos que pedem ação). */
export function rotuloSync(e: EstadoSync): { texto: string; detalhe: string; classe: string } {
  const n = e.pendentes;
  const fila = n === 1 ? "1 gravação" : `${n} gravações`;
  switch (e.situacao) {
    // Varredura g1-22: "Sem sinal", como o resto do app (não "Offline"), e sem travessão
    case "offline": return { texto: n ? `Sem sinal · ${n}` : "Sem sinal", detalhe: n ? `${fila} a enviar` : "O que for gravado fica no aparelho", classe: "bg-previsto-claro text-previsto-texto" };
    case "sincronizando": return { texto: "Sincronizando…", detalhe: n ? `Enviando ${fila}` : "Conferindo com o escritório", classe: "bg-acento-claro text-acento" };
    case "pendente": return { texto: `${n} a enviar`, detalhe: "Envia sozinho em instantes", classe: "bg-surface-linha text-ink" };
    case "erro": return { texto: e.erros === 1 ? "1 não enviada" : `${e.erros} não enviadas`, detalhe: "Toque para ver o motivo", classe: "bg-atrasado text-white" };
    case "sessao": return { texto: "Entre de novo", detalhe: "Sessão expirada. Nada foi perdido.", classe: "bg-atrasado text-white" };
    // B3 (auditoria 05/12): com sinal, o servidor recusou o envio — o motivo, não "Offline"
    case "recusado": return { texto: n ? `Não enviado · ${n}` : "Não enviado", detalhe: (e.recusaEnvio ?? "O servidor recusou o envio").replace(/\.$/, ""), classe: "bg-atrasado text-white" };
    default: return { texto: "Sincronizado", detalhe: "Tudo enviado ao escritório", classe: "bg-ok-claro text-ok-texto" };
  }
}

const ICONE = { offline: CloudOff, sincronizando: Loader2, pendente: CloudUpload, erro: AlertTriangle, sessao: LogIn, sincronizado: CheckCircle2, recusado: AlertTriangle } as const;

/** O indicador sempre visível no topo do app: o técnico sabe se o que gravou já subiu. */
export function IndicadorSync({ estado, onClick, compacto }: { estado: EstadoSync; onClick?: () => void;
  /** T1 (19): na barra fina das telas internas, só o ícone na cor do estado (o texto vai no aria-label) */ compacto?: boolean }) {
  const r = rotuloSync(estado);
  const Icone = ICONE[estado.situacao];
  if (compacto) {
    // Sincronizado: o ícone discreto; o que pede atenção leva a cor do estado (e o número, quando há fila). A18: a fila
    // esperando o envio é escura (o âmbar é só do prazo); o vermelho, do que não foi aceito
    const tom = estado.situacao === "sincronizado" ? "text-ink-subtle" : estado.situacao === "sincronizando" ? "text-acento" : estado.situacao === "offline" ? "text-previsto-texto" : estado.situacao === "pendente" ? "text-ink" : "text-atrasado-texto";
    const n = estado.situacao === "erro" ? estado.erros : estado.pendentes;
    return (
      <button type="button" onClick={onClick} title={r.detalhe} aria-label={`${r.texto}. ${r.detalhe}`} data-sync={estado.situacao} data-sync-compacto
        className={cn("relative inline-flex items-center justify-center gap-0.5 rounded-full px-1 touch-target", tom)}>
        <Icone className={cn("w-5 h-5", estado.situacao === "sincronizando" && "animate-spin")} aria-hidden />
        {estado.situacao !== "sincronizado" && n > 0 && <span className="text-xs font-bold tabular-nums">{n}</span>}
      </button>
    );
  }
  return (
    <button type="button" onClick={onClick} title={r.detalhe} aria-label={`${r.texto}. ${r.detalhe}`} data-sync={estado.situacao}
      className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold touch-target", r.classe)}>
      <Icone className={cn("w-4 h-4", estado.situacao === "sincronizando" && "animate-spin")} />
      <span>{r.texto}</span>
    </button>
  );
}
