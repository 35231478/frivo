/**
 * Licitações de ponta a ponta — a FICHA da licitação no servidor: planilha de custos e BDI, proposta, habilitação,
 * lances, os achados da leitura do edital (aceitar, descartar, desfazer), a ata com o saldo e os pedidos, o órgão no
 * cadastro de clientes e o contrato. Tudo filtrado pela empresa da sessão e pela licitação.
 *
 *  - Nada da leitura do edital vale sem a pessoa aceitar: aceitar cria a data, a exigência ou a linha da planilha e
 *    guarda o destino; desfazer apaga o que o aceitar criou (se ainda não foi usado) e o achado volta a sugerido.
 *  - Pedido da ata só na licitação ganha; a quantidade não passa do saldo de cada linha (conferido na transação).
 *  - A linha com pedido não se exclui, e a quantidade dela não fica abaixo do consumido.
 *  - Cliente, contrato e documento escolhidos são sempre conferidos na empresa (id de outra empresa: 404).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, inicioHojeBR } from "@/lib/fuso";
import { buscarLicitacao, ErroLicitacao, pessoasDaEmpresa, type LicitacaoLinha } from "@/lib/licitacoes/servidor";
import { quandoDe } from "@/lib/licitacoes/datas";
import {
  bdiDe, calcularPlanilha, lanceDiantePiso, propostaDe, repartirValorFinal, saldoDasLinhas,
  type Bdi, type ItemInput, type Proposta, type TotaisPlanilha,
} from "@/lib/licitacoes/planilha";
import {
  grupoDaExigencia, situacaoExigencia, sugerirTipoDocumento,
  type ExigenciaInput, type SituacaoExigencia,
} from "@/lib/licitacoes/habilitacao";
import { bloqueioDoAchado, detalheDe, origemDoAchado, type DetalheAchado, type SituacaoAchado, type TipoAchado } from "@/lib/licitacoes/leitura";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { valorDaTrilha } from "@/lib/auditoria/trilha";
import { totalDaConta } from "@/lib/arredondar";

type Tx = Prisma.TransactionClient;
const num = (d: Prisma.Decimal | null | undefined) => (d == null ? null : Number(d));
const MSG_SO_GANHA = "Só a licitação ganha tem ata e pedidos.";
/** O aviso antes do vencimento da ata (a data "Ata vence em 30 dias") */
export const AVISO_ATA_DIAS = 30;
export const DESCRICAO_AVISO_ATA = "Ata vence em 30 dias";

// ---------------------------------------------------------------------------------------------------------------
// Leitura

export interface ItemDaFicha {
  id: string; lote: string | null; numero: string | null; descricao: string; unidade: string | null; quantidade: number;
  custoUnitario: number | null; precoReferencia: number | null; precoFinal: number | null; pagina: number | null; trecho: string | null;
  preco: number | null; total: number | null; acimaDaReferencia: boolean;
  consumido: number; saldo: number; valorSaldo: number | null; percentualUsado: number;
}
export interface ExigenciaDaFicha {
  id: string; descricao: string; grupo: string; tipoDocumento: string | null; documentoId: string | null; conferidaEm: string | null;
  pagina: number | null; trecho: string | null; situacao: SituacaoExigencia; documento: { id: string; nome: string; validoAte: string | null } | null;
}
export interface LanceDaFicha { id: string; valor: number; quando: string; nosso: boolean; licitante: string | null; observacao: string | null; abaixoDoPiso: boolean }
export interface AchadoDaFicha {
  id: string; tipo: TipoAchado; texto: string; detalhe: DetalheAchado; pagina: number | null; trecho: string | null;
  situacao: SituacaoAchado; bloqueio: string | null; origem: string;
}
export interface PedidoDaFicha { id: string; numero: string; data: string; observacao: string | null; valor: number; itens: { itemId: string; descricao: string; unidade: string | null; quantidade: number; valor: number | null }[] }

export interface FichaLicitacao {
  licitacao: LicitacaoLinha & {
    clienteId: string | null; contratoId: string | null; resumo: string | null; leituraEm: string | null;
    ataNumero: string | null; ataAssinadaEm: string | null; ataValidaAte: string | null;
  };
  bdi: Bdi;
  proposta: Proposta;
  totais: Omit<TotaisPlanilha, "linhas">;
  itens: ItemDaFicha[];
  exigencias: ExigenciaDaFicha[];
  lances: LanceDaFicha[];
  achados: AchadoDaFicha[];
  pedidos: PedidoDaFicha[];
  cliente: { id: string; nome: string; orgaoPublico: boolean } | null;
  contrato: { id: string; numero: string } | null;
  obra: { id: string; numero: string; titulo: string } | null;
  /** Os documentos atuais da empresa (para ligar à exigência); vazio sem o módulo ou a permissão */
  documentos: { id: string; nome: string; tipo: string; validoAte: string | null }[];
  pessoas: { id: string; nome: string }[];
}

