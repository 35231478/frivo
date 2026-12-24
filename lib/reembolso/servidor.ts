/**
 * REEMBOLSO PRONTO PARA PAGAR — lado do banco. Regras puras em lib/reembolso/{config,pagamento,sinais}.ts.
 *
 *  - a configuração da empresa (política + quando reembolsar);
 *  - a CONTA A PAGAR do reembolso, pronta para pagar: favorecido = o colaborador (o cadastro), categoria, centro de
 *    custo, forma (PIX por padrão) e o DESTINO (chave PIX ou conta, com o titular). Sem dados de pagamento: a conta
 *    nasce "incompleta" (não bloqueia);
 *  - o GRUPO: com "junto com o salário" (e "dia da semana"/"a cada N dias"), os reembolsos aprovados do colaborador que
 *    vencem no mesmo dia viram UMA conta (a baixa dela reembolsa todos). Duas aprovações ao mesmo tempo do mesmo
 *    colaborador nunca criam dois grupos (trava por colaborador na transação);
 *  - ANTECIPAR: tira a despesa do grupo para uma conta própria, na data escolhida, com motivo (permissão própria);
 *  - os DADOS DE PAGAMENTO do colaborador, com a trilha mascarada e o aviso ao gestor quando a chave PIX muda.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { proximoNumeroContaPagar } from "@/lib/financeiro-server";
import { agendarPush } from "@/lib/push/eventos";
import { enviarPush, usuariosDaEmpresa } from "@/lib/push/servidor";
import { categoriaFinanceiraDe, descricaoReembolso, descricaoReembolsoGrupo, lerMapa, NOME_CATEGORIA, type CategoriaDespesa } from "@/lib/tecnico/despesas";
import { configPadrao, lerConfig, type Vencimento } from "@/lib/folha/financeiro";
import { temModulo } from "@/lib/modulos/servidor";
import { agrupaReembolsos, diaDoReembolso, lerReembolsoConfig, type ReembolsoConfig } from "@/lib/reembolso/config";
import {
  destinoDoColaborador, mudancasDosDados, paraGravar, resumoDestino, type DadosDoColaborador, type DadosPagamento, type DestinoPagamento,
} from "@/lib/reembolso/pagamento";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { acompanharValorNoRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import type { ComprovantePronto } from "@/lib/financeiro/despesa-campo-conta-server";
import { reembolsoPorPagar } from "@/lib/execucao/corrigir-despesa";
import { ErroMesFechado, comMesAberto, mesFechadoDasContas } from "@/lib/financeiro/mes-fechado-server";

/**
 * O comprovante da despesa na conta do REEMBOLSO (decisão do dono do produto, regra 2): um anexo por despesa, com o
 * MESMO arquivo do cupom (nada é copiado: o armazenamento nunca apaga o que é referenciado). O nome leva o id da
 * despesa, para o anexo acompanhar a despesa quando ela sai do grupo (antecipar).
 */
const prefixoComprovante = (despesaId: string) => `comprovante-despesa-${despesaId}.`;
async function anexarComprovante(tx: Prisma.TransactionClient, p: { empresaId: string; contaId: string; despesaId: string; usuarioId?: string | null; comprovante: ComprovantePronto }) {
  const ext = p.comprovante.nome.split(".").pop() || "jpg";
  // Reaprovar (ou a fila reenviar) nunca anexa duas vezes
  const ja = await tx.contaPagarAnexo.count({ where: { contaPagarId: p.contaId, nome: { startsWith: prefixoComprovante(p.despesaId) } } });
  if (ja) return;
  await tx.contaPagarAnexo.create({
    data: { empresaId: p.empresaId, contaPagarId: p.contaId, ...p.comprovante, nome: `${prefixoComprovante(p.despesaId)}${ext}`, criadoPorId: p.usuarioId ?? null },
    select: { id: true },
  });
}
/** A despesa saiu de uma conta para outra (antecipar): o comprovante dela vai junto */
const moverComprovante = (tx: Prisma.TransactionClient, despesaId: string, de: string, para: string) =>
  tx.contaPagarAnexo.updateMany({ where: { contaPagarId: de, nome: { startsWith: prefixoComprovante(despesaId) } }, data: { contaPagarId: para } });

