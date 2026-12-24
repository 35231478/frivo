/**
 * IMPORTAR NFS-e emitida fora do Frivo (regras puras): lê o XML da nota no Padrão Nacional e no ABRASF (o modelo da
 * maioria das prefeituras). Só lê o que está no arquivo; nenhum tributo é calculado nem deduzido aqui.
 */
import { XMLParser } from "fast-xml-parser";

/** Tetos do pedido: arquivos por vez, tamanho de cada um e a soma (o corpo do pedido tem limite no servidor) */
export const MAX_ARQUIVOS_IMPORTAR = 50;
export const MAX_XML_IMPORTAR = 500 * 1024;
export const MAX_SOMA_IMPORTAR = 3 * 1024 * 1024;

export interface NfseEmitida {
  numero: string;
  codigoVerificacao: string | null;
  rpsNumero: string | null;
  rpsSerie: string | null;
  emitidaEm: Date;
  prestadorDocumento: string;
  tomadorDocumento: string | null;
  tomadorNome: string | null;
  valorServicos: number;
  valorDesconto: number;
  /** Em %, como está na nota; null = o XML não diz */
  aliquotaIss: number | null;
  issRetido: boolean;
  /** "14.01" */
  codigoLc116: string | null;
  codigoTributacao: string | null;
  discriminacao: string;
  homologacao: boolean;
  cancelada: boolean;
  /** O XML só desta nota (o arquivo da prefeitura pode trazer várias) */
  xml: string;
}

export class ErroXmlNota extends Error {}
export const ERRO_FORMATO = "O arquivo não é o XML de uma NFS-e do Padrão Nacional nem do modelo ABRASF.";

const leitor = new XMLParser({
  ignoreAttributes: false, attributeNamePrefix: "@", removeNSPrefix: true, trimValues: true, processEntities: true,
  parseTagValue: false, parseAttributeValue: false, // tudo como texto: nenhum número perde casa nem zero à esquerda
});