async function cartao(empresaId: string, id: string) {
  const l = await prisma.licitacao.findFirst({ where: { id, empresaId }, select: { id: true, etapa: true, sessaoEm: true, resumo: true, bdi: true, clienteId: true, valorProposta: true } });
  if (!l) throw new ErroLicitacao("Licitação não encontrada. Atualize a página.", 404);
  return l;
}

/** O consumo dos pedidos por linha */
async function consumoPorLinha(db: Tx | typeof prisma, empresaId: string, licitacaoId: string): Promise<Map<string, number>> {
  const g = await db.licitacaoPedidoItem.groupBy({
    by: ["itemId"], where: { empresaId, pedido: { licitacaoId } }, _sum: { quantidade: true },
  });
  return new Map(g.map((x) => [x.itemId, Number(x._sum.quantidade ?? 0)]));
}

/** A ficha inteira. `documentos`: a pessoa vê os documentos da empresa (módulo e permissão) */
export async function fichaDaLicitacao(empresaId: string, id: string, op: { documentos?: boolean; agora?: Date } = {}): Promise<FichaLicitacao | null> {
  const linha = await buscarLicitacao(empresaId, id);
  if (!linha) return null;
  const agora = op.agora ?? new Date();
  const [l, itens, exigencias, lances, achados, pedidos, consumo, docs, pessoas] = await Promise.all([
    prisma.licitacao.findFirstOrThrow({
      where: { id, empresaId },
      select: { clienteId: true, contratoId: true, projetoId: true, resumo: true, leituraEm: true, bdi: true, proposta: true, ataNumero: true, ataAssinadaEm: true, ataValidaAte: true },
    }),
    prisma.licitacaoItem.findMany({ where: { empresaId, licitacaoId: id }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] }),
    prisma.licitacaoExigencia.findMany({ where: { empresaId, licitacaoId: id }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] }),
    prisma.licitacaoLance.findMany({ where: { empresaId, licitacaoId: id }, orderBy: [{ quando: "desc" }, { criadoEm: "desc" }] }),
    prisma.licitacaoAchado.findMany({ where: { empresaId, licitacaoId: id }, orderBy: [{ ordem: "asc" }] }),
    prisma.licitacaoPedido.findMany({ where: { empresaId, licitacaoId: id }, orderBy: [{ data: "desc" }, { criadoEm: "desc" }], include: { itens: true } }),
    consumoPorLinha(prisma, empresaId, id),
    op.documentos
      ? prisma.documentoEmpresa.findMany({ where: { empresaId }, select: { id: true, tipo: true, nome: true, validoAte: true, substituidoPorId: true }, orderBy: { criadoEm: "desc" } })
      : Promise.resolve([]),
    pessoasDaEmpresa(empresaId),
  ]);
  const bdi = bdiDe(l.bdi);
  const linhasPlanilha = itens.map((i) => ({ id: i.id, quantidade: Number(i.quantidade), custoUnitario: num(i.custoUnitario), precoReferencia: num(i.precoReferencia), precoFinal: num(i.precoFinal) }));
  const { linhas: calc, ...totais } = calcularPlanilha(linhasPlanilha, bdi);
  const porId = new Map(calc.map((c) => [c.id, c]));
  const saldos = new Map(saldoDasLinhas(linhasPlanilha.map((x) => ({ ...x, precoFinal: x.precoFinal ?? null, precoProposta: porId.get(x.id)?.preco ?? null })), consumo).map((s) => [s.id, s]));
  const docsParaExigencia = docs.map((d) => ({ id: d.id, tipo: d.tipo, nome: d.nome, validoAte: d.validoAte, substituido: !!d.substituidoPorId }));
  const itemPorId = new Map(itens.map((i) => [i.id, i]));

  const [cliente, contrato, obra] = await Promise.all([
    l.clienteId ? prisma.cliente.findFirst({ where: { id: l.clienteId, empresaId }, select: { id: true, nome: true, nomeFantasia: true, orgaoPublico: true } }) : null,
    l.contratoId ? prisma.contrato.findFirst({ where: { id: l.contratoId, empresaId }, select: { id: true, numero: true } }) : null,
    l.projetoId ? prisma.projeto.findFirst({ where: { id: l.projetoId, empresaId }, select: { id: true, numero: true, titulo: true } }) : null,
  ]);

  return {
    licitacao: {
      ...linha, clienteId: cliente?.id ?? null, contratoId: contrato?.id ?? null, resumo: l.resumo,
      leituraEm: l.leituraEm ? l.leituraEm.toISOString() : null, ataNumero: l.ataNumero,
      ataAssinadaEm: l.ataAssinadaEm ? chaveDiaCivil(l.ataAssinadaEm) : null, ataValidaAte: l.ataValidaAte ? chaveDiaCivil(l.ataValidaAte) : null,
    },
    bdi, proposta: propostaDe(l.proposta), totais,
    itens: itens.map((i): ItemDaFicha => {
      const c = porId.get(i.id)!;
      const s = saldos.get(i.id)!;
      return {
        id: i.id, lote: i.lote, numero: i.numero, descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade),
        custoUnitario: num(i.custoUnitario), precoReferencia: num(i.precoReferencia), precoFinal: num(i.precoFinal), pagina: i.pagina, trecho: i.trecho,
        preco: c.preco, total: c.total, acimaDaReferencia: c.acimaDaReferencia,
        consumido: s.consumido, saldo: s.saldo, valorSaldo: s.valorSaldo, percentualUsado: s.percentualUsado,
      };
    }),
    exigencias: exigencias.map((e): ExigenciaDaFicha => {
      const r = situacaoExigencia(e, docsParaExigencia, linha.sessaoEm, agora);
      return {
        id: e.id, descricao: e.descricao, grupo: grupoDaExigencia(e.tipoDocumento, e.grupo), tipoDocumento: e.tipoDocumento, documentoId: e.documentoId,
        conferidaEm: e.conferidaEm ? e.conferidaEm.toISOString() : null, pagina: e.pagina, trecho: e.trecho, situacao: r.situacao,
        documento: r.documento ? { id: r.documento.id, nome: r.documento.nome, validoAte: r.documento.validoAte ? chaveDiaCivil(r.documento.validoAte) : null } : null,
      };
    }),
    lances: lances.map((x) => ({
      id: x.id, valor: Number(x.valor), quando: x.quando.toISOString(), nosso: x.nosso, licitante: x.licitante, observacao: x.observacao,
      abaixoDoPiso: x.nosso && lanceDiantePiso(Number(x.valor), totais).abaixoDoPiso,
    })),
    achados: achados.map((a) => {
      const detalhe = detalheDe(a.detalhe);
      return {
        id: a.id, tipo: a.tipo as TipoAchado, texto: a.texto, detalhe, pagina: a.pagina, trecho: a.trecho, situacao: a.situacao as SituacaoAchado,
        bloqueio: a.situacao === "SUGERIDO" ? bloqueioDoAchado(a.tipo, detalhe) : null, origem: origemDoAchado(a.pagina, a.trecho),
      };
    }),
    pedidos: pedidos.map((p) => {
      const linhas = p.itens.map((pi) => {
        const it = itemPorId.get(pi.itemId);
        const preco = saldos.get(pi.itemId)?.preco ?? null;
        const q = Number(pi.quantidade);
        return { itemId: pi.itemId, descricao: it?.descricao ?? "", unidade: it?.unidade ?? null, quantidade: q, valor: preco == null ? null : totalDaConta(q, preco) };
      });
      return { id: p.id, numero: p.numero, data: chaveDiaCivil(p.data), observacao: p.observacao, itens: linhas, valor: Math.round(linhas.reduce((s, x) => s + (x.valor ?? 0), 0) * 100) / 100 };
    }),
    cliente: cliente ? { id: cliente.id, nome: cliente.nomeFantasia || cliente.nome, orgaoPublico: cliente.orgaoPublico } : null,
    contrato,
    obra,
    documentos: docsParaExigencia.filter((d) => !d.substituido).map((d) => ({ id: d.id, nome: d.nome, tipo: d.tipo, validoAte: d.validoAte ? chaveDiaCivil(d.validoAte) : null })),
    pessoas,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Planilha, BDI e proposta

