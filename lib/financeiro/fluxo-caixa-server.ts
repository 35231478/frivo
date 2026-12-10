/**
 * Fluxo de caixa diário no servidor (docs/fluxo-extrato/proposta.md, Parte 4.1): o extrato do mês, só da empresa e
 * das contas escolhidas (lib/financeiro/extrato-server), somado por dia pelas regras puras de
 * lib/financeiro/fluxo-diario. Uma função para a tela, o Exportar e o PDF.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR, mesAtual, type Periodo } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import type { ContaDoExtrato } from "@/lib/financeiro/extrato";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { mesDoFluxo, montarFluxoDiario, type FluxoDiario } from "@/lib/financeiro/fluxo-diario";

export interface FluxoDiarioDaEmpresa extends FluxoDiario {
  /** "AAAA-MM" */
  mes: string;
  periodo: Periodo;
  /** Todas as contas da empresa (o seletor mostra as ativas) */
  contas: ContaDoExtrato[];
  escolhidas: Set<string>;
  /** O `contas` da URL, para os links (vazio = todas) */
  contasParam: string;
  /** "AAAA-MM-DD" (Brasília) */
  hoje: string;
}

/** O fluxo diário do mês da URL (`mes=AAAA-MM`; os links antigos `mes=N&ano=AAAA` e `aba=` caem no mesmo mês) */
export async function fluxoDiarioDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<FluxoDiarioDaEmpresa> {
  const mes = mesDoFluxo({ mes: um(sp.mes), ano: um(sp.ano) }, mesAtual(agora));
  const contasParam = um(sp.contas);
  const e = await extratoDaEmpresa(empresaId, { mes, contas: contasParam || undefined }, agora, db);
  const hoje = hojeBR(agora);
  const fluxo = montarFluxoDiario(e, { de: e.periodo.dias!.de!, ate: e.periodo.dias!.ate! }, hoje);
  return { ...fluxo, mes, periodo: e.periodo, contas: e.contas, escolhidas: e.escolhidas, contasParam, hoje };
}