type No = Record<string, unknown>;
const no = (v: unknown): No | undefined => (v && typeof v === "object" && !Array.isArray(v) ? (v as No) : undefined);
const txt = (v: unknown): string => (v == null ? "" : typeof v === "object" ? txt((v as No)["#text"]) : String(v)).trim();
const opc = (v: unknown) => txt(v) || null;
const digitos = (v: unknown) => txt(v).replace(/\D/g, "");
const valor = (v: unknown): number | null => { const s = txt(v); const n = Number(s); return s && Number.isFinite(n) ? n : null; };
const reais = (v: unknown) => Math.round((valor(v) ?? 0) * 100) / 100;
/** Data sem fuso é a de Brasília; só o dia = meio-dia */
function data(v: unknown): Date | null {
  const s = txt(v);
  if (!s) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00-03:00` : /(Z|[+-]\d{2}:?\d{2})$/.test(s) ? s : `${s}-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
const lc116 = (v: unknown) => { const d = digitos(v).padStart(4, "0"); return digitos(v).length >= 3 ? `${d.slice(0, 2)}.${d.slice(2, 4)}` : null; };
const documento = (v: unknown): string | null => { const n = no(v); const c = no(n?.CpfCnpj) ?? n; return digitos(c?.Cnpj) || digitos(c?.CNPJ) || digitos(c?.Cpf) || digitos(c?.CPF) || null; };

/** Todos os nós com esse nome, em qualquer nível (o envelope muda de prefeitura para prefeitura) */
function achar(v: unknown, nome: string, saida: No[] = []): No[] {
  if (Array.isArray(v)) { v.forEach((x) => achar(x, nome, saida)); return saida; }
  const n = no(v);
  if (!n) return saida;
  for (const [k, x] of Object.entries(n)) {
    if (k === nome) (Array.isArray(x) ? x : [x]).forEach((y) => { const o = no(y); if (o) saida.push(o); });
    else achar(x, nome, saida);
  }
  return saida;
}

type Lida = Omit<NfseEmitida, "xml">;
function conferir(n: Omit<Lida, "emitidaEm"> & { emitidaEm: Date | null }): Lida {
  if (!n.numero) throw new ErroXmlNota("O XML não tem o número da nota: pode ser só o RPS.");
  if (!n.prestadorDocumento) throw new ErroXmlNota("O XML não tem o CNPJ de quem emitiu.");
  if (!n.emitidaEm) throw new ErroXmlNota("O XML não tem a data de emissão.");
  if (!(n.valorServicos > 0)) throw new ErroXmlNota("O XML não tem o valor do serviço.");
  return n as Lida;
}

function lerNacional(inf: No): Lida {
  const dps = no(no(inf.DPS)?.infDPS);
  const v = no(dps?.valores), mun = no(no(v?.trib)?.tribMun), serv = no(no(dps?.serv)?.cServ), toma = no(dps?.toma);
  return conferir({
    numero: txt(inf.nNFSe), codigoVerificacao: txt(inf["@Id"]).replace(/^NFS/i, "") || null,
    rpsNumero: opc(dps?.nDPS), rpsSerie: opc(dps?.serie), emitidaEm: data(inf.dhProc) ?? data(dps?.dhEmi),
    prestadorDocumento: documento(inf.emit) ?? documento(dps?.prest) ?? "",
    tomadorDocumento: documento(toma), tomadorNome: opc(toma?.xNome),
    valorServicos: reais(no(v?.vServPrest)?.vServ), valorDesconto: reais(no(v?.vDescCondIncond)?.vDescIncond),
    aliquotaIss: valor(no(inf.valores)?.pAliqAplic) ?? valor(mun?.pAliq),
    issRetido: ["2", "3"].includes(txt(mun?.tpRetISSQN)),
    codigoLc116: lc116(serv?.cTribNac), codigoTributacao: opc(serv?.cTribNac), discriminacao: txt(serv?.xDescServ),
    homologacao: txt(dps?.tpAmb) === "2", cancelada: false,
  });
}

function lerAbrasf(inf: No, cancelada: boolean): Lida {
  // 2.x: os dados do serviço ficam na declaração; 1.x: na própria nota
  const dec = achar(inf, "InfDeclaracaoPrestacaoServico")[0] ?? inf;
  const serv = no(dec.Servico) ?? no(inf.Servico), v = no(serv?.Valores), nfse = no(inf.ValoresNfse);
  const rps = no(no(dec.Rps)?.IdentificacaoRps) ?? no(inf.IdentificacaoRps);
  const toma = no(dec.Tomador) ?? no(dec.TomadorServico) ?? no(inf.TomadorServico);
  const aliquota = valor(nfse?.Aliquota) ?? valor(v?.Aliquota);
  const prestador = no(inf.PrestadorServico);
  return conferir({
    numero: txt(inf.Numero), codigoVerificacao: opc(inf.CodigoVerificacao), rpsNumero: opc(rps?.Numero), rpsSerie: opc(rps?.Serie),
    emitidaEm: data(inf.DataEmissao), prestadorDocumento: documento(dec.Prestador) ?? documento(prestador?.IdentificacaoPrestador) ?? "",
    tomadorDocumento: documento(toma?.IdentificacaoTomador), tomadorNome: opc(toma?.RazaoSocial),
    valorServicos: reais(v?.ValorServicos), valorDesconto: reais(v?.DescontoIncondicionado),
    // Há prefeitura que escreve 0.05 e há a que escreve 5.00: o ISS nunca passa de 5% nem fica abaixo de 0,1%
    aliquotaIss: aliquota == null ? null : aliquota > 0 && aliquota < 0.1 ? Math.round(aliquota * 1e4) / 100 : aliquota,
    issRetido: txt(serv?.IssRetido ?? v?.IssRetido) === "1",
    codigoLc116: lc116(serv?.ItemListaServico), codigoTributacao: opc(serv?.CodigoTributacaoMunicipio), discriminacao: txt(serv?.Discriminacao),
    homologacao: false, cancelada,
  });
}

/** O trecho de cada nota no arquivo com várias, dentro de uma raiz com os mesmos namespaces; null = não separou */
function trechos(xml: string, tag: string, q: number): string[] | null {
  if (q === 1) return [xml];
  const partes = xml.match(new RegExp(`<((?:[\\w-]+:)?${tag})(?=[\\s>])[\\s\\S]*?</\\1>`, "g")) ?? [];
  if (partes.length !== q) return null;
  const raiz = /<(?![?!])[^>]*>/.exec(xml)?.[0] ?? "";
  const ns = [...new Set(raiz.match(/\sxmlns(?::[\w-]+)?="[^"]*"/g) ?? [])].join("");
  return partes.map((p) => `<?xml version="1.0" encoding="UTF-8"?><ListaNfse${ns}>${p}</ListaNfse>`);
}
const comTrecho = (xml: string, tag: string, notas: Lida[]): NfseEmitida[] => {
  const t = trechos(xml, tag, notas.length);
  return notas.map((n, i) => ({ ...n, xml: t?.[i] ?? xml }));
};

/** As notas do arquivo: uma por serviço prestado, ou várias quando a prefeitura exporta a lista num XML só */
export function lerNotasEmitidas(xml: string): NfseEmitida[] {
  if (!xml?.trim()) throw new ErroXmlNota("O arquivo está vazio.");
  let raiz: unknown;
  try { raiz = leitor.parse(xml); } catch { throw new ErroXmlNota(ERRO_FORMATO); }
  const nacionais = achar(raiz, "infNFSe");
  if (nacionais.length) return comTrecho(xml, "NFSe", nacionais.map(lerNacional));
  const comps = achar(raiz, "CompNfse");
  const notas = (comps.length ? comps : [no(raiz) ?? {}]).flatMap((c) =>
    achar(c, "InfNfse").map((inf) => lerAbrasf(inf, achar(c, "NfseCancelamento").length > 0 || achar(c, "ConfirmacaoCancelamento").length > 0)));
  if (!notas.length) throw new ErroXmlNota(ERRO_FORMATO);
  return comTrecho(xml, "CompNfse", notas);
}

/* ───────── O XML guardado na própria nota ───────── */
const GUARDADO = "data:application/xml;base64,";
export const guardarXml = (xml: string) => GUARDADO + Buffer.from(xml, "utf8").toString("base64");
/** Os bytes do XML da nota importada; null = nota do emissor (o arquivo vem do PlugNotas) */
export const xmlGuardado = (xmlUrl: string | null | undefined): Uint8Array<ArrayBuffer> | null =>
  xmlUrl?.startsWith(GUARDADO) ? new Uint8Array(Buffer.from(xmlUrl.slice(GUARDADO.length), "base64")) : null;
