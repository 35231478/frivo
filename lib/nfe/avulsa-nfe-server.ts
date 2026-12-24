/**
 * NF-e avulsa de COMPRA (entrada) e de REMESSA (saída), sem venda por trás. Só o sandbox do PlugNotas e só a empresa
 * que está em NFE_AVULSA_EMPRESAS. Empresa SEMPRE a da sessão (quem chama passa).
 *
 *  - O CFOP, o CSOSN, os CST e o consumidor final vêm de quem emite, item a item: o que faltar volta como erro, nunca
 *    com um valor escolhido pelo sistema. Do cadastro do produto saem só NCM, CEST, EAN, origem e unidade.
 *  - Só a nota: a conta a pagar, a conta a receber e o estoque não mudam.
 *  - Com falha, a nota volta para a tela com o que tinha e vai de novo com o MESMO número.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { digitos } from "@/lib/documento";
import { codigoDoProduto } from "@/lib/produtos/codigo";
import { hrefAbaNfeProduto, hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { csosnPedeCredito } from "@/lib/nfe/fiscal-produto";
import { ehAvulsa, entradaAvulsa, errosAvulsa, type PedidoAvulsa, type TipoAvulsa } from "@/lib/nfe/avulsa-nfe";
import { avulsaDaEmpresa } from "@/lib/nfe/avulsa-liberada-server";
import { AMBIENTE_NFE_LIBERADO, serieDaEmissao } from "@/lib/nfe/serie-nfe";
import { garantirSerieNfe, reservarNumeroNfe } from "@/lib/nfe/numeracao-nfe-server";
import { errosTransporte, indicadorIe, pendenciasDestinatario, valoresDaNota, type TransporteNfe } from "@/lib/nfe/nota-nfe";
import { carregarEmitente, destinatarioDe, enviar, fornecedorComoCliente, SELECT_CLIENTE, SELECT_FORNECEDOR, type ClienteCarga } from "@/lib/nfe/emissao-nfe-server";
import type { Pendencia } from "@/lib/nfse/nota";

export interface EntradaAvulsa extends PedidoAvulsa {
  serieId?: string | null;
  valorFrete?: number;
  valorDesconto?: number;
  transporte?: TransporteNfe;
  informacoesComplementares?: string | null;
}

async function exigirLiberada(empresaId: string) {
  if (!(await avulsaDaEmpresa(empresaId))) throw new ErroNfe("A NF-e avulsa de compra e de remessa ainda não está disponível.", 403);
}

const seriesDaEmpresa = async (empresaId: string) => {
  await garantirSerieNfe(empresaId);
  return prisma.nfeSerie.findMany({ where: { empresaId, ambiente: AMBIENTE_NFE_LIBERADO }, orderBy: [{ padrao: "desc" }, { serie: "asc" }] });
};

/** O que a tela precisa para montar a nota: as pessoas para escolher, as séries e o que falta no emitente */
export async function abrirAvulsa(empresaId: string, tipo: TipoAvulsa) {
  await exigirLiberada(empresaId);
  const [emitente, series, clientes, fornecedores] = await Promise.all([
    carregarEmitente(empresaId), seriesDaEmpresa(empresaId),
    tipo === "COMPRA" ? [] : prisma.cliente.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, cpfCnpj: true, estado: true }, orderBy: { nome: "asc" } }),
    prisma.fornecedor.findMany({
      // Na remessa, o fornecedor que também é cliente já está entre os clientes
      where: { empresaId, ativo: true, ...(tipo === "REMESSA" ? { clienteId: null } : {}) }, orderBy: { nome: "asc" },
      select: { id: true, nome: true, documento: true, estado: true, cliente: { select: { cpfCnpj: true, estado: true } } },
    }),
  ]);
  return {
    tipo, ufEmitente: emitente.uf, pedeIbsCbs: emitente.ibscbsRegimeRegular, pendencias: emitente.pendencias,
    series: series.filter((s) => s.ativo).map((s) => ({ id: s.id, serie: s.serie, proximoNumero: s.proximoNumero, padrao: s.padrao })),
    clientes: clientes.map((c) => ({ id: c.id, nome: c.nome, documento: c.cpfCnpj, uf: c.estado })),
    // Ligado a um cliente, vale o cadastro do cliente
    fornecedores: fornecedores.map((f) => ({ id: f.id, nome: f.nome, documento: f.cliente?.cpfCnpj ?? f.documento, uf: f.cliente?.estado ?? f.estado })),
  };
}
export type AberturaAvulsa = Awaited<ReturnType<typeof abrirAvulsa>>;

