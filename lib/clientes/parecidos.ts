/**
 * CADASTRO REPETIDO (A qualidade do cadastro, 24/12): o que faz dois cadastros da empresa parecerem o mesmo. Regras
 * puras, iguais para o aviso ao criar e para a lista de repetidos; o banco fica em parecidos-server.ts.
 *  - mesmo CPF/CNPJ (com ou sem pontuação), mesmo telefone ou celular, mesmo e-mail;
 *  - nome igual ou quase igual (uma letra de diferença, sem contar acento, "Ltda", "ME"…);
 *  - mesma raiz de CNPJ: matriz e filial, que NÃO são repetidos (cada CNPJ tem as notas dele).
 * CPF/CNPJ diferentes dos dois lados: nome parecido não conta (são pessoas ou empresas diferentes).
 */
import { digitos } from "@/lib/documento";

export type Motivo = "documento" | "telefone" | "email" | "nome" | "nome-parecido" | "matriz-filial";
export const ROTULO_MOTIVO: Record<Motivo, string> = {
  documento: "Mesmo CPF/CNPJ", telefone: "Mesmo telefone", email: "Mesmo e-mail", nome: "Mesmo nome", "nome-parecido": "Nome parecido", "matriz-filial": "Matriz ou filial",
};
const ORDEM: Motivo[] = ["documento", "nome", "telefone", "email", "nome-parecido", "matriz-filial"];

export interface DadosParaComparar { nome?: string | null; nomeFantasia?: string | null; documento?: string | null; telefone?: string | null; celular?: string | null; email?: string | null }
export interface CadastroComparado extends DadosParaComparar {
  /** O id do cliente ou "f:<id>" de quem é só fornecedor (como na lista única) */
  chave: string; nome: string; exibido: string; href: string; etiquetas: string[]; ativo: boolean;
}

/** Palavras que não distinguem uma empresa da outra */
const VAZIAS = new Set(["ltda", "me", "epp", "mei", "eireli", "sa", "s", "a", "cia", "e", "de", "da", "do", "das", "dos", "limitada"]);
const palavras = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);

export interface NomeComparavel { inteiro: string; /** Números e siglas: "Loja 12" e "Loja 13" são duas */ marca: string }
export function nomeComparavel(s: string | null | undefined): NomeComparavel | null {
  const p = palavras(s), uteis = p.filter((x) => !VAZIAS.has(x));
  const lista = uteis.length ? uteis : p;
  if (!lista.length) return null;
  return { inteiro: lista.join(" "), marca: lista.filter((x) => x.length <= 2 || /\d/.test(x)).join(" ") };
}

/** Uma letra a mais, a menos, trocada ou fora de lugar */
export function quaseIgual(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
/** Nome curto com uma letra trocada é outro nome ("Lia" e "Bia") */
const MINIMO_PARECIDO = 8;
/** Os dois nomes são iguais, quase iguais ou de cadastros diferentes (null) */
export function compararNomes(x: NomeComparavel, y: NomeComparavel): "nome" | "nome-parecido" | null {
  if (x.inteiro === y.inteiro) return "nome";
  return x.marca === y.marca && Math.min(x.inteiro.length, y.inteiro.length) >= MINIMO_PARECIDO && quaseIgual(x.inteiro, y.inteiro) ? "nome-parecido" : null;
}

export const nomesDe = (c: Pick<DadosParaComparar, "nome" | "nomeFantasia">) => {
  const vistos = new Map<string, NomeComparavel>();
  for (const s of [c.nome, c.nomeFantasia]) { const n = nomeComparavel(s); if (n) vistos.set(n.inteiro, n); }
  return [...vistos.values()];
};
/** DDD e número, sem o 55; menos de 10 dígitos ou todos iguais não identificam ninguém */
export function foneComparavel(s: string | null | undefined): string | null {
  let d = digitos(s);
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  if ((d.length !== 10 && d.length !== 11) || /^(\d)\1+$/.test(d.slice(2))) return null;
  // Celular com e sem o 9 da frente é o mesmo número
  return d.length === 11 && d[2] === "9" ? d.slice(0, 2) + d.slice(3) : d;
}
const fonesDe = (c: DadosParaComparar) => [c.telefone, c.celular].map(foneComparavel).filter((x): x is string => !!x);
const emailDe = (c: DadosParaComparar) => (c.email ?? "").trim().toLowerCase();
const documentoDe = (c: DadosParaComparar) => { const d = digitos(c.documento); return d.length === 11 || d.length === 14 ? d : ""; };

/** Por que os dois parecem o mesmo cadastro (do mais forte para o mais fraco); vazio = não parecem */
export function motivosDeRepeticao(a: DadosParaComparar, b: DadosParaComparar): Motivo[] {
  const da = documentoDe(a), db = documentoDe(b);
  if (da && da === db) return ["documento"];
  // Os dois têm CPF/CNPJ e são diferentes: só interessa saber que são da mesma empresa
  if (da && db) return da.length === 14 && db.length === 14 && da.slice(0, 8) === db.slice(0, 8) ? ["matriz-filial"] : [];
  const m = new Set<Motivo>();
  const fa = fonesDe(a);
  if (fa.length && fonesDe(b).some((f) => fa.includes(f))) m.add("telefone");
  const ea = emailDe(a);
  if (ea && ea === emailDe(b)) m.add("email");
  for (const x of nomesDe(a)) for (const y of nomesDe(b)) {
    const motivo = compararNomes(x, y);
    if (motivo) m.add(motivo);
  }
  if (m.has("nome")) m.delete("nome-parecido");
  return ORDEM.filter((x) => m.has(x));
}

export interface Parecido { chave: string; nome: string; href: string; etiquetas: string[]; ativo: boolean; motivos: Motivo[] }
const forca = (m: Motivo[]) => ORDEM.indexOf(m[0]) * 10 - m.length;

/** Os cadastros que parecem com o que está sendo digitado, do mais parecido para o menos */
export function parecidosCom(novo: DadosParaComparar, todos: readonly CadastroComparado[], excetoChave?: string | null): Parecido[] {
  return todos.flatMap((c) => {
    if (c.chave === excetoChave) return [];
    const motivos = motivosDeRepeticao(novo, c);
    return motivos.length ? [{ chave: c.chave, nome: c.exibido, href: c.href, etiquetas: c.etiquetas, ativo: c.ativo, motivos }] : [];
  }).sort((a, b) => forca(a.motivos) - forca(b.motivos) || Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, "pt-BR"));
}

