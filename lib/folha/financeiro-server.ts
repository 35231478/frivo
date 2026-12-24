/**
 * Lançar a folha no financeiro: o servidor (as regras em financeiro.ts). TODA função recebe o empresaId da sessão e
 * filtra por ele; quem chama já conferiu "Financeiro › Custo de pessoal".
 *
 * Cada conta tem uma chave no mês (folha_financeiro_itens, única por mês): a segunda gravação, em outra aba ou no
 * segundo clique, é recusada pela trava do mês e pela chave no banco. A chave só libera quando a conta é cancelada.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { CANCELAVEL } from "@/lib/cadastros/regras-arquivar";
import { exigirSemConciliacao } from "@/lib/financeiro/conciliacao-guarda";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { ErroConta } from "@/lib/financeiro/erro-conta";
import { comMesAberto, situacaoDoMesDaEmpresa } from "@/lib/financeiro/mes-fechado-server";
import { criarDespesa } from "@/lib/financeiro/nova-despesa-server";
import { gravarRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { principalDoRateio } from "@/lib/financeiro/rateio";
import { diasDoMes, rotuloMes } from "@/lib/financeiro/relacao-contas";
import type { Regime } from "@/lib/folha/calculo";
import {
  configPadrao, itemSigiloso, lerConfig, montarPrevia, msgFolhaAberta, msgJaLancada, rateioDaConta,
  type ConfigFolha, type ContaDaFolha, type ContaManual, type FotoDoColaborador, type JaLancada, type LancadoDaFolha, type PreviaDaFolha,
} from "@/lib/folha/financeiro";
import { categoriaParaGravar, centroCustoParaGravar, ErroRefEmpresa, fornecedorParaGravar } from "@/lib/ref-empresa";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
export interface QuemLanca { id: string; nome: string }

const num = (v: unknown) => Number(v ?? 0);
const cent = (v: unknown) => Math.round(num(v) * 100);

/* ───────── A configuração ───────── */

export async function configDaFolha(empresaId: string, db: Db = prisma): Promise<{ config: ConfigFolha; padrao: ConfigFolha; gravada: boolean; regimeTributario: string | null }> {
  const [categorias, c, fiscal] = await Promise.all([
    db.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, tipo: true, grupo: true, ativo: true } }),
    db.configuracao.findUnique({ where: { empresaId }, select: { folhaFinanceiro: true } }),
    db.empresaFiscal.findUnique({ where: { empresaId }, select: { regimeTributario: true } }),
  ]);
  const regimeTributario = fiscal?.regimeTributario ?? null;
  const padrao = configPadrao(categorias, regimeTributario);
  return { config: lerConfig(c?.folhaFinanceiro, padrao), padrao, gravada: !!c?.folhaFinanceiro, regimeTributario };
}

/** Confere os vínculos (categoria de despesa, centro e fornecedor da empresa) e grava */
export async function salvarConfigDaFolha(empresaId: string, config: ConfigFolha): Promise<void> {
  const { config: atual } = await configDaFolha(empresaId);
  for (const [i, c] of Object.entries(config.itens)) {
    const antes = atual.itens[i as keyof ConfigFolha["itens"]];
    await categoriaParaGravar(c.categoriaId, empresaId, antes.categoriaId, "DESPESA");
    await centroCustoParaGravar(c.centroCustoId, empresaId, antes.centroCustoId);
    await fornecedorParaGravar(c.fornecedorId, empresaId, antes.fornecedorId);
  }
  await categoriaParaGravar(config.categoriaHoraExtraId, empresaId, atual.categoriaHoraExtraId, "DESPESA");
  await categoriaParaGravar(config.categoriaBonusId, empresaId, atual.categoriaBonusId, "DESPESA");
  const folhaFinanceiro = config as unknown as Prisma.InputJsonValue;
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, folhaFinanceiro }, update: { folhaFinanceiro } });
}

