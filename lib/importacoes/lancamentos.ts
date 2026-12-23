/**
 * IMPORTAÇÕES (23/12, paridade com o Conta Azul) — os lançamentos de um arquivo da fila. Regras puras.
 *
 * Um arquivo traz um ou vários lançamentos (um PDF com cinco notas tem cinco). Cada um guarda a página de onde saiu, a
 * leitura vista dos DOIS lados e o lado em que está: despesa (o emitente é o fornecedor) ou receita (o destinatário é o
 * cliente). "Transformar em receita" só troca o lado: nada é lido de novo.
 *
 * O lado sai do CNPJ sempre que dá: nota emitida pela empresa é receita; emitida para ela é despesa. Só sem nenhum dos
 * dois CNPJ vale o que a leitura sugeriu; sem sugestão, despesa.
 */
import { mesmaRaizCnpj } from "@/lib/compras/nfe";
import { leituraVazia, lerDocumentoSemIa, tipoDoArquivo, type LeituraDocumento, type TipoDocumento } from "@/lib/financeiro/documento-despesa";
import { leituraReceitaVazia, lerDocumentoReceitaSemIa, type LeituraReceita, type TipoDocumentoReceita } from "@/lib/financeiro/documento-receita";

export const LADOS = ["DESPESA", "RECEITA"] as const;
export type LadoLancamento = (typeof LADOS)[number];
export const ehLado = (v: unknown): v is LadoLancamento => LADOS.includes(v as LadoLancamento);
export const LABEL_LADO: Record<LadoLancamento, string> = { DESPESA: "Despesa", RECEITA: "Receita" };
export const outroLado = (l: LadoLancamento): LadoLancamento => (l === "DESPESA" ? "RECEITA" : "DESPESA");

export const MSG_SEM_RECEITA = "Sem permissão para criar conta a receber.";

/** Quantos lançamentos um arquivo pode trazer */
export const MAX_LANCAMENTOS_POR_ARQUIVO = 20;

/** A mesma leitura dos dois lados */
export interface LeiturasDoLancamento { despesa: LeituraDocumento; receita: LeituraReceita }

/** O que a leitura de um arquivo devolve para cada lançamento */
export interface LancamentoLido {
  lado: LadoLancamento;
  /** A página do PDF (a 1ª página é 1); null = não deu para saber, ou o arquivo não tem página (XML) */
  pagina: number | null;
  leituras: LeiturasDoLancamento;
}

/** O lado pelos CNPJ (a raiz: a filial é a mesma empresa); sem nenhum dos dois, a sugestão; sem sugestão, despesa */
export function ladoDoDocumento(p: { emitente: string | null; destinatario: string | null; empresa: string | null; sugestao?: LadoLancamento | null }): LadoLancamento {
  const emitiu = mesmaRaizCnpj(p.emitente, p.empresa);
  const recebeu = mesmaRaizCnpj(p.destinatario, p.empresa);
  if (emitiu && !recebeu) return "RECEITA";
  if (recebeu && !emitiu) return "DESPESA";
  return p.sugestao ?? "DESPESA";
}

const TIPO_RECEITA: Record<TipoDocumento, TipoDocumentoReceita> = { NFE: "NFE", NFSE: "NFSE", RECIBO: "RECIBO", BOLETO: "OUTRO", OUTRO: "OUTRO" };
const TIPO_DESPESA: Record<TipoDocumentoReceita, TipoDocumento> = { NFE: "NFE", NFSE: "NFSE", RECIBO: "RECIBO", CONTRATO: "OUTRO", PEDIDO: "OUTRO", OUTRO: "OUTRO" };

/** A leitura de despesa vista como receita: o destinatário vira o cliente (o documento que já estava na fila) */
export function receitaDaDespesa(l: LeituraDocumento): LeituraReceita {
  return {
    ...leituraReceitaVazia(l.origem === "xml_nfe" ? "xml_nfe" : "ia", TIPO_RECEITA[l.tipo]),
    clienteDocumento: l.destinatarioDocumento, numeroDocumento: l.numeroDocumento, dataEmissao: l.dataEmissao, valor: l.valor,
    vencimento: l.vencimento, parcelas: l.parcelas, chave: l.chaveNfe, emitenteDocumento: l.fornecedorDocumento,
  };
}

/** A leitura de receita vista como despesa: quem emitiu vira o fornecedor */
export function despesaDaReceita(l: LeituraReceita, emitenteNome: string | null = null): LeituraDocumento {
  return {
    ...leituraVazia(l.origem === "xml_nfe" ? "xml_nfe" : "ia", TIPO_DESPESA[l.tipo]),
    fornecedorDocumento: l.emitenteDocumento, fornecedorNome: emitenteNome, numeroDocumento: l.numeroDocumento, dataEmissao: l.dataEmissao,
    valor: l.valor, vencimento: l.vencimento, parcelas: l.parcelas, destinatarioDocumento: l.clienteDocumento,
    chaveNfe: l.tipo === "NFE" ? l.chave : null,
  };
}

