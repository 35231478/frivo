/**
 * Leitura do extrato do banco em arquivo OFX (docs/fluxo-extrato/proposta.md, Parte 7). Regra pura, sem banco: o
 * servidor (conciliacao-server) e os testes usam a mesma função.
 *
 * O OFX vem em dois jeitos: o antigo (SGML, versão 1, com cabeçalho "OFXHEADER:100" e tags sem fechamento) e o novo
 * (XML, versão 2). Os dois têm as mesmas tags; a leitura pega cada <STMTTRN> (uma linha do extrato) e, dela, a data
 * (DTPOSTED), o valor com sinal (TRNAMT), o identificador do banco (FITID), o documento (CHECKNUM ou REFNUM) e a
 * descrição (MEMO e NAME). O arquivo em si não é guardado: só as linhas e o saldo que o banco informa (LEDGERBAL).
 */

export interface LinhaOfx {
  /** "AAAA-MM-DD" */
  data: string;
  /** Com sinal: entrada positiva, saída negativa */
  valor: number;
  descricao: string;
  documento: string | null;
  /** O identificador da linha no banco (FITID). Sem FITID, um feito dos dados da linha, igual a cada importação */
  idBanco: string;
}

export interface ExtratoOfx {
  linhas: LinhaOfx[];
  /** O período que o banco diz que o arquivo cobre (DTSTART e DTEND), quando diz */
  inicio: string | null;
  fim: string | null;
  /** O banco e a conta do arquivo (BANKID e ACCTID), quando vêm */
  banco: string | null;
  conta: string | null;
  /** O saldo da conta que o banco informa no arquivo (LEDGERBAL), no fim do dia `dia`; null quando o arquivo não traz */
  saldo: SaldoOfx | null;
}

export interface SaldoOfx {
  valor: number;
  /** "AAAA-MM-DD" */
  dia: string;
}

export type LeituraOfx = { ok: true; extrato: ExtratoOfx } | { ok: false; erro: string };

export const MSG_OFX = {
  naoEOfx: "Este arquivo não é um extrato OFX. No banco, exporte o extrato no formato OFX (Money) e tente de novo.",
  vazio: "O arquivo não tem lançamentos.",
  grande: "O arquivo passa de 5 MB. Exporte um período menor.",
} as const;

export const MAX_BYTES_OFX = 5 * 1024 * 1024;

/**
 * O texto do arquivo: o OFX novo e o que diz "ENCODING:UTF-8" vêm em UTF-8; o antigo dos bancos brasileiros costuma
 * vir em Windows-1252 (CHARSET:1252), com acento.
 */
export function textoDoOfx(bytes: Uint8Array): string {
  const cabeca = new TextDecoder("latin1").decode(bytes.subarray(0, 600)).toUpperCase();
  const utf8 = /ENCODING:\s*UTF-?8/.test(cabeca) || /<\?XML[^>]*ENCODING="UTF-?8"/.test(cabeca) || (/<\?XML/.test(cabeca) && !/ENCODING="/.test(cabeca));
  if (utf8) return new TextDecoder("utf-8").decode(bytes);
  // Sem dizer: tenta UTF-8 e, se tiver byte que não é UTF-8, lê como Windows-1252
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const desescapar = (s: string) => s.replace(/&(#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e.startsWith("#")) return String.fromCharCode(Number(e.slice(1)));
  return ENTIDADES[e.toLowerCase()] ?? m;
});

/** O valor de uma tag folha: "<TAG>valor" (SGML) ou "<TAG>valor</TAG>" (XML) */
function folha(bloco: string, tag: string): string | null {
  const m = new RegExp(`<${tag}>([^<\\r\\n]*)`, "i").exec(bloco);
  if (!m) return null;
  const v = desescapar(m[1]).replace(/\s+/g, " ").trim();
  return v || null;
}

/** "20261207100000[-3:BRT]" → "2026-12-07" (só o dia; o OFX dá o dia do banco) */
export function dataDoOfx(v: string | null): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(v ?? "");
  if (!m) return null;
  const [, a, mes, d] = m;
  const data = new Date(Date.UTC(Number(a), Number(mes) - 1, Number(d)));
  if (data.getUTCFullYear() !== Number(a) || data.getUTCMonth() !== Number(mes) - 1 || data.getUTCDate() !== Number(d)) return null;
  return `${a}-${mes}-${d}`;
}

/** "-6.50", "-6,50" ou "1.234,56" → número (em reais, duas casas) */
export function valorDoOfx(v: string | null): number | null {
  if (!v) return null;
  let t = v.replace(/\s/g, "");
  if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (t.includes(",")) t = t.replace(",", ".");
  if (!/^[+-]?\d+(\.\d+)?$/.test(t)) return null;
  return Math.round(Number(t) * 100) / 100;
}

/** A descrição: MEMO e NAME, os dois quando dizem coisas diferentes (um não contém o outro) */
function descricaoDaLinha(memo: string | null, nome: string | null, tipo: string | null): string {
  const a = memo ?? "", b = nome ?? "";
  if (a && b) {
    const A = a.toUpperCase(), B = b.toUpperCase();
    if (A.includes(B)) return a;
    if (B.includes(A)) return b;
    return `${b} ${a}`;
  }
  return a || b || tipo || "Lançamento do banco";
}

/** Os blocos <STMTTRN> do arquivo (o SGML às vezes não fecha: o bloco vai até o próximo ou o fim da lista) */
function blocos(texto: string): string[] {
  const partes = texto.split(/<STMTTRN>/i).slice(1);
  return partes.map((p) => p.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]);
}

