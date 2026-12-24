/** Desconto por N meses no servidor: as cobranças previstas do contrato e a gravação. Regras em lib/contratos/desconto-meses. */
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, partesBR } from "@/lib/fuso";
import { previsoesAbertasDoContrato } from "@/lib/financeiro-server";
import { contratoCobraNaCompetencia, passoCobranca, somarMeses } from "@/lib/financeiro/contrato-previsao";
import { recusaComo } from "@/lib/financeiro/mes-fechado-server";
import { valoresVigentes } from "@/lib/contratos/valor-parcela-server";
import { valorSoNaParcela } from "@/lib/contratos/valor-contrato-server";
import { motivoDoDesconto, planoDoDesconto, type EntradaDescontoMeses, type PrevistaDoContrato } from "@/lib/contratos/desconto-meses";

export class ErroDesconto extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

const CONTRATO = { id: true, numero: true, status: true, valorMensal: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true, nfseReferencia: true } as const;
type ContratoLido = Prisma.ContratoGetPayload<{ select: typeof CONTRATO }>;

/** As cobranças ainda previstas (sem fatura nem boleto) do mês atual em diante: as únicas em que o desconto entra */
async function previstasDe(db: PrismaClient | Prisma.TransactionClient, c: ContratoLido, agora: Date): Promise<PrevistaDoContrato[]> {
  if (c.status !== "ATIVO") return [];
  const hoje = partesBR(agora), atual = hoje.ano * 12 + hoje.mes + 1;
  const [abertas, vigente] = await Promise.all([
    db.contaReceber.findMany({
      where: { ...previsoesAbertasDoContrato(c.id), refAno: { not: null }, refMes: { not: null } },
      select: { id: true, refAno: true, refMes: true, valor: true, dataVencimento: true }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }],
    }),
    valoresVigentes(db, [c]),
  ]);
  return abertas
    .filter((a) => a.refAno! * 12 + a.refMes! >= atual && contratoCobraNaCompetencia(c.dataInicio, c.dataFim, a.refAno!, a.refMes!, passoCobranca(c)))
    .map((a) => ({ id: a.id, ano: a.refAno!, mes: a.refMes!, vencimento: a.dataVencimento ? chaveDiaCivil(a.dataVencimento) : null, valor: Number(a.valor), cheio: vigente(c.id, a.refAno!, a.refMes!) }));
}

/** Contrato sem data de término: o último mês que as cobranças previstas cobrem (a trimestral de outubro cobre até dezembro) */
function limiteSemFim(c: ContratoLido, previstas: readonly PrevistaDoContrato[]) {
  const ultima = previstas[previstas.length - 1];
  return c.dataFim || !ultima ? null : somarMeses(ultima.ano, ultima.mes, passoCobranca(c) - 1);
}

/** O que a janela mostra: as cobranças previstas, com o valor de agora e o cheio */
export async function previstasDoContrato(empresaId: string, contratoId: string, agora = new Date()) {
  const c = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: CONTRATO });
  if (!c) throw new ErroDesconto("Contrato não encontrado. Atualize a página.", 404);
  const previstas = await previstasDe(prisma, c, agora);
  return { previstas, limite: limiteSemFim(c, previstas) };
}

/**
 * Dá (ou tira) o desconto nas cobranças previstas dos N meses, com o contrato trancado: tudo ou nada. Uma cobrança que
 * virou fatura no meio do caminho recusa a troca inteira, e a pessoa confere de novo. Fica uma linha no Histórico.
 */
export function descontoPorMeses(empresaId: string, contratoId: string, e: EntradaDescontoMeses, usuarioId: string, agora = new Date()) {
  return recusaComo((m) => new ErroDesconto(m), () => prisma.$transaction(async (tx) => {
    const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contratos WHERE id = ${contratoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (!trava) throw new ErroDesconto("Contrato não encontrado. Atualize a página.", 404);
    // sem-empresa: o contrato foi trancado com a empresa acima
    const c = await tx.contrato.findUniqueOrThrow({ where: { id: contratoId }, select: CONTRATO });
    if (c.status !== "ATIVO") throw new ErroDesconto("O contrato não está Ativo: não há cobrança prevista para o desconto.");
    const previstas = await previstasDe(tx, c, agora);
    const plano = planoDoDesconto(previstas, e, limiteSemFim(c, previstas));
    if (plano.erro) throw new ErroDesconto(plano.erro, 400);
    const mudam = plano.linhas.filter((l) => l.novo !== l.valor);
    if (!mudam.length) throw new ErroDesconto("Essas cobranças já estão com esse desconto.", 400);
    for (const l of mudam) {
      const ok = await valorSoNaParcela(tx, {
        empresaId, contratoNumero: c.numero, usuarioId, valor: l.novo,
        parcela: { id: l.id, refAno: l.ano, refMes: l.mes, valor: l.valor, vencimento: l.vencimento, numero: null, total: null },
      });
      if (!ok) throw new ErroDesconto("Uma dessas cobranças acabou de ser faturada. Confira de novo.");
    }
    const motivo = motivoDoDesconto(e, plano.linhas, previstas);
    await tx.contratoHistoricoStatus.create({ data: { empresaId, contratoId, statusAnterior: c.status, statusNovo: c.status, motivo, usuarioId } });
    return { cobrancas: mudam.length, motivo };
  }, { timeout: 30_000 }));
}