type Db = Prisma.TransactionClient | typeof prisma;
type Resultado<T> = { ok: true; status: number; dados: T } | { ok: false; status: number; erro: string };
const erro = (status: number, mensagem: string): Resultado<never> => ({ ok: false, status, erro: mensagem });

export type TipoReembolso = "AGRUPADO" | "ANTECIPADO" | "AVULSO";
/** A categoria financeira da conta do grupo quando as despesas são de categorias diferentes */
export const CATEGORIA_GRUPO = "Reembolsos de despesas de campo";

export async function configDaEmpresa(empresaId: string, db: Db = prisma): Promise<ReembolsoConfig> {
  const c = await db.configuracao.findUnique({ where: { empresaId }, select: { reembolsoConfig: true } });
  return lerReembolsoConfig(c?.reembolsoConfig);
}

/** O dia do salário da Folha no financeiro; null = módulo desligado, folha sem configurar ou salário fora das contas a pagar */
export async function vencimentoDoSalario(empresaId: string, db: Db = prisma): Promise<Vencimento | null> {
  const c = await db.configuracao.findUnique({ where: { empresaId }, select: { folhaFinanceiro: true } });
  if (!c?.folhaFinanceiro || !(await temModulo(empresaId, "folha"))) return null;
  const { conta, vencimento } = lerConfig(c.folhaFinanceiro, configPadrao([])).itens.SALARIO;
  return conta ? vencimento : null;
}

export async function salvarConfigReembolso(empresaId: string, cfg: ReembolsoConfig): Promise<Resultado<{ config: ReembolsoConfig }>> {
  if (cfg.centroCustoId && !(await prisma.centroCusto.count({ where: { id: cfg.centroCustoId, empresaId } }))) return erro(400, "Centro de custo inválido. Escolha outro.");
  const json = cfg as unknown as Prisma.InputJsonValue;
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, reembolsoConfig: json }, update: { reembolsoConfig: json } });
  return { ok: true, status: 200, dados: { config: lerReembolsoConfig(json) } };
}

/* ───────── os dados de pagamento do colaborador ───────── */

const SELECT_DADOS = {
  id: true, nome: true, cpf: true, pixTipo: true, pixChave: true, banco: true, agencia: true, conta: true, contaTipo: true, titularNome: true, titularDocumento: true,
} as const;

export async function dadosDoColaborador(empresaId: string, tecnicoId: string, db: Db = prisma): Promise<(DadosDoColaborador & { id: string }) | null> {
  return db.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: SELECT_DADOS });
}

/** Os dados de pagamento + a trilha (para a ficha). Quem chama confere a permissão. */
export async function dadosPagamentoParaFicha(empresaId: string, tecnicoId: string) {
  const [c, trilha] = await Promise.all([
    dadosDoColaborador(empresaId, tecnicoId),
    prisma.colaboradorPagamentoEvento.findMany({ where: { empresaId, tecnicoId }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, criadoEm: true, detalhes: true, pixTrocado: true, usuarioId: true } }),
  ]);
  if (!c) return null;
  const ids = [...new Set(trilha.map((t) => t.usuarioId).filter((x): x is string => !!x))];
  const nomes = new Map((ids.length ? await prisma.usuario.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, nome: true } }) : []).map((u) => [u.id, u.nome]));
  return {
    dados: c, destino: destinoDoColaborador(c),
    trilha: trilha.map((t) => ({ id: t.id, em: t.criadoEm.toISOString(), detalhes: t.detalhes, pixTrocado: t.pixTrocado, por: t.usuarioId ? nomes.get(t.usuarioId) ?? null : null })),
  };
}

/**
 * Grava os dados de pagamento (validados pelo schema), com a TRILHA mascarada. Trocou a chave PIX: avisa o gestor
 * (push "Despesas de campo" para quem aprova). As contas de reembolso ainda abertas do colaborador passam a pagar para o
 * destino novo (e deixam de estar "incompletas" se ele não tinha dados).
 */
