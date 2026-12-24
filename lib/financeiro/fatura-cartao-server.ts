/**
 * Cobrança C6 — as faturas do cartão no servidor: os movimentos SÓ do cartão (a regra única de
 * lib/financeiro/movimentos, com o filtro da conta) passam pelas regras puras de lib/financeiro/fatura-cartao.
 * Tudo da empresa de quem chama: cartão de outra empresa = não encontrado.
 */
import { prisma } from "@/lib/prisma";
import { juntarFolhaDoCaixa } from "@/lib/financeiro/sigilo-folha";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { chaveDiaCivil } from "@/lib/fuso";
import { hojeBR, lerPeriodo } from "@/lib/periodo";
import { abrirContas, movimentosRealizados } from "@/lib/financeiro/movimentos";
import { fontesDoRealizado, type Db } from "@/lib/financeiro/movimentos-server";
import { criarTransferencia, type ResultadoTransferencia } from "@/lib/financeiro/transferencias-server";
import {
  cartaoComDias, descricaoPagamentoFatura, erroDoValorDaFatura, faturasDoCartao, MSG_FATURA, MSG_PAGAR_FATURA, type Fatura, type PagarFaturaDados,
} from "@/lib/financeiro/fatura-cartao";

export type FaturasDaConta =
  | { ok: true; faturas: Fatura[]; hoje: string; dias: { diaFechamento: number; diaVencimento: number } }
  | { ok: false; motivo: "NAO_ENCONTRADA" | "NAO_E_CARTAO" | "SEM_DIAS"; erro: string };

export async function faturasDaConta(empresaId: string, contaId: string, agora = new Date(), db: Db = prisma, semFolha = false): Promise<FaturasDaConta> {
  const c = await db.contaBancaria.findFirst({ where: { id: contaId, empresaId }, select: { id: true, tipo: true, diaFechamento: true, diaVencimento: true, saldoInicial: true, saldoInicialEm: true } });
  if (!c) return { ok: false, motivo: "NAO_ENCONTRADA", erro: "Conta não encontrada. Atualize a página." };
  if (c.tipo !== "CARTAO_CREDITO") return { ok: false, motivo: "NAO_E_CARTAO", erro: MSG_FATURA.naoECartao };
  if (!cartaoComDias(c)) return { ok: false, motivo: "SEM_DIAS", erro: MSG_FATURA.semDias };
  const hoje = hojeBR(agora);
  // Todos os movimentos do cartão (inclusive os lançados com data à frente, que caem na fatura deles)
  const periodo = lerPeriodo({ periodo: "todos" }, agora, { permitirTodos: true });
  const fontes = await fontesDoRealizado(empresaId, periodo, db, { contaBancariaId: contaId });
  // C7: o pagamento gravado pelo "Pagar fatura" diz a fatura (o lado que entra no cartão é "te-<id>")
  const ligadas = await db.transferenciaConta.findMany({
    where: { empresaId, contaDestinoId: contaId, excluidaEm: null, faturaMes: { not: null } }, select: { id: true, faturaMes: true },
  });
  const faturaDe = new Map(ligadas.map((t) => [`te-${t.id}`, t.faturaMes]));
  const doCartao = movimentosRealizados(fontes, null).filter((m) => m.contaBancariaId === contaId);
  // O saldo inicial do cartão entra na primeira fatura, como no saldo da conta (com movimento anterior à data dele, a conta abre no primeiro)
  const aberta = abrirContas([c], doCartao).contas[0];
  const abertura = { dia: aberta.saldoInicialEm ? chaveDiaCivil(aberta.saldoInicialEm) : doCartao.map((m) => m.dia).sort()[0] ?? hoje, saldo: Number(aberta.saldoInicial ?? 0) };
  // Sem a permissão Folha, a despesa de folha paga no cartão entra junta por dia, como na aba Movimentações
  const movimentos = juntarFolhaDoCaixa(doCartao, await folhaOculta(empresaId, semFolha, db))
    .map((m) => (faturaDe.has(m.id) ? { ...m, faturaMes: faturaDe.get(m.id) } : m));
  const dias = { diaFechamento: c.diaFechamento, diaVencimento: c.diaVencimento };
  return { ok: true, faturas: faturasDoCartao(movimentos, dias, hoje, undefined, abertura), hoje, dias };
}

/**
 * C7 — Pagar fatura: a transferência da conta escolhida para o cartão, ligada à fatura (`faturaMes`). As regras da
 * transferência (contas da empresa, ativas, data até hoje) valem; mais: a origem não é cartão e a fatura é do cartão.
 * Acima do que falta pode: o excedente fica de crédito no cartão e abate a próxima fatura (faturasDoCartao). A conciliação na conta corrente é a da transferência, sem nada novo.
 */
export async function pagarFatura(
  empresaId: string, usuarioId: string | null, cartaoId: string, d: PagarFaturaDados, agora = new Date(), db: Db = prisma, conferirRepetida = false,
): Promise<ResultadoTransferencia> {
  const fat = await faturasDaConta(empresaId, cartaoId, agora, db);
  if (!fat.ok) return { ok: false, status: fat.motivo === "NAO_ENCONTRADA" ? 404 : 400, erro: fat.erro };
  const fatura = fat.faturas.find((f) => f.mes === d.mes);
  if (!fatura) return { ok: false, status: 400, erro: MSG_PAGAR_FATURA.faturaNaoEncontrada, campos: { mes: MSG_PAGAR_FATURA.faturaNaoEncontrada } };
  const erroValor = erroDoValorDaFatura(fatura);
  if (erroValor) return { ok: false, status: 400, erro: erroValor, campos: { valor: erroValor } };
  const [cartao, origem] = await Promise.all([
    db.contaBancaria.findFirst({ where: { id: cartaoId, empresaId }, select: { nome: true } }),
    db.contaBancaria.findFirst({ where: { id: d.contaOrigemId, empresaId }, select: { tipo: true } }),
  ]);
  if (origem?.tipo === "CARTAO_CREDITO") return { ok: false, status: 400, erro: MSG_PAGAR_FATURA.origemCartao, campos: { contaOrigemId: MSG_PAGAR_FATURA.origemCartao } };
  return criarTransferencia(empresaId, usuarioId, {
    contaOrigemId: d.contaOrigemId, contaDestinoId: cartaoId, data: d.data, valor: d.valor, descricao: descricaoPagamentoFatura(d.mes, cartao!.nome),
  }, agora, db, { faturaMes: d.mes, conferirRepetida });
}
