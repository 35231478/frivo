/**
 * FRIVO IA, FASE 2 — LANÇAR A PARTIR DE DOCUMENTO. A leitura que vira a Nova despesa preenchida.
 *
 * Arquivo puro (sem banco e sem IA). Dois leitores exatos, sem custo:
 *  - o XML da NF-e (lib/compras/nfe.ts › lerNfe, o mesmo de Notas de compra): fornecedor, número, emissão, valor,
 *    duplicatas (vencimentos e parcelas) e a chave de acesso;
 *  - a linha digitável ou o código de barras do boleto (lib/financeiro/boleto.ts › lerBoleto, só leitura): valor,
 *    vencimento, linha e código, com os dígitos verificadores conferidos.
 * Foto e PDF vão para a leitura com IA (lib/financeiro/documento-despesa-ia.ts), que devolve este mesmo formato.
 *
 * Regra que não muda: o campo que o documento não traz fica VAZIO (null) e é listado em `naoLidos`; nada é inventado.
 * Valor e vencimento são sempre marcados para a pessoa conferir, e nada é gravado aqui: quem grava é o Salvar da tela.
 */
import { ErroNfe, TAMANHO_MAX_XML, lerNfe, type EnderecoNfe } from "@/lib/compras/nfe";
import { lerBoleto } from "@/lib/financeiro/boleto";
import { chaveDiaBR } from "@/lib/fuso";

export type OrigemLeitura = "xml_nfe" | "xml_nfse" | "boleto" | "ia";
export type TipoDocumento = "NFE" | "NFSE" | "BOLETO" | "RECIBO" | "OUTRO";

/** Os campos que a leitura procura, na ordem em que a tela os mostra */
export const CAMPOS_DOCUMENTO = [
  "fornecedor", "numeroDocumento", "dataEmissao", "valor", "vencimento", "linhaDigitavel", "chaveNfe",
] as const;
export type CampoDocumento = (typeof CAMPOS_DOCUMENTO)[number];

export const ROTULO_CAMPO: Record<CampoDocumento, string> = {
  fornecedor: "Fornecedor", numeroDocumento: "Número do documento", dataEmissao: "Data de emissão", valor: "Valor",
  vencimento: "Vencimento", linhaDigitavel: "Linha digitável", chaveNfe: "Chave da NF-e",
};

/** Valor e vencimento: sempre conferidos pela pessoa, mesmo quando lidos */
export const CAMPOS_CONFERIR: readonly CampoDocumento[] = ["valor", "vencimento"];

export interface ParcelaLida { numero: string; vencimento: string; valor: number }

export interface LeituraDocumento {
  origem: OrigemLeitura;
  tipo: TipoDocumento;
  /** só dígitos (14 do CNPJ ou 11 do CPF) */
  fornecedorDocumento: string | null;
  fornecedorNome: string | null;
  numeroDocumento: string | null;
  /** "AAAA-MM-DD" (dia de Brasília) */
  dataEmissao: string | null;
  valor: number | null;
  /** O vencimento (à vista) ou o 1º vencimento (parcelado) */
  vencimento: string | null;
  /** Duas ou mais: a conta sai parcelada, uma conta por parcela */
  parcelas: ParcelaLida[];
  linhaDigitavel: string | null;
  codigoBarras: string | null;
  chaveNfe: string | null;
  /** Para quem a NF-e foi emitida (só dígitos): a rota avisa quando não é a empresa */
  destinatarioDocumento: string | null;
  /** Importações: quem recebeu a nota, para o documento da própria empresa virar receita (o cliente é ele) */
  destinatarioNome?: string | null;
  /** Importações: o que é (o serviço, a compra da fatura do cartão), como está escrito */
  descricao?: string | null;
  /** Importações: a página do PDF de onde saiu (a 1ª é 1), conferida no texto do arquivo */
  pagina?: number | null;
  /** Importações: o CNPJ de quem emitiu, como lido, quando não passa na conferência: só diz se a nota é da própria empresa */
  emitenteLido?: string | null;
  /** O contato e o endereço do fornecedor (o "Cadastrar fornecedor" da Nova despesa já abre com eles) */
  fornecedorTelefone: string | null;
  fornecedorEmail: string | null;
  fornecedorEndereco: string | null;
  /** O que a IA leu com dúvida (dígito borrado, parte cortada): a tela marca para conferir. Os leitores exatos: [] */
  duvidosos: CampoDocumento[];
}

