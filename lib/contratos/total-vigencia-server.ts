/** As cobranças de um contrato, lidas do banco, para o valor total da vigência. Regra em lib/contratos/total-vigencia. */
import type { Prisma, PrismaClient } from "@prisma/client";
import { chaveDiaCivil, diaCivilDeChave, partesBR } from "@/lib/fuso";
import { competenciasDoContrato, passoCobranca } from "@/lib/financeiro/contrato-previsao";
import { contasDaTroca } from "@/lib/contratos/troca-repeticao-server";
import { mesesDaTroca } from "@/lib/contratos/troca-repeticao";
import { valoresVigentes } from "@/lib/contratos/valor-parcela-server";
import { indiceDoMes, totalDasCobrancas, type ParcelaDoTotal } from "@/lib/contratos/total-vigencia";

type Db = PrismaClient | Prisma.TransactionClient;
type Contrato = { id: string; empresaId: string; dataInicio: Date; dataFim: Date | null; periodicidade: string; intervaloMeses: number | null; valorMensal: unknown };

const mesDeAgora = (agora: Date) => { const p = partesBR(agora); return indiceDoMes(p.ano, p.mes + 1); };

export async function parcelasDoTotal(db: Db, c: Contrato, agora = new Date()): Promise<{ parcelas: ParcelaDoTotal[]; hoje: number }> {
  const hoje = mesDeAgora(agora);
  const [contas, troca, vigente] = await Promise.all([
    db.contaReceber.findMany({
      // A fatura adicional é um serviço a mais: não é cobrança da vigência
      where: { empresaId: c.empresaId, contratoId: c.id, OR: [{ refAno: { not: null } }, { medicao: { is: { tipo: { not: "ADICIONAL" } } } }] },
      select: { refAno: true, refMes: true, valor: true, status: true, medicaoId: true, excluidaEm: true },
    }),
    contasDaTroca(db, [c]), valoresVigentes(db, [c]),
  ]);
  const parcelas: ParcelaDoTotal[] = contas.map((x) => ({
    i: x.refAno != null && x.refMes != null ? indiceDoMes(x.refAno, x.refMes) : null, valor: Number(x.valor),
    tipo: x.excluidaEm || x.status === "CANCELADO" ? "SEM_COBRANCA" : x.status === "PREVISTO" && !x.medicaoId ? "PREVISTA" : "COBRADA",
  }));
  const comConta = new Set(parcelas.map((p) => p.i));
  for (const i of mesesDaTroca(c, troca.get(c.id) ?? []).cobertos.keys()) {
    if (!comConta.has(i)) { comConta.add(i); parcelas.push({ i, valor: 0, tipo: "SEM_COBRANCA" }); }
  }
  for (const { ano, mes } of competenciasDoContrato(diaCivilDeChave(chaveDiaCivil(c.dataInicio))!, c.dataFim && diaCivilDeChave(chaveDiaCivil(c.dataFim)), undefined, passoCobranca(c))) {
    const i = indiceDoMes(ano, mes);
    if (i < hoje && !comConta.has(i)) parcelas.push({ i, valor: vigente(c.id, ano, mes), tipo: "SEM_CONTA" });
  }
  return { parcelas, hoje };
}

/** O valor total da vigência. null = sem valor ou de prazo indeterminado */
export async function valorTotalDoContrato(db: Db, c: Contrato, agora = new Date()): Promise<number | null> {
  if (c.valorMensal == null || !c.dataFim) return null;
  const { parcelas, hoje } = await parcelasDoTotal(db, c, agora);
  return totalDasCobrancas({ ...c, dataInicio: chaveDiaCivil(c.dataInicio), dataFim: chaveDiaCivil(c.dataFim), valor: Number(c.valorMensal) }, parcelas, hoje);
}