async function proximaOrdem(db: Tx | typeof prisma, modelo: "item" | "exigencia", licitacaoId: string): Promise<number> {
  const r = modelo === "item"
    ? await db.licitacaoItem.aggregate({ where: { licitacaoId }, _max: { ordem: true } })
    : await db.licitacaoExigencia.aggregate({ where: { licitacaoId }, _max: { ordem: true } });
  return (r._max.ordem ?? -1) + 1;
}

const dadosItem = (d: ItemInput) => ({
  lote: d.lote, numero: d.numero, descricao: d.descricao, unidade: d.unidade, quantidade: d.quantidade ?? 1,
  custoUnitario: d.custoUnitario, precoReferencia: d.precoReferencia,
});

export async function criarItem(empresaId: string, usuarioId: string | null, licitacaoId: string, d: ItemInput, origem?: { pagina: number | null; trecho: string | null }, tx?: Tx): Promise<{ id: string }> {
  const db = tx ?? prisma;
  if (!tx) await cartao(empresaId, licitacaoId);
  return db.licitacaoItem.create({
    data: { empresaId, licitacaoId, criadoPorId: usuarioId, ordem: await proximaOrdem(db, "item", licitacaoId), ...dadosItem(d), pagina: origem?.pagina ?? null, trecho: origem?.trecho ?? null },
    select: { id: true },
  });
}

async function itemDaLicitacao(db: Tx | typeof prisma, empresaId: string, licitacaoId: string, itemId: string) {
  const i = await db.licitacaoItem.findFirst({ where: { id: itemId, licitacaoId, empresaId }, select: { id: true } });
  if (!i) throw new ErroLicitacao("Item não encontrado. Atualize a página.", 404);
}

export async function editarItem(empresaId: string, licitacaoId: string, itemId: string, d: ItemInput): Promise<void> {
  await itemDaLicitacao(prisma, empresaId, licitacaoId, itemId);
  const consumido = (await consumoPorLinha(prisma, empresaId, licitacaoId)).get(itemId) ?? 0;
  if ((d.quantidade ?? 1) < consumido) throw new ErroLicitacao("Quantidade abaixo do que os pedidos já usaram.", 409, { quantidade: `Mínimo ${String(consumido).replace(".", ",")}.` });
  await prisma.licitacaoItem.updateMany({ where: { id: itemId, licitacaoId, empresaId }, data: dadosItem(d) });
}

