/**
 * NOTAS RECEBIDAS — regras puras (sem banco, sem rede): o leitor do XML da NFS-e Nacional, as janelas da busca no
 * PlugNotas, as situações da tela e o aviso do certificado A1.
 *
 * A NFS-e Nacional (leiaute oficial v1.02, http://www.sped.fazenda.gov.br/nfse):
 *   <NFSe><infNFSe Id="NFS{50 dígitos}">
 *     nNFSe, dhProc, emit (CNPJ|CPF, xNome, xFant), valores (vLiq)
 *     <DPS><infDPS> tpAmb, dhEmi, serie, nDPS, dCompet, toma (CNPJ|CPF), serv/cServ/xDescServ, valores/vServPrest/vServ
 */
import { XMLParser } from "fast-xml-parser";
import { chaveDiaBR, inicioMesBR } from "@/lib/fuso";
import { situacaoCertificado } from "@/lib/nfse/regras";
import { formatarData } from "@/lib/utils";

export class ErroXmlRecebido extends Error {}

/** Um XML de NFS-e tem poucos KB; acima disto nem lemos */
export const TAMANHO_MAX_XML_RECEBIDO = 2 * 1024 * 1024;

export const TIPOS_NOTA_RECEBIDA = ["NFSE", "NFE"] as const;
export type TipoNotaRecebida = (typeof TIPOS_NOTA_RECEBIDA)[number];

export const SITUACOES_RECEBIDA = ["A_INFORMAR", "IMPORTADA", "VINCULADA"] as const;
export type SituacaoRecebida = (typeof SITUACOES_RECEBIDA)[number];
export const ehSituacaoRecebida = (v: unknown): v is SituacaoRecebida => SITUACOES_RECEBIDA.includes(v as SituacaoRecebida);

/** Os nomes do Conta Azul */
export const LABEL_SITUACAO_RECEBIDA: Record<SituacaoRecebida, string> = {
  A_INFORMAR: "A informar",
  IMPORTADA: "Importada automaticamente",
  VINCULADA: "Vinculada",
};
export const TOM_SITUACAO_RECEBIDA: Record<SituacaoRecebida, "atencao" | "ok" | "info"> = {
  A_INFORMAR: "atencao",
  IMPORTADA: "ok",
  VINCULADA: "info",
};

/** "900-12" (série e número); sem série, só o número */
export const serieNumero = (serie: string | null | undefined, numero: string) => (serie ? `${serie}-${numero}` : numero);

/* ───────── Leitor do XML da NFS-e Nacional ───────── */

export interface NfseLida {
  /** Os 50 dígitos do Id da nota, sem o "NFS" */
  chave: string;
  numero: string;
  /** Série e número da DPS (o "RPS" do padrão nacional) */
  serie: string | null;
  numeroDps: string | null;
  dataEmissao: Date;
  /** AAAA-MM-DD */
  competencia: string | null;
  valor: number;
  valorLiquido: number | null;
  emitente: { documento: string; nome: string };
  tomadorDocumento: string | null;
  /** O nome do tomador (a Nova receita lida da NFS-e mostra quando o cliente não está cadastrado) */
  tomadorNome: string | null;
  descricao: string | null;
  /** 1 = produção, 2 = homologação (tpAmb) */
  ambiente: "PRODUCAO" | "HOMOLOGACAO" | null;
}

const leitor = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false, // tudo como texto: os números são lidos aqui, sem perder casas
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
});

type No = Record<string, unknown> | undefined;
const txt = (v: unknown): string => (v == null ? "" : typeof v === "object" ? String((v as Record<string, unknown>)["#text"] ?? "") : String(v)).trim();
const opc = (v: unknown) => txt(v) || null;
const no = (v: unknown): No => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const digitos = (v: unknown) => txt(v).replace(/\D/g, "");

