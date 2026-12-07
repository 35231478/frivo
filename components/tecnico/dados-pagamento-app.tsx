"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { CARTAO } from "@/components/tecnico/grade";
import { Dica } from "@/components/ui/dica";
import { irPara } from "@/components/tecnico/contexto";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { cn } from "@/lib/utils";

/** g4-37: o porquê, no (i) (vale para o reembolso e para a comissão) */
export const DICA_DADOS_PAGAMENTO = "Para onde vão o reembolso das despesas e a comissão. Para mudar, fale com o escritório.";
export const MSG_SEM_DADOS_PAGAMENTO = "Nenhum dado de pagamento";

/**
 * REEMBOLSO — no Perfil do app (Meu dinheiro › Dados de pagamento), os DADOS DE PAGAMENTO do colaborador, só leitura
 * (é para onde vai o reembolso das despesas). Quem cadastra e muda é o escritório (dado sensível, com trilha): o app
 * só mostra e diz a quem pedir. A tela é dela: a chave só vai à tela (e é pedida ao servidor) quando o colaborador
 * abre esta tela.
 */
export function DadosPagamentoApp({ aoCarregar, comFalar = !aoCarregar }: {
  /** A13: o primeiro acesso guiado quer saber se há dados cadastrados (true/false) ou se não deu para ler (null) */
  aoCarregar?: (temDados: boolean | null) => void;
  /** Sem dados: o botão "Falar com o escritório" (no primeiro acesso, o guia já tem o "Avisar o escritório") */
  comFalar?: boolean;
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
  // g4-37: sem o ícone de enfeite; o porquê vai para o (i); sem dados, o caminho (a conversa com o escritório)
  return (
    <section className={cn(CARTAO, "p-4 space-y-2")} data-dados-pagamento-app>
      {estado.carregando ? <Loader2 className="w-4 h-4 animate-spin text-ink-subtle" aria-label="Carregando" />
        : estado.erro ? (
          <>
            <p className="text-sm text-ink-muted" data-dados-pagamento-erro>Sem sinal.</p>
            <button type="button" onClick={() => setTentativa((n) => n + 1)} data-tentar-pagamento
              className="-ml-1 text-sm font-semibold text-primary-700 inline-flex items-center gap-1 px-1 touch-target">
              <RefreshCw className="w-4 h-4" aria-hidden /> Tentar de novo
            </button>
          </>
        )
        : estado.resumo ? (
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 text-base font-semibold text-ink break-words" data-dados-pagamento-resumo>{estado.resumo}</p>
            <Dica rotulo="Dados de pagamento" texto={DICA_DADOS_PAGAMENTO} lado="esquerda" />
          </div>
        ) : (
          <>
            <p className="text-sm text-ink-muted" data-sem-dados-pagamento>{MSG_SEM_DADOS_PAGAMENTO}</p>
            {comFalar && (
              <button type="button" onClick={() => irPara({ ver: "chat", c: "principal" })} data-falar-escritorio-pagamento
                className="-ml-1 text-sm font-semibold text-primary-700 px-1 touch-target">Falar com o escritório</button>
            )}
          </>
        )}
    </section>
  );
}
