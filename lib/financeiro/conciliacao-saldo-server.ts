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

/**
 * O saldo do banco x Frivo da conta nos dias de `periodo` (o mês da tela), e o último saldo informado pelo banco.
 * null = a conta não é da empresa ou nenhum extrato importado trouxe saldo.
 */
export async function saldoDoBancoDaConta(
  empresaId: string, contaId: string, periodo: { de: string; ate: string }, agora = new Date(), db: Db = prisma,
): Promise<SaldoBancoDaConta | null> {
  const conta = await db.contaBancaria.findFirst({ where: { id: contaId, empresaId }, select: { id: true, saldoInicial: true, saldoInicialEm: true } });
  if (!conta) return null;
  const imps = await db.extratoImportacao.findMany({
    where: { empresaId, contaBancariaId: contaId, saldoBanco: { not: null }, saldoBancoEm: { not: null } },
    orderBy: { criadoEm: "desc" },
    select: { saldoBanco: true, saldoBancoEm: true, periodoInicio: true },
  });
  if (!imps.length) return null;
  const ancoras: AncoraSaldoBanco[] = imps.map((i) => {
    const dia = chaveDiaCivil(i.saldoBancoEm!);
    return { dia, saldo: Number(i.saldoBanco), inicio: i.periodoInicio ? chaveDiaCivil(i.periodoInicio) : dia };
  });
  // O último saldo: o do dia mais recente (no empate, a importação mais nova, que vem primeiro)
  const ultima = ancoras.reduce((m, a) => (a.dia > m.dia ? a : m), ancoras[0]);
  const ate = [periodo.ate, hojeBR(agora)].sort()[0];
  const fim = [ate, ultima.dia].sort()[1];
  const inicio = [periodo.de, ultima.dia].sort()[0];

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
  const frivoNoUltimo = frivo(ultima.dia);
  return {
    ultimo: { dia: ultima.dia, banco: ultima.saldo, frivo: frivoNoUltimo, diferenca: (cent(ultima.saldo) - cent(frivoNoUltimo)) / 100 },
    dias,
    primeiroDiferente: primeiroDiaDiferente(dias),
  };
}
