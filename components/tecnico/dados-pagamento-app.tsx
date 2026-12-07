"use client";

import { useEffect, useRef, useState } from "react";
import { Landmark, Loader2, RefreshCw } from "lucide-react";
import { CARTAO, LEGENDA } from "@/components/tecnico/grade";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { cn } from "@/lib/utils";

/**
 * REEMBOLSO — no Perfil do app (Meu dinheiro › Dados de pagamento), os DADOS DE PAGAMENTO do colaborador, só leitura
 * (é para onde vai o reembolso das despesas). Quem cadastra e muda é o escritório (dado sensível, com trilha): o app
 * só mostra e diz a quem pedir. A tela é dela: a chave só vai à tela (e é pedida ao servidor) quando o colaborador
 * abre esta tela.
 */
export function DadosPagamentoApp({ aoCarregar }: {
  /** A13: o primeiro acesso guiado quer saber se há dados cadastrados (true/false) ou se não deu para ler (null) */
  aoCarregar?: (temDados: boolean | null) => void;
} = {}) {
  const [estado, setEstado] = useState<{ carregando: boolean; resumo: string | null; erro: boolean }>({ carregando: true, resumo: null, erro: false });
  const [tentativa, setTentativa] = useState(0);
  const avisar = useRef(aoCarregar);
  avisar.current = aoCarregar;
  useEffect(() => { if (!estado.carregando) avisar.current?.(estado.erro ? null : !!estado.resumo); }, [estado]);
  useEffect(() => {
    let vivo = true;
    setEstado({ carregando: true, resumo: null, erro: false });
    // A13 (auditoria 05/12): com prazo — sinal ruim não deixa o spinner rodando minutos
    buscarComPrazo("/api/tecnico/pagamento", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { destino: unknown; resumo: string | null }) => { if (vivo) setEstado({ carregando: false, resumo: d.destino ? d.resumo : null, erro: false }); })
      .catch(() => { if (vivo) setEstado({ carregando: false, resumo: null, erro: true }); });
    return () => { vivo = false; };
  }, [tentativa]);
  return (
    <section className={cn(CARTAO, "p-4 flex items-start gap-3")} data-dados-pagamento-app>
      <Landmark className="w-5 h-5 shrink-0 mt-0.5 text-ink-muted" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        {estado.carregando ? <Loader2 className="w-4 h-4 animate-spin text-ink-subtle" aria-label="Carregando" />
          : estado.erro ? (
            <>
              <p className="text-sm text-ink-muted" data-dados-pagamento-erro>Sem conexão para mostrar agora.</p>
              <button type="button" onClick={() => setTentativa((n) => n + 1)} data-tentar-pagamento
                className="-ml-1 text-sm font-semibold text-primary-700 inline-flex items-center gap-1 px-1 touch-target">
                <RefreshCw className="w-4 h-4" aria-hidden /> Tentar de novo
              </button>
            </>
          )
          : estado.resumo ? (
            <>
              <p className="text-base font-semibold text-ink break-words" data-dados-pagamento-resumo>{estado.resumo}</p>
              <p className={LEGENDA}>É para onde vai o reembolso das despesas. Para mudar, fale com o escritório.</p>
            </>
          ) : (
            // Varredura g1-33: a situação, sem a ordem no meio. No primeiro acesso, o "Avisar o escritório" logo abaixo já
            // manda o recado; no Perfil, a mesma legenda dos dados cadastrados diz a quem pedir
            <>
              <p className="text-sm text-ink-muted" data-sem-dados-pagamento>Sem dados de pagamento cadastrados.</p>
              {!aoCarregar && <p className={LEGENDA} data-pedir-dados-pagamento>Para cadastrar, fale com o escritório.</p>}
            </>
          )}
      </div>
    </section>
  );
}
