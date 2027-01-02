/**
 * Duas versões do orçamento lado a lado. Regra pura: casa as linhas das duas e diz o que entrou, o que saiu e o que mudou.
 * A linha não tem número que atravesse as versões (elas são regravadas a cada edição): casa pela descrição, a observação e
 * o grupo; depois pelo item do cadastro. Item repetido (a mesma evaporadora em dez salas) casa na ordem.
 */
import { round2 } from "@/lib/arredondar";

export interface LinhaDaVersao {
  tipo: "SERVICO" | "PRODUTO"; catalogoId: string | null; descricao: string; quantidade: number; valorUnitario: number; valorTotal: number;
  observacao: string | null;
  /** "Térreo · Recepção", quando a linha tem */
  grupo: string | null;
  /** "Consultório 1 a 5", quando a linha tem equipamento */
  equipamentos?: string | null;
}
export interface LadoDaVersao { linhas: LinhaDaVersao[]; resumo: { rotulo: string; valor: number }[]; total: number }

export type Situacao = "IGUAL" | "MUDOU" | "ENTROU" | "SAIU";
export type CampoDaLinha = "descricao" | "quantidade" | "valorUnitario" | "valorTotal" | "observacao" | "grupo" | "equipamentos";
export interface ParDeLinhas { situacao: Situacao; de: LinhaDaVersao | null; para: LinhaDaVersao | null; mudou: CampoDaLinha[] }
export interface Comparacao { pares: ParDeLinhas[]; resumo: { rotulo: string; de: number; para: number }[]; totalDe: number; totalPara: number; diferencas: number }

const CAMPOS: CampoDaLinha[] = ["descricao", "quantidade", "valorUnitario", "valorTotal", "observacao", "grupo", "equipamentos"];
const texto = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const igual = (a: LinhaDaVersao, b: LinhaDaVersao, c: CampoDaLinha) =>
  typeof a[c] === "number" || typeof b[c] === "number" ? round2(Number(a[c])) === round2(Number(b[c])) : texto(a[c] as string | null) === texto(b[c] as string | null);

/** Da mais exata à mais solta; null = a linha não casa por esta chave */
const CHAVES: ((l: LinhaDaVersao) => string | null)[] = [
  (l) => JSON.stringify([l.tipo, ...CAMPOS.map((c) => (typeof l[c] === "number" ? round2(l[c] as number) : texto(l[c] as string | null)))]),
  (l) => JSON.stringify([l.tipo, texto(l.descricao), texto(l.observacao), texto(l.grupo)]),
  (l) => (l.grupo ? JSON.stringify([l.tipo, texto(l.descricao), texto(l.grupo)]) : null),
  (l) => (l.observacao ? JSON.stringify([l.tipo, texto(l.descricao), texto(l.observacao)]) : null),
  (l) => JSON.stringify([l.tipo, texto(l.descricao)]),
  (l) => (l.catalogoId ? JSON.stringify([l.tipo, l.catalogoId]) : null),
];

export function compararVersoes(de: LadoDaVersao, para: LadoDaVersao): Comparacao {
  /** Índice em `para` → índice em `de` */
  const parDe = new Map<number, number>();
  const livresDe = new Set(de.linhas.keys());
  for (const chave of CHAVES) {
    const fila = new Map<string, number[]>();
    for (const i of livresDe) { const k = chave(de.linhas[i]); if (k) fila.set(k, [...(fila.get(k) ?? []), i]); }
    para.linhas.forEach((l, j) => {
      if (parDe.has(j)) return;
      const k = chave(l), i = k ? fila.get(k)?.shift() : undefined;
      if (i !== undefined) { parDe.set(j, i); livresDe.delete(i); }
    });
  }
  const par = (i: number | null, j: number | null): ParDeLinhas => {
    const a = i === null ? null : de.linhas[i], b = j === null ? null : para.linhas[j];
    const mudou = a && b ? CAMPOS.filter((c) => !igual(a, b, c)) : [];
    return { situacao: !a ? "ENTROU" : !b ? "SAIU" : mudou.length ? "MUDOU" : "IGUAL", de: a, para: b, mudou };
  };
  // Na ordem da versão da direita; o que saiu fica logo depois da linha que vinha antes dele
  const depoisDe = new Map<number, number[]>();
  const casados = new Set(parDe.values());
  for (const i of livresDe) { let antes = i - 1; while (antes >= 0 && !casados.has(antes)) antes--; depoisDe.set(antes, [...(depoisDe.get(antes) ?? []), i]); }
  const sairam = (antes: number) => (depoisDe.get(antes) ?? []).map((i) => par(i, null));
  const pares = [...sairam(-1), ...para.linhas.flatMap((_, j) => { const i = parDe.get(j); return i === undefined ? [par(null, j)] : [par(i, j), ...sairam(i)]; })];

  const rotulos = [...new Set([...para.resumo, ...de.resumo].map((r) => r.rotulo))];
  const valor = (l: LadoDaVersao, r: string) => l.resumo.find((x) => x.rotulo === r)?.valor ?? 0;
  const resumo = rotulos.map((rotulo) => ({ rotulo, de: valor(de, rotulo), para: valor(para, rotulo) })).filter((r) => r.de !== 0 || r.para !== 0);
  return {
    pares, resumo, totalDe: de.total, totalPara: para.total,
    diferencas: pares.filter((p) => p.situacao !== "IGUAL").length + resumo.filter((r) => /^(Desconto|Frete)/.test(r.rotulo) && r.de !== r.para).length,
  };
}
