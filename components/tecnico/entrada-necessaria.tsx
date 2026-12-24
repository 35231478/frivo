"use client";

import { useEffect, useState } from "react";
import { sair } from "@/lib/sair";
import { LogIn } from "lucide-react";
import { Avisos, toast } from "@/components/ui/avisos";
import { BOTAO_PRINCIPAL } from "@/components/tecnico/grade";
import { FilaDiario, armazemDoBanco } from "@/lib/checklist-diario/aparelho";
import { URL_ENTRAR_DE_NOVO } from "@/lib/acesso/sem-sessao";
import { DIAS_NOVA_ENTRADA } from "@/lib/tecnico/offline/contato";
import type { MotorSync } from "@/lib/tecnico/offline/motor";

export const MSG_ENTRADA_SEM_INTERNET = "Sem internet. A nova entrada precisa de conexão.";

/**
 * 7 dias sem contato com o servidor: esta tela no lugar do app até a pessoa entrar de novo. Nada do aparelho é apagado; o
 * que não subiu (a fila e o checklist do veículo) aparece contado e sobe sozinho depois da entrada.
 */
export function EntradaNecessaria({ motor, pendentes }: { motor: MotorSync; pendentes: number }) {
  const [diario, setDiario] = useState(0);
  const [entrando, setEntrando] = useState(false);
  useEffect(() => {
    let vivo = true;
    void new FilaDiario(armazemDoBanco(motor.banco)).ler().then((g) => { if (vivo) setDiario(g.pendentes.length); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [motor]);
  const total = pendentes + diario;
  async function entrar() {
    if (typeof navigator !== "undefined" && navigator.onLine === false) { toast(MSG_ENTRADA_SEM_INTERNET, "info"); return; }
    setEntrando(true);
    // O Sair único (lib/sair): solta o aparelho das notificações antes da nova entrada, como o resto do app
    try { await sair(URL_ENTRAR_DE_NOVO); }
    catch { toast(MSG_ENTRADA_SEM_INTERNET, "info"); setEntrando(false); }
  }
  return (
    <main className="min-h-screen bg-surface-page campo-sol flex items-center justify-center p-4" data-entrada-necessaria>
      <Avisos />
      <div className="w-full max-w-sm bg-white rounded-card border border-surface-border p-6 space-y-4 text-center">
        <h1 className="text-lg font-bold text-ink">Nova entrada necessária</h1>
        <p className="text-sm text-ink-muted">App sem sinal há {DIAS_NOVA_ENTRADA} dias ou mais. Entre de novo para continuar.</p>
        {total > 0 && (
          <p className="text-sm text-ink" data-guardadas={total}>
            {total === 1 ? "1 gravação guardada no celular." : `${total} gravações guardadas no celular.`} Envio automático após a entrada.
          </p>
        )}
        <button type="button" onClick={() => void entrar()} disabled={entrando} className={BOTAO_PRINCIPAL} data-entrar>
          <LogIn className="w-5 h-5" aria-hidden /> Entrar
        </button>
      </div>
    </main>
  );
}