export class ErroDocumento extends Error {
  /** O que a IA cobrou por uma leitura que não serviu: entra no gasto da empresa */
  gasto?: { uso: { entrada: number; saida: number; cacheLeitura: number; cacheEscrita: number }; modelo: string; custoUsd: number };
  constructor(message: string, public status = 400) { super(message); }
}

export const leituraVazia = (origem: OrigemLeitura, tipo: TipoDocumento): LeituraDocumento => ({
  origem, tipo, fornecedorDocumento: null, fornecedorNome: null, numeroDocumento: null, dataEmissao: null, valor: null,
  vencimento: null, parcelas: [], linhaDigitavel: null, codigoBarras: null, chaveNfe: null, destinatarioDocumento: null,
  fornecedorTelefone: null, fornecedorEmail: null, fornecedorEndereco: null, duvidosos: [],
});

/** Palavras que ficam minúsculas no meio do nome ("Comercio e Distribuicao"); siglas societárias ficam em maiúsculas */
const MINUSCULAS = new Set(["e", "de", "da", "do", "das", "dos", "di", "du", "em", "na", "no", "para", "com"]);
const SIGLAS = new Set(["ME", "EPP", "EIRELI", "SA", "S/A", "S.A.", "S.A", "LTDA-ME", "MEI", "SP", "RJ", "MG", "PR", "SC", "RS"]);

/**
 * O nome como se escreve: a razão social do XML vem toda em maiúsculas ("FRIGELAR COMERCIO E DISTRIBUICAO S.A.") e
 * vira "Frigelar Comercio e Distribuicao S.A.". Nome que já tem minúsculas fica como está. Sem acento inventado.
 */
export function nomeLegivel(nome: string | null | undefined): string {
  const s = (nome ?? "").replace(/\s+/g, " ").trim();
  if (!s || /[a-zà-ÿ]/.test(s)) return s;
  return s.split(" ").map((p, i) => {
    if (SIGLAS.has(p) || /^([A-Z]\.){2,}$/.test(p)) return p;
    if (p === "LTDA" || p === "LTDA.") return p === "LTDA" ? "Ltda" : "Ltda.";
    const m = p.toLocaleLowerCase("pt-BR");
    if (i > 0 && MINUSCULAS.has(m)) return m;
    // Palavra com hífen ou barra: cada parte com a inicial maiúscula
    return m.replace(/(^|[-/(])([a-zà-ÿ0-9])/g, (_x, a: string, b: string) => a + b.toLocaleUpperCase("pt-BR"));
  }).join(" ");
}

const cepComHifen = (cep: string | null) => (cep && /^\d{8}$/.test(cep) ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep);

export const dataValida = (s: string | null | undefined): string | null => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) ? s : null);
export const centavos = (n: number) => Math.round(n * 100) / 100;

