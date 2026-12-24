/**
 * D2 (como no CA): a próxima parcela prevista do contrato e o "apenas esta parcela". Regras em lib/contratos/valor-contrato.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { previsoesAbertasDoContrato } from "@/lib/financeiro-server";
import { contratoCobraNaCompetencia, passoCobranca } from "@/lib/financeiro/contrato-previsao";
import { parcelaDoContrato } from "@/lib/contratos/parcela";
import { chaveDiaCivil, partesBR } from "@/lib/fuso";
import { detalheSoEstaParcela, type ProximaParcela } from "@/lib/contratos/valor-contrato";
import { comMesAberto } from "@/lib/financeiro/mes-fechado-server";

type Db = PrismaClient | Prisma.TransactionClient;
type ContratoDaParcela = { id: string; dataInicio: Date; dataFim: Date | null; periodicidade: string | null; intervaloMeses?: number | null };

/**
 * A próxima parcela prevista: a 1ª cobrança ainda aberta (PREVISTO, sem medição, sem boleto emitido) da competência atual
 * em diante, que o contrato ainda cobra. É a mesma que a edição do contrato acompanharia (planoSincronizacao): mês
 * passado em aberto não é reprecificado. null = nenhuma (o valor novo vale só para o contrato).
 */
export async function proximaParcelaPrevista(db: Db, c: ContratoDaParcela, hoje = partesBR()): Promise<ProximaParcela | null> {
  const atual = hoje.ano * 12 + hoje.mes + 1;
  const abertas = await db.contaReceber.findMany({
    where: { ...previsoesAbertasDoContrato(c.id), refAno: { not: null }, refMes: { not: null } },
    select: { id: true, refAno: true, refMes: true, valor: true, dataVencimento: true },
    orderBy: [{ refAno: "asc" }, { refMes: "asc" }],
  });
  const passo = passoCobranca(c);
  const p = abertas.find((a) => a.refAno! * 12 + a.refMes! >= atual && contratoCobraNaCompetencia(c.dataInicio, c.dataFim, a.refAno!, a.refMes!, passo));
  if (!p) return null;
  const parcela = parcelaDoContrato(c, p.refAno!, p.refMes!);
  return {
    id: p.id, refAno: p.refAno!, refMes: p.refMes!, valor: Number(p.valor),
    vencimento: p.dataVencimento ? chaveDiaCivil(p.dataVencimento) : null,
    numero: parcela?.numero ?? null, total: parcela?.total ?? null,
  };
}

/**
 * "Apenas a parcela prevista": só ela leva o valor novo, com o evento na linha do tempo dela. A escrita confere de novo
 * que ainda é previsão pura (no meio do caminho ela pode ter virado medição ou boleto). Devolve se mudou.
 */
export function valorSoNaParcela(db: Prisma.TransactionClient, o: { empresaId: string; contratoNumero: string; parcela: ProximaParcela; valor: number; usuarioId: string | null }): Promise<boolean> {
  return comMesAberto(db, o.empresaId, { receber: { id: o.parcela.id } }, () => valorSoNaParcelaSemTrava(db, o));
}

async function valorSoNaParcelaSemTrava(db: Prisma.TransactionClient, o: { empresaId: string; contratoNumero: string; parcela: ProximaParcela; valor: number; usuarioId: string | null }): Promise<boolean> {
  const r = await db.contaReceber.updateMany({
    where: { id: o.parcela.id, empresaId: o.empresaId, status: "PREVISTO", medicaoId: null, lancamentoId: null, OR: [{ boletoStatus: null }, { boletoStatus: { not: "EMITIDO" } }] },
    data: { valor: o.valor },
  });
  if (!r.count) return false;
  await db.contaReceberEvento.create({
    data: { empresaId: o.empresaId, contaReceberId: o.parcela.id, tipo: "EDITADA", detalhe: detalheSoEstaParcela(o.contratoNumero, o.parcela.valor, o.valor), usuarioId: o.usuarioId },
  });
  return true;
}