/** A pessoa da nota, só da empresa. O fornecedor que também é cliente usa o cadastro do cliente */
async function carregarPessoa(empresaId: string, p: PedidoAvulsa["pessoa"]): Promise<{ cadastro: ClienteCarga; clienteId: string | null; fornecedorId: string | null }> {
  if (p.tipo === "CLIENTE") {
    const c = await prisma.cliente.findFirst({ where: { id: p.id, empresaId }, select: SELECT_CLIENTE });
    if (!c) throw new ErroNfe("Cliente não encontrado. Atualize a página.", 404);
    return { cadastro: c as ClienteCarga, clienteId: c.id, fornecedorId: null };
  }
  const f = await prisma.fornecedor.findFirst({ where: { id: p.id, empresaId }, select: { ...SELECT_FORNECEDOR, cliente: { select: SELECT_CLIENTE } } });
  if (!f) throw new ErroNfe("Fornecedor não encontrado. Atualize a página.", 404);
  const { cliente, ...so } = f;
  return { cadastro: cliente ? (cliente as ClienteCarga) : fornecedorComoCliente(so), clienteId: cliente?.id ?? null, fornecedorId: f.id };
}

/** Confere tudo e monta o que a nota grava. O que a pessoa precisa escolher ou corrigir sai como pendência (422) */
async function montarAvulsa(empresaId: string, e: EntradaAvulsa) {
  const emitente = await carregarEmitente(empresaId);
  const pessoa = e.pessoa.id ? await carregarPessoa(empresaId, e.pessoa) : null;
  const destinatario = pessoa ? await destinatarioDe(pessoa.cadastro, emitente) : null;
  const ids = [...new Set(e.itens.map((i) => i.produtoId).filter(Boolean))];
  const produtos = new Map((await prisma.produto.findMany({
    where: { empresaId, id: { in: ids } },
    select: { id: true, codigo: true, sku: true, nome: true, unidade: true, ncm: true, cest: true, gtin: true, origemMercadoria: true, unidadeTributavel: true },
  })).map((p) => [p.id, p]));

  const transporte: TransporteNfe = e.transporte ?? { modalidadeFrete: 9 };
  const pendencias: Pendencia[] = [
    ...emitente.pendencias,
    ...(destinatario ? pendenciasDestinatario(destinatario, pessoa!.clienteId ? "cliente" : "fornecedor") : []),
    ...errosAvulsa(e, {
      ufEmitente: emitente.uf, ufPessoa: destinatario?.estado, pedeIbsCbs: emitente.ibscbsRegimeRegular,
      naoContribuinte: !!destinatario && indicadorIe(destinatario) === 9,
    }).map((texto) => ({ area: "nota" as const, texto })),
    ...errosTransporte(transporte, e.valorFrete ?? 0).map((texto) => ({ area: "nota" as const, texto })),
  ];
  for (const id of ids) {
    const p = produtos.get(id);
    if (!p) { pendencias.push({ area: "item", texto: "Produto não encontrado. Atualize a página." }); continue; }
    // A origem da mercadoria faz parte do ICMS: sem ela no cadastro, a nota não supõe "nacional"
    const falta = [!p.ncm && "NCM", !p.origemMercadoria && "origem da mercadoria"].filter(Boolean).join(" e ");
    if (falta) pendencias.push({ area: "item", texto: `O produto ${p.nome} está sem ${falta}.`, link: `${hrefSecaoConfig("produtos")}&q=${encodeURIComponent(p.nome)}`, rotuloLink: "Abrir o produto" });
  }
  if (pendencias.length || !pessoa || !destinatario) return { ok: false as const, pendencias };

  const valores = valoresDaNota(e.itens, e.valorFrete ?? 0, e.valorDesconto ?? 0);
  const texto = (v: string | null | undefined) => v?.trim() || null;
  const dados = {
    clienteId: pessoa.clienteId, fornecedorId: pessoa.fornecedorId, naturezaId: null, naturezaNome: e.naturezaNome.trim(), finalidade: 1,
    entrada: entradaAvulsa(e.tipo), consumidorFinal: e.consumidorFinal!,
    destCpfCnpj: digitos(destinatario.cpfCnpj ?? ""), destNome: destinatario.nome.trim(), destInscricaoEstadual: texto(destinatario.inscricaoEstadual),
    destIndicadorIe: indicadorIe(destinatario), destEmail: texto(destinatario.email), destUf: (destinatario.estado ?? "").trim().toUpperCase(),
    valorProdutos: valores.valorProdutos, valorFrete: valores.valorFrete, valorDesconto: valores.valorDesconto, valorTotal: valores.valorTotal,
    modalidadeFrete: transporte.modalidadeFrete, transpNome: texto(transporte.transpNome), transpCpfCnpj: digitos(transporte.transpCpfCnpj ?? "") || null,
    transpInscricaoEstadual: texto(transporte.transpInscricaoEstadual), transpEndereco: texto(transporte.transpEndereco), transpCidade: texto(transporte.transpCidade),
    transpUf: transporte.transpUf?.trim().toUpperCase() || null, volumesQuantidade: transporte.volumesQuantidade ?? null, volumesEspecie: texto(transporte.volumesEspecie),
    pesoLiquido: transporte.pesoLiquido ?? null, pesoBruto: transporte.pesoBruto ?? null,
    informacoesComplementares: texto(e.informacoesComplementares), ibscbsClassTrib: emitente.ibscbsRegimeRegular ? e.ibscbsClassTrib! : null,
  } satisfies Partial<Prisma.NotaFiscalProdutoUncheckedCreateInput>;
  const itens = e.itens.map((i, k) => {
    const p = produtos.get(i.produtoId)!;
    const unidade = (p.unidade || "UN").trim().toUpperCase().slice(0, 6);
    return {
      produtoId: p.id, ordem: k, codigo: String(codigoDoProduto(p) ?? p.id.slice(-8)), descricao: p.nome, ncm: p.ncm!, cest: p.cest, gtin: p.gtin, origem: p.origemMercadoria!,
      cfop: i.cfop.trim(), csosn: i.csosn, aliquotaCreditoSn: csosnPedeCredito(i.csosn) ? i.aliquotaCreditoSn : null, cstPis: i.cstPis, cstCofins: i.cstCofins,
      unidade, unidadeTributavel: p.unidadeTributavel ?? unidade, quantidade: i.quantidade, valorUnitario: i.valorUnitario, ...valores.itens[k],
    };
  });
  return { ok: true as const, dados, itens };
}