function numero(v: unknown): number | null {
  const s = txt(v);
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function data(v: unknown): Date | null {
  const s = txt(v);
  if (!s) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00-03:00` : s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Lê o XML da NFS-e Nacional (com ou sem a assinatura, com ou sem o prefixo do namespace) */
export function lerNfseNacional(xml: string): NfseLida {
  if (!xml?.trim()) throw new ErroXmlRecebido("O XML da nota veio vazio.");
  if (xml.length > TAMANHO_MAX_XML_RECEBIDO) throw new ErroXmlRecebido("O XML da nota é grande demais.");
  let raiz: Record<string, unknown>;
  try {
    raiz = leitor.parse(xml) as Record<string, unknown>;
  } catch {
    throw new ErroXmlRecebido("O XML da nota não pôde ser lido.");
  }
  // A NFSe pode vir sozinha ou dentro de um envelope (ex.: a resposta do ADN)
  const nfse = no(raiz.NFSe) ?? no(no(raiz.NFSeProc)?.NFSe) ?? no(no(raiz.nfseProc)?.NFSe);
  const inf = no(nfse?.infNFSe);
  if (!inf) throw new ErroXmlRecebido("Este XML não é de uma NFS-e do padrão nacional.");
  const chave = txt(inf["@Id"]).replace(/^NFS/i, "");
  if (!/^\d{50}$/.test(chave)) throw new ErroXmlRecebido("A NFS-e veio sem a chave de acesso.");
  const dps = no(no(inf.DPS)?.infDPS);
  const emit = no(inf.emit);
  const prest = no(dps?.prest);
  const documentoEmitente = digitos(emit?.CNPJ) || digitos(emit?.CPF) || digitos(prest?.CNPJ) || digitos(prest?.CPF);
  if (!documentoEmitente) throw new ErroXmlRecebido("A NFS-e veio sem o CNPJ de quem emitiu.");
  const dataEmissao = data(dps?.dhEmi) ?? data(inf.dhProc);
  if (!dataEmissao) throw new ErroXmlRecebido("A NFS-e veio sem a data de emissão.");
  const valoresDps = no(dps?.valores);
  const valor = numero(no(valoresDps?.vServPrest)?.vServ);
  if (valor == null) throw new ErroXmlRecebido("A NFS-e veio sem o valor do serviço.");
  const toma = no(dps?.toma);
  const tpAmb = txt(dps?.tpAmb);
  const competencia = txt(dps?.dCompet);
  return {
    chave,
    numero: txt(inf.nNFSe) || txt(dps?.nDPS),
    serie: opc(dps?.serie),
    numeroDps: opc(dps?.nDPS),
    dataEmissao,
    competencia: /^\d{4}-\d{2}-\d{2}$/.test(competencia) ? competencia : null,
    valor,
    valorLiquido: numero(no(inf.valores)?.vLiq),
    emitente: { documento: documentoEmitente, nome: txt(emit?.xNome) || txt(prest?.xNome) || txt(emit?.xFant) || documentoEmitente },
    tomadorDocumento: digitos(toma?.CNPJ) || digitos(toma?.CPF) || null,
    tomadorNome: opc(toma?.xNome),
    descricao: opc(no(no(dps?.serv)?.cServ)?.xDescServ),
    ambiente: tpAmb === "1" ? "PRODUCAO" : tpAmb === "2" ? "HOMOLOGACAO" : null,
  };
}

/* ───────── O resumo que o PlugNotas devolve na busca ───────── */

export interface ResumoRecebida {
  id: string;
  cancelada: boolean;
}

/** O resumo da busca (dadosConsultaResumidaNFSe): só o id e se está cancelada importam; o resto vem do XML */
export function lerResumoNfse(r: unknown): ResumoRecebida | null {
  const o = no(r);
  const id = txt(o?.id);
  if (!id) return null;
  const situacao = txt(o?.situacao).toUpperCase();
  return { id, cancelada: situacao.includes("CANCEL") || !!txt(o?.cancelamento) };
}

/* ───────── As janelas da busca ───────── */

/** O PlugNotas busca até 31 dias por vez */
export const DIAS_POR_JANELA = 31;
/** A data do filtro é a de chegada no PlugNotas: a nova busca volta uns dias para não perder nada no limite */
export const DIAS_DE_FOLGA = 3;

/**
 * De quando buscar: a primeira busca traz o mês atual e o anterior (como o Conta Azul); depois, da última busca
 * que deu certo menos a folga.
 */
export function inicioDaBusca(ultimaBusca: Date | null, agora: Date = new Date()): Date {
  if (!ultimaBusca) return inicioMesBR(agora, -1);
  return new Date(ultimaBusca.getTime() - DIAS_DE_FOLGA * 86_400_000);
}

/** Os períodos de até 31 dias (AAAA-MM-DD, dia de Brasília) entre `de` e `ate`, do mais antigo ao mais novo */
export function janelasDeBusca(de: Date, ate: Date): { dataInicial: string; dataFinal: string }[] {
  const dia = 86_400_000;
  const inicio = new Date(`${chaveDiaBR(de)}T12:00:00Z`).getTime();
  const fim = new Date(`${chaveDiaBR(ate)}T12:00:00Z`).getTime();
  const out: { dataInicial: string; dataFinal: string }[] = [];
  for (let t = inicio; t <= fim; t += DIAS_POR_JANELA * dia) {
    const ultimo = Math.min(t + (DIAS_POR_JANELA - 1) * dia, fim);
    out.push({ dataInicial: new Date(t).toISOString().slice(0, 10), dataFinal: new Date(ultimo).toISOString().slice(0, 10) });
  }
  return out;
}

/* ───────── O certificado A1 ───────── */

export interface AvisoCertificado {
  tipo: "sem_certificado" | "vencido" | "vencendo" | "recusado";
  titulo: string;
  passo: string;
  /** true = a busca não roda até resolver */
  bloqueia: boolean;
}

export const PASSO_NOVO_CERTIFICADO = "Envie o novo certificado A1 (.pfx) em Dados fiscais. A busca volta a rodar na próxima atualização.";

/** O erro do PlugNotas fala do certificado? (vencido, inválido, não encontrado) */
export const ehErroDeCertificado = (mensagem: string | null | undefined) => /certificad/i.test(mensagem ?? "");

/**
 * O aviso do certificado na tela das notas recebidas: sem certificado, vencido (bloqueia a busca), recusado pelo
 * PlugNotas na última busca (bloqueia) ou vencendo em até 30 dias (só avisa).
 */
export function avisoCertificado(p: { temCertificado: boolean; validoAte: Date | null; erroBusca: string | null; agora?: Date }): AvisoCertificado | null {
  if (!p.temCertificado) {
    return { tipo: "sem_certificado", titulo: "Nenhum certificado A1 enviado", passo: "Envie o certificado A1 (.pfx) da empresa em Dados fiscais para ligar a busca.", bloqueia: true };
  }
  const sit = situacaoCertificado(p.validoAte, p.agora);
  if (sit?.vencido && p.validoAte) {
    return { tipo: "vencido", titulo: `Certificado A1 vencido em ${formatarData(p.validoAte)}`, passo: PASSO_NOVO_CERTIFICADO, bloqueia: true };
  }
  if (ehErroDeCertificado(p.erroBusca)) {
    return { tipo: "recusado", titulo: "O PlugNotas recusou o certificado A1", passo: PASSO_NOVO_CERTIFICADO, bloqueia: true };
  }
  if (sit?.vencendo && p.validoAte) {
    return {
      tipo: "vencendo",
      titulo: sit.dias === 0 ? "Certificado A1 vence hoje" : `Certificado A1 vence em ${sit.dias} ${sit.dias === 1 ? "dia" : "dias"}`,
      passo: "Renove o A1 e envie o novo em Dados fiscais antes do vencimento para a busca não parar.",
      bloqueia: false,
    };
  }
  return null;
}