export async function excluirItem(empresaId: string, licitacaoId: string, itemId: string): Promise<void> {
  await itemDaLicitacao(prisma, empresaId, licitacaoId, itemId);
  if (await prisma.licitacaoPedidoItem.count({ where: { empresaId, itemId } })) throw new ErroLicitacao("O item já tem pedido na ata. Exclua o pedido antes.", 409);
  await prisma.$transaction([
    prisma.licitacaoItem.deleteMany({ where: { id: itemId, licitacaoId, empresaId } }),
    // o achado que criou a linha volta a sugerido
    prisma.licitacaoAchado.updateMany({ where: { empresaId, licitacaoId, destinoId: itemId }, data: { situacao: "SUGERIDO", destinoId: null, revisadoEm: null, revisadoPorId: null } }),
  ]);
}

export async function salvarPrecoFinal(empresaId: string, licitacaoId: string, itemId: string, precoFinal: number | null): Promise<void> {
  await itemDaLicitacao(prisma, empresaId, licitacaoId, itemId);
  await prisma.licitacaoItem.updateMany({ where: { id: itemId, licitacaoId, empresaId }, data: { precoFinal } });
}

export async function salvarBdi(empresaId: string, licitacaoId: string, bdi: Bdi): Promise<void> {
  await cartao(empresaId, licitacaoId);
  await prisma.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { bdi: bdi as unknown as Prisma.InputJsonValue } });
}

export async function salvarProposta(empresaId: string, licitacaoId: string, p: Proposta): Promise<void> {
  await cartao(empresaId, licitacaoId);
  await prisma.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { proposta: p as unknown as Prisma.InputJsonValue } });
}

/** O total da planilha vira a "Nossa proposta" do cartão */
export async function usarTotalComoProposta(empresaId: string, licitacaoId: string): Promise<{ valorProposta: number }> {
  const f = await fichaDaLicitacao(empresaId, licitacaoId);
  if (!f) throw new ErroLicitacao("Licitação não encontrada. Atualize a página.", 404);
  if (!f.itens.length || f.totais.semCusto) throw new ErroLicitacao("Informe o custo de todas as linhas antes.", 409);
  await prisma.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { valorProposta: f.totais.proposta } });
  return { valorProposta: f.totais.proposta };
}

// ---------------------------------------------------------------------------------------------------------------
// Habilitação

async function conferirDocumento(empresaId: string, documentoId: string | null) {
  if (documentoId && !(await prisma.documentoEmpresa.findFirst({ where: { id: documentoId, empresaId }, select: { id: true } }))) {
    throw new ErroLicitacao("Documento não encontrado. Atualize a página.", 404, { documentoId: "Escolha um documento da empresa." });
  }
}

export async function criarExigencia(empresaId: string, licitacaoId: string, d: ExigenciaInput, origem?: { pagina: number | null; trecho: string | null }, tx?: Tx): Promise<{ id: string }> {
  const db = tx ?? prisma;
  if (!tx) { await cartao(empresaId, licitacaoId); await conferirDocumento(empresaId, d.documentoId); }
  const tipo = d.tipoDocumento ?? sugerirTipoDocumento(d.descricao);
  return db.licitacaoExigencia.create({
    data: {
      empresaId, licitacaoId, ordem: await proximaOrdem(db, "exigencia", licitacaoId), descricao: d.descricao, tipoDocumento: tipo,
      grupo: grupoDaExigencia(tipo, d.grupo), documentoId: d.documentoId, pagina: origem?.pagina ?? null, trecho: origem?.trecho ?? null,
    },
    select: { id: true },
  });
}

async function exigenciaDaLicitacao(empresaId: string, licitacaoId: string, id: string) {
  const e = await prisma.licitacaoExigencia.findFirst({ where: { id, licitacaoId, empresaId }, select: { id: true } });
  if (!e) throw new ErroLicitacao("Exigência não encontrada. Atualize a página.", 404);
}

export async function editarExigencia(empresaId: string, licitacaoId: string, id: string, d: ExigenciaInput): Promise<void> {
  await exigenciaDaLicitacao(empresaId, licitacaoId, id);
  await conferirDocumento(empresaId, d.documentoId);
  await prisma.licitacaoExigencia.updateMany({
    where: { id, licitacaoId, empresaId },
    data: { descricao: d.descricao, tipoDocumento: d.tipoDocumento, grupo: grupoDaExigencia(d.tipoDocumento, d.grupo), documentoId: d.documentoId },
  });
}

export async function conferirExigencia(empresaId: string, usuarioId: string, licitacaoId: string, id: string, conferida: boolean): Promise<void> {
  await exigenciaDaLicitacao(empresaId, licitacaoId, id);
  await prisma.licitacaoExigencia.updateMany({ where: { id, licitacaoId, empresaId }, data: { conferidaEm: conferida ? new Date() : null, conferidaPorId: conferida ? usuarioId : null } });
}

