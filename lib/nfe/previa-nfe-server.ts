/**
 * NF-e de produto: a PRÉVIA do DANFE da nota que ainda não foi emitida, em PDF, feita pelo Frivo com o que iria para a
 * SEFAZ. Serve para conferir cliente, itens, CFOP e totais antes de transmitir. Não vai nada para o PlugNotas (a prévia
 * dele não respondeu no sandbox) e o PDF diz que não tem valor fiscal. Empresa SEMPRE a da sessão (quem chama passa).
 */
import { prisma } from "@/lib/prisma";
import { gerarDanfePdf } from "@/lib/compras/danfe-pdf";
import type { DadosDanfe, EnderecoDanfe, ItemDanfe } from "@/lib/compras/danfe";
import { digitos } from "@/lib/documento";
import { dataHoraMarca } from "@/lib/fuso";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { carregarEmitente, montar, pessoaDaNota, SELECT_CLIENTE, SELECT_FORNECEDOR, type OrigemNfe } from "@/lib/nfe/emissao-nfe-server";
import { MODALIDADES_FRETE, type DestinatarioNfe } from "@/lib/nfe/nota-nfe";
import { formatarNumeroNfe, formatarSerieNfe } from "@/lib/nfe/serie-nfe";

const frete = (m: number) => MODALIDADES_FRETE.find((x) => x.codigo === m)?.label ?? "";

type Endereco = { endereco?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null };
const enderecoDe = (e: Endereco, fone = ""): EnderecoDanfe => ({
  logradouro: e.endereco?.trim() ?? "", numero: e.numero?.trim() ?? "", complemento: e.complemento?.trim() ?? "", bairro: e.bairro?.trim() ?? "",
  municipio: e.cidade?.trim() ?? "", uf: (e.estado ?? "").trim().toUpperCase(), cep: digitos(e.cep ?? ""), fone,
});

async function emitenteDe(empresaId: string): Promise<DadosDanfe["emitente"]> {
  const e = await prisma.empresa.findUniqueOrThrow({
    where: { id: empresaId },
    select: { nome: true, nomeFantasia: true, telefone: true, inscricaoEstadual: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true },
  });
  const { cnpj } = await carregarEmitente(empresaId);
  return { nome: e.nome, fantasia: e.nomeFantasia ?? "", documento: digitos(cnpj ?? ""), ie: e.inscricaoEstadual ?? "", endereco: enderecoDe(e, digitos(e.telefone ?? "")) };
}

const destinatario = (d: Pick<DestinatarioNfe, "nome" | "cpfCnpj" | "inscricaoEstadual"> & Endereco): DadosDanfe["destinatario"] => ({
  nome: d.nome, fantasia: "", documento: digitos(d.cpfCnpj), ie: d.inscricaoEstadual ?? "", endereco: enderecoDe(d),
});

interface ItemPrevia { codigo: string; descricao: string; ncm: string; csosn: string; cfop: string; unidade: string; quantidade: number; valorUnitario: number; valorTotal: number }
/** Simples Nacional: sem base nem valor de ICMS e de IPI destacados na nota */
const itemDanfe = (i: ItemPrevia, k: number): ItemDanfe => ({
  numero: k + 1, codigo: i.codigo, descricao: i.descricao, ncm: i.ncm, cst: i.csosn, cfop: i.cfop, unidade: i.unidade, quantidade: i.quantidade,
  valorUnitario: i.valorUnitario, valorTotal: i.valorTotal, baseIcms: 0, aliquotaIcms: 0, valorIcms: 0, valorIpi: 0, aliquotaIpi: 0,
});
const totais = (v: { valorProdutos: number; valorFrete: number; valorDesconto: number; valorTotal: number }): DadosDanfe["totais"] => ({
  baseIcms: 0, icms: 0, baseIcmsSt: 0, icmsSt: 0, produtos: v.valorProdutos, frete: v.valorFrete, seguro: 0, desconto: v.valorDesconto, outros: 0, ipi: 0,
  nota: v.valorTotal, tributos: 0,
});
const pdf = async (d: DadosDanfe, nome: string) => ({ bytes: await gerarDanfePdf(d, dataHoraMarca(), { previa: true }), nome });
const NAO_EMITIDA = { chave: "", emissao: null, saidaEntrada: null, protocolo: null, duplicatas: [] };