/** Os encargos dos modelos ativos, para escolher a guia de cada um */
export async function encargosDaEmpresa(empresaId: string): Promise<string[]> {
  const ms = await prisma.modeloEncargos.findMany({ where: { empresaId, ativo: true }, select: { itens: true }, orderBy: { nome: "asc" } });
  return [...new Set(ms.flatMap((m) => (Array.isArray(m.itens) ? m.itens : []).map((i) => String((i as { nome?: string })?.nome ?? "").trim()).filter(Boolean)))];
}

/* ───────── A foto do mês ───────── */

/**
 * A foto da folha em partes. Nas fotos de antes desta tela os benefícios estão somados e o adicional está junto das horas
 * extras: os benefícios seguem a separação do cadastro de hoje quando a soma é a mesma (senão, vão em Outros benefícios),
 * e só os lançamentos de hora extra e bônus do mês saem do salário.
 */
export async function fotosDaFolha(empresaId: string, competencia: string, db: Db = prisma): Promise<FotoDoColaborador[]> {
  const fs = await db.folhaSnapshot.findMany({ where: { empresaId, competencia }, orderBy: { nome: "asc" } });
  type Detalhe = {
    encargos?: { nome: string; valor: number }[]; lancamentos?: { horasExtras?: number; bonus?: number };
    adicional?: number; horasExtras?: number; beneficios?: FotoDoColaborador["beneficios"]; demitidoNoMes?: boolean; admitidoEm?: string;
  };
  const antigas = fs.filter((f) => !(f.detalhe as Detalhe | null)?.beneficios && num(f.beneficios) > 0).map((f) => f.colaboradorId);
  const cadastro = new Map((antigas.length
    ? await db.colaboradorFolha.findMany({ where: { empresaId, colaboradorId: { in: antigas } }, select: { colaboradorId: true, valeTransporte: true, valeAlimentacao: true, planoSaude: true, outrosBeneficios: true } })
    : []).map((c) => [c.colaboradorId, { vt: num(c.valeTransporte), va: num(c.valeAlimentacao), plano: num(c.planoSaude), outros: num(c.outrosBeneficios) }]));
  return fs.map((f) => {
    const d = (f.detalhe ?? {}) as Detalhe;
    const bonus = num(d.lancamentos?.bonus);
    const horasExtras = d.horasExtras === undefined ? num(d.lancamentos?.horasExtras) : (cent(d.horasExtras) - cent(bonus)) / 100;
    const hoje = cadastro.get(f.colaboradorId);
    const mesma = hoje && cent(hoje.vt) + cent(hoje.va) + cent(hoje.plano) + cent(hoje.outros) === cent(f.beneficios);
    return {
      colaboradorId: f.colaboradorId, nome: f.nome, regime: f.regime as Regime, base: num(f.base),
      adicional: (cent(f.adicionais) - cent(horasExtras) - cent(bonus)) / 100, horasExtras, bonus, descontos: num(f.descontos),
      encargos: (d.encargos ?? []).map((e) => ({ nome: e.nome, valor: num(e.valor) })),
      beneficios: d.beneficios ?? (mesma ? hoje : { vt: 0, va: 0, plano: 0, outros: num(f.beneficios) }),
      custoTotal: num(f.custoTotal), ...(d.demitidoNoMes && { demitido: true }), ...(d.admitidoEm && { admitidoEm: d.admitidoEm }),
    };
  });
}

/* ───────── O que já foi lançado ───────── */

const CONTA = { id: true, numero: true, valorTotal: true, valorPago: true, status: true, fornecedor: true, descricao: true } as const;
type ContaLida = { id: string; numero: string; valorTotal: unknown; valorPago: unknown; status: string; fornecedor: string | null; descricao: string };
const contaDaFolha = (c: ContaLida): ContaDaFolha => ({
  id: c.id, numero: c.numero, nome: c.fornecedor || c.descricao, valor: num(c.valorTotal), status: c.status, paga: num(c.valorPago) > 0 || c.status === "PAGO_TOTAL" || c.status === "PAGO_PARCIAL",
});