export async function excluirExigencia(empresaId: string, licitacaoId: string, id: string): Promise<void> {
  await exigenciaDaLicitacao(empresaId, licitacaoId, id);
  await prisma.$transaction([
    prisma.licitacaoExigencia.deleteMany({ where: { id, licitacaoId, empresaId } }),
    prisma.licitacaoAchado.updateMany({ where: { empresaId, licitacaoId, destinoId: id }, data: { situacao: "SUGERIDO", destinoId: null, revisadoEm: null, revisadoPorId: null } }),
  ]);
}

// ---------------------------------------------------------------------------------------------------------------
// Lances

export async function criarLance(empresaId: string, usuarioId: string, licitacaoId: string, d: { valor: number | null; nosso: boolean; licitante: string | null; observacao: string | null }): Promise<{ id: string }> {
  await cartao(empresaId, licitacaoId);
  return prisma.licitacaoLance.create({
    data: { empresaId, licitacaoId, criadoPorId: usuarioId, valor: d.valor!, nosso: d.nosso, licitante: d.nosso ? null : d.licitante, observacao: d.observacao },
    select: { id: true },
  });
}

export async function excluirLance(empresaId: string, usuarioId: string, licitacaoId: string, id: string): Promise<void> {
  const era = await prisma.licitacaoLance.findFirst({ where: { id, licitacaoId, empresaId }, select: { valor: true, nosso: true, licitante: true, licitacao: { select: { numero: true } } } });
  const r = await prisma.licitacaoLance.deleteMany({ where: { id, licitacaoId, empresaId } });
  if (!r.count) throw new ErroLicitacao("Lance não encontrado. Atualize a página.", 404);
  if (era) await registrarTrilha({
    empresaId, usuarioId, grupo: "LICITACAO", acao: "Excluiu um lance da licitação", nome: era.licitacao.numero,
    mudancas: [`Valor: ${valorDaTrilha(era.valor, "moeda")}`, era.nosso ? "Lance da empresa" : `Licitante: ${era.licitante ?? "não informado"}`],
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Achados da leitura do edital

async function achadoDaLicitacao(db: Tx | typeof prisma, empresaId: string, licitacaoId: string, id: string) {
  const a = await db.licitacaoAchado.findFirst({ where: { id, licitacaoId, empresaId } });
  if (!a) throw new ErroLicitacao("Achado não encontrado. Atualize a página.", 404);
  return a;
}

/** Aceita: cria o que o achado pede e guarda o destino. Achado já revisado: nada muda (409). */
async function aceitarNaTx(tx: Tx, empresaId: string, usuarioId: string, licitacaoId: string, id: string): Promise<void> {
  const a = await achadoDaLicitacao(tx, empresaId, licitacaoId, id);
  if (a.situacao !== "SUGERIDO") throw new ErroLicitacao("Este achado já foi revisado.", 409);
  const d = detalheDe(a.detalhe);
  const bloqueio = bloqueioDoAchado(a.tipo, d);
  if (bloqueio) throw new ErroLicitacao(bloqueio, 409);
  const origem = { pagina: a.pagina, trecho: a.trecho };
  let destinoId: string | null = null;
  let detalhe: DetalheAchado & { sessaoAnterior?: string | null; resumoAnterior?: string | null } = d;
  if (a.tipo === "RESUMO") {
    const l = await tx.licitacao.findFirstOrThrow({ where: { id: licitacaoId, empresaId }, select: { resumo: true } });
    detalhe = { ...d, resumoAnterior: l.resumo };
    await tx.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { resumo: a.texto } });
  } else if (a.tipo === "PRAZO") {
    const q = quandoDe(d.data!, d.hora);
    if (!q) throw new ErroLicitacao("Data inválida. Confira o campo.", 409);
    if (d.tipoData === "SESSAO") {
      const l = await tx.licitacao.findFirstOrThrow({ where: { id: licitacaoId, empresaId }, select: { sessaoEm: true } });
      detalhe = { ...d, sessaoAnterior: l.sessaoEm ? l.sessaoEm.toISOString() : null };
      await tx.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { sessaoEm: q.quando } });
    } else {
      const tipo = d.tipoData && d.tipoData !== "SESSAO" ? d.tipoData : "OUTRA";
      const criada = await tx.licitacaoData.create({
        data: { empresaId, licitacaoId, criadoPorId: usuarioId, tipo, descricao: tipo === "OUTRA" ? a.texto.slice(0, 200) : null, quando: q.quando, temHora: q.temHora },
        select: { id: true },
      });
      destinoId = criada.id;
    }
  } else if (a.tipo === "EXIGENCIA") {
    destinoId = (await criarExigencia(empresaId, licitacaoId, { descricao: a.texto.slice(0, 1000), tipoDocumento: d.tipoDocumento ?? null, grupo: d.grupo ?? null, documentoId: null }, origem, tx)).id;
  } else if (a.tipo === "ITEM") {
    destinoId = (await criarItem(empresaId, usuarioId, licitacaoId, {
      lote: d.lote ?? null, numero: d.numeroItem ?? null, descricao: a.texto.slice(0, 2000), unidade: d.unidade ?? null,
      quantidade: d.quantidade ?? null, custoUnitario: null, precoReferencia: d.precoReferencia ?? null,
    }, origem, tx)).id;
  }
  await tx.licitacaoAchado.updateMany({
    where: { id, licitacaoId, empresaId, situacao: "SUGERIDO" },
    data: { situacao: "ACEITO", destinoId, revisadoPorId: usuarioId, revisadoEm: new Date(), detalhe: detalhe as unknown as Prisma.InputJsonValue },
  });
}

