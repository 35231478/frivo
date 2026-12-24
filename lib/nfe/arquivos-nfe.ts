/**
 * NF-e de produto (PR5) — regras puras (servidor e tela): os arquivos da nota (DANFE, XML, cancelamento e carta de
 * correção) e quando cada um existe, os destinatários do e-mail e o atalho que leva do motivo da falha ao cadastro
 * que corrige.
 */
import { LINK_DADOS_FISCAIS, LINK_NFE_PRODUTO } from "@/lib/nfe/nota-nfe";

export const TIPOS_ARQUIVO_NFE = {
  pdf: { rotulo: "DANFE (PDF)", nome: "danfe", ext: "pdf" },
  xml: { rotulo: "XML da nota", nome: "nfe", ext: "xml" },
  "cancelamento-xml": { rotulo: "XML do cancelamento", nome: "cancelamento", ext: "xml" },
  "cce-pdf": { rotulo: "Carta de correção (PDF)", nome: "cce", ext: "pdf" },
  "cce-xml": { rotulo: "Carta de correção (XML)", nome: "cce", ext: "xml" },
} as const;
export type TipoArquivoNfe = keyof typeof TIPOS_ARQUIVO_NFE;
export const ehTipoArquivoNfe = (v: string): v is TipoArquivoNfe => Object.prototype.hasOwnProperty.call(TIPOS_ARQUIVO_NFE, v);

export interface NotaParaArquivo {
  status: string;
  plugnotasId?: string | null;
  cancelamentoStatus?: string | null;
  correcoes?: { status: string }[];
}

/** Se o arquivo existe para esta nota, ou o porquê não (nada de link que não baixa) */
export function arquivoDisponivel(n: NotaParaArquivo, tipo: TipoArquivoNfe): { ok: true } | { ok: false; motivo: string } {
  const autorizada = n.status === "CONCLUIDO" || n.status === "CANCELADO";
  if (!autorizada || !n.plugnotasId) return { ok: false, motivo: "O DANFE e o XML só existem depois que a nota é autorizada." };
  if (tipo === "cancelamento-xml" && n.status !== "CANCELADO") return { ok: false, motivo: "A nota não foi cancelada." };
  if ((tipo === "cce-pdf" || tipo === "cce-xml") && !(n.correcoes ?? []).some((c) => c.status === "CONCLUIDO")) {
    return { ok: false, motivo: "A nota não tem carta de correção registrada." };
  }
  return { ok: true };
}

/** Nome do arquivo baixado: danfe-001-000000012.pdf */
export const nomeArquivoNfe = (tipo: TipoArquivoNfe, serie: number, numero: number) =>
  `${TIPOS_ARQUIVO_NFE[tipo].nome}-${String(serie).padStart(3, "0")}-${String(numero).padStart(9, "0")}.${TIPOS_ARQUIVO_NFE[tipo].ext}`;

/* ───────── E-mail ───────── */

export const MAXIMO_DESTINATARIOS_NFE = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Os e-mails digitados (vírgula, ponto e vírgula ou espaço), sem repetidos; os inválidos à parte */
export function lerDestinatarios(texto: string): { validos: string[]; invalidos: string[] } {
  const partes = texto.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
  const validos = [...new Set(partes.filter((e) => EMAIL.test(e)))];
  const invalidos = [...new Set(partes.filter((e) => !EMAIL.test(e)))];
  return { validos, invalidos };
}

/* ───────── Motivo da falha → atalho para corrigir ───────── */

export interface Atalho { link: string; rotulo: string }

/** A rejeição e, na sequência, como resolver (o texto do emissor para ela, quando existe) */
export const juntarAjuda = (mensagem: string, ajuda: string) =>
  !mensagem || !ajuda || mensagem.includes(ajuda) ? mensagem || ajuda : `${mensagem.replace(/[.\s]+$/, "")}. Como resolver: ${ajuda}`;

/**
 * O atalho do motivo da rejeição: o cadastro que ele aponta (cliente, produto, emitente) quando dá para saber pelo
 * texto da SEFAZ ou do PlugNotas; senão, a origem da nota, onde a nota corrigida vai de novo com o mesmo número.
 */
export function atalhoDoMotivo(motivo: string | null | undefined, origem: { link: string; rotulo: string } | null, clienteId?: string | null): Atalho | null {
  const m = (motivo ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (clienteId && /destinatari|cnpj do dest|cpf do dest|inscricao estadual do dest|ie do dest|cep|municipio do dest|endereco do dest/.test(m)) {
    return { link: `/clientes/${clienteId}/editar`, rotulo: "Editar o cliente" };
  }
  if (/\bncm\b|\bcest\b|\bcfop\b|csosn|ean|gtin|unidade tributavel|origem da mercadoria/.test(m)) {
    return { link: LINK_NFE_PRODUTO, rotulo: "Abrir as regras fiscais" };
  }
  if (/certificado|emitente|ie do emitente|inscricao estadual do emitente|credenciad/.test(m)) {
    return { link: LINK_DADOS_FISCAIS, rotulo: "Abrir Dados fiscais" };
  }
  return origem ? { link: origem.link, rotulo: `Abrir ${origem.rotulo} e enviar de novo` } : null;
}

/** O campo do cadastro do cliente que a rejeição aponta (o formulário abre nele) */
const CAMPO_DO_CLIENTE: [RegExp, string, string][] = [
  [/inscricao estadual|\bie\b/, "inscricaoEstadual", "inscrição estadual"],
  [/\bcep\b/, "cep", "CEP"],
  [/municipio/, "cidade", "cidade"],
  [/endereco/, "endereco", "endereço"],
  [/cnpj|cpf/, "cpfCnpj", "CPF ou CNPJ"],
];

/** O atalho do cliente já no campo que a rejeição aponta; os outros atalhos passam como vieram */
export function atalhoNoCampo(a: Atalho, motivo: string | null | undefined): Atalho {
  if (!/^\/clientes\/[^/]+\/editar$/.test(a.link)) return a;
  const m = (motivo ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const campo = CAMPO_DO_CLIENTE.find(([re]) => re.test(m));
  return campo ? { link: `${a.link}?campo=${campo[1]}`, rotulo: `Corrigir ${campo[2]} do cliente` } : a;
}
