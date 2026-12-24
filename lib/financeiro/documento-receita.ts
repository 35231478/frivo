/**
 * NOVA RECEITA › PREENCHER COM A AJUDA DA IA (prova de 22/12, linha 60): a leitura que vira a Nova receita preenchida,
 * como o "Preencher com IA" do Conta Azul. O espelho do Ler documento da Nova despesa (documento-despesa.ts), do outro
 * lado: o documento é da EMPRESA (ela emitiu a nota) e quem paga é o CLIENTE (destinatário da NF-e, tomador da NFS-e).
 *
 * Arquivo puro (sem banco e sem IA). Dois leitores exatos, sem custo:
 *  - o XML da NF-e (lib/compras/nfe.ts › lerNfe): cliente = destinatário, número, emissão, valor e duplicatas;
 *  - o XML da NFS-e do padrão nacional (lib/notas-recebidas/regras.ts › lerNfseNacional): cliente = tomador, número,
 *    competência, valor do serviço e a descrição do serviço.
 * Foto e PDF (a nota, o contrato, o pedido do cliente) vão para a leitura com IA (documento-receita-ia.ts), no mesmo
 * formato. Regra que não muda: o que o documento não traz fica VAZIO; valor e vencimento são sempre conferidos; nada é
 * gravado aqui (quem grava é o Salvar da Nova receita).
 */
import { ErroNfe, TAMANHO_MAX_XML, lerNfe } from "@/lib/compras/nfe";
import { ErroXmlRecebido, lerNfseNacional } from "@/lib/notas-recebidas/regras";
import { ErroDocumento, centavos, dataValida, nomeLegivel, tipoDoArquivo, type ParcelaLida } from "@/lib/financeiro/documento-despesa";
import { chaveDiaBR } from "@/lib/fuso";

export type OrigemLeituraReceita = "xml_nfe" | "xml_nfse" | "ia";
export type TipoDocumentoReceita = "NFE" | "NFSE" | "CONTRATO" | "PEDIDO" | "RECIBO" | "OUTRO";

/** Os campos que a leitura procura, na ordem da tela */
export const CAMPOS_RECEITA = ["cliente", "numeroDocumento", "dataEmissao", "valor", "vencimento", "descricao"] as const;
export type CampoReceita = (typeof CAMPOS_RECEITA)[number];

export const ROTULO_CAMPO_RECEITA: Record<CampoReceita, string> = {
  cliente: "Cliente", numeroDocumento: "Número do documento", dataEmissao: "Data de emissão", valor: "Valor",
  vencimento: "Vencimento", descricao: "Descrição",
};

export interface LeituraReceita {
  origem: OrigemLeituraReceita;
  tipo: TipoDocumentoReceita;
  /** só dígitos (14 do CNPJ ou 11 do CPF) */
  clienteDocumento: string | null;
  clienteNome: string | null;
  numeroDocumento: string | null;
  /** "AAAA-MM-DD": a competência da NFS-e ou a emissão */
  dataEmissao: string | null;
  /** O valor da nota (o do serviço, antes das retenções) */
  valor: number | null;
  /** O valor líquido que a NFS-e informa (com as retenções): a tela avisa quando é menor que o valor */
  valorLiquido: number | null;
  vencimento: string | null;
  parcelas: ParcelaLida[];
  /** O serviço ou o objeto do documento, como está escrito */
  descricao: string | null;
  /** A chave da NF-e (44) ou da NFS-e (50) */
  chave: string | null;
  /** Quem emitiu (só dígitos): a rota avisa quando não é a empresa */
  emitenteDocumento: string | null;
  /** 2 = a nota é de homologação (teste): a tela avisa */
  homologacao: boolean;
  duvidosos: CampoReceita[];
}

export const leituraReceitaVazia = (origem: OrigemLeituraReceita, tipo: TipoDocumentoReceita): LeituraReceita => ({
  origem, tipo, clienteDocumento: null, clienteNome: null, numeroDocumento: null, dataEmissao: null, valor: null, valorLiquido: null,
  vencimento: null, parcelas: [], descricao: null, chave: null, emitenteDocumento: null, homologacao: false, duvidosos: [],
});

const MAX_DESCRICAO = 300;
const descricaoCurta = (s: string | null | undefined) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, MAX_DESCRICAO) : null;
};

/** O XML da NF-e emitida pela empresa → a leitura (o cliente é o destinatário) */
export function lerXmlNfeReceita(xml: string): LeituraReceita {
  let n;
  try { n = lerNfe(xml); } catch (e) {
    throw new ErroDocumento(e instanceof ErroNfe ? e.message : "Não foi possível ler o XML: confira se é o XML da NF-e (modelo 55).");
  }
  const parcelas = n.duplicatas
    .map((d) => ({ numero: d.numero, vencimento: dataValida(d.vencimento), valor: centavos(d.valor) }))
    .filter((d): d is ParcelaLida => !!d.vencimento && d.valor > 0)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  return {
    ...leituraReceitaVazia("xml_nfe", "NFE"),
    clienteDocumento: n.destinatario.documento || null,
    clienteNome: n.destinatario.nome || null,
    numeroDocumento: n.numero || null,
    dataEmissao: chaveDiaBR(n.dataEmissao),
    valor: n.totais.nota > 0 ? centavos(n.totais.nota) : null,
    // Sem duplicata a nota não diz quando o cliente paga: o vencimento fica vazio (a pessoa informa)
    vencimento: parcelas[0]?.vencimento ?? null,
    parcelas: parcelas.length > 1 ? parcelas : [],
    chave: n.chave,
    emitenteDocumento: n.emitente.cnpj || null,
  };
}