export async function emitirAvulsa(empresaId: string, usuarioId: string | null, e: EntradaAvulsa) {
  await exigirLiberada(empresaId);
  const m = await montarAvulsa(empresaId, e);
  const serie = serieDaEmissao(await seriesDaEmpresa(empresaId), e.serieId ?? undefined);
  const pendencias = [
    ...(m.ok ? [] : m.pendencias),
    ...(serie.ok ? [] : [{ area: "nota" as const, texto: serie.motivo, link: hrefAbaNfeProduto("series"), rotuloLink: "Abrir Série e numeração" }]),
  ];
  if (!m.ok || !serie.ok) throw new ErroNfe("Corrija o que falta antes de emitir.", 422, pendencias);
  // O número sai da série na MESMA transação que grava a nota: se a gravação falhar, o número volta
  const nota = await prisma.$transaction(async (tx) => {
    const r = await reservarNumeroNfe(empresaId, serie.serie.id, tx);
    if (!r.ok) throw new ErroNfe(r.erro, r.status);
    return tx.notaFiscalProduto.create({
      data: {
        ...m.dados, empresaId, origem: e.tipo, ambiente: r.ambiente, status: "ENVIANDO", serieId: serie.serie.id, serie: r.serie, numero: r.numero, emitidaPorId: usuarioId,
        itens: { create: m.itens },
        eventos: { create: { usuarioId, tipo: "ENVIO", status: "ENVIANDO", mensagem: `Série ${r.serie}, nº ${r.numero}` } },
      },
      select: { id: true },
    });
  });
  return enviar(empresaId, nota.id, usuarioId);
}

