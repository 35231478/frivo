/**
 * PROJETOS / OBRAS (O-4, PR C) — as pendências das medições, para o painel de Pendências (fora do número do sino):
 *  - MEDIÇÃO A EMITIR: a obra em execução (ou entregue com saldo) cuja periodicidade já pede a próxima medição (mensal:
 *    o mês fechou; quinzenal: passaram 15 dias; por etapa: uma etapa terminou depois da última medição), sem rascunho;
 *  - MEDIÇÃO AGUARDANDO APROVAÇÃO: enviada ao cliente há mais que os dias da obra (Configurar › aviso, padrão 7).
 * Só as obras ativas cujo plano de recebimento mede (Por medição ou Misto).
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { dataISO } from "@/lib/projetos/regras";
import { diasAguardandoAprovacao, temMedicaoAEmitir } from "@/lib/projetos/medicao";
import { financeiroDasObras } from "@/lib/projetos/medicao-financeiro-server";
import { fracaoExecutadaAte } from "@/lib/projetos/medicao-server";

/** As situações em que a obra ainda gera medição */
const SITUACOES_QUE_MEDEM = ["EM_EXECUCAO", "ENTREGUE"];

export interface PendenciasMedicao {
  aEmitir: string[];
  /** As medições enviadas há mais que os dias da obra: [obra, medição] */
  aguardando: { projetoId: string; medicaoId: string; dias: number }[];
}

export async function pendenciasDasMedicoes(empresaId: string, agora = new Date()): Promise<PendenciasMedicao> {
  const hoje = chaveDiaBR(agora);
  const obras = await prisma.projeto.findMany({
    where: { empresaId, ativo: true, planoRecebimento: { in: ["MEDICAO", "MISTO"] } },
    select: {
      id: true, situacao: true, medicaoPeriodicidade: true, medicaoDiasAlerta: true, dataInicio: true, dataInicioReal: true,
      medicoes: { where: { situacao: { not: "CANCELADA" } }, select: { id: true, situacao: true, periodoFim: true, enviadaEm: true } },
    },
  });
  const out: PendenciasMedicao = { aEmitir: [], aguardando: [] };
  if (!obras.length) return out;
  for (const o of obras) for (const m of o.medicoes) {
    const dias = diasAguardandoAprovacao({ situacao: m.situacao, enviadaDia: m.enviadaEm ? chaveDiaBR(m.enviadaEm) : null, hoje, diasAlerta: o.medicaoDiasAlerta });
    if (dias !== null) out.aguardando.push({ projetoId: o.id, medicaoId: m.id, dias });
  }
  const candidatas = obras.filter((o) => SITUACOES_QUE_MEDEM.includes(o.situacao));
  const fin = await financeiroDasObras(empresaId, candidatas.map((o) => o.id));
  for (const o of candidatas) {
    const ultimoFim = o.medicoes.length ? dataISO(o.medicoes.reduce((a, m) => (m.periodoFim > a ? m.periodoFim : a), o.medicoes[0].periodoFim)) : null;
    let etapaConcluidaSemMedir = false;
    if (o.medicaoPeriodicidade === "ETAPA") {
      const agoraF = await fracaoExecutadaAte(prisma, o.id, hoje);
      const antesF = ultimoFim ? await fracaoExecutadaAte(prisma, o.id, ultimoFim) : new Map<string, number>();
      etapaConcluidaSemMedir = [...agoraF].some(([id, f]) => f >= 1 && (antesF.get(id) ?? 0) < 1);
    }
    if (temMedicaoAEmitir({
      periodicidade: o.medicaoPeriodicidade, ultimoFim, inicioObra: dataISO(o.dataInicioReal ?? o.dataInicio), hoje,
      temRascunho: o.medicoes.some((m) => m.situacao === "RASCUNHO"), saldo: fin.get(o.id)?.aMedir ?? 0, etapaConcluidaSemMedir,
    })) out.aEmitir.push(o.id);
  }
  out.aguardando.sort((a, b) => b.dias - a.dias);
  return out;
}

/** Para o painel: quantas, e a obra (e a medição) quando é uma só */
export async function contarMedicoesPendentes(empresaId: string, agora = new Date()) {
  const p = await pendenciasDasMedicoes(empresaId, agora);
  const obrasAguardando = [...new Set(p.aguardando.map((a) => a.projetoId))];
  return {
    medicoesAEmitir: p.aEmitir.length, medicaoAEmitirObraId: p.aEmitir.length === 1 ? p.aEmitir[0] : null,
    medicoesAguardando: p.aguardando.length, medicaoAguardandoObraId: obrasAguardando.length === 1 ? obrasAguardando[0] : null,
    medicaoAguardandoId: p.aguardando.length === 1 ? p.aguardando[0].medicaoId : null,
  };
}
