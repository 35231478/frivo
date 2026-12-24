/**
 * NF-e de devolução de venda (só o sandbox do PlugNotas): parte da nota EMITIDA, repete os itens dela com a quantidade
 * devolvida e cita a chave. É nota de entrada, com série e número próprios. Empresa SEMPRE a da sessão (quem chama passa).
 *
 *  - A soma das devoluções (em transmissão, emitidas ou com falha) nunca passa da quantidade da nota: a original fica
 *    travada enquanto a devolução é gravada.
 *  - Só a nota: a venda, a cobrança e o estoque não mudam. A devolução não ocupa a origem (receita ou orçamento).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { digitos } from "@/lib/documento";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { AMBIENTE_NFE_LIBERADO, serieDaEmissao } from "@/lib/nfe/serie-nfe";
import { garantirSerieNfe, reservarNumeroNfe } from "@/lib/nfe/numeracao-nfe-server";
import { arred2, indicadorIe, LINK_NFE_PRODUTO, pendenciasDestinatario, rotuloSerieNf } from "@/lib/nfe/nota-nfe";
import {
  cstDaDevolucao, erroDoPedido, itensDevolviveis, NATUREZA_DEVOLUCAO, ORIGEM_DEVOLUCAO, podeDevolverNfe, valoresDevolvidos,
  type ItemOriginal, type PedidoDevolucao,
} from "@/lib/nfe/devolucao-nfe";
import { carregarEmitente, destinatarioDe, enviar, SELECT_CLIENTE, type ClienteCarga } from "@/lib/nfe/emissao-nfe-server";
import type { Pendencia } from "@/lib/nfse/nota";

type Db = Prisma.TransactionClient | typeof prisma;

/** As devoluções que contam: a cancelada e a denegada não; a com falha conta, porque vai de novo com o mesmo número */
const OCUPAM = ["ENVIANDO", "PROCESSANDO", "CONCLUIDO", "REJEITADO"];

async function carregar(db: Db, empresaId: string, notaId: string) {
  const n = await db.notaFiscalProduto.findFirst({
    where: { id: notaId, empresaId },
    include: {
      itens: { orderBy: { ordem: "asc" } }, cliente: { select: SELECT_CLIENTE },
      devolucoes: { where: { status: { in: OCUPAM } }, select: { itens: { select: { ordem: true, quantidade: true, valorTotal: true, valorFrete: true, valorDesconto: true } } } },
    },
  });
  if (!n) throw new ErroNfe("Nota não encontrada. Atualize a página.", 404);
  const originais: ItemOriginal[] = n.itens.map((i) => ({
    ordem: i.ordem, descricao: i.descricao, cfop: i.cfop, quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario),
    valorTotal: Number(i.valorTotal), valorFrete: Number(i.valorFrete), valorDesconto: Number(i.valorDesconto),
  }));
  const devolvidos = n.devolucoes.flatMap((d) => d.itens).map((i) => ({
    ordem: i.ordem, quantidade: Number(i.quantidade), valorTotal: Number(i.valorTotal), valorFrete: Number(i.valorFrete), valorDesconto: Number(i.valorDesconto),
  }));
  return { n, originais, devolvidos, itens: itensDevolviveis(originais, devolvidos) };
}

/** A nota devolvida é de uma venda: tem cliente (só a avulsa pode não ter, e ela não chega aqui) */
function clienteDe(n: { cliente: ClienteCarga | null }): ClienteCarga {
  if (!n.cliente) throw new ErroNfe("Só a nota de venda tem devolução de venda.", 409);
  return n.cliente;
}

/** O que falta no emitente, no cliente e na série para a devolução sair */
async function conferir(empresaId: string, cliente: ClienteCarga) {
  const emitente = await carregarEmitente(empresaId);
  await garantirSerieNfe(empresaId);
  const series = await prisma.nfeSerie.findMany({ where: { empresaId, ambiente: AMBIENTE_NFE_LIBERADO }, orderBy: [{ padrao: "desc" }, { serie: "asc" }] });
  const escolha = serieDaEmissao(series, undefined);
  const destinatario = await destinatarioDe(cliente, emitente);
  const pendencias: Pendencia[] = [
    ...emitente.pendencias, ...pendenciasDestinatario(destinatario),
    ...(!escolha.ok ? [{ area: "nota" as const, texto: escolha.motivo, link: `${LINK_NFE_PRODUTO}?aba=series`, rotuloLink: "Abrir Série e numeração" }] : []),
  ];
  return { emitente, destinatario, serie: escolha.ok ? escolha.serie : null, pendencias };
}