/** A nota com falha, no formato da tela, para corrigir e enviar de novo */
export async function avulsaParaCorrigir(empresaId: string, notaId: string) {
  await exigirLiberada(empresaId);
  const n = await prisma.notaFiscalProduto.findFirst({ where: { id: notaId, empresaId }, include: { itens: { orderBy: { ordem: "asc" } } } });
  if (!n || !ehAvulsa(n.origem)) throw new ErroNfe("Nota não encontrada. Atualize a página.", 404);
  if (n.status !== "REJEITADO") throw new ErroNfe("Só a nota com falha vai de novo.", 409);
  const num = (v: unknown) => (v == null ? null : Number(v));
  const nota: EntradaAvulsa & { motivo: string | null; numero: number; serie: number } = {
    tipo: n.origem, pessoa: n.fornecedorId ? { tipo: "FORNECEDOR", id: n.fornecedorId } : { tipo: n.origem === "COMPRA" ? "FORNECEDOR" : "CLIENTE", id: n.clienteId ?? "" },
    naturezaNome: n.naturezaNome, consumidorFinal: n.consumidorFinal, ibscbsClassTrib: n.ibscbsClassTrib, serieId: n.serieId, serie: n.serie, numero: n.numero, motivo: n.motivo,
    itens: n.itens.map((i) => ({
      produtoId: i.produtoId ?? "", quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario), cfop: i.cfop, csosn: i.csosn,
      aliquotaCreditoSn: num(i.aliquotaCreditoSn), cstPis: i.cstPis, cstCofins: i.cstCofins,
    })),
    valorFrete: Number(n.valorFrete), valorDesconto: Number(n.valorDesconto), informacoesComplementares: n.informacoesComplementares,
    transporte: {
      modalidadeFrete: n.modalidadeFrete, transpNome: n.transpNome, transpCpfCnpj: n.transpCpfCnpj, transpInscricaoEstadual: n.transpInscricaoEstadual,
      transpEndereco: n.transpEndereco, transpCidade: n.transpCidade, transpUf: n.transpUf, volumesQuantidade: n.volumesQuantidade, volumesEspecie: n.volumesEspecie,
      pesoLiquido: num(n.pesoLiquido), pesoBruto: num(n.pesoBruto),
    },
  };
  return { abertura: await abrirAvulsa(empresaId, n.origem), nota };
}

/** A nota com falha vai de novo, corrigida, com o mesmo número. A compra não vira remessa nem o contrário */
export async function reenviarAvulsa(empresaId: string, notaId: string, usuarioId: string | null, e: EntradaAvulsa) {
  const { nota } = await avulsaParaCorrigir(empresaId, notaId);
  if (e.tipo !== nota.tipo) throw new ErroNfe("O tipo da nota não muda. Emita outra nota.", 422);
  const m = await montarAvulsa(empresaId, e);
  if (!m.ok) throw new ErroNfe("Corrija o que falta antes de enviar de novo.", 422, m.pendencias);
  await prisma.$transaction(async (tx) => {
    // Dois envios juntos: só um pega a nota com falha
    const pegou = await tx.notaFiscalProduto.updateMany({ where: { id: notaId, empresaId, status: "REJEITADO" }, data: { status: "ENVIANDO" } });
    if (!pegou.count) throw new ErroNfe("Esta nota já foi enviada de novo.", 409);
    await tx.notaFiscalProdutoItem.deleteMany({ where: { notaId } });
    await tx.notaFiscalProduto.update({
      where: { id: notaId },
      data: {
        ...m.dados, motivo: null, plugnotasId: null, protocolo: null, chave: null, tentativa: { increment: 1 }, itens: { create: m.itens },
        eventos: { create: { usuarioId, tipo: "ENVIO", status: "ENVIANDO", mensagem: "Enviada de novo" } },
      },
    });
  });
  return enviar(empresaId, notaId, usuarioId);
}