/** O XML da NFS-e do padrão nacional emitida pela empresa → a leitura (o cliente é o tomador) */
export function lerXmlNfseReceita(xml: string): LeituraReceita {
  let n;
  try { n = lerNfseNacional(xml); } catch (e) {
    throw new ErroDocumento(e instanceof ErroXmlRecebido ? e.message : "Não foi possível ler o XML da NFS-e. Envie outro arquivo.");
  }
  return {
    ...leituraReceitaVazia("xml_nfse", "NFSE"),
    clienteDocumento: n.tomadorDocumento,
    clienteNome: n.tomadorNome,
    numeroDocumento: n.numero || null,
    dataEmissao: n.competencia ?? chaveDiaBR(n.dataEmissao),
    valor: n.valor > 0 ? centavos(n.valor) : null,
    valorLiquido: n.valorLiquido != null && n.valorLiquido > 0 ? centavos(n.valorLiquido) : null,
    descricao: descricaoCurta(n.descricao),
    chave: n.chave,
    emitenteDocumento: n.emitente.documento,
    homologacao: n.ambiente === "HOMOLOGACAO",
  };
}

/** O XML emitido pela empresa: NF-e ou NFS-e do padrão nacional (pelo conteúdo, não pelo nome do arquivo) */
export function lerXmlReceita(xml: string): LeituraReceita {
  if (Buffer.byteLength(xml, "utf8") > TAMANHO_MAX_XML) throw new ErroDocumento("XML maior que 2 MB: confira se é o arquivo da nota.");
  if (/<(?:\w+:)?infNFSe\b/.test(xml)) return lerXmlNfseReceita(xml);
  if (/<(?:\w+:)?infNFe\b/.test(xml)) return lerXmlNfeReceita(xml);
  throw new ErroDocumento("XML não reconhecido: envie o XML da NF-e ou da NFS-e (padrão nacional) emitida pela empresa.");
}

export type ResultadoReceitaSemIa =
  | { ok: true; leitura: LeituraReceita }
  | { ok: false; precisaIa: true; tipo: "pdf" | "imagem" }
  | { ok: false; precisaIa: false; erro: string };

/** O XML é lido aqui; a foto e o PDF voltam com `precisaIa` (a leitura com IA é outra etapa, com custo e limite) */
export function lerDocumentoReceitaSemIa(bytes: Uint8Array | null | undefined): ResultadoReceitaSemIa {
  if (!bytes?.length) return { ok: false, precisaIa: false, erro: "Envie o XML da nota, a foto ou o PDF do documento." };
  const tipo = tipoDoArquivo(bytes);
  if (tipo === "pdf" || tipo === "imagem") return { ok: false, precisaIa: true, tipo };
  if (tipo !== "xml") return { ok: false, precisaIa: false, erro: "Arquivo não reconhecido: envie o XML da nota, a foto ou o PDF do documento." };
  try {
    return { ok: true, leitura: lerXmlReceita(new TextDecoder("utf-8").decode(bytes)) };
  } catch (e) {
    return { ok: false, precisaIa: false, erro: e instanceof ErroDocumento ? e.message : "Não foi possível ler o documento. Tente de novo." };
  }
}

const ROTULO_TIPO: Record<TipoDocumentoReceita, string> = {
  NFE: "NF-e", NFSE: "NFS-e", CONTRATO: "Contrato", PEDIDO: "Pedido", RECIBO: "Recibo", OUTRO: "Documento",
};

/** "NFS-e 28732", "Contrato": o documento, como o aviso o chama */
export function nomeDoDocumentoReceita(l: LeituraReceita): string {
  return l.numeroDocumento ? `${ROTULO_TIPO[l.tipo]} ${l.numeroDocumento}` : ROTULO_TIPO[l.tipo];
}

/**
 * A descrição que a Nova receita já traz (a pessoa pode trocar): o serviço escrito no documento; sem ele, o documento
 * e o cliente ("NF-e 4521 · Hotel Ipê Real").
 */
export function descricaoDaLeituraReceita(l: LeituraReceita, nomeCadastro?: string | null): string {
  if (l.descricao) return l.descricao;
  const quem = nomeCadastro?.trim() || nomeLegivel(l.clienteNome);
  return [nomeDoDocumentoReceita(l), quem].filter(Boolean).join(" · ").slice(0, 500);
}

/** O que a leitura achou e o que ficou vazio */
export function camposDaLeituraReceita(l: LeituraReceita): { lidos: CampoReceita[]; naoLidos: CampoReceita[] } {
  const tem: Record<CampoReceita, boolean> = {
    cliente: !!(l.clienteDocumento || l.clienteNome), numeroDocumento: !!l.numeroDocumento, dataEmissao: !!l.dataEmissao,
    valor: l.valor != null, vencimento: !!l.vencimento, descricao: !!l.descricao,
  };
  return { lidos: CAMPOS_RECEITA.filter((c) => tem[c]), naoLidos: CAMPOS_RECEITA.filter((c) => !tem[c]) };
}
