import { ClipboardCheck } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { percentual, type IndicadorVistorias } from "@/lib/orcamentos/pendencia";

/**
 * R5: o indicador simples do comercial, no período da lista de orçamentos: vistorias (as OS concluídas que pedem
 * orçamento) x com orçamento enviado x com orçamento aprovado. Conta OS: o funil nunca passa de 100%.
 */
export function IndicadorVistoriasOrcamento({ dados, rotuloPeriodo }: { dados: IndicadorVistorias; rotuloPeriodo: string }) {
  const pEnviados = percentual(dados.enviados, dados.concluidas);
  const pAprovados = percentual(dados.aprovados, dados.concluidas);
  return (
    <section className="card-padded flex flex-wrap items-center gap-x-6 gap-y-2 text-sm" data-indicador-vistorias
      aria-label={`Vistorias e orçamentos, ${rotuloPeriodo}`}>
      <p className="flex items-center gap-1.5 font-semibold text-ink">
        <ClipboardCheck className="w-4 h-4 text-acento shrink-0" aria-hidden /> Vistorias e orçamentos
        <Dica rotulo="Vistorias e orçamentos" lado="direita"
          texto="OS concluídas no período que pedem orçamento (pelo tipo de OS ou pelo técnico). Delas, quantas já têm orçamento enviado ao cliente e quantas têm orçamento aprovado." />
      </p>
      <span data-indicador-concluidas={dados.concluidas}>
        <strong className="tabular-nums">{dados.concluidas}</strong> {dados.concluidas === 1 ? "concluída" : "concluídas"}
      </span>
      <span data-indicador-enviados={dados.enviados}>
        <strong className="tabular-nums">{dados.enviados}</strong> com orçamento enviado{pEnviados ? ` (${pEnviados})` : ""}
      </span>
      <span data-indicador-aprovados={dados.aprovados}>
        <strong className="tabular-nums">{dados.aprovados}</strong> com orçamento aprovado{pAprovados ? ` (${pAprovados})` : ""}
      </span>
    </section>
  );
}