/** O que a tela mostra antes de emitir a devolução */
export async function propostaDevolucao(empresaId: string, notaId: string) {
  const { n, itens } = await carregar(prisma, empresaId, notaId);
  const pode = podeDevolverNfe(n);
  if (!pode.ok) throw new ErroNfe(pode.motivo, 409);
  const { pendencias } = await conferir(empresaId, clienteDe(n));
  return { nota: { id: n.id, rotulo: rotuloSerieNf(n.serie, n.numero), cliente: n.destNome }, itens, pendencias };
}
export type PropostaDevolucao = Awaited<ReturnType<typeof propostaDevolucao>>;

const dadosDestinatario = (d: Awaited<ReturnType<typeof destinatarioDe>>) => ({
  destCpfCnpj: digitos(d.cpfCnpj), destNome: d.nome.trim(), destInscricaoEstadual: d.inscricaoEstadual?.trim() || null,
  destIndicadorIe: indicadorIe(d), destEmail: d.email?.trim() || null, destUf: (d.estado ?? "").trim().toUpperCase(),
});

export async function emitirDevolucao(empresaId: string, notaId: string, usuarioId: string | null, pedido: PedidoDevolucao[]) {
  const antes = await carregar(prisma, empresaId, notaId);
  const c = await conferir(empresaId, clienteDe(antes.n));
  if (c.pendencias.length || !c.serie) throw new ErroNfe("Corrija o que falta antes de emitir.", 422, c.pendencias);
  const serie = c.serie;

  const devolucao = await prisma.$transaction(async (tx) => {
    // Duas devoluções juntas da mesma nota esperam na fila: a quantidade que sobra é conferida aqui dentro
    await tx.$queryRaw`SELECT 1 FROM "notas_fiscais_produto" WHERE "id" = ${notaId} AND "empresa_id" = ${empresaId} FOR UPDATE`;
    const { n, originais, devolvidos, itens } = await carregar(tx, empresaId, notaId);
    const pode = podeDevolverNfe(n);
    if (!pode.ok) throw new ErroNfe(pode.motivo, 409);
    const erro = erroDoPedido(itens, pedido);
    if (erro) throw new ErroNfe(erro, 422);

    const linhas = pedido.filter((p) => p.quantidade > 0).map((p) => {
      const item = n.itens.find((i) => i.ordem === p.ordem)!;
      const o = originais.find((i) => i.ordem === p.ordem)!;
      const ja = devolvidos.filter((d) => d.ordem === p.ordem).reduce(
        (s, d) => ({ quantidade: s.quantidade + d.quantidade, valorTotal: s.valorTotal + d.valorTotal, valorFrete: s.valorFrete + d.valorFrete, valorDesconto: s.valorDesconto + d.valorDesconto }),
        { quantidade: 0, valorTotal: 0, valorFrete: 0, valorDesconto: 0 });
      return { item, quantidade: p.quantidade, cfop: p.cfop!.trim(), ...valoresDevolvidos(o, p.quantidade, ja) };
    }).sort((a, b) => a.item.ordem - b.item.ordem);
    const soma = (campo: "valorTotal" | "valorFrete" | "valorDesconto") => arred2(linhas.reduce((s, l) => s + l[campo], 0));
    const [valorProdutos, valorFrete, valorDesconto] = [soma("valorTotal"), soma("valorFrete"), soma("valorDesconto")];

    const r = await reservarNumeroNfe(empresaId, serie.id, tx);
    if (!r.ok) throw new ErroNfe(r.erro, r.status);
    return tx.notaFiscalProduto.create({
      data: {
        empresaId, clienteId: n.clienteId, origem: ORIGEM_DEVOLUCAO, ambiente: r.ambiente, status: "ENVIANDO",
        naturezaNome: NATUREZA_DEVOLUCAO, finalidade: 4, entrada: true, notaReferenciadaId: n.id, chaveReferenciada: n.chave,
        consumidorFinal: n.consumidorFinal, serieId: serie.id, serie: r.serie, numero: r.numero,
        ...dadosDestinatario(c.destinatario),
        valorProdutos, valorFrete, valorDesconto, valorTotal: arred2(valorProdutos + valorFrete - valorDesconto),
        // Sem frete na nota devolvida, a devolução sai sem frete
        modalidadeFrete: valorFrete > 0 ? n.modalidadeFrete : 9,
        informacoesComplementares: `Devolução ${itens.every((i) => (linhas.find((l) => l.item.ordem === i.ordem)?.quantidade ?? 0) === i.quantidade) ? "total" : "parcial"} da NF-e ${rotuloSerieNf(n.serie, n.numero)}, chave ${n.chave}.`,
        ibscbsClassTrib: n.ibscbsClassTrib, emitidaPorId: usuarioId,
        itens: { create: linhas.map(({ item: i, quantidade, cfop, valorTotal, valorFrete: f, valorDesconto: d }) => ({
          // a mesma `ordem` do item da nota devolvida: é o que liga um ao outro
          produtoId: i.produtoId, ordem: i.ordem, codigo: i.codigo, descricao: i.descricao, ncm: i.ncm, cest: i.cest, gtin: i.gtin, origem: i.origem,
          cfop, csosn: i.csosn, aliquotaCreditoSn: i.aliquotaCreditoSn, cstPis: cstDaDevolucao(i.cstPis), cstCofins: cstDaDevolucao(i.cstCofins),
          unidade: i.unidade, unidadeTributavel: i.unidadeTributavel, quantidade, valorUnitario: i.valorUnitario, valorTotal, valorFrete: f, valorDesconto: d,
        })) },
        eventos: { create: { usuarioId, tipo: "ENVIO", status: "ENVIANDO", mensagem: `Devolução da ${rotuloSerieNf(n.serie, n.numero)}. Série ${r.serie}, nº ${r.numero}` } },
      },
      select: { id: true },
    });
  }, { timeout: 20_000 });
  return enviar(empresaId, devolucao.id, usuarioId);
}

