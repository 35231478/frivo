/**
 * NOTAS RECEBIDAS, PR3 — regras puras da NF-e recebida (sem banco, sem rede): a nota destinada como o PlugNotas
 * devolve na Distribuição DF-e (GET /nfe/destinada) e a manifestação do destinatário.
 *
 * O fluxo da SEFAZ: a NF-e emitida contra o CNPJ chega primeiro como RESUMO (sem itens e sem o XML completo). O
 * PlugNotas manifesta a "Ciência da operação" sozinho e, depois dela, o XML completo fica disponível. A manifestação
 * CONCLUSIVA é da empresa (Confirmação, Desconhecimento ou Operação não realizada), em até 180 dias da autorização.
 */
import { chaveValida } from "@/lib/compras/nfe";

const txt = (v: unknown): string => (v == null ? "" : String(v)).trim();
const no = (v: unknown): Record<string, unknown> | undefined =>
  (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const digitos = (v: unknown) => txt(v).replace(/\D/g, "");

/* ───────── A chave de acesso ───────── */

/**
 * As partes da chave de 44 dígitos: cUF(2) AAMM(4) CNPJ do emitente(14) modelo(2) série(3) número(9) tpEmis(1)
 * código(8) DV(1). O resumo da SEFAZ não traz número nem série: saem daqui.
 */
export function partesDaChave(chave: string) {
  return {
    cnpjEmitente: chave.slice(6, 20),
    modelo: chave.slice(20, 22),
    serie: String(Number(chave.slice(22, 25))),
    numero: String(Number(chave.slice(25, 34))),
  };
}

/* ───────── A nota destinada (GET /nfe/destinada) ───────── */

export const MANIFESTACOES = ["CIENCIA", "CONFIRMACAO", "DESCONHECIMENTO", "NAO_REALIZADA"] as const;
export type Manifestacao = (typeof MANIFESTACOES)[number];
export const MANIFESTACOES_CONCLUSIVAS = ["CONFIRMACAO", "DESCONHECIMENTO", "NAO_REALIZADA"] as const;
export type ManifestacaoConclusiva = (typeof MANIFESTACOES_CONCLUSIVAS)[number];
export const ehConclusiva = (v: unknown): v is ManifestacaoConclusiva => MANIFESTACOES_CONCLUSIVAS.includes(v as ManifestacaoConclusiva);

export const SITUACOES_MANIFESTACAO = ["PROCESSANDO", "REGISTRADA", "REJEITADA"] as const;
export type SituacaoManifestacao = (typeof SITUACOES_MANIFESTACAO)[number];

/** O nome da operação no PlugNotas (o corpo do POST /nfe/{chave}/manifestacao e o retorno da busca) */
export const OPERACAO_PLUGNOTAS: Record<Manifestacao, string> = {
  CIENCIA: "CIENCIADAOPERACAO",
  CONFIRMACAO: "CONFIRMACAODAOPERACAO",
  DESCONHECIMENTO: "DESCONHECIMENTODAOPERACAO",
  NAO_REALIZADA: "OPERACAONAOREALIZADA",
};
const DO_PLUGNOTAS = Object.fromEntries(Object.entries(OPERACAO_PLUGNOTAS).map(([k, v]) => [v, k])) as Record<string, Manifestacao>;

export const LABEL_MANIFESTACAO: Record<Manifestacao, string> = {
  CIENCIA: "Ciência da operação",
  CONFIRMACAO: "Operação confirmada",
  DESCONHECIMENTO: "Operação desconhecida",
  NAO_REALIZADA: "Operação não realizada",
};

/** O texto do botão de cada manifestação conclusiva */
export const ACAO_MANIFESTACAO: Record<ManifestacaoConclusiva, string> = {
  CONFIRMACAO: "Confirmar operação",
  DESCONHECIMENTO: "Desconhecer operação",
  NAO_REALIZADA: "Operação não realizada",
};

export interface EventoManifestacao {
  manifestacao: Manifestacao;
  situacao: SituacaoManifestacao;
  em: Date | null;
  resposta: string | null;
}

/** A situação do evento como o PlugNotas devolve (CONCLUIDO, REJEITADO, PROCESSANDO...) */
export function situacaoDoEvento(status: unknown): SituacaoManifestacao {
  const s = txt(status).toUpperCase();
  if (s.startsWith("CONCLU")) return "REGISTRADA";
  if (s.startsWith("REJEIT") || s.startsWith("ERRO") || s.startsWith("FALHA")) return "REJEITADA";
  return "PROCESSANDO";
}

/** Um evento do grupo `manifestacao` da nota destinada (ou do GET .../manifestacao/status) */
export function lerEventoManifestacao(e: unknown): EventoManifestacao | null {
  const o = no(e);
  const manifestacao = DO_PLUGNOTAS[txt(o?.operacao).toUpperCase()];
  if (!manifestacao) return null;
  const em = txt(o?.data) ? new Date(txt(o?.data)) : null;
  return {
    manifestacao,
    situacao: situacaoDoEvento(o?.status),
    em: em && !Number.isNaN(em.getTime()) ? em : null,
    resposta: txt(o?.respostaSefaz).slice(0, 500) || null,
  };
}

/**
 * A manifestação que vale para a tela: a conclusiva mais recente; sem conclusiva, a ciência. Uma conclusiva rejeitada
 * pela SEFAZ só vale se não houver outra depois.
 */
export function manifestacaoAtual(eventos: EventoManifestacao[]): EventoManifestacao | null {
  const porData = [...eventos].sort((a, b) => (b.em?.getTime() ?? 0) - (a.em?.getTime() ?? 0));
  return porData.find((e) => ehConclusiva(e.manifestacao)) ?? porData.find((e) => e.manifestacao === "CIENCIA") ?? null;
}

export interface NfeDestinada {
  chave: string;
  numero: string;
  serie: string;
  dataEmissao: Date;
  emitenteCnpj: string;
  emitenteNome: string;
  valor: number;
  /** A natureza da operação */
  descricao: string | null;
  cancelada: boolean;
  /** O destinatário, quando a nota veio completa (o resumo não traz) */
  destinatarioDocumento: string | null;
  xmlCompleto: boolean;
  manifestacao: EventoManifestacao | null;
}

/**
 * Lê uma nota da busca. null = não entra: chave inválida, denegada ou rejeitada, sem data ou sem valor. O emitente,
 * o número e a série saem da chave quando o resumo não traz.
 */
export function lerNfeDestinada(r: unknown): NfeDestinada | null {
  const o = no(r);
  const chave = digitos(o?.chave);
  if (!chaveValida(chave)) return null;
  const status = txt(o?.status).toUpperCase();
  if (status === "DENEGADO" || status === "REJEITADO") return null;
  const partes = partesDaChave(chave);
  if (partes.modelo !== "55") return null;
  const emit = no(o?.emitente);
  const dest = no(o?.destinatario);
  const total = no(o?.total);
  const dataTxt = txt(o?.dataEmissao) || txt(o?.dataAutorizacao);
  const dataEmissao = dataTxt ? new Date(dataTxt) : null;
  if (!dataEmissao || Number.isNaN(dataEmissao.getTime())) return null;
  const valorTxt = txt(total?.valorNfe) || txt(o?.valorNfe) || txt(o?.valor);
  const valor = Number(valorTxt);
  if (!valorTxt || !Number.isFinite(valor) || valor < 0) return null;
  const emitenteCnpj = digitos(emit?.cpfCnpj) || partes.cnpjEmitente;
  const eventos = (Array.isArray(o?.manifestacao) ? o.manifestacao : [])
    .map(lerEventoManifestacao).filter((e): e is EventoManifestacao => !!e);
  return {
    chave,
    numero: txt(o?.numero) ? String(Number(txt(o?.numero))) : partes.numero,
    serie: txt(o?.serie) ? String(Number(txt(o?.serie))) : partes.serie,
    dataEmissao,
    emitenteCnpj: emitenteCnpj.slice(0, 14),
    emitenteNome: (txt(emit?.razaoSocial) || txt(emit?.nomeFantasia) || emitenteCnpj).slice(0, 200),
    valor: Math.round(valor * 100) / 100,
    descricao: txt(o?.natureza).slice(0, 2000) || null,
    cancelada: status === "CANCELADO",
    destinatarioDocumento: digitos(dest?.cpfCnpj) || null,
    // Sem o campo, a nota trouxe os itens (só a completa traz)
    xmlCompleto: typeof o?.xmlCompleto === "boolean" ? o.xmlCompleto : Array.isArray(o?.itens) && o.itens.length > 0,
    manifestacao: manifestacaoAtual(eventos),
  };
}

/* ───────── A manifestação conclusiva ───────── */

/** A SEFAZ aceita a manifestação conclusiva até 180 dias depois da autorização (NT 2020.001) */
export const PRAZO_MANIFESTACAO_DIAS = 180;
export const JUSTIFICATIVA_MIN = 15;
export const JUSTIFICATIVA_MAX = 255;

export function prazoDaManifestacao(dataEmissao: Date): Date {
  return new Date(dataEmissao.getTime() + PRAZO_MANIFESTACAO_DIAS * 86_400_000);
}

/** null = pode manifestar; senão, o motivo (aparece no item desabilitado do menu e na recusa da rota) */
export function motivoNaoManifestar(n: {
  tipo: string; cancelada: boolean; dataEmissao: Date;
  manifestacao: string | null; manifestacaoSituacao: string | null;
}, agora: Date = new Date()): string | null {
  if (n.tipo !== "NFE") return "Só a NF-e tem manifestação.";
  if (n.cancelada) return "A nota foi cancelada pelo emitente.";
  if (n.manifestacaoSituacao === "PROCESSANDO" && ehConclusiva(n.manifestacao)) return "A manifestação enviada ainda está com a SEFAZ.";
  if (n.manifestacaoSituacao === "REGISTRADA" && ehConclusiva(n.manifestacao)) {
    return `A nota já tem manifestação registrada: ${LABEL_MANIFESTACAO[n.manifestacao].toLowerCase()}.`;
  }
  if (agora.getTime() > prazoDaManifestacao(n.dataEmissao).getTime()) return `O prazo de ${PRAZO_MANIFESTACAO_DIAS} dias para a manifestação acabou.`;
  return null;
}

/* ───────── PR4: Gerar compra e Reprocessar pela chave ───────── */

/**
 * Pode gerar a nota de compra da NF-e? null = pode; senão, o motivo (o item do menu fica desabilitado com ele). A
 * compra nasce do XML completo (itens, impostos, duplicatas): o resumo ainda não serve.
 */
export function motivoNaoGerarCompra(n: { cancelada: boolean; temXml: boolean; temCompra: boolean; temConta: boolean }): string | null {
  if (n.temCompra) return "Esta nota já tem nota de compra.";
  if (n.temConta) return "Esta nota já está ligada a uma conta a pagar.";
  if (n.cancelada) return "A nota foi cancelada pelo emitente.";
  if (!n.temXml) return "O XML completo ainda não chegou da SEFAZ.";
  return null;
}

/** O PlugNotas aceita até 18 chaves por pedido de reprocessamento */
export const MAX_CHAVES_REPROCESSAR = 18;

/**
 * As chaves que a pessoa colou (uma por linha, com ou sem espaços e pontos): as válidas de NF-e (modelo 55, dígito
 * certo), sem repetir, e as que não servem, como foram escritas.
 */
export function lerChaves(texto: string): { validas: string[]; invalidas: string[] } {
  const validas: string[] = [];
  const invalidas: string[] = [];
  for (const bruta of texto.split(/[\n,;]+/)) {
    const escrita = bruta.trim();
    if (!escrita) continue;
    const chave = escrita.replace(/\D/g, "");
    if (chaveValida(chave) && chave.slice(20, 22) === "55") { if (!validas.includes(chave)) validas.push(chave); }
    else invalidas.push(escrita);
  }
  return { validas, invalidas };
}

/** A justificativa da "Operação não realizada": null = válida; senão, a mensagem */
export function erroJustificativa(texto: string | null | undefined): string | null {
  const t = (texto ?? "").trim();
  if (t.length < JUSTIFICATIVA_MIN) return `Escreva a justificativa com pelo menos ${JUSTIFICATIVA_MIN} caracteres.`;
  if (t.length > JUSTIFICATIVA_MAX) return `A justificativa pode ter até ${JUSTIFICATIVA_MAX} caracteres.`;
  return null;
}