export async function salvarDadosPagamento(empresaId: string, tecnicoId: string, usuarioId: string, d: DadosPagamento): Promise<Resultado<{ mudou: boolean; pixTrocado: boolean }>> {
  const antes = await dadosDoColaborador(empresaId, tecnicoId);
  if (!antes) return erro(404, "Colaborador não encontrado. Atualize a página.");
  const novo = paraGravar(d);
  const { detalhes, pixTrocado } = mudancasDosDados(antes, novo);
  if (!detalhes.length) return { ok: true, status: 200, dados: { mudou: false, pixTrocado: false } };
  const cfg = await configDaEmpresa(empresaId);
  const destino = destinoDoColaborador({ ...antes, ...novo }, cfg.formaPagamento);
  await prisma.$transaction(async (tx) => {
    await tx.tecnico.update({ where: { id: tecnicoId }, data: novo });
    await tx.colaboradorPagamentoEvento.create({ data: { empresaId, tecnicoId, usuarioId, detalhes: detalhes.join(" · "), pixTrocado } });
    await tx.contaPagar.updateMany({
      where: { empresaId, tecnicoId, reembolsoTipo: { not: null }, status: { in: ["PENDENTE", "VENCIDO"] }, valorPago: 0 },
      data: { ...camposDoDestino(destino) },
    });
  });
  if (pixTrocado) avisarTrocaDePix(empresaId, tecnicoId, antes.nome);
  return { ok: true, status: 200, dados: { mudou: true, pixTrocado } };
}

/** Push para quem aprova despesas (Financeiro › Fluxo de caixa): a chave PIX do colaborador mudou */
function avisarTrocaDePix(empresaId: string, tecnicoId: string, nome: string) {
  agendarPush(async () => enviarPush({
    empresaId, tipo: "DESPESA", alcance: "escritorio", usuarios: await usuariosDaEmpresa(empresaId), chave: `pix-trocado:${tecnicoId}:${Date.now()}`,
    mensagem: { titulo: "Chave PIX de colaborador trocada", corpo: `${nome}: confira antes do próximo reembolso.`, url: `/colaboradores/${tecnicoId}/editar?secao=pagamento`, tag: `pix-${tecnicoId}`, acao: "Conferir" },
  }));
}