async function jaLancadas(empresaId: string, competencia: string, db: Db = prisma): Promise<JaLancada[]> {
  const itens = await db.folhaFinanceiroItem.findMany({
    where: { empresaId, folha: { competencia }, contaPagar: { status: { not: "CANCELADO" } } },
    select: { chave: true, valorFolha: true, contaPagar: { select: CONTA } }, orderBy: { chave: "asc" },
  });
  return itens.flatMap((i) => (i.contaPagar ? [{ chave: i.chave, valorFolha: num(i.valorFolha), conta: contaDaFolha(i.contaPagar) }] : []));
}

/** As contas do mês lançadas à mão: pela competência ou, sem ela, pelo vencimento. Reembolso e comissão fechada não são */
async function contasAMao(empresaId: string, competencia: string): Promise<ContaManual[]> {
  const { de, ate } = diasDoMes(competencia);
  const faixa = { gte: new Date(`${de}T00:00:00.000Z`), lte: new Date(`${ate}T23:59:59.999Z`) };
  const cs = await prisma.contaPagar.findMany({
    where: {
      empresaId, status: { not: "CANCELADO" }, reembolsoTipo: null, despesaCampo: { is: null }, fechamentoLinhas: { none: {} }, folhaItem: { is: null },
      OR: [{ dataCompetencia: faixa }, { dataCompetencia: null, dataVencimento: faixa }],
    },
    select: { ...CONTA, tecnicoId: true, categoriaId: true, categoriaFinanceira: { select: { nome: true } } }, orderBy: { numero: "asc" },
  });
  return cs.map((c) => ({ ...contaDaFolha(c), tecnicoId: c.tecnicoId, categoriaId: c.categoriaId, categoria: c.categoriaFinanceira?.nome ?? null }));
}

export interface TelaDaFolha {
  competencia: string;
  /** A foto do mês existe */
  fechada: boolean;
  /** O mês está fechado no financeiro: nada nasce nele */
  mesFechado: boolean;
  configGravada: boolean;
  previa: PreviaDaFolha;
}

export async function previaDaFolha(empresaId: string, competencia: string): Promise<TelaDaFolha> {
  const [fotos, { config, gravada }, lancadas, manuais, mes] = await Promise.all([
    fotosDaFolha(empresaId, competencia), configDaFolha(empresaId), jaLancadas(empresaId, competencia), contasAMao(empresaId, competencia),
    situacaoDoMesDaEmpresa(empresaId, competencia),
  ]);
  const ids = Object.values(config.itens).flatMap((i) => (i.fornecedorId ? [i.fornecedorId] : []));
  const fornecedores = new Map((ids.length ? await prisma.fornecedor.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } }) : []).map((f) => [f.id, f.nome]));
  return {
    competencia, fechada: fotos.length > 0, mesFechado: mes.fechado, configGravada: gravada,
    previa: montarPrevia({ competencia, fotos, config, fornecedores, lancadas, manuais }),
  };
}

