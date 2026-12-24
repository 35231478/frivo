/**
 * D5 (Edione, 23/12): a sugestão do Encerrar (proporcional dos dias e, se o contrato tiver, a multa de rescisão) e o
 * lançamento do que a pessoa CONFIRMOU. Nada é cobrado sozinho. Regras puras em lib/contratos/encerramento.ts.
 */
import { prisma } from "@/lib/prisma";
import { partesBR } from "@/lib/fuso";
import { previsoesQueFicamDoContrato, previsoesQueSaemDoContrato } from "@/lib/financeiro-server";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import { criarReceita } from "@/lib/financeiro/nova-receita-server";
import { valorSoNaParcela } from "@/lib/contratos/valor-contrato-server";
import {
  avisoDaCategoriaDaMulta, contaDaMulta, contaDoProporcional, diasNoMes, escolherCategoriaDaMulta, multaCadastrada, proporcionalDosDias, valorDaMulta,
  type SugestaoEncerramento,
} from "@/lib/contratos/encerramento";
import { recusaComo } from "@/lib/financeiro/mes-fechado-server";

/** Dias até o vencimento sugerido da multa (editável no modal) */
export const DIAS_VENCIMENTO_MULTA = 10;

const chave = (ano: number, mes0: number, dia: number) => new Date(Date.UTC(ano, mes0, dia)).toISOString().slice(0, 10);

/** O que o Encerrar sugere AGORA para o contrato (nada é gravado) */
export async function sugestaoDoEncerramento(contratoId: string, agora = new Date()): Promise<SugestaoEncerramento> {
  const c = await prisma.contrato.findUnique({ where: { id: contratoId }, select: { empresaId: true, categoriaId: true, multaRescisaoTipo: true, multaRescisao: true } });
  if (!c) return { proporcional: null, multa: null };
  const hoje = partesBR(agora);
  const ano = hoje.ano, mes = hoje.mes + 1;

  // O proporcional: só a cobrança DESTE mês que fica (ainda previsão); as de meses passados ficam inteiras
  const doMes = await prisma.contaReceber.findFirst({
    where: { AND: [previsoesQueFicamDoContrato(contratoId, "ENCERRADO", agora), { refAno: ano, refMes: mes }] },
    select: { id: true, valor: true },
  });
  let proporcional: SugestaoEncerramento["proporcional"] = null;
  if (doMes) {
    const valor = Number(doMes.valor), total = diasNoMes(ano, mes);
    const p = proporcionalDosDias(valor, hoje.dia, total);
    if (p < valor) {
      const base = { contaId: doMes.id, refAno: ano, refMes: mes, valor, dias: hoje.dia, diasNoMes: total, proporcional: p };
      proporcional = { ...base, conta: contaDoProporcional(base) };
    }
  }

  // A multa: só se o contrato tiver multa cadastrada. Percentual: sobre as cobranças que o Encerrar cancela
  const cad = multaCadastrada(c.multaRescisaoTipo, c.multaRescisao == null ? null : Number(c.multaRescisao));
  let multa: SugestaoEncerramento["multa"] = null;
  if (cad) {
    const saem = await prisma.contaReceber.aggregate({ where: previsoesQueSaemDoContrato(contratoId, "ENCERRADO", agora), _count: { _all: true }, _sum: { valor: true } });
    const base = cad.tipo === "PERCENTUAL" ? Number(saem._sum.valor ?? 0) : 0;
    const valor = valorDaMulta(cad.tipo, cad.taxa, base);
    if (valor > 0) {
      const m = { tipo: cad.tipo, taxa: cad.taxa, base, cobrancas: saem._count._all, valor };
      const aviso = avisoDaCategoriaDaMulta(await categoriaDaMulta(c.empresaId, c.categoriaId));
      multa = { ...m, conta: contaDaMulta(m), vencimento: chave(hoje.ano, hoje.mes, hoje.dia + DIAS_VENCIMENTO_MULTA), ...(aviso && { aviso }) };
    }
  }
  return { proporcional, multa };
}

export class ErroEncerramento extends Error {}

/**
 * O proporcional que a pessoa confirmou, ANTES de trocar o status: só na cobrança deste mês do contrato, e só se ela
 * ainda for previsão (sem medição nem boleto). Devolve se mudou; recusa se a cobrança não é mais deste contrato e mês.
 */
export function aplicarProporcional(o: { empresaId: string; contratoId: string; contaId: string; valor: number; usuarioId: string | null; agora?: Date }) {
  return recusaComo((m) => new ErroEncerramento(m), () => aplicarProporcionalSemTrava(o));
}

