"use client";

import { signOut } from "next-auth/react";
import { LogOut, RefreshCw } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { irPara } from "@/components/tecnico/contexto";
import { BARRA_DIVIDIDA } from "@/components/tecnico/grade";
import { cn } from "@/lib/utils";
import type { EstadoSync } from "@/lib/tecnico/offline/motor";

/** C7 (auditoria 05/12): sair pede o servidor — sem sinal, o aviso em vez de um toque que não faz nada */
export const MSG_SAIR_SEM_SINAL = "Sem sinal: tente sair de novo quando o sinal voltar. Nada foi perdido.";
export const semSinalParaSair = (situacao: string) => situacao === "offline" || (typeof navigator !== "undefined" && navigator.onLine === false);

/** Varredura g1-38: a pergunta do Sair com gravações a enviar, com o plural certo */
export const TITULO_SAIR_COM_GRAVACOES = "Sair com gravações a enviar?";
export function textoSairComGravacoes(n: number): string {
  return n === 1
    ? "1 gravação ainda não subiu. Ela sobe na próxima entrada neste celular."
    : `${n} gravações ainda não subiram. Elas sobem na próxima entrada neste celular.`;
}

/**
 * O "Sair" do app, um jeito só (Perfil e as travas — N3): sem sinal, avisa e não sai; com gravações no aparelho
 * (as da fila e as do checklist do veículo, em `estado.pendentes`), pergunta antes; o resto é o signOut de sempre.
 */
export function useSair(estado: Pick<EstadoSync, "situacao" | "pendentes">): () => Promise<void> {
  return async function sair() {
    // C7 (auditoria 05/12): sem sinal, o Sair falhava sem retorno nenhum — agora diz o que fazer (antes de perguntar)
    if (semSinalParaSair(estado.situacao)) { toast(MSG_SAIR_SEM_SINAL, "info"); return; }
    if (estado.pendentes && !(await confirmar({
      titulo: TITULO_SAIR_COM_GRAVACOES,
      mensagem: textoSairComGravacoes(estado.pendentes),
      confirmarTexto: "Sair mesmo assim", cancelarTexto: "Ficar",
    }))) return;
    try { await signOut({ callbackUrl: "/login" }); }
    catch { toast(MSG_SAIR_SEM_SINAL, "info"); }
  };
}

const ACAO_TRAVA = "flex-1 min-w-0 min-h-[44px] px-2 text-sm font-semibold text-ink inline-flex items-center justify-center gap-1.5 active:bg-surface-alt touch-target";

/**
 * N3 (decisão do Edione): as travas do app (localização obrigatória e checklist do veículo) têm saída — a
 * Sincronização (Perfil › Sincronização, que abre por cima da trava) e o Sair (o mesmo do Perfil). Uma barra só,
 * dividida, discreta: a ação principal da trava continua sendo a dela.
 */
export function SaidasDaTrava({ estado, className }: { estado: Pick<EstadoSync, "situacao" | "pendentes">; className?: string }) {
  const sair = useSair(estado);
  return (
    <div className={cn(BARRA_DIVIDIDA, "w-full max-w-sm mx-auto", className)} data-saidas-trava>
      <button type="button" onClick={() => irPara({ ver: "perfil", sec: "sincronizacao" })} data-trava-sincronizacao className={ACAO_TRAVA}>
        <RefreshCw className="w-4 h-4" aria-hidden /> Sincronização
      </button>
      <button type="button" onClick={() => void sair()} data-trava-sair className={cn(ACAO_TRAVA, "text-atrasado-texto")}>
        <LogOut className="w-4 h-4" aria-hidden /> Sair
      </button>
    </div>
  );
}