export async function aceitarAchado(empresaId: string, usuarioId: string, licitacaoId: string, id: string): Promise<void> {
  await cartao(empresaId, licitacaoId);
  await prisma.$transaction((tx) => aceitarNaTx(tx, empresaId, usuarioId, licitacaoId, id));
}

/** Aceita todos os sugeridos de um tipo que podem ser aceitos como estão; devolve quantos */
export async function aceitarGrupo(empresaId: string, usuarioId: string, licitacaoId: string, tipo: TipoAchado): Promise<{ aceitos: number }> {
  await cartao(empresaId, licitacaoId);
  const sugeridos = await prisma.licitacaoAchado.findMany({ where: { empresaId, licitacaoId, tipo, situacao: "SUGERIDO" }, orderBy: { ordem: "asc" }, select: { id: true, tipo: true, detalhe: true } });
  const podem = sugeridos.filter((a) => !bloqueioDoAchado(a.tipo, detalheDe(a.detalhe)));
  await prisma.$transaction(async (tx) => { for (const a of podem) await aceitarNaTx(tx, empresaId, usuarioId, licitacaoId, a.id); }, { timeout: 60_000 });
  return { aceitos: podem.length };
}

export async function descartarAchado(empresaId: string, usuarioId: string, licitacaoId: string, id: string): Promise<void> {
  const a = await achadoDaLicitacao(prisma, empresaId, licitacaoId, id);
  if (a.situacao !== "SUGERIDO") throw new ErroLicitacao("Este achado já foi revisado.", 409);
  await prisma.licitacaoAchado.updateMany({ where: { id, licitacaoId, empresaId }, data: { situacao: "DESCARTADO", revisadoPorId: usuarioId, revisadoEm: new Date() } });
}