export type ResultadoXml = { ok: true; leituras: LeiturasDoLancamento } | { ok: false; precisaIa: true; tipo: "pdf" | "imagem" } | { ok: false; precisaIa: false; erro: string };

/** O XML da NF-e ou da NFS-e do padrão nacional, dos dois lados, sem custo. Foto e PDF voltam com `precisaIa` */
export function lerXmlDosDoisLados(bytes: Uint8Array): ResultadoXml {
  const tipo = tipoDoArquivo(bytes);
  if (tipo === "pdf" || tipo === "imagem") return { ok: false, precisaIa: true, tipo };
  const receita = lerDocumentoReceitaSemIa(bytes);
  if (!receita.ok) return { ok: false, precisaIa: false, erro: receita.precisaIa ? "Arquivo não reconhecido." : receita.erro };
  const despesa = lerDocumentoSemIa({ bytes });
  return { ok: true, leituras: { receita: receita.leitura, despesa: despesa.ok ? despesa.leitura : despesaDaReceita(receita.leitura, emitenteDaNfse(bytes)) } };
}

/** O nome de quem emitiu a NFS-e (o leitor da receita guarda só o CNPJ dele) */
function emitenteDaNfse(bytes: Uint8Array): string | null {
  const emit = /<(?:\w+:)?emit\b[^>]*>([\s\S]*?)<\/(?:\w+:)?emit>/.exec(new TextDecoder("utf-8").decode(bytes))?.[1];
  const nome = emit ? /<(?:\w+:)?xNome\b[^>]*>([^<]+)</.exec(emit)?.[1].trim() : null;
  return nome ? nome.replace(/&amp;/g, "&").slice(0, 150) : null;
}

/* ───────── A página ───────── */

const digitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/**
 * A página de onde o lançamento saiu, conferida no texto do próprio PDF: primeiro pelo que é único (a chave da nota, a
 * linha digitável), depois por valor e CNPJ de quem emitiu na mesma página. Sem achar (PDF digitalizado), vale a que a
 * leitura informou, se ela existe no arquivo; senão, nenhuma.
 */
export function paginaDoLancamento(l: LeiturasDoLancamento, informada: number | null, textos: readonly string[], total: number): number | null {
  const nums = textos.map(digitos);
  for (const unico of [l.despesa.chaveNfe ?? l.receita.chave, l.despesa.linhaDigitavel, l.despesa.codigoBarras]) {
    const d = digitos(unico);
    if (d.length < 40) continue;
    const i = nums.findIndex((t) => t.includes(d));
    if (i >= 0) return i + 1;
  }
  const valida = informada != null && Number.isInteger(informada) && informada >= 1 && informada <= total ? informada : null;
  const cnpj = digitos(l.despesa.fornecedorDocumento);
  if (cnpj.length === 14 && l.despesa.valor != null) {
    const valor = l.despesa.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const cabem = textos.flatMap((t, i) => (nums[i].includes(cnpj) && t.includes(valor) ? [i + 1] : []));
    // Duas notas iguais em páginas diferentes: a informada desempata
    if (cabem.length) return valida != null && cabem.includes(valida) ? valida : cabem[0];
  }
  return valida;
}

/** O mesmo documento lido duas vezes (a 2ª via no fim do PDF): fica o primeiro. Só pela chave ou pela linha digitável */
export function semRepetidos<T extends { leituras: LeiturasDoLancamento }>(itens: readonly T[]): T[] {
  const vistos = new Set<string>();
  return itens.filter((i) => {
    const marcas = [i.leituras.despesa.chaveNfe ?? i.leituras.receita.chave, i.leituras.despesa.linhaDigitavel].map(digitos).filter((d) => d.length >= 40);
    if (marcas.some((m) => vistos.has(m))) return false;
    marcas.forEach((m) => vistos.add(m));
    return true;
  });
}

/* ───────── Situação e textos ───────── */

/** A situação do arquivo pelos lançamentos dele: Pendente enquanto sobrar um; Lançado se algum virou conta */
export function situacaoDoDocumento(itens: readonly { situacao: string }[]): "PENDENTE" | "LANCADO" | "DESCARTADO" {
  if (!itens.length || itens.some((i) => i.situacao === "PENDENTE")) return "PENDENTE";
  return itens.some((i) => i.situacao === "LANCADO") ? "LANCADO" : "DESCARTADO";
}

/** Quem está do outro lado: o fornecedor (despesa) ou o cliente (receita), como o documento o chama */
export function contraparteLida(l: LeiturasDoLancamento | null, lado: LadoLancamento): { nome: string | null; documento: string | null } {
  if (!l) return { nome: null, documento: null };
  return lado === "RECEITA"
    ? { nome: l.receita.clienteNome?.trim() || null, documento: l.receita.clienteDocumento }
    : { nome: l.despesa.fornecedorNome?.trim() || null, documento: l.despesa.fornecedorDocumento };
}

/** "Importado de notas.pdf, página 3.": a observação da conta. A página só aparece quando o arquivo tem mais de um */
export const observacaoDaConta = (nome: string, pagina: number | null, varios: boolean) => `Importado de ${nome}${varios && pagina ? `, página ${pagina}` : ""}.`;

