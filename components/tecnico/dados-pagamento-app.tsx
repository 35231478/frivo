"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Landmark, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * REEMBOLSO — no Perfil do app, os DADOS DE PAGAMENTO do colaborador, só leitura (é para onde vai o reembolso das
 * despesas). Quem cadastra e muda é o escritório (dado sensível, com trilha): o app só mostra e diz a quem pedir.
 * Fechado por padrão: a chave só vai à tela (e é pedida ao servidor) quando o colaborador abre.
 */
export function DadosPagamentoApp() {
  const [aberto, setAberto] = useState(false);
  const [estado, setEstado] = useState<{ carregando: boolean; resumo: string | null; erro: boolean }>({ carregando: true, resumo: null, erro: false });
  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    fetch("/api/tecnico/pagamento", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { destino: unknown; resumo: string | null }) => { if (vivo) setEstado({ carregando: false, resumo: d.destino ? d.resumo : null, erro: false }); })
      .catch(() => { if (vivo) setEstado({ carregando: false, resumo: null, erro: true }); });
    return () => { vivo = false; };
  }, [aberto]);
  return (
    <section className="bg-white rounded-card border border-surface-border" data-dados-pagamento-app>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-abrir-dados-pagamento
        className="w-full flex items-center justify-between p-4 font-semibold text-ink touch-target">
        <span className="flex items-center gap-3"><Landmark className="w-5 h-5 text-ink-muted" aria-hidden /> Dados de pagamento</span>
        <ChevronDown className={cn("w-5 h-5 transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
      <div className="border-t border-surface-border p-4 space-y-1">
      {estado.carregando ? <Loader2 className="w-4 h-4 animate-spin text-ink-subtle" aria-label="Carregando" />
        : estado.erro ? <p className="text-sm text-ink-muted" data-dados-pagamento-erro>Sem conexão para mostrar agora.</p>
        : estado.resumo ? (
          <>
            <p className="text-sm text-ink break-words" data-dados-pagamento-resumo>{estado.resumo}</p>
            <p className="text-xs text-ink-muted">É para onde vai o reembolso das despesas. Para mudar, fale com o escritório.</p>
          </>
        ) : <p className="text-sm text-ink-muted" data-sem-dados-pagamento>Sem dados de pagamento cadastrados: fale com o escritório.</p>}
      </div>
      )}
    </section>
  );
}