/** Volta a sugerido: o descartado sem mais nada; o aceito apaga o que criou (se ainda não foi usado) */
export async function desfazerAchado(empresaId: string, licitacaoId: string, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const a = await achadoDaLicitacao(tx, empresaId, licitacaoId, id);
    if (a.situacao === "SUGERIDO") return;
    const d = detalheDe(a.detalhe) as DetalheAchado & { sessaoAnterior?: string | null; resumoAnterior?: string | null };
    if (a.situacao === "ACEITO") {
      if (a.tipo === "RESUMO") await tx.licitacao.updateMany({ where: { id: licitacaoId, empresaId, resumo: a.texto }, data: { resumo: d.resumoAnterior ?? null } });
      if (a.tipo === "PRAZO" && d.tipoData === "SESSAO") {
        await tx.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { sessaoEm: d.sessaoAnterior ? new Date(d.sessaoAnterior) : null } });
      }
      if (a.destinoId && a.tipo === "PRAZO") await tx.licitacaoData.deleteMany({ where: { id: a.destinoId, licitacaoId, empresaId } });
      if (a.destinoId && a.tipo === "EXIGENCIA") await tx.licitacaoExigencia.deleteMany({ where: { id: a.destinoId, licitacaoId, empresaId } });
      if (a.destinoId && a.tipo === "ITEM") {
        if (await tx.licitacaoPedidoItem.count({ where: { empresaId, itemId: a.destinoId } })) throw new ErroLicitacao("O item já tem pedido na ata. Exclua o pedido antes.", 409);
        await tx.licitacaoItem.deleteMany({ where: { id: a.destinoId, licitacaoId, empresaId } });
      }
    }
    const { sessaoAnterior: _s, resumoAnterior: _r, ...limpo } = d;
    void _s; void _r;
    await tx.licitacaoAchado.updateMany({
      where: { id, licitacaoId, empresaId },
      data: { situacao: "SUGERIDO", destinoId: null, revisadoPorId: null, revisadoEm: null, detalhe: limpo as unknown as Prisma.InputJsonValue },
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Ata, pedidos, cliente e contrato

async function ganha(empresaId: string, licitacaoId: string) {
  const l = await cartao(empresaId, licitacaoId);
  if (l.etapa !== "GANHA") throw new ErroLicitacao(MSG_SO_GANHA, 409);
  return l;
}

/** Grava a ata e as datas de aviso (o vencimento e 30 dias antes), que entram no quadro, no sino e nas Pendências */
export async function salvarAta(empresaId: string, usuarioId: string, licitacaoId: string, d: { ataNumero: string; ataAssinadaEm: string | null; ataValidaAte: string }, agora = new Date()): Promise<void> {
  await ganha(empresaId, licitacaoId);
  const vence = quandoDe(d.ataValidaAte)!;
  const avisoDia = new Date(`${d.ataValidaAte}T12:00:00Z`);
  avisoDia.setUTCDate(avisoDia.getUTCDate() - AVISO_ATA_DIAS);
  const aviso = quandoDe(avisoDia.toISOString().slice(0, 10))!;
  await prisma.$transaction(async (tx) => {
    await tx.licitacao.updateMany({
      where: { id: licitacaoId, empresaId },
      data: { ataNumero: d.ataNumero, ataAssinadaEm: d.ataAssinadaEm ? new Date(`${d.ataAssinadaEm}T00:00:00Z`) : null, ataValidaAte: new Date(`${d.ataValidaAte}T00:00:00Z`) },
    });
    const existente = await tx.licitacaoData.findFirst({ where: { empresaId, licitacaoId, tipo: "ATA" }, select: { id: true } });
    if (existente) await tx.licitacaoData.updateMany({ where: { id: existente.id, empresaId }, data: { quando: vence.quando, temHora: false, concluidaEm: null } });
    else await tx.licitacaoData.create({ data: { empresaId, licitacaoId, criadoPorId: usuarioId, tipo: "ATA", quando: vence.quando, temHora: false } });
    const avisoExistente = await tx.licitacaoData.findFirst({ where: { empresaId, licitacaoId, tipo: "OUTRA", descricao: DESCRICAO_AVISO_ATA }, select: { id: true } });
    const futuro = aviso.quando >= inicioHojeBR(agora);
    if (avisoExistente) {
      if (futuro) await tx.licitacaoData.updateMany({ where: { id: avisoExistente.id, empresaId }, data: { quando: aviso.quando, temHora: false, concluidaEm: null } });
      else await tx.licitacaoData.deleteMany({ where: { id: avisoExistente.id, empresaId } });
    } else if (futuro) {
      await tx.licitacaoData.create({ data: { empresaId, licitacaoId, criadoPorId: usuarioId, tipo: "OUTRA", descricao: DESCRICAO_AVISO_ATA, quando: aviso.quando, temHora: false } });
    }
  });
}

/**
 * O valor final da disputa repartido pelas linhas (o preço final de cada uma), na proporção da proposta. O valor
 * fica também como a nossa proposta da ganha: o Resultado, o Valor final e as Encerradas mostram o valor ganho.
 */
export async function aplicarValorFinal(empresaId: string, licitacaoId: string, valorFinal: number): Promise<void> {
  const f = await fichaDaLicitacao(empresaId, licitacaoId);
  if (!f) throw new ErroLicitacao("Licitação não encontrada. Atualize a página.", 404);
  if (f.licitacao.etapa !== "GANHA") throw new ErroLicitacao(MSG_SO_GANHA, 409);
  const precos = repartirValorFinal(valorFinal, f.itens.map((i) => ({ id: i.id, quantidade: i.quantidade, preco: i.preco })));
  if (!precos.size) throw new ErroLicitacao("Informe o custo das linhas antes.", 409);
  await prisma.$transaction([
    ...[...precos].map(([id, precoFinal]) => prisma.licitacaoItem.updateMany({ where: { id, licitacaoId, empresaId }, data: { precoFinal } })),
    prisma.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { valorProposta: valorFinal } }),
  ]);
}

