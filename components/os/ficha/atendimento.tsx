"use client";

import { forwardRef, type ReactNode } from "react";
import { ListChecks } from "lucide-react";
import { OsAtividades } from "@/components/os/os-atividades";
import { OsVisitas } from "@/components/os/os-visitas";
import { useEnviosRelatorio } from "@/components/os/envio-relatorio-atividade";
import { AtendimentoDaVisita } from "@/components/os/ficha/atendimento-visita";
import type { AdicionalOs } from "@/components/os/os-adicionais";
import type { FotoGaleria } from "@/lib/os/galeria";
import { resumoDoPainel } from "@/lib/os/painel-atividades";
import { cn } from "@/lib/utils";

/** As visitas que abrem sozinhas e trazem o atendimento (os adicionais delas aparecem nelas, não no bloco da OS) */
export const visitaComAtendimento = (a: { status: string }) => a.status === "EM_ANDAMENTO" || a.status === "CONCLUIDA";

/**
 * FICHA DA OS (parte 2): O ATENDIMENTO NA FRENTE. As visitas saem da coluna lateral e vêm para o alto da tela, antes
 * das abas. É a mesma lista de antes (nova atividade, editar, excluir, status, executar, presentes, recado, plano de
 * visitas, lista de equipamentos) e, em cada visita que já começou, o atendimento: equipamento por equipamento, com o
 * relato, o checklist, as fotos e os adicionais, e o relatório no rodapé. A confirmação do cliente fecha o bloco.
 *
 * Guarda `data-painel-atividades` e a ref: os links antigos (?aba=atividades) e a próxima ação "Acompanhar" rolam até
 * aqui, como rolavam até o painel.
 */
export const AtendimentoOs = forwardRef<HTMLElement, {
  os: any;
  destacado?: boolean;
  onMudou: () => void;
  onVerRelatorio: () => void;
  /** A confirmação do cliente, no fim do atendimento */
  rodape?: ReactNode;
}>(function AtendimentoOs({ os, destacado, onMudou, onVerRelatorio, rodape }, ref) {
  const resumo = resumoDoPainel(os.atividades ?? []);
  const { dados: envios, recarregar } = useEnviosRelatorio(os.id);
  const adicionais: AdicionalOs[] = os.servicosAdicionais ?? [];
  const fotos: FotoGaleria[] = os.galeria?.fotos ?? [];
  return (
    <section
      ref={ref} data-painel-atividades data-atendimento-os data-destacado={destacado ? "" : undefined} aria-labelledby="titulo-atendimento-os" tabIndex={-1}
      className={cn("bg-white rounded-card border shadow-card scroll-mt-4 transition-shadow outline-none",
        destacado ? "border-acento ring-4 ring-acento/15" : "border-surface-border")}
    >
      <OsAtividades
        key={(os.atividades ?? []).map((a: any) => `${a.id}:${a.planoVisitasId ?? ""}:${a.dataAgendada ?? ""}`).join("|")}
        osId={os.id} atividades={os.atividades ?? []} clienteId={os.cliente?.id} unidadeId={os.unidadeId} onMudou={onMudou}
        novaNoTopo
        cabecalho={(botaoNova) => (
          <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 border-b border-surface-linha">
            <div className="min-w-0">
              <h2 id="titulo-atendimento-os" className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted uppercase tracking-wider">
                <ListChecks className="w-3.5 h-3.5 text-ink-subtle shrink-0" aria-hidden /> Atendimento
              </h2>
              <p className="text-xs font-medium text-ink-muted mt-0.5 truncate" data-resumo-painel>{resumo.texto}</p>
            </div>
            {botaoNova}
          </div>
        )}
        antesDaLista={<OsVisitas osId={os.id} onMudou={onMudou} />}
        atendimento={(a) => (visitaComAtendimento(a) ? (
          <AtendimentoDaVisita
            osId={os.id}
            atividade={a}
            adicionais={adicionais.filter((x) => x.atividadeId === a.id)}
            fotos={fotos.filter((f) => f.atividade?.id === a.id && f.origem === "EXECUCAO")}
            envio={envios ? { envios: envios.atividades[a.id]?.envios ?? [], onMudou: recarregar } : null}
            onVerRelatorio={onVerRelatorio}
          />
        ) : null)}
      />
      {rodape && <div className="px-4 pb-4 empty:hidden" data-rodape-atendimento>{rodape}</div>}
    </section>
  );
});