/** O XML da NF-e de compra → a leitura. Erro claro quando o XML não é uma NF-e válida. */
export function lerXmlNfeDespesa(xml: string): LeituraDocumento {
  if (Buffer.byteLength(xml, "utf8") > TAMANHO_MAX_XML) throw new ErroDocumento("XML maior que 2 MB: confira se é o arquivo da nota.");
  let n;
  try { n = lerNfe(xml); } catch (e) {
    throw new ErroDocumento(e instanceof ErroNfe ? e.message : "Não foi possível ler o XML: confira se é o XML da NF-e (modelo 55).");
  }
  const parcelas = n.duplicatas
    .map((d) => ({ numero: d.numero, vencimento: dataValida(d.vencimento), valor: centavos(d.valor) }))
    .filter((d): d is ParcelaLida => !!d.vencimento && d.valor > 0)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  return {
    ...leituraVazia("xml_nfe", "NFE"),
    fornecedorDocumento: n.emitente.cnpj || null,
    fornecedorNome: n.emitente.nome || null,
    numeroDocumento: n.numero || null,
    dataEmissao: chaveDiaBR(n.dataEmissao),
    valor: n.totais.nota > 0 ? centavos(n.totais.nota) : null,
    // Sem duplicata a nota não diz quando pagar: o vencimento fica vazio (a pessoa informa), nunca a emissão
    vencimento: parcelas[0]?.vencimento ?? null,
    parcelas: parcelas.length > 1 ? parcelas : [],
    chaveNfe: n.chave,
    destinatarioDocumento: n.destinatario.documento,
    destinatarioNome: n.destinatario.nome || null,
    fornecedorTelefone: n.emitente.telefone,
    fornecedorEmail: n.emitente.email,
    fornecedorEndereco: enderecoLegivel(n.emitente.endereco),
  };
}

/** "Av das Nacoes Unidas, 4777, Pinheiros, Sao Paulo/SP, CEP 05477-000" (o que o XML trouxe, sem inventar) */
function enderecoLegivel(e: EnderecoNfe | null): string | null {
  if (!e) return null;
  const rua = [nomeLegivel(e.logradouro), e.numero, nomeLegivel(e.complemento)].filter(Boolean).join(", ");
  const cidade = [nomeLegivel(e.cidade), e.uf].filter(Boolean).join("/");
  const partes = [rua, nomeLegivel(e.bairro), cidade, e.cep ? `CEP ${cepComHifen(e.cep)}` : ""].filter(Boolean);
  return partes.length ? partes.join(", ").slice(0, 300) : null;
}

/** A linha digitável (ou o código de barras) do boleto → a leitura. O beneficiário não está na linha: fica vazio. */
export function lerBoletoDespesa(texto: string, hoje: Date = new Date()): LeituraDocumento {
  const r = lerBoleto(texto, hoje);
  if (!r.ok) throw new ErroDocumento(r.erro);
  const b = r.boleto;
  return {
    ...leituraVazia("boleto", "BOLETO"),
    valor: b.valor && b.valor > 0 ? centavos(b.valor) : null,
    vencimento: dataValida(b.vencimento),
    linhaDigitavel: b.linhaDigitavel,
    codigoBarras: b.codigoBarras,
  };
}

export type TipoArquivo = "xml" | "pdf" | "imagem";

/** O tipo pelos BYTES (não pelo nome nem pelo que o navegador diz): XML, PDF ou imagem; outro = null. */
export function tipoDoArquivo(bytes: Uint8Array): TipoArquivo | null {
  const b = bytes;
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "pdf"; // %PDF
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "imagem"; // JPEG
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "imagem"; // PNG
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "imagem"; // WEBP
  // XML: o primeiro caractere que não é BOM nem espaço é "<"
  let i = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
  while (i < b.length && (b[i] === 0x20 || b[i] === 0x09 || b[i] === 0x0a || b[i] === 0x0d)) i++;
  return b[i] === 0x3c ? "xml" : null;
}

export type ResultadoSemIa =
  | { ok: true; leitura: LeituraDocumento }
  | { ok: false; precisaIa: true; tipo: "pdf" | "imagem" }
  | { ok: false; precisaIa: false; erro: string };

/**
 * A leitura que não usa IA: o arquivo XML da NF-e ou o texto colado do boleto. Foto e PDF voltam com `precisaIa`
 * (a leitura com IA é outra etapa, com custo, permissão e módulo próprios).
 */
