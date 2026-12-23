/**
 * Conciliação bancária, PR4: o saldo do dia, banco x Frivo, de uma conta (regras em lib/financeiro/conciliacao-saldo).
 * Só a conta da empresa de quem chama.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo } from "@/lib/periodo";
import { chaveDiaCivil } from "@/lib/fuso";
import { movimentosRealizados, saldosNoDia } from "@/lib/financeiro/movimentos";
import { fontesDoRealizado } from "@/lib/financeiro/movimentos-server";
import {
  diasParaComparar, primeiroDiaDiferente, saldosPorDia, type AncoraSaldoBanco, type SaldoDoDia,
} from "@/lib/financeiro/conciliacao-saldo";

type Db = typeof prisma;
const diaGravado = (dia: string) => new Date(`${dia}T00:00:00Z`);
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);

export interface SaldoBancoDaConta {
  /** O último saldo que o banco informou (o dia mais recente), com o do Frivo no mesmo dia */
  ultimo: { dia: string; banco: number; frivo: number; diferenca: number };
  /** Os dias do período pedido, até hoje */
  dias: SaldoDoDia[];
  primeiroDiferente: string | null;
}

interface Calculo { ancoras: AncoraSaldoBanco[]; dias: SaldoDoDia[]; frivo: (dia: string) => number }

/** O cálculo dos dois: null = a conta não é da empresa. Sem âncora (nenhum extrato trouxe saldo), o banco fica vazio */
async function calcular(empresaId: string, contaId: string, periodo: { de: string; ate: string }, agora: Date, db: Db, soComSaldo: boolean): Promise<Calculo | null> {
  const conta = await db.contaBancaria.findFirst({ where: { id: contaId, empresaId }, select: { id: true, saldoInicial: true, saldoInicialEm: true } });
  if (!conta) return null;
  const imps = await db.extratoImportacao.findMany({
    where: { empresaId, contaBancariaId: contaId, saldoBanco: { not: null }, saldoBancoEm: { not: null } },
    orderBy: { criadoEm: "desc" },
    select: { saldoBanco: true, saldoBancoEm: true, periodoInicio: true },
  });
  if (!imps.length && soComSaldo) return null;
  const ancoras: AncoraSaldoBanco[] = imps.map((i) => {
    const dia = chaveDiaCivil(i.saldoBancoEm!);
    return { dia, saldo: Number(i.saldoBanco), inicio: i.periodoInicio ? chaveDiaCivil(i.periodoInicio) : dia };
  });
  const ate = [periodo.ate, hojeBR(agora)].sort()[0];
  const ultimo = ancoras.map((a) => a.dia).sort().at(-1) ?? ate;
  const fim = [ate, ultimo].sort()[1];
  const inicio = [periodo.de, ultimo].sort()[0];

  const [itens, fontes] = await Promise.all([
    db.extratoItem.findMany({
      where: { empresaId, contaBancariaId: contaId, situacao: { not: "ARQUIVADO" }, data: { gte: diaGravado(inicio), lte: diaGravado(fim) } },
      select: { data: true, valor: true },
    }),
    // O realizado da conta desde o saldo inicial (sem data, desde o começo), como o "Saldo atual no Frivo"
    fontesDoRealizado(empresaId, lerPeriodo({ de: conta.saldoInicialEm ? chaveDiaCivil(conta.saldoInicialEm) : undefined, ate: fim }, agora), db),
  ]);
  const linhas = itens.map((i) => ({ dia: chaveDiaCivil(i.data), valor: Number(i.valor) }));
  const movimentos = movimentosRealizados(fontes).filter((m) => m.contaBancariaId === contaId);
  const frivo = (dia: string) => saldosNoDia([conta], movimentos, dia).porConta.get(contaId) ?? 0;
  const dias = saldosPorDia(ancoras, linhas, frivo, diasParaComparar(periodo.de, ate, [
    ...linhas.map((l) => l.dia), ...movimentos.map((m) => m.dia), ...ancoras.map((a) => a.dia),
  ]));
  return { ancoras, dias, frivo };
}

/** O saldo do Frivo e o do banco (quando algum extrato trouxe) no fim de cada dia do período com movimento, até hoje */
export async function saldosPorDiaDaConta(empresaId: string, contaId: string, periodo: { de: string; ate: string }, agora = new Date(), db: Db = prisma): Promise<SaldoDoDia[]> {
  return (await calcular(empresaId, contaId, periodo, agora, db, false))?.dias ?? [];
}

/**
 * O saldo do banco x Frivo da conta nos dias de `periodo` (o mês da tela), e o último saldo informado pelo banco.
 * null = a conta não é da empresa ou nenhum extrato importado trouxe saldo.
 */
export async function saldoDoBancoDaConta(
  empresaId: string, contaId: string, periodo: { de: string; ate: string }, agora = new Date(), db: Db = prisma,
): Promise<SaldoBancoDaConta | null> {
  const c = await calcular(empresaId, contaId, periodo, agora, db, true);
  if (!c) return null;
  // O último saldo: o do dia mais recente (no empate, a importação mais nova, que vem primeiro)
  const ultima = c.ancoras.reduce((m, a) => (a.dia > m.dia ? a : m), c.ancoras[0]);
  const frivoNoUltimo = c.frivo(ultima.dia);
  return {
    ultimo: { dia: ultima.dia, banco: ultima.saldo, frivo: frivoNoUltimo, diferenca: (cent(ultima.saldo) - cent(frivoNoUltimo)) / 100 },
    dias: c.dias,
    primeiroDiferente: primeiroDiaDiferente(c.dias),
  };
}
