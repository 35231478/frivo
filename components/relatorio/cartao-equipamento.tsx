import { ChevronUp } from "lucide-react";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";
import { tituloDoEquipamento } from "@/lib/relatorio-os/conteudo-atividade";
import { MiniaturaEquipamento } from "@/components/relatorio/miniatura-equipamento";
import { Checklist, ChecklistTipo } from "@/components/relatorio/relatorio-os-documento";
import { FotosRelatorio, PRESO_AO_SEGUINTE, SEM_QUEBRA } from "@/components/relatorio/fotos-relatorio";

/** O número do equipamento: o mesmo na tabela do resumo e no cartão */
export function NumeroEquipamento({ n }: { n: number }) {
  return (
    <span className="inline-flex items-center justify-center min-w-[1.75rem] h-7 px-1 rounded-md bg-surface-alt border border-surface-border text-xs font-bold text-ink tabular-nums shrink-0" data-numero-equipamento={n}>
      {n}
    </span>
  );
}

/**
 * Revisão do relatório ao cliente (REL-4453): o CARTÃO de um equipamento no relatório da atividade. A tabela do topo é
 * o índice (sala, setor, equipamento, situação, o que foi encontrado e o que precisa) e o cartão não repete nada
 * disso: o número da tabela, a miniatura e a sala; o checklist só com as EXCEÇÕES (o que é igual em todos sai uma vez
 * no topo, lib/relatorio-os/checklist-comum); e as fotos, todas. A volta para o resumo não sai na impressão.
 */
export function CartaoEquipamento({ b, numero }: { b: BlocoEquipamento; numero: number }) {
  const setor = b.local.principal ? b.local.complemento : null;
  const cabecalho = (
    <div className="flex items-center gap-3 mb-2" style={PRESO_AO_SEGUINTE} data-cabecalho-equipamento>
      <NumeroEquipamento n={numero} />
      <MiniaturaEquipamento b={b} />
      <p className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2" data-local>
        <span className="font-semibold text-ink text-base" data-sala>{tituloDoEquipamento(b)}</span>
        {setor && <span className="text-xs text-ink-muted" data-setor>{setor}</span>}
      </p>
      <a href="#resumo" className="print:hidden shrink-0 inline-flex items-center gap-0.5 min-h-[44px] px-2 text-xs font-semibold text-ink-muted hover:text-ink" data-voltar-resumo>
        <ChevronUp className="w-4 h-4" aria-hidden /> Resumo
      </a>
    </div>
  );
  const temTipo = b.checklistTipo.length > 0, temForm = b.checklist.length > 0;
  const excecoes = (temTipo || temForm) && (
    <div className="space-y-2" data-excecoes-checklist>
      {temTipo && <ChecklistTipo grupos={b.checklistTipo} interna={false} />}
      {temForm && <Checklist grupos={b.checklist} />}
    </div>
  );
  return (
    <div id={`equipamento-${b.id}`} className="pt-4 pb-2 border-t-2 border-surface-border first:border-t-0 first:pt-1 space-y-2 scroll-mt-4" data-equipamento={b.id}>
      {excecoes || !b.fotos.length
        ? <div style={SEM_QUEBRA} data-inicio-equipamento>{cabecalho}{excecoes}</div>
        : <FotosRelatorio fotos={b.fotos} cabeca={cabecalho} />}
      {excecoes && b.fotos.length > 0 && <FotosRelatorio fotos={b.fotos} />}
    </div>
  );
}

/** Os cartões dos equipamentos atendidos, na ordem e com os números da tabela do resumo */
export function CartoesEquipamentos({ blocos, numeros }: { blocos: BlocoEquipamento[]; numeros: Record<string, number> }) {
  if (!blocos.length) return null;
  return (
    <div className="py-4 border-b border-surface-border" data-equipamentos-relatorio>
      <p className="text-xs uppercase tracking-wider text-ink-muted mb-2" style={PRESO_AO_SEGUINTE}>Equipamentos atendidos ({blocos.length})</p>
      <div>
        {blocos.map((b, i) => <CartaoEquipamento key={b.id} b={b} numero={numeros[b.id] ?? i + 1} />)}
      </div>
    </div>
  );
}