/** A devolução com falha vai de novo, com o mesmo número e os mesmos itens, com o cadastro do cliente de agora */
export async function reenviarDevolucao(empresaId: string, notaId: string, usuarioId: string | null) {
  const n = await prisma.notaFiscalProduto.findFirst({
    where: { id: notaId, empresaId, origem: ORIGEM_DEVOLUCAO },
    select: { id: true, status: true, cliente: { select: SELECT_CLIENTE }, notaReferenciada: { select: { status: true, finalidade: true, entrada: true, chave: true, cancelamentoStatus: true } } },
  });
  if (!n) throw new ErroNfe("Nota não encontrada. Atualize a página.", 404);
  if (n.status !== "REJEITADO") throw new ErroNfe("Só a nota com falha vai de novo.", 409);
  if (!n.notaReferenciada) throw new ErroNfe("A nota devolvida não existe mais.", 422);
  const pode = podeDevolverNfe(n.notaReferenciada);
  if (!pode.ok) throw new ErroNfe(pode.motivo, 409);
  const c = await conferir(empresaId, clienteDe(n));
  // a série já está escolhida: o número é desta nota
  const pendencias = c.pendencias.filter((p) => p.area !== "nota");
  if (pendencias.length) throw new ErroNfe("Corrija o que falta antes de enviar de novo.", 422, pendencias);
  // Dois "Enviar de novo" juntos: só um pega a nota com falha
  const pegou = await prisma.notaFiscalProduto.updateMany({
    where: { id: n.id, empresaId, status: "REJEITADO" },
    data: { status: "ENVIANDO", motivo: null, plugnotasId: null, protocolo: null, chave: null, tentativa: { increment: 1 }, ...dadosDestinatario(c.destinatario) },
  });
  if (!pegou.count) throw new ErroNfe("Esta nota já foi enviada de novo.", 409);
  await prisma.notaFiscalProdutoEvento.create({ data: { notaId: n.id, usuarioId, tipo: "ENVIO", status: "ENVIANDO", mensagem: "Enviada de novo" } });
  return enviar(empresaId, n.id, usuarioId);
}
