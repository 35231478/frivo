/**
 * PMOC: os números da aba Acompanhamento da ficha, no padrão do Field. Tudo sai das OS que o cronograma gerou e das
 * ocorrências do plano (ninguém digita). O "cumprido" é o mesmo do documento e da lista (lib/pmoc-cumprimento).
 */
import type { ExecucaoExistente } from "@/lib/pmoc-cronograma";
import { cumprimentoDoPlano, diaDaExecucao, situacaoDaVisita, type ContagemCumprimento, type SituacaoVisita } from "@/lib/pmoc-cumprimento";

export interface AcompanhamentoPmoc {
  /** As visitas (OS) do plano, sem as canceladas */
  visitas: { total: number } & Record<Exclude<SituacaoVisita, "CANCELADA">, number>;
  ocorrencias: { total: number; resolvidas: number };
  /** Manutenções (equipamento por equipamento) devidas até hoje */
  cumprimento: ContagemCumprimento;
}

export function acompanhamentoDoPlano(
  execucoes: ExecucaoExistente[], vigencia: { dataInicio: string; dataExpiracao: string }, ocorrencias: { situacao: string }[], hoje: string,
): AcompanhamentoPmoc {
  const visitas = { total: 0, POR_VIR: 0, EM_ANDAMENTO: 0, ATRASADA: 0, CONCLUIDA: 0 };
  // Uma OS cobre vários equipamentos: conta uma vez. As mesmas da lista "Atividades geradas" do cronograma
  const vistas = new Set<string>();
  for (const x of execucoes) {
    if (!x.os || vistas.has(x.os.id)) continue;
    vistas.add(x.os.id);
    const situacao = situacaoDaVisita(x.os.status, diaDaExecucao(x), hoje);
    if (situacao === "CANCELADA") continue;
    visitas.total++; visitas[situacao]++;
  }
  return {
    visitas, cumprimento: cumprimentoDoPlano(execucoes, vigencia, hoje).total,
    ocorrencias: { total: ocorrencias.length, resolvidas: ocorrencias.filter((o) => o.situacao === "RESOLVIDA").length },
  };
}