export interface GrupoRepetido { motivos: Motivo[]; chaves: string[] }
/** O telefone ou o e-mail de uma administradora aparece em muitos cadastros: acima disto, sozinho, não junta ninguém */
export const MAX_POR_CONTATO = 4;

/**
 * Os grupos de cadastros repetidos da empresa e, à parte, os de matriz e filial. Os candidatos saem de chaves em comum
 * (documento, telefone, e-mail, nome e nome sem uma letra): não compara todos com todos.
 */
export function gruposRepetidos(todos: readonly CadastroComparado[]): { repetidos: GrupoRepetido[]; filiais: GrupoRepetido[] } {
  const porChave = new Map<string, number[]>();
  const por = (k: string, i: number) => { const l = porChave.get(k); if (!l) porChave.set(k, [i]); else if (l[l.length - 1] !== i) l.push(i); };
  const raizes = new Map<string, number[]>();
  todos.forEach((c, i) => {
    const d = documentoDe(c);
    if (d) por(`d:${d}`, i);
    if (d.length === 14) { const r = d.slice(0, 8), l = raizes.get(r); if (l) l.push(i); else raizes.set(r, [i]); }
    for (const f of new Set(fonesDe(c))) por(`t:${f}`, i);
    if (emailDe(c)) por(`e:${emailDe(c)}`, i);
    for (const n of nomesDe(c)) {
      por(`n:${n.inteiro}`, i);
      // Duas grafias a uma letra de distância têm em comum alguma forma sem uma letra
      if (n.inteiro.length >= MINIMO_PARECIDO) for (let k = 0; k < n.inteiro.length; k++) por(`p:${n.inteiro.slice(0, k)}${n.inteiro.slice(k + 1)}`, i);
      if (n.inteiro.length >= MINIMO_PARECIDO) por(`p:${n.inteiro}`, i);
    }
  });
  const pai = todos.map((_, i) => i);
  const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
  const motivosDe = new Map<number, Set<Motivo>>();
  const ligacoes: [number, number, Motivo[]][] = [];
  const vistos = new Set<string>();
  for (const [k, l] of porChave) {
    if (l.length < 2 || ((k[0] === "t" || k[0] === "e") && l.length > MAX_POR_CONTATO)) continue;
    for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) {
      const par = `${l[a]}-${l[b]}`;
      if (vistos.has(par)) continue;
      const m = motivosDeRepeticao(todos[l[a]], todos[l[b]]).filter((x) => x !== "matriz-filial");
      if (!m.length) continue;
      vistos.add(par); ligacoes.push([l[a], l[b], m]);
      pai[raiz(l[a])] = raiz(l[b]);
    }
  }
  for (const [a, , m] of ligacoes) { const r = raiz(a); const s = motivosDe.get(r) ?? new Set<Motivo>(); m.forEach((x) => s.add(x)); motivosDe.set(r, s); }
  const membros = new Map<number, string[]>();
  todos.forEach((c, i) => { const r = raiz(i); if (motivosDe.has(r)) membros.set(r, [...(membros.get(r) ?? []), c.chave]); });
  const repetidos = [...membros].map(([r, chaves]) => ({ motivos: ORDEM.filter((x) => motivosDe.get(r)!.has(x)), chaves }))
    .sort((a, b) => forca(a.motivos) - forca(b.motivos));
  const filiais = [...raizes.values()].flatMap((l) => {
    const distintos = new Set(l.map((i) => documentoDe(todos[i])));
    return distintos.size > 1 ? [{ motivos: ["matriz-filial"] as Motivo[], chaves: l.map((i) => todos[i].chave) }] : [];
  });
  return { repetidos, filiais };
}

/** "Mesmo telefone, nome parecido" */
export const textoDosMotivos = (motivos: readonly Motivo[]) =>
  motivos.map((m, i) => (i ? ROTULO_MOTIVO[m].charAt(0).toLowerCase() + ROTULO_MOTIVO[m].slice(1) : ROTULO_MOTIVO[m])).join(", ");