/**
 * O saldo do arquivo: BALAMT do <LEDGERBAL> (o saldo contábil, não o disponível), no dia de DTASOF. O arquivo só tem
 * as linhas até o fim do período (DTEND): quando o banco data o saldo depois disso (o dia em que o arquivo foi
 * gerado), vale o fim do período, que é até onde o arquivo conhece o dinheiro. Sem DTASOF, o fim do período ou o dia
 * da última linha.
 */
export function saldoDoOfx(texto: string, fim: string | null, ultimaLinha: string | null): SaldoOfx | null {
  const bloco = /<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|$)/i.exec(texto)?.[1];
  if (!bloco) return null;
  const valor = valorDoOfx(folha(bloco, "BALAMT"));
  if (valor === null) return null;
  const asof = dataDoOfx(folha(bloco, "DTASOF"));
  const dia = asof && fim && asof > fim ? fim : asof ?? fim ?? ultimaLinha;
  return dia ? { valor, dia } : null;
}

/** Lê o extrato. Não grava nada: só devolve as linhas, ou o motivo de não dar */
export function lerOfx(texto: string): LeituraOfx {
  if (!/<OFX>/i.test(texto) && !/OFXHEADER/i.test(texto)) return { ok: false, erro: MSG_OFX.naoEOfx };
  const linhas: LinhaOfx[] = [];
  const vistos = new Map<string, number>();
  for (const b of blocos(texto)) {
    const data = dataDoOfx(folha(b, "DTPOSTED"));
    const valor = valorDoOfx(folha(b, "TRNAMT"));
    if (!data || valor === null || valor === 0) continue; // linha sem data ou sem valor: o banco não mexeu no dinheiro
    const descricao = descricaoDaLinha(folha(b, "MEMO"), folha(b, "NAME"), folha(b, "TRNTYPE")).slice(0, 300);
    const documento = (folha(b, "CHECKNUM") ?? folha(b, "REFNUM"))?.slice(0, 60) ?? null;
    const fitid = folha(b, "FITID");
    let id = fitid ? fitid.slice(0, 200) : `sem-id:${data}:${valor.toFixed(2)}:${descricao}`;
    // O mesmo identificador duas vezes no arquivo (banco que repete): a segunda ganha um número
    const n = (vistos.get(id) ?? 0) + 1;
    vistos.set(id, n);
    if (n > 1) id = `${id}#${n}`;
    linhas.push({ data, valor, descricao, documento, idBanco: id });
  }
  if (!linhas.length && !/<STMTTRN>/i.test(texto) && !/<BANKTRANLIST>/i.test(texto)) return { ok: false, erro: MSG_OFX.naoEOfx };
  linhas.sort((a, b) => a.data.localeCompare(b.data));
  const fim = dataDoOfx(folha(texto, "DTEND"));
  return {
    ok: true,
    extrato: {
      linhas,
      inicio: dataDoOfx(folha(texto, "DTSTART")), fim,
      banco: folha(texto, "BANKID"), conta: folha(texto, "ACCTID"),
      saldo: saldoDoOfx(texto, fim, linhas.at(-1)?.data ?? null),
    },
  };
}

/**
 * O mesmo identificador numa linha de outro dia ou de outro valor não é a mesma linha: há banco que recomeça a contagem
 * a cada arquivo. Sem isto, a linha nova sumia como se já estivesse na conta. Ela ganha um identificador próprio, com a
 * data e o valor, igual a cada importação (importar o arquivo de novo não duplica). `jaNaConta`: as linhas da conta com
 * os identificadores do arquivo. A mesma data e o mesmo valor com outra descrição continua sendo a mesma linha.
 */
export function separarCodigoRepetido(linhas: readonly LinhaOfx[], jaNaConta: readonly Pick<LinhaOfx, "idBanco" | "data" | "valor">[]): LinhaOfx[] {
  const porId = new Map(jaNaConta.map((l) => [l.idBanco, l]));
  return linhas.map((l) => {
    const j = porId.get(l.idBanco);
    if (!j || (j.data === l.data && Math.round(j.valor * 100) === Math.round(l.valor * 100))) return l;
    return { ...l, idBanco: `${l.idBanco}@${l.data}:${l.valor.toFixed(2)}` };
  });
}