/** O que a folha do mês já tem no financeiro, para o aviso de refazer e de reabrir */
export async function lancadoDaFolha(empresaId: string, competencia: string): Promise<LancadoDaFolha> {
  const contas = (await jaLancadas(empresaId, competencia)).map((l) => l.conta).sort((a, b) => a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
  return { abertas: contas.filter((c) => !c.paga), pagas: contas.filter((c) => c.paga) };
}

/* ───────── Lançar ───────── */

export interface LinhaPedida {
  chave: string;
  descricao: string;
  valor: number;
  vencimento: string;
  competencia: string;
  categoriaId: string | null;
  centroCustoId: string | null;
  fornecedorId: string | null;
}

/** A trava do mês: uma linha por competência, segurada até o fim da gravação */
async function travarFolha(tx: Tx, empresaId: string, competencia: string): Promise<string> {
  await tx.folhaFinanceiro.createMany({ data: [{ empresaId, competencia }], skipDuplicates: true });
  const [linha] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "folha_financeiro" WHERE "empresa_id" = ${empresaId} AND "competencia" = ${competencia} FOR UPDATE`;
  return linha.id;
}

/** Cria as contas marcadas de uma vez: ou todas, ou nenhuma */
export async function lancarFolha(p: { empresaId: string; competencia: string; linhas: readonly LinhaPedida[]; quem: QuemLanca }): Promise<{ contas: ContaDaFolha[]; total: number }> {
  const { empresaId, competencia, quem } = p;
  const { config } = await configDaFolha(empresaId);
  /* Os vínculos, uma vez por cadastro */
  const guardar = <T>(ler: (id: string) => Promise<T>) => {
    const lidos = new Map<string, Promise<T>>();
    return (id: string) => { if (!lidos.has(id)) lidos.set(id, ler(id)); return lidos.get(id)!; };
  };
  const categoria = guardar((id) => categoriaParaGravar(id, empresaId, null, "DESPESA"));
  const centro = guardar((id) => centroCustoParaGravar(id, empresaId));
  const fornecedor = guardar((id) => fornecedorParaGravar(id, empresaId));
  try {
    for (const l of p.linhas) {
      if (l.categoriaId) await categoria(l.categoriaId);
      if (l.centroCustoId) await centro(l.centroCustoId);
      if (l.fornecedorId) await fornecedor(l.fornecedorId);
    }
  } catch (e) {
    if (e instanceof ErroRefEmpresa) throw new ErroConta(400, e.message);
    throw e;
  }
  const contaBancariaId = await contaPadraoDaEmpresa(empresaId);
  const contas = await prisma.$transaction(async (tx) => {
    const folhaId = await travarFolha(tx, empresaId, competencia);
    const fotos = await fotosDaFolha(empresaId, competencia, tx);
    if (!fotos.length) throw new ErroConta(409, msgFolhaAberta(competencia));
    // A prévia lida de novo, já com a trava: a chave precisa existir na folha e não ter conta viva
    const atual = new Map(montarPrevia({ competencia, fotos, config, lancadas: await jaLancadas(empresaId, competencia, tx) }).linhas.map((l) => [l.chave, l]));
    const existem = new Set((await tx.tecnico.findMany({ where: { empresaId, id: { in: fotos.map((f) => f.colaboradorId) } }, select: { id: true } })).map((t) => t.id));
    const criadas: ContaDaFolha[] = [];
    for (const pedida of p.linhas) {
      const l = atual.get(pedida.chave);
      if (!l) throw new ErroConta(409, "A folha mudou depois da prévia. Atualize a tela.");
      if (l.lancada) throw new ErroConta(409, msgJaLancada(l.favorecido || l.descricao, l.lancada.numero));
      const f = pedida.fornecedorId && !l.colaboradorId ? await fornecedor(pedida.fornecedorId) : null;
      const rateio = rateioDaConta({ ...pedida, horasExtras: l.horasExtras, bonus: l.bonus }, config);
      const principal = rateio.length ? principalDoRateio(rateio) : { categoriaId: pedida.categoriaId, centroCustoId: pedida.centroCustoId };
      const c = await criarDespesa(tx, {
        empresaId,
        entrada: {
          fornecedorId: f?.fornecedorId ?? null, favorecido: f?.nome ?? l.favorecido, fornecedorCnpj: f?.documento ?? null,
          tecnicoId: l.colaboradorId && existem.has(l.colaboradorId) ? l.colaboradorId : null,
          descricao: pedida.descricao, valor: pedida.valor, dataVencimento: pedida.vencimento, dataCompetencia: pedida.competencia,
          contaBancariaId, categoriaId: principal.categoriaId, centroCustoId: principal.centroCustoId, criadoPorId: quem.id,
        },
      });
      if (rateio.length) await gravarRateioPagar(tx, { empresaId, contaId: c.id, linhas: rateio });
      const dados = { item: l.item, contaPagarId: c.id, valorFolha: l.valorFolha, sigilosa: itemSigiloso(l.item), lancadoPorId: quem.id, lancadoPorNome: quem.nome, lancadoEm: new Date() };
      await tx.folhaFinanceiroItem.upsert({
        where: { folhaId_chave: { folhaId, chave: l.chave } }, create: { empresaId, folhaId, chave: l.chave, ...dados }, update: dados,
      });
      // A marca fica na conta mesmo depois de cancelada e lançada de novo: por ela, a antiga não reabre em dobro
      await registrarEventoCP({ empresaId, contaPagarId: c.id, tipo: "FOLHA", detalhe: `Folha de ${rotuloMes(competencia).toLowerCase()}`, usuarioId: quem.id }, tx);
      criadas.push(contaDaFolha(c));
    }
    await registrarTrilha({
      empresaId, usuarioId: quem.id, grupo: "FOLHA", acao: "Lançou no financeiro a folha de", nome: rotuloMes(competencia).toLowerCase(),
      mudancas: [`Contas: ${criadas.map((c) => c.numero).join(", ")}`],
    }, tx);
    return criadas;
  }, { timeout: 60_000, maxWait: 10_000 });
  return { contas, total: contas.reduce((s, c) => s + cent(c.valor), 0) / 100 };
}

/* ───────── Reabrir a folha ───────── */

/**
 * Tira a foto do mês, e a folha volta a aceitar mudança. As contas já lançadas ficam; `cancelarAbertas` cancela as que
 * ainda não têm pagamento, para lançar de novo. Conta com pagamento nunca é tocada.
 */
export async function reabrirFolha(p: { empresaId: string; competencia: string; cancelarAbertas: boolean; quem: QuemLanca }): Promise<{ canceladas: ContaDaFolha[]; mantidas: ContaDaFolha[] }> {
  const { empresaId, competencia, quem } = p;
  const mes = rotuloMes(competencia).toLowerCase();
  return prisma.$transaction(async (tx) => {
    const id = await travarFolha(tx, empresaId, competencia);
    const { count } = await tx.folhaSnapshot.deleteMany({ where: { empresaId, competencia } });
    if (!count) throw new ErroConta(409, `A folha de ${mes} não está fechada.`);
    const contas = (await jaLancadas(empresaId, competencia, tx)).map((l) => l.conta);
    const abertas = p.cancelarAbertas ? contas.filter((c) => !c.paga) : [];
    const ids = abertas.map((c) => c.id);
    if (ids.length) {
      const motivo = `Folha de ${mes} reaberta`;
      await comMesAberto(tx, empresaId, { pagar: { id: { in: ids } } }, async () => {
        await exigirSemConciliacao(tx, { empresaId, alvo: { contasPagar: ids }, acao: "cancelar" });
        const r = await tx.contaPagar.updateMany({ where: { id: { in: ids }, empresaId, ...CANCELAVEL }, data: { status: "CANCELADO", motivoCancelamento: motivo } });
        // Um pagamento entrou no meio: nada muda, e a tela mostra a situação nova
        if (r.count !== ids.length) throw new ErroConta(409, "Uma das contas foi paga agora. Atualize a tela.");
        await tx.contaPagarEvento.createMany({ data: ids.map((contaPagarId) => ({ empresaId, contaPagarId, tipo: "CANCELADA", detalhe: motivo, usuarioId: quem.id })) });
      });
    }
    await tx.folhaFinanceiro.update({ where: { id }, data: { reabertaEm: new Date(), reabertaPorNome: quem.nome } });
    await registrarTrilha({
      empresaId, usuarioId: quem.id, grupo: "FOLHA", acao: "Reabriu a folha de", nome: mes,
      mudancas: abertas.length ? [`Contas canceladas: ${abertas.map((c) => c.numero).join(", ")}`] : [],
    }, tx);
    return { canceladas: abertas, mantidas: contas.filter((c) => !ids.includes(c.id)) };
  }, { timeout: 30_000 });
}