async function aplicarProporcionalSemTrava(o: { empresaId: string; contratoId: string; contaId: string; valor: number; usuarioId: string | null; agora?: Date }) {
  const hoje = partesBR(o.agora ?? new Date());
  const [ct, conta] = await Promise.all([
    prisma.contrato.findFirst({ where: { id: o.contratoId, empresaId: o.empresaId }, select: { numero: true } }),
    prisma.contaReceber.findFirst({
      where: { id: o.contaId, empresaId: o.empresaId, contratoId: o.contratoId, refAno: hoje.ano, refMes: hoje.mes + 1 },
      select: { id: true, valor: true, refAno: true, refMes: true, dataVencimento: true },
    }),
  ]);
  if (!ct || !conta) throw new ErroEncerramento("A cobrança deste mês não é mais deste contrato. Abra o Encerrar de novo.");
  if (o.valor > Number(conta.valor)) throw new ErroEncerramento("O proporcional não pode passar do valor da cobrança do mês.");
  const mudou = await prisma.$transaction((tx) => valorSoNaParcela(tx, {
    empresaId: o.empresaId, contratoNumero: ct.numero, usuarioId: o.usuarioId, valor: o.valor,
    parcela: { id: conta.id, refAno: conta.refAno!, refMes: conta.refMes!, valor: Number(conta.valor), vencimento: null, numero: null, total: null },
  }));
  if (!mudou) throw new ErroEncerramento("A cobrança deste mês já foi faturada: o proporcional não muda mais por aqui.");
  return true;
}

/** A categoria da multa: a padrão de "Multas recebidas" da empresa ou, sem ela, a de escolherCategoriaDaMulta */
async function categoriaDaMulta(empresaId: string, doContrato: string | null): Promise<{ id: string; nome: string; propria: boolean } | null> {
  const id = await categoriaPadraoId(prisma, empresaId, "MULTAS_RECEBIDAS");
  const padrao = id ? await prisma.categoriaFinanceira.findFirst({ where: { id, empresaId }, select: { id: true, nome: true } }) : null;
  if (padrao) return { ...padrao, propria: true };
  return escolherCategoriaDaMulta(await prisma.categoriaFinanceira.findMany({
    where: { empresaId, ativo: true, grupo: false, OR: [{ tipo: null }, { tipo: "RECEITA" }] }, select: { id: true, nome: true, tipo: true, codigo: true },
  }), doContrato);
}

/** A multa que a pessoa confirmou, DEPOIS de encerrar: uma conta a receber avulsa do cliente, competência no dia */
export function lancarMultaDeRescisao(o: { empresaId: string; contratoId: string; valor: number; vencimento: string; usuarioId: string | null; agora?: Date }) {
  return recusaComo((m) => new ErroEncerramento(m), () => lancarMultaDeRescisaoSemTrava(o));
}

async function lancarMultaDeRescisaoSemTrava(o: { empresaId: string; contratoId: string; valor: number; vencimento: string; usuarioId: string | null; agora?: Date }) {
  const ct = await prisma.contrato.findFirst({
    where: { id: o.contratoId, empresaId: o.empresaId },
    select: {
      numero: true, clienteId: true, categoriaId: true, centroCustoId: true, contaBancariaId: true, formaPagamento: true,
      cliente: { select: { cpfCnpj: true } }, contaBancaria: { select: { nome: true, ativo: true } },
    },
  });
  if (!ct) throw new ErroEncerramento("Contrato não encontrado. Atualize a página.");
  const hoje = partesBR(o.agora ?? new Date());
  const cat = await categoriaDaMulta(o.empresaId, ct.categoriaId), aviso = avisoDaCategoriaDaMulta(cat);
  const conta = ct.contaBancaria?.ativo ? ct.contaBancariaId : null;
  return prisma.$transaction((tx) => criarReceita(tx, {
    empresaId: o.empresaId, usuarioId: o.usuarioId, detalhe: `Multa de rescisão confirmada ao encerrar o contrato ${ct.numero}${aviso ? `. ${aviso}` : ""}`,
    entrada: {
      clienteId: ct.clienteId, clienteCnpj: ct.cliente.cpfCnpj, descricao: `Multa de rescisão do contrato ${ct.numero}`, valor: o.valor,
      dataVencimento: new Date(`${o.vencimento}T00:00:00Z`), dataCompetencia: new Date(`${chave(hoje.ano, hoje.mes, hoje.dia)}T00:00:00Z`),
      categoriaId: cat?.id ?? null, categoria: cat?.nome ?? null, centroCustoId: ct.centroCustoId,
      contaBancariaId: conta, banco: conta ? ct.contaBancaria!.nome : null, formaPagamento: ct.formaPagamento,
      observacao: null, codigoReferencia: null, nsu: null,
    },
  }));
}