const camposDoDestino = (destino: DestinoPagamento | null) => ({
  // Sem dados, o destino antigo sai da conta: ela não pode continuar pagando para a chave que foi apagada
  pagamentoDestino: destino ? (destino as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
  dadosPagamentoPendentes: !destino,
  formaPagamento: destino ? destino.forma : undefined,
  banco: destino?.conta?.banco ?? null,
});

/* ───────── a conta a pagar do reembolso ───────── */

/** Uma transação por colaborador de cada vez (o grupo nunca nasce duas vezes) */
export async function travarColaborador(tx: Prisma.TransactionClient, empresaId: string, tecnicoId: string) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`reembolso:${empresaId}:${tecnicoId}`}))`;
}

const moeda = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const diaBR = (dia: string) => dia.split("-").reverse().join("/");

/** A categoria financeira de UMA despesa (a escolhida na aprovação vale só para a conta própria; também a da conta
 *  já paga da despesa paga pela empresa, lib/financeiro/despesa-campo-conta-server) */
export async function categoriaDaDespesa(tx: Prisma.TransactionClient, empresaId: string, categoria: CategoriaDespesa, escolhida?: string | null): Promise<string> {
  const [ativas, cfg] = await Promise.all([
    // Plano de categorias: só categorias de despesa (ou ainda sem tipo), nunca grupo
    tx.categoriaFinanceira.findMany({ where: { empresaId, ativo: true, grupo: false, OR: [{ tipo: "DESPESA" }, { tipo: null }] }, select: { id: true, nome: true } }),
    tx.configuracao.findUnique({ where: { empresaId }, select: { despesasCampoCategorias: true } }),
  ]);
  const id = categoriaFinanceiraDe(categoria, { escolhida, mapa: lerMapa(cfg?.despesasCampoCategorias), ativas, padrao: await categoriaPadraoId(tx, empresaId, "DESPESA_CAMPO") });
  if (id) return id;
  return (await tx.categoriaFinanceira.create({ data: { empresaId, nome: NOME_CATEGORIA[categoria], tipo: "DESPESA" }, select: { id: true } })).id;
}
async function categoriaDoGrupo(tx: Prisma.TransactionClient, empresaId: string): Promise<string> {
  // P2 do contas a pagar: categorias diferentes no mesmo dia vão para a categoria padrão "Despesa de campo", se houver
  const padrao = await categoriaPadraoId(tx, empresaId, "DESPESA_CAMPO");
  if (padrao) return padrao;
  const ja = await tx.categoriaFinanceira.findFirst({ where: { empresaId, nome: CATEGORIA_GRUPO, grupo: false }, select: { id: true } });
  return ja?.id ?? (await tx.categoriaFinanceira.create({ data: { empresaId, nome: CATEGORIA_GRUPO, tipo: "DESPESA" }, select: { id: true } })).id;
}

/**
 * Refaz a conta a partir das despesas ligadas a ela: valor, saldo, descrição, a lista das despesas (observação) e a
 * categoria (a de todas, quando é uma só; senão a do grupo). Sem despesas (todas antecipadas): a conta é cancelada.
 */
function refazerConta(tx: Prisma.TransactionClient, empresaId: string, contaId: string, nome: string, semDespesas = "Sem despesas: todas foram antecipadas para contas próprias.") {
  return comMesAberto(tx, empresaId, { pagar: { id: contaId } }, () => refazerContaSemTrava(tx, empresaId, contaId, nome, semDespesas));
}

async function refazerContaSemTrava(tx: Prisma.TransactionClient, empresaId: string, contaId: string, nome: string, semDespesas = "Sem despesas: todas foram antecipadas para contas próprias.") {
  const conta = await tx.contaPagar.findUniqueOrThrow({ where: { id: contaId }, select: { reembolsoTipo: true, categoriaId: true } });
  const ds = await tx.despesaCampo.findMany({
    where: { reembolsoContaId: contaId, empresaId, status: "APROVADA" }, orderBy: [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
    select: { categoria: true, valor: true, data: true, descricao: true, ordemServico: { select: { numero: true, chamadoNumero: true } } },
  });
  if (!ds.length) {
    await tx.contaPagar.update({ where: { id: contaId }, data: { valorTotal: 0, saldoRestante: 0, status: "CANCELADO", observacao: semDespesas } });
    return;
  }
  const total = Math.round(ds.reduce((s, d) => s + Number(d.valor) * 100, 0)) / 100;
  const os = (d: (typeof ds)[number]) => (d.ordemServico ? d.ordemServico.chamadoNumero ?? d.ordemServico.numero : null);
  const linhas = ds.map((d) => [diaBR(chaveDiaCivil(d.data)).slice(0, 5), NOME_CATEGORIA[d.categoria as CategoriaDespesa] ?? d.categoria, moeda(Number(d.valor)), os(d), (d.descricao ?? "").trim() || null].filter(Boolean).join(" · "));
  const descricao = conta.reembolsoTipo === "AGRUPADO"
    ? descricaoReembolsoGrupo(nome, ds.map(os), ds.length)
    : descricaoReembolso({ categoria: ds[0].categoria as CategoriaDespesa, data: chaveDiaCivil(ds[0].data), osNumero: os(ds[0]), descricao: ds[0].descricao });
  let categoriaId = conta.categoriaId;
  if (conta.reembolsoTipo === "AGRUPADO") {
    const cats = [...new Set(await Promise.all(ds.map((d) => categoriaDaDespesa(tx, empresaId, d.categoria as CategoriaDespesa))))];
    categoriaId = cats.length === 1 ? cats[0] : await categoriaDoGrupo(tx, empresaId);
  }
  // Competência = o dia da despesa (a mais recente, no grupo), como a despesa paga pela empresa: sem ela, a DRE punha
  // os gastos de fevereiro no mês do reembolso (o 5º dia útil de março)
  const dataCompetencia = ds[ds.length - 1].data;
  await tx.contaPagar.update({
    where: { id: contaId },
    data: { valorTotal: total, saldoRestante: total, descricao, categoriaId, dataCompetencia, observacao: `Despesas reembolsadas:\n${linhas.join("\n")}`.slice(0, 4000) },
  });
  // Rateio (P3): a conta que alguém rateou acompanha o valor novo, na proporção (e a categoria segue a maior linha)
  await acompanharValorNoRateioPagar(tx, { empresaId, contaId, novoTotal: total });
}

/**
 * O escritório corrigiu uma despesa já aprovada: a conta do reembolso é refeita. A conta só desta despesa segue a
 * categoria nova (a do grupo o `refazerConta` já acerta). false = a conta foi paga no meio: quem chama desfaz tudo.
 * Quem chama já travou o colaborador.
 */
export function recalcularReembolso(tx: Prisma.TransactionClient, p: PedidoRecalculo): Promise<boolean> {
  return comMesAberto(tx, p.empresaId, { pagar: { id: p.contaId } }, () => recalcularSemTrava(tx, p));
}

interface PedidoRecalculo { empresaId: string; contaId: string; tecnicoId: string; categoriaNova: CategoriaDespesa | null }
async function recalcularSemTrava(tx: Prisma.TransactionClient, p: PedidoRecalculo): Promise<boolean> {
  await tx.$queryRaw`SELECT id FROM contas_pagar WHERE id = ${p.contaId} AND empresa_id = ${p.empresaId} FOR UPDATE`;
  const conta = await tx.contaPagar.findFirst({ where: { id: p.contaId, empresaId: p.empresaId }, select: { status: true, valorPago: true, reembolsoTipo: true } });
  if (!conta || !reembolsoPorPagar({ status: conta.status, pago: Number(conta.valorPago) })) return false;
  if (p.categoriaNova && conta.reembolsoTipo !== "AGRUPADO") {
    await tx.contaPagar.update({ where: { id: p.contaId }, data: { categoriaId: await categoriaDaDespesa(tx, p.empresaId, p.categoriaNova) } });
  }
  const t = await tx.tecnico.findFirst({ where: { id: p.tecnicoId, empresaId: p.empresaId }, select: { nome: true } });
  await refazerConta(tx, p.empresaId, p.contaId, t?.nome ?? "Colaborador");
  return true;
}

/** A conta aberta do grupo do colaborador naquele dia (não paga, nem em parte). A de um mês fechado não recebe mais despesa */
async function grupoAberto(db: Prisma.TransactionClient | typeof prisma, empresaId: string, tecnicoId: string, dia: string) {
  const contas = await db.contaPagar.findMany({
    where: { empresaId, tecnicoId, reembolsoTipo: "AGRUPADO", status: "PENDENTE", valorPago: 0, dataVencimento: diaCivilDeChave(dia)! },
    select: { id: true, numero: true, valorTotal: true, _count: { select: { despesasReembolso: true } } },
  });
  if (!contas.length) return null;
  const fechadas = await mesFechadoDasContas(empresaId, "pagar", contas.map((c) => c.id), db);
  return contas.find((c) => !fechadas.has(c.id)) ?? null;
}

/** Cria a conta do reembolso (sem valor: o `refazerConta` acerta depois de ligar as despesas) */
async function novaConta(tx: Prisma.TransactionClient, empresaId: string, t: DadosDoColaborador & { id: string }, op: { tipo: TipoReembolso; dia: string; categoriaId: string; cfg: ReembolsoConfig }) {
  const destino = destinoDoColaborador(t, op.cfg.formaPagamento);
  const centro = op.cfg.centroCustoId && (await tx.centroCusto.count({ where: { id: op.cfg.centroCustoId, empresaId } })) ? op.cfg.centroCustoId : null;
  return tx.contaPagar.create({
    data: {
      empresaId, numero: await proximoNumeroContaPagar(empresaId, tx), fornecedor: t.nome, tecnicoId: t.id,
      descricao: "Reembolso – despesas de campo", valorTotal: 0, valorPago: 0, saldoRestante: 0, status: "PENDENTE",
      dataVencimento: diaCivilDeChave(op.dia)!, categoriaId: op.categoriaId, centroCustoId: centro, reembolsoTipo: op.tipo,
      ...camposDoDestino(destino), formaPagamento: destino?.forma ?? op.cfg.formaPagamento,
      contaBancariaId: await contaPadraoDaEmpresa(empresaId, tx),
    },
    select: { id: true, numero: true },
  });
}

export interface ReembolsoDaAprovacao { contaPagarId: string; numero: string; dia: string; tipo: TipoReembolso; semDadosPagamento: boolean; destino: string }

/**
 * Liga a despesa (já APROVADA, do bolso, dentro da transação da aprovação) à conta do reembolso:
 *  - antecipar: conta própria na data escolhida;
 *  - "na aprovação": conta própria hoje;
 *  - senão: a conta do GRUPO do colaborador no dia do reembolso (cria se não houver).
 */
export async function ligarAoReembolso(tx: Prisma.TransactionClient, p: {
  empresaId: string; despesaId: string; tecnicoId: string; categoria: CategoriaDespesa; categoriaEscolhida?: string | null;
  antecipar?: { dia: string; motivo: string; usuarioId: string } | null; hoje?: string;
  /** O comprovante da despesa (lido fora da transação), anexado à conta do reembolso */
  comprovante?: ComprovantePronto | null; usuarioId?: string | null;
}): Promise<ReembolsoDaAprovacao> {
  await travarColaborador(tx, p.empresaId, p.tecnicoId);
  const cfg = await configDaEmpresa(p.empresaId, tx);
  const t = (await dadosDoColaborador(p.empresaId, p.tecnicoId, tx))!;
  const hoje = p.hoje ?? chaveHojeBR();
  let conta: { id: string; numero: string };
  let tipo: TipoReembolso, dia: string;
  if (p.antecipar || !agrupaReembolsos(cfg)) {
    tipo = p.antecipar ? "ANTECIPADO" : "AVULSO";
    dia = p.antecipar?.dia ?? hoje;
    conta = await novaConta(tx, p.empresaId, t, { tipo, dia, categoriaId: await categoriaDaDespesa(tx, p.empresaId, p.categoria, p.categoriaEscolhida), cfg });
  } else {
    tipo = "AGRUPADO";
    dia = diaDoReembolso(cfg, hoje, await vencimentoDoSalario(p.empresaId, tx));
    const ja = await grupoAberto(tx, p.empresaId, p.tecnicoId, dia);
    conta = ja ? await tx.contaPagar.findUniqueOrThrow({ where: { id: ja.id }, select: { id: true, numero: true } })
      : await novaConta(tx, p.empresaId, t, { tipo, dia, categoriaId: await categoriaDaDespesa(tx, p.empresaId, p.categoria), cfg });
  }
  await tx.despesaCampo.update({
    where: { id: p.despesaId },
    data: { reembolsoContaId: conta.id, ...(p.antecipar && { antecipadaEm: new Date(), antecipadaPorId: p.antecipar.usuarioId, antecipacaoMotivo: p.antecipar.motivo }) },
  });
  if (p.antecipar) await trilhaAntecipacao(tx, p.empresaId, p.despesaId, p.antecipar);
  if (p.comprovante) await anexarComprovante(tx, { empresaId: p.empresaId, contaId: conta.id, despesaId: p.despesaId, usuarioId: p.usuarioId ?? p.antecipar?.usuarioId, comprovante: p.comprovante });
  await refazerConta(tx, p.empresaId, conta.id, t.nome);
  const destino = destinoDoColaborador(t, cfg.formaPagamento);
  return { contaPagarId: conta.id, numero: conta.numero, dia, tipo, semDadosPagamento: !destino, destino: resumoDestino(destino) };
}

async function trilhaAntecipacao(tx: Prisma.TransactionClient, empresaId: string, despesaId: string, a: { dia: string; motivo: string; usuarioId: string }) {
  const d = await tx.despesaCampo.findUniqueOrThrow({ where: { id: despesaId }, select: { clientId: true, tecnicoId: true } });
  await tx.despesaCampoHistorico.create({ data: { empresaId, despesaId, clientId: d.clientId, tecnicoId: d.tecnicoId, usuarioId: a.usuarioId, acao: "ANTECIPADA", detalhes: `Reembolso antecipado para ${diaBR(a.dia)}: ${a.motivo}` } });
}

export const MSG_ANTECIPAR_PAGA = "A conta deste reembolso já foi paga (ou paga em parte): não dá mais para antecipar.";
export const MSG_ANTECIPAR_ANTIGA = "Esta despesa foi aprovada antes do reembolso agrupado: ajuste o vencimento direto na conta a pagar.";
export const MSG_ANTECIPAR_ATRASADA = "O dia previsto deste reembolso já passou: pague a conta ou ajuste o vencimento em Contas a pagar.";
export const MSG_ANTECIPAR_MUDOU = "A despesa mudou enquanto a tela estava aberta. Abra de novo.";
export const MSG_ANTECIPAR_DATA = "Para antecipar, escolha uma data entre hoje e o dia previsto do reembolso.";

/**
 * ANTECIPAR um reembolso já aprovado (conta ainda não paga): sai do grupo para uma conta própria na data escolhida;
 * a conta própria (avulsa ou já antecipada) só muda de data. Motivo obrigatório; fica na trilha da despesa.
 */
export async function anteciparReembolso(empresaId: string, despesaId: string, usuarioId: string, a: { dia: string; motivo: string }, hoje: string = chaveHojeBR()): Promise<Resultado<ReembolsoDaAprovacao>> {
  const d = await prisma.despesaCampo.findFirst({ where: { id: despesaId, empresaId }, select: { status: true, pagamento: true, tecnicoId: true, categoria: true, contaPagarId: true, reembolsoContaId: true } });
  if (!d) return erro(404, "Despesa não encontrada. Atualize a página.");
  if (d.status !== "APROVADA" || d.pagamento !== "PROPRIO") return erro(409, "Só o reembolso de uma despesa aprovada (do bolso) pode ser antecipado.");
  if (!d.reembolsoContaId) return erro(409, d.contaPagarId ? MSG_ANTECIPAR_ANTIGA : "Esta despesa não tem conta de reembolso.");
  if (a.dia < hoje) return erro(400, MSG_ANTECIPAR_DATA);
  return prisma.$transaction(async (tx): Promise<Resultado<ReembolsoDaAprovacao>> => {
    await travarColaborador(tx, empresaId, d.tecnicoId);
    // Relida depois da trava: no segundo clique, a despesa já está na conta própria (com a conta lida antes, ele criava
    // outra conta com o mesmo valor, e a primeira ficava a pagar sem despesa nenhuma)
    const agora = await tx.despesaCampo.findFirst({ where: { id: despesaId, empresaId }, select: { status: true, reembolsoContaId: true } });
    if (agora?.status !== "APROVADA" || !agora.reembolsoContaId) return erro(409, MSG_ANTECIPAR_MUDOU);
    const conta = await tx.contaPagar.findFirstOrThrow({ where: { id: agora.reembolsoContaId, empresaId }, select: { id: true, numero: true, status: true, valorPago: true, reembolsoTipo: true, dataVencimento: true } });
    if (!reembolsoPorPagar({ status: conta.status, pago: Number(conta.valorPago) })) return erro(409, MSG_ANTECIPAR_PAGA);
    const previsto = conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : null;
    if (previsto && previsto < hoje) return erro(409, MSG_ANTECIPAR_ATRASADA);
    if (previsto && a.dia > previsto) return erro(400, MSG_ANTECIPAR_DATA);
    const t = (await dadosDoColaborador(empresaId, d.tecnicoId, tx))!;
    const cfg = await configDaEmpresa(empresaId, tx);
    const marca = { antecipadaEm: new Date(), antecipadaPorId: usuarioId, antecipacaoMotivo: a.motivo };
    if (conta.reembolsoTipo !== "AGRUPADO") {
      // a conta já é só desta despesa: muda a data
      await comMesAberto(tx, empresaId, { pagar: { id: conta.id } }, () =>
        tx.contaPagar.update({ where: { id: conta.id }, data: { dataVencimento: diaCivilDeChave(a.dia)!, reembolsoTipo: "ANTECIPADO" } }));
      await tx.despesaCampo.update({ where: { id: despesaId }, data: marca });
      await trilhaAntecipacao(tx, empresaId, despesaId, { ...a, usuarioId });
      const destino = destinoDoColaborador(t, cfg.formaPagamento);
      return { ok: true, status: 200, dados: { contaPagarId: conta.id, numero: conta.numero, dia: a.dia, tipo: "ANTECIPADO", semDadosPagamento: !destino, destino: resumoDestino(destino) } };
    }
    const nova = await novaConta(tx, empresaId, t, { tipo: "ANTECIPADO", dia: a.dia, categoriaId: await categoriaDaDespesa(tx, empresaId, d.categoria as CategoriaDespesa), cfg });
    await tx.despesaCampo.update({ where: { id: despesaId }, data: { reembolsoContaId: nova.id, ...marca } });
    await moverComprovante(tx, despesaId, conta.id, nova.id);
    await trilhaAntecipacao(tx, empresaId, despesaId, { ...a, usuarioId });
    await refazerConta(tx, empresaId, nova.id, t.nome);
    await refazerConta(tx, empresaId, conta.id, t.nome);
    const destino = destinoDoColaborador(t, cfg.formaPagamento);
    return { ok: true, status: 200, dados: { contaPagarId: nova.id, numero: nova.numero, dia: a.dia, tipo: "ANTECIPADO", semDadosPagamento: !destino, destino: resumoDestino(destino) } };
  }).catch((e) => { if (e instanceof ErroMesFechado) return erro(e.status, e.message); throw e; });
}

/** A previsão que a aprovação mostra antes do clique: o dia, a conta do grupo que já existe e para onde vai */
export async function previaDoReembolso(empresaId: string, tecnicoId: string, hoje: string = chaveHojeBR()) {
  const [cfg, t] = await Promise.all([configDaEmpresa(empresaId), dadosDoColaborador(empresaId, tecnicoId)]);
  if (!t) return null;
  const agrupa = agrupaReembolsos(cfg);
  const dia = diaDoReembolso(cfg, hoje, await vencimentoDoSalario(empresaId));
  const grupo = agrupa ? await grupoAberto(prisma, empresaId, tecnicoId, dia) : null;
  const destino = destinoDoColaborador(t, cfg.formaPagamento);
  return {
    quando: cfg.quando, dia, agrupa, destino: resumoDestino(destino), semDadosPagamento: !destino,
    grupo: grupo ? { id: grupo.id, numero: grupo.numero, valor: Number(grupo.valorTotal), despesas: grupo._count.despesasReembolso } : null,
  };
}

/**
 * Desaprovar ou excluir (regra 3 da decisão de 12/12): a despesa — já desligada da conta, ou excluída, dentro da
 * transação — sai do reembolso.
 * O comprovante dela sai da conta, e a conta é refeita com as outras despesas, ou cancelada (com o motivo e o evento),
 * se era a única. Quem chama já travou o colaborador e estornou o pagamento, se a conta estava paga.
 */
export async function tirarDoReembolso(tx: Prisma.TransactionClient, p: { empresaId: string; despesaId: string; contaId: string; tecnicoId: string; motivo: string; usuarioId: string }): Promise<{ cancelada: boolean }> {
  await tx.contaPagarAnexo.deleteMany({ where: { contaPagarId: p.contaId, empresaId: p.empresaId, nome: { startsWith: `comprovante-despesa-${p.despesaId}.` } } });
  const t = await tx.tecnico.findFirst({ where: { id: p.tecnicoId, empresaId: p.empresaId }, select: { nome: true } });
  // O motivo vem pronto ("Despesa de campo desaprovada: …" ou "… excluída: …")
  const motivo = p.motivo.slice(0, 500);
  await refazerConta(tx, p.empresaId, p.contaId, t?.nome ?? "Colaborador", `Sem despesas: ${motivo}`);
  const c = await tx.contaPagar.findUniqueOrThrow({ where: { id: p.contaId }, select: { status: true } });
  if (c.status !== "CANCELADO") return { cancelada: false };
  await tx.contaPagar.update({ where: { id: p.contaId }, data: { motivoCancelamento: motivo } });
  await tx.contaPagarEvento.create({ data: { empresaId: p.empresaId, contaPagarId: p.contaId, tipo: "CANCELADA", detalhe: motivo, usuarioId: p.usuarioId } });
  return { cancelada: true };
}