export async function criarPedido(empresaId: string, usuarioId: string, licitacaoId: string, d: { numero: string; data: string; observacao: string | null; itens: { itemId: string; quantidade: number }[] }): Promise<{ id: string }> {
  await ganha(empresaId, licitacaoId);
  return prisma.$transaction(async (tx) => {
    // trava as linhas da licitação (dois pedidos ao mesmo tempo não passam juntos do saldo)
    await tx.$queryRaw`SELECT id FROM licitacao_itens WHERE licitacao_id = ${licitacaoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const linhas = await tx.licitacaoItem.findMany({ where: { empresaId, licitacaoId, id: { in: d.itens.map((i) => i.itemId) } }, select: { id: true, descricao: true, quantidade: true } });
    if (linhas.length !== new Set(d.itens.map((i) => i.itemId)).size) throw new ErroLicitacao("Item não encontrado. Atualize a página.", 404);
    const consumo = await consumoPorLinha(tx, empresaId, licitacaoId);
    for (const i of d.itens) {
      const l = linhas.find((x) => x.id === i.itemId)!;
      const saldo = Math.round((Number(l.quantidade) - (consumo.get(l.id) ?? 0)) * 1000) / 1000;
      if (i.quantidade > saldo + 1e-9) throw new ErroLicitacao(`Passa do saldo de "${l.descricao.slice(0, 60)}" (${String(saldo).replace(".", ",")}).`, 409, { [`item:${l.id}`]: "Passa do saldo." });
    }
    const p = await tx.licitacaoPedido.create({
      data: { empresaId, licitacaoId, criadoPorId: usuarioId, numero: d.numero, data: new Date(`${d.data}T00:00:00Z`), observacao: d.observacao },
      select: { id: true },
    });
    await tx.licitacaoPedidoItem.createMany({ data: d.itens.map((i) => ({ empresaId, pedidoId: p.id, itemId: i.itemId, quantidade: i.quantidade })) });
    return p;
  });
}

export async function excluirPedido(empresaId: string, usuarioId: string, licitacaoId: string, id: string): Promise<void> {
  const era = await prisma.licitacaoPedido.findFirst({ where: { id, licitacaoId, empresaId }, select: { numero: true, data: true, licitacao: { select: { numero: true } } } });
  const r = await prisma.licitacaoPedido.deleteMany({ where: { id, licitacaoId, empresaId } });
  if (!r.count) throw new ErroLicitacao("Pedido não encontrado. Atualize a página.", 404);
  if (era) await registrarTrilha({
    empresaId, usuarioId, grupo: "LICITACAO", acao: "Excluiu um pedido da licitação", nome: era.licitacao.numero,
    mudancas: [`Pedido: ${era.numero}`, `Data: ${valorDaTrilha(era.data, "data")}`],
  });
}

/** O órgão no cadastro de clientes (null: solta). O contrato e a obra ligados a outro cliente são soltos junto. */
export async function vincularCliente(empresaId: string, licitacaoId: string, clienteId: string | null): Promise<void> {
  await cartao(empresaId, licitacaoId);
  if (clienteId && !(await prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { id: true } }))) {
    throw new ErroLicitacao("Cliente não encontrado. Atualize a página.", 404, { clienteId: "Escolha um cliente da empresa." });
  }
  const l = await prisma.licitacao.findFirstOrThrow({ where: { id: licitacaoId, empresaId }, select: { contratoId: true, projetoId: true } });
  const contratoDoOutro = l.contratoId && clienteId
    ? !(await prisma.contrato.findFirst({ where: { id: l.contratoId, empresaId, clienteId }, select: { id: true } }))
    : !!l.contratoId && !clienteId;
  const obraDoOutro = l.projetoId && clienteId
    ? !(await prisma.projeto.findFirst({ where: { id: l.projetoId, empresaId, clienteId }, select: { id: true } }))
    : !!l.projetoId && !clienteId;
  await prisma.licitacao.updateMany({
    where: { id: licitacaoId, empresaId },
    data: { clienteId, ...(contratoDoOutro ? { contratoId: null } : {}), ...(obraDoOutro ? { projetoId: null } : {}) },
  });
}

/** Os contratos do cliente da licitação (para vincular) */
export async function contratosDoCliente(empresaId: string, licitacaoId: string): Promise<{ id: string; numero: string; status: string }[]> {
  const l = await cartao(empresaId, licitacaoId);
  if (!l.clienteId) return [];
  return prisma.contrato.findMany({ where: { empresaId, clienteId: l.clienteId }, select: { id: true, numero: true, status: true }, orderBy: { criadoEm: "desc" } });
}

export async function vincularContrato(empresaId: string, licitacaoId: string, contratoId: string | null): Promise<void> {
  const l = await ganha(empresaId, licitacaoId);
  if (contratoId) {
    if (!l.clienteId) throw new ErroLicitacao("Escolha o cliente do órgão antes.", 409);
    if (!(await prisma.contrato.findFirst({ where: { id: contratoId, empresaId, clienteId: l.clienteId }, select: { id: true } }))) {
      throw new ErroLicitacao("Contrato não encontrado. Atualize a página.", 404, { contratoId: "Escolha um contrato deste cliente." });
    }
  }
  await prisma.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { contratoId } });
}

/** As obras do cliente da licitação (para vincular) */
export async function obrasDoCliente(empresaId: string, licitacaoId: string): Promise<{ id: string; numero: string; titulo: string }[]> {
  const l = await prisma.licitacao.findFirst({ where: { id: licitacaoId, empresaId }, select: { clienteId: true } });
  if (!l) throw new ErroLicitacao("Licitação não encontrada. Atualize a página.", 404);
  if (!l.clienteId) return [];
  return prisma.projeto.findMany({ where: { empresaId, clienteId: l.clienteId }, select: { id: true, numero: true, titulo: true }, orderBy: { criadoEm: "desc" } });
}

/** A obra da licitação ganha (null: solta). Só obra deste cliente e desta empresa. */
export async function vincularObra(empresaId: string, licitacaoId: string, projetoId: string | null): Promise<void> {
  const l = await ganha(empresaId, licitacaoId);
  if (projetoId) {
    if (!l.clienteId) throw new ErroLicitacao("Escolha o cliente do órgão antes.", 409);
    if (!(await prisma.projeto.findFirst({ where: { id: projetoId, empresaId, clienteId: l.clienteId }, select: { id: true } }))) {
      throw new ErroLicitacao("Obra não encontrada. Atualize a página.", 404, { projetoId: "Escolha uma obra deste cliente." });
    }
  }
  await prisma.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { projetoId } });
}

export async function salvarResumo(empresaId: string, licitacaoId: string, resumo: string | null): Promise<void> {
  await cartao(empresaId, licitacaoId);
  await prisma.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { resumo } });
}