export function lerDocumentoSemIa(entrada: { bytes?: Uint8Array | null; texto?: string | null }, hoje: Date = new Date()): ResultadoSemIa {
  try {
    if (entrada.bytes?.length) {
      const tipo = tipoDoArquivo(entrada.bytes);
      if (tipo === "pdf" || tipo === "imagem") return { ok: false, precisaIa: true, tipo };
      if (tipo !== "xml") return { ok: false, precisaIa: false, erro: "Arquivo não reconhecido: envie o XML da NF-e, a foto ou o PDF do documento." };
      return { ok: true, leitura: lerXmlNfeDespesa(new TextDecoder("utf-8").decode(entrada.bytes)) };
    }
    const texto = (entrada.texto ?? "").trim();
    if (!texto) return { ok: false, precisaIa: false, erro: "Envie o arquivo ou cole a linha digitável do boleto." };
    return { ok: true, leitura: lerBoletoDespesa(texto, hoje) };
  } catch (e) {
    return { ok: false, precisaIa: false, erro: e instanceof ErroDocumento ? e.message : "Não foi possível ler o documento. Tente de novo." };
  }
}

/** O que a leitura achou e o que ficou vazio (só os campos que esse tipo de documento costuma trazer) */
export function camposDaLeitura(l: LeituraDocumento): { lidos: CampoDocumento[]; naoLidos: CampoDocumento[] } {
  const tem: Record<CampoDocumento, boolean> = {
    fornecedor: !!(l.fornecedorDocumento || l.fornecedorNome),
    numeroDocumento: !!l.numeroDocumento,
    dataEmissao: !!l.dataEmissao,
    valor: l.valor != null,
    vencimento: !!l.vencimento,
    linhaDigitavel: !!l.linhaDigitavel,
    chaveNfe: !!l.chaveNfe,
  };
  // A linha digitável só se espera do boleto; a chave, só da NF-e. O resto se espera de todo documento
  const esperados = CAMPOS_DOCUMENTO.filter((c) => (c === "linhaDigitavel" ? l.tipo === "BOLETO" : c === "chaveNfe" ? l.tipo === "NFE" : true));
  return { lidos: esperados.filter((c) => tem[c]), naoLidos: esperados.filter((c) => !tem[c]) };
}

const ROTULO_TIPO: Record<TipoDocumento, string> = { NFE: "NF-e", NFSE: "NFS-e", BOLETO: "Boleto", RECIBO: "Recibo", OUTRO: "Documento" };

/** "NF-e 4521", "Boleto": o documento, como o aviso e a descrição o chamam */
export function nomeDoDocumento(l: LeituraDocumento): string {
  return l.numeroDocumento ? `${ROTULO_TIPO[l.tipo]} ${l.numeroDocumento}` : ROTULO_TIPO[l.tipo];
}

/** O documento no meio da frase, com o artigo: "a NF-e 4521" ou "o recibo 118" (com `prep`: "pela NF-e", "do recibo") */
export function documentoNaFrase(l: LeituraDocumento, prep = ""): string {
  const nome = nomeDoDocumento(l), nota = l.tipo === "NFE" || l.tipo === "NFSE";
  return `${prep}${nota ? "a" : "o"} ${nota ? nome : nome.charAt(0).toLowerCase() + nome.slice(1)}`;
}

/**
 * A descrição que a Nova despesa já traz; a pessoa pode trocar. Com o fornecedor achado no cadastro, o nome dele
 * ("NF-e 4521 · Frigelar"); sem cadastro, a razão social do documento com as maiúsculas arrumadas.
 */
export function descricaoDaLeitura(l: LeituraDocumento, nomeCadastro?: string | null): string {
  // Sem número (a compra de uma fatura de cartão, um recibo), o que está escrito diz mais que "Documento"
  if (l.descricao && !l.numeroDocumento) return l.descricao.slice(0, 500);
  const quem = nomeCadastro?.trim() || nomeLegivel(l.fornecedorNome);
  return [nomeDoDocumento(l), quem].filter(Boolean).join(" · ").slice(0, 500);
}