/** A nota gravada que a SEFAZ ainda não autorizou (em transmissão, com falha ou denegada) */
export async function previaDaNota(empresaId: string, notaId: string) {
  const n = await prisma.notaFiscalProduto.findFirst({
    where: { id: notaId, empresaId }, include: { itens: { orderBy: { ordem: "asc" } }, cliente: { select: SELECT_CLIENTE }, fornecedor: { select: SELECT_FORNECEDOR } },
  });
  if (!n) throw new ErroNfe("Nota não encontrada. Atualize a página.", 404);
  if (n.status === "CONCLUIDO" || n.status === "CANCELADO") throw new ErroNfe("Esta nota já foi emitida: baixe o DANFE.", 409);
  return pdf({
    ...NAO_EMITIDA, numero: formatarNumeroNfe(n.numero), serie: formatarSerieNfe(n.serie), naturezaOperacao: n.naturezaNome, tipo: n.entrada ? "ENTRADA" : "SAIDA",
    emitente: await emitenteDe(empresaId),
    destinatario: destinatario({ ...pessoaDaNota(n), nome: n.destNome, cpfCnpj: n.destCpfCnpj, inscricaoEstadual: n.destInscricaoEstadual }),
    itens: n.itens.map((i, k) => itemDanfe({ ...i, quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario), valorTotal: Number(i.valorTotal) }, k)),
    totais: totais({ valorProdutos: Number(n.valorProdutos), valorFrete: Number(n.valorFrete), valorDesconto: Number(n.valorDesconto), valorTotal: Number(n.valorTotal) }),
    transporte: { modalidade: frete(n.modalidadeFrete), transportadora: n.transpNome ?? "" },
    informacoes: n.informacoesComplementares ?? "",
  }, `previa-nfe-${formatarSerieNfe(n.serie)}-${formatarNumeroNfe(n.numero).replace(/\D/g, "")}.pdf`);
}

/**
 * A origem que ainda não tem nota: a que o Emitir NF-e sugeriria agora (natureza, regra fiscal e totais). O que falta
 * no cadastro sai em branco na prévia; é justamente o que a pessoa quer ver antes de emitir.
 */
export async function previaDaOrigem(empresaId: string, origem: OrigemNfe) {
  const m = await montar(empresaId, { origem });
  if (!m.proposta.length) throw new ErroNfe("Sem produtos para a nota.", 422);
  const porProduto = new Map(m.itens.map((i) => [i.produtoId, i]));
  return pdf({
    ...NAO_EMITIDA, numero: "a definir", serie: m.escolhaSerie.ok ? formatarSerieNfe(m.escolhaSerie.serie.serie) : "a definir",
    naturezaOperacao: m.natureza?.nome ?? "", tipo: "SAIDA",
    emitente: await emitenteDe(empresaId), destinatario: destinatario(m.destinatario),
    itens: m.proposta.map((p, k) => {
      const i = porProduto.get(p.produtoId);
      return itemDanfe({ codigo: i?.codigo ?? "", descricao: p.descricao, ncm: i?.ncm ?? digitos(p.ncm ?? ""), csosn: p.csosn ?? "", cfop: p.cfop ?? "", unidade: i?.unidade ?? "", quantidade: p.quantidade, valorUnitario: p.valorUnitario, valorTotal: p.valorTotal }, k);
    }),
    totais: totais(m.valores), transporte: { modalidade: frete(m.transporte.modalidadeFrete), transportadora: "" }, informacoes: m.informacoes ?? "",
  }, "previa-nfe.pdf");
}
