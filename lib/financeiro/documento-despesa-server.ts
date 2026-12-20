/**
 * FRIVO IA, FASE 2 — o que a leitura do documento ganha no servidor, sempre dentro da empresa da sessão:
 *  - o fornecedor cadastrado com aquele CNPJ (gravado só com dígitos; cadastros antigos podem estar com máscara,
 *    como em Notas de compra);
 *  - o aviso quando a NF-e foi emitida para outro CNPJ (mesma raiz = a própria empresa ou uma filial);
 *  - a categoria sugerida pelo histórico daquele fornecedor na empresa (PR3).
 * Nada é gravado aqui: a conta só nasce no Salvar da Nova despesa.
 */
import { prisma } from "@/lib/prisma";
import { formatarCpfCnpj } from "@/lib/utils";
import { nomeSeguro } from "@/lib/anexos";
import type { ArquivoValidado } from "@/lib/anexos-server";
import { TAMANHO_MAX_XML, mesmaRaizCnpj } from "@/lib/compras/nfe";
import { camposDaLeitura, CAMPOS_CONFERIR, lerXmlNfeDespesa, tipoDoArquivo, type CampoDocumento, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";

/** Quantas contas (lançamentos) do fornecedor contam para a sugestão: as mais recentes */
export const CONTAS_DO_HISTORICO = 20;

/** A categoria sugerida: a mais usada nas últimas contas do fornecedor (`vezes` de `de` contas) */
export interface CategoriaSugerida { id: string; nome: string; vezes: number; de: number }

/**
 * A categoria pelo histórico do fornecedor NA EMPRESA: das últimas contas a pagar dele (canceladas e sem categoria
 * ficam de fora; as parcelas de um lançamento contam uma vez), a mais usada; no empate, a da conta mais recente. Só
 * vale categoria que ainda pode ser escolhida (ativa, de despesa ou a classificar, e não um grupo). Sem histórico: null.
 */
export async function categoriaDoHistorico(empresaId: string, fornecedorId: string): Promise<CategoriaSugerida | null> {
  const contas = await prisma.contaPagar.findMany({
    where: { empresaId, fornecedorId, status: { not: "CANCELADO" }, categoriaId: { not: null } },
    select: { id: true, lancamentoId: true, categoriaId: true },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    // Folga para as parcelas (cada lançamento conta uma vez)
    take: CONTAS_DO_HISTORICO * 6,
  });
  const vistos = new Set<string>();
  const usos = new Map<string, number>(); // na ordem da 1ª aparição = da mais recente
  for (const c of contas) {
    const lancamento = c.lancamentoId ?? c.id;
    if (vistos.has(lancamento)) continue;
    if (vistos.size >= CONTAS_DO_HISTORICO) break;
    vistos.add(lancamento);
    usos.set(c.categoriaId!, (usos.get(c.categoriaId!) ?? 0) + 1);
  }
  if (!usos.size) return null;
  const validas = await prisma.categoriaFinanceira.findMany({
    where: { empresaId, id: { in: [...usos.keys()] }, ativo: true, grupo: false, OR: [{ tipo: "DESPESA" }, { tipo: null }] },
    select: { id: true, nome: true },
  });
  const nomes = new Map(validas.map((c) => [c.id, c.nome]));
  // A mais usada; no empate fica a primeira do Map (a mais recente)
  let melhor: { id: string; vezes: number } | null = null;
  for (const [id, vezes] of usos) if (nomes.has(id) && (!melhor || vezes > melhor.vezes)) melhor = { id, vezes };
  return melhor ? { id: melhor.id, nome: nomes.get(melhor.id)!, vezes: melhor.vezes, de: vistos.size } : null;
}

/**
 * O XML da NF-e como anexo da conta a pagar (PR3: "o documento fica anexado"). Os anexos aceitam PDF e imagem; o XML
 * entra só quando É uma NF-e válida (a mesma leitura do Ler documento, com a chave conferida) e até 2 MB. Ele é
 * gravado como application/xml e servido sempre como download (os bytes não são imagem nem PDF: nunca abre na tela).
 * Qualquer outro XML: null (o envio segue a regra normal e é recusado).
 */
export function anexoXmlNfe(bytes: Uint8Array, nomeOriginal: string): ArquivoValidado | null {
  if (!bytes.length || bytes.length > TAMANHO_MAX_XML || tipoDoArquivo(bytes) !== "xml") return null;
  try {
    lerXmlNfeDespesa(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
  } catch { return null; }
  const base = nomeSeguro(nomeOriginal);
  const nome = /\.xml$/i.test(base) ? base : `${base.replace(/\.[^.]*$/, "") || "nfe"}.xml`;
  const tipo = "application/xml";
  return { nome, tipo, tamanho: bytes.length, conteudo: `data:${tipo};base64,${Buffer.from(bytes).toString("base64")}` };
}

export interface LeituraCompleta {
  leitura: LeituraDocumento;
  lidos: CampoDocumento[];
  naoLidos: CampoDocumento[];
  conferir: readonly CampoDocumento[];
  /** O fornecedor da empresa com o CNPJ lido; null = não cadastrado (ou o documento não trouxe o CNPJ) */
  fornecedor: { id: string; nome: string; ativo: boolean } | null;
  /** A categoria pelo histórico do fornecedor cadastrado; null = sem fornecedor ou sem histórico (fica para a pessoa) */
  categoria: CategoriaSugerida | null;
  avisos: string[];
}

export async function completarLeitura(empresaId: string, leitura: LeituraDocumento): Promise<LeituraCompleta> {
  const doc = leitura.fornecedorDocumento;
  const [fornecedor, empresa] = await Promise.all([
    doc ? prisma.fornecedor.findFirst({
      where: { empresaId, documento: { in: [...new Set([doc, formatarCpfCnpj(doc)])] } },
      select: { id: true, nome: true, ativo: true },
    }) : null,
    leitura.tipo === "NFE" ? prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } }) : null,
  ]);
  const avisos: string[] = [];
  // No XML o destinatário sempre vem; na leitura por IA, só avisa quando ela leu o destinatário (sem ler, não acusa)
  if (empresa && (leitura.origem === "xml_nfe" || leitura.destinatarioDocumento) && !mesmaRaizCnpj(leitura.destinatarioDocumento, empresa.cnpj)) {
    avisos.push(`Esta NF-e foi emitida para ${leitura.destinatarioDocumento ? `o CNPJ/CPF ${formatarCpfCnpj(leitura.destinatarioDocumento)}` : "outro destinatário"}, não para a sua empresa. Confira antes de salvar.`);
  }
  if (fornecedor && !fornecedor.ativo) avisos.push(`O fornecedor ${fornecedor.nome} está inativo no cadastro.`);
  const categoria = fornecedor ? await categoriaDoHistorico(empresaId, fornecedor.id) : null;
  const { lidos, naoLidos } = camposDaLeitura(leitura);
  // Valor e vencimento sempre; o que a IA leu com dúvida, também
  const conferir = [...new Set([...CAMPOS_CONFERIR, ...(leitura.duvidosos ?? []).filter((c) => lidos.includes(c))])];
  return { leitura, lidos, naoLidos, conferir, fornecedor, categoria, avisos };
}
