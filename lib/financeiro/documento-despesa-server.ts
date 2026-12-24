/**
 * FRIVO IA, FASE 2 — o que a leitura do documento ganha no servidor, sempre dentro da empresa da sessão:
 *  - o fornecedor cadastrado com aquele CNPJ (gravado só com dígitos; cadastros antigos podem estar com máscara,
 *    como em Notas fiscais de compra);
 *  - o aviso quando a NF-e foi emitida para outro CNPJ (mesma raiz = a própria empresa ou uma filial);
 *  - a categoria sugerida pelo histórico daquele fornecedor na empresa (PR3);
 *  - as contas que parecem ser o mesmo documento, para o aviso de duplicidade (PR4).
 * Nada é gravado aqui: a conta só nasce no Salvar da Nova despesa.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatarCpfCnpj } from "@/lib/utils";
import { condicoesDaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { nomeSeguro } from "@/lib/anexos";
import { sha256Hex } from "@/lib/arquivos/chave";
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
  return { nome, tipo, tamanho: bytes.length, conteudo: `data:${tipo};base64,${Buffer.from(bytes).toString("base64")}`, sha256: sha256Hex(bytes) };
}

/** Por que a conta já existente parece ser o mesmo documento */
export type MotivoDuplicidade = "chave" | "boleto" | "valor";

/** Uma conta a pagar da empresa (ou uma NF-e de Notas fiscais de compra) que parece ser o mesmo documento */
export interface Duplicidade {
  tipo: "conta" | "nota";
  id: string;
  numero: string;
  descricao: string;
  /** "AAAA-MM-DD" */
  vencimento: string | null;
  valor: number | null;
  motivo: MotivoDuplicidade;
}

/** Quantas contas parecidas a tela mostra, no máximo */
export const MAX_DUPLICIDADES = 3;

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * PR4: o aviso de duplicidade antes de salvar. Dentro da empresa, fora as canceladas, uma conta a pagar com a mesma
 * chave da NF-e, o mesmo boleto (linha digitável ou código de barras) ou o mesmo fornecedor + valor + vencimento (o
 * total, ou a 1ª parcela quando o documento é parcelado). As parcelas de um lançamento contam uma vez. A NF-e que já
 * está em Notas fiscais de compra também entra (o lançamento pode ter saído de lá). Só avisa: quem decide é a pessoa.
 * `semFolha`: quem lê não tem a permissão Folha, e a conta de folha não aparece no aviso.
 */
export async function duplicidadesDaLeitura(empresaId: string, leitura: LeituraDocumento, fornecedorId: string | null, semFolha = false): Promise<Duplicidade[]> {
  const pares: { valor: number; vencimento: string }[] = [];
  if (leitura.valor != null && leitura.vencimento) pares.push({ valor: leitura.valor, vencimento: leitura.vencimento });
  const p1 = leitura.parcelas.length > 1 ? leitura.parcelas[0] : null;
  if (p1 && !pares.some((p) => p.valor === p1.valor && p.vencimento === p1.vencimento)) pares.push({ valor: p1.valor, vencimento: p1.vencimento });
  const ou: Prisma.ContaPagarWhereInput[] = [];
  if (leitura.chaveNfe) ou.push({ chaveNfe: leitura.chaveNfe });
  if (leitura.codigoBarras) ou.push({ codigoBarrasBoleto: leitura.codigoBarras });
  if (leitura.linhaDigitavel) ou.push({ linhaDigitavel: leitura.linhaDigitavel });
  if (fornecedorId) {
    for (const p of pares) {
      const inicio = new Date(`${p.vencimento}T00:00:00.000Z`);
      if (Number.isNaN(inicio.getTime())) continue;
      ou.push({ fornecedorId, valorTotal: p.valor, dataVencimento: { gte: inicio, lt: new Date(inicio.getTime() + 86_400_000) } });
    }
  }
  const fora = ou.length && semFolha ? [(await condicoesDaFolha(empresaId)).semFolha] : [];
  const [contas, nota] = await Promise.all([
    ou.length ? prisma.contaPagar.findMany({
      where: { empresaId, status: { not: "CANCELADO" }, OR: ou, AND: fora },
      select: {
        id: true, numero: true, descricao: true, lancamentoId: true, chaveNfe: true, linhaDigitavel: true,
        codigoBarrasBoleto: true, valorTotal: true, dataVencimento: true,
      },
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      take: 30,
    }) : [],
    leitura.chaveNfe ? prisma.notaCompra.findFirst({
      where: { empresaId, chaveAcesso: leitura.chaveNfe },
      select: { id: true, numero: true, valorTotal: true, emitenteNome: true },
    }) : null,
  ]);
  // Um por lançamento, na ordem da mais recente; das parcelas, a 1ª (a conta do lançamento), quando ela veio
  const porLancamento = new Map<string, (typeof contas)[number]>();
  for (const c of contas) {
    const lancamento = c.lancamentoId ?? c.id;
    if (!porLancamento.has(lancamento) || c.id === lancamento) porLancamento.set(lancamento, c);
  }
  const achadas: Duplicidade[] = [];
  for (const c of porLancamento.values()) {
    const motivo: MotivoDuplicidade = leitura.chaveNfe && c.chaveNfe === leitura.chaveNfe ? "chave"
      : (leitura.codigoBarras && c.codigoBarrasBoleto === leitura.codigoBarras) || (leitura.linhaDigitavel && c.linhaDigitavel === leitura.linhaDigitavel) ? "boleto"
      : "valor";
    achadas.push({ tipo: "conta", id: c.id, numero: c.numero, descricao: c.descricao, vencimento: dia(c.dataVencimento), valor: Number(c.valorTotal), motivo });
  }
  // A chave e o boleto antes do "parecido" (mesmo fornecedor, valor e vencimento)
  const ordem: Record<MotivoDuplicidade, number> = { chave: 0, boleto: 1, valor: 2 };
  achadas.sort((a, b) => ordem[a.motivo] - ordem[b.motivo]);
  const lista = achadas.slice(0, MAX_DUPLICIDADES);
  // A nota só aparece sozinha: quando já há conta com a chave, a conta diz mais que a nota
  if (nota && !lista.some((d) => d.motivo === "chave")) {
    lista.unshift({ tipo: "nota", id: nota.id, numero: nota.numero, descricao: nota.emitenteNome, vencimento: null, valor: Number(nota.valorTotal), motivo: "chave" });
  }
  return lista;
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
  /** PR4: contas (ou a NF-e em Notas fiscais de compra) que parecem ser o mesmo documento; [] = nenhuma */
  duplicadas: Duplicidade[];
  avisos: string[];
}

export async function completarLeitura(empresaId: string, leitura: LeituraDocumento, semFolha = false): Promise<LeituraCompleta> {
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
  const [categoria, duplicadas] = await Promise.all([
    fornecedor ? categoriaDoHistorico(empresaId, fornecedor.id) : null,
    duplicidadesDaLeitura(empresaId, leitura, fornecedor?.id ?? null, semFolha),
  ]);
  const { lidos, naoLidos } = camposDaLeitura(leitura);
  // Valor e vencimento sempre; o que a IA leu com dúvida, também
  const conferir = [...new Set([...CAMPOS_CONFERIR, ...(leitura.duvidosos ?? []).filter((c) => lidos.includes(c))])];
  return { leitura, lidos, naoLidos, conferir, fornecedor, categoria, duplicadas, avisos };
}
