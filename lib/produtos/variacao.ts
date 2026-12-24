/**
 * Frente F (item 6): VARIAÇÃO DE PRODUTO — regras puras (sem banco).
 *
 * Um produto principal ganha atributos (ex.: Capacidade com 9.000 e 12.000; Cor com Branco e Preto). Cada combinação
 * dos valores é uma variação, e cada variação é um produto de verdade, com código, preço, GTIN e saldo próprios
 * (prisma: Produto.produtoPaiId, variacaoAtributos no principal e variacaoValores na variação). Assim a variação entra
 * no orçamento, na OS, no estoque, na compra e na contagem como qualquer produto, sem mudar essas telas.
 *
 * Limites: até 3 atributos, até 20 valores por atributo e até 100 variações por produto.
 */
import { SKU_MAX } from "@/lib/produtos/codigo";
import { z } from "zod";
import { normalizarGtin } from "@/lib/nfe/fiscal-produto";
import { numeroDigitado } from "@/lib/forms/erros";

export const MAX_ATRIBUTOS = 3;
export const MAX_VALORES = 20;
export const MAX_VARIACOES = 100;

export interface AtributoVariacao { nome: string; valores: string[] }
export type ValoresVariacao = Record<string, string>;

const limpo = (s: string) => s.replace(/\s+/g, " ").trim();
const chaveTexto = (s: string) => limpo(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** A chave de uma combinação, na ordem dos atributos (para casar variação existente com a combinação nova) */
export function chaveDaCombinacao(atributos: AtributoVariacao[], valores: ValoresVariacao): string {
  // O nome do atributo também casa sem acento nem maiúsculas (renomear "Capacidade" para "capacidade" não duplica)
  const porNome = new Map(Object.entries(valores).map(([k, v]) => [chaveTexto(k), v]));
  return atributos.map((a) => `${chaveTexto(a.nome)}=${chaveTexto(valores[a.nome] ?? porNome.get(chaveTexto(a.nome)) ?? "")}`).join("|");
}

/** Os atributos conferidos: nomes e valores sem espaço sobrando; erro em português para a tela */
export function conferirAtributos(entrada: AtributoVariacao[]): { atributos: AtributoVariacao[]; erro?: string } {
  const atributos = entrada
    .map((a) => ({ nome: limpo(a.nome ?? ""), valores: (a.valores ?? []).map((v) => limpo(String(v ?? ""))).filter(Boolean) }))
    .filter((a) => a.nome || a.valores.length);
  if (atributos.length > MAX_ATRIBUTOS) return { atributos, erro: `No máximo ${MAX_ATRIBUTOS} atributos (ex.: Capacidade, Cor e Voltagem).` };
  const nomes = new Set<string>();
  for (const a of atributos) {
    if (!a.nome) return { atributos, erro: "Dê um nome ao atributo (ex.: Capacidade)." };
    if (a.nome.length > 40) return { atributos, erro: `O nome do atributo "${a.nome.slice(0, 20)}…" passa de 40 caracteres.` };
    if (nomes.has(chaveTexto(a.nome))) return { atributos, erro: `O atributo "${a.nome}" está repetido.` };
    nomes.add(chaveTexto(a.nome));
    if (!a.valores.length) return { atributos, erro: `Informe pelo menos um valor para "${a.nome}".` };
    if (a.valores.length > MAX_VALORES) return { atributos, erro: `No máximo ${MAX_VALORES} valores em "${a.nome}".` };
    const vistos = new Set<string>();
    for (const v of a.valores) {
      if (v.length > 40) return { atributos, erro: `O valor "${v.slice(0, 20)}…" passa de 40 caracteres.` };
      if (vistos.has(chaveTexto(v))) return { atributos, erro: `O valor "${v}" está repetido em "${a.nome}".` };
      vistos.add(chaveTexto(v));
    }
  }
  const total = atributos.reduce((n, a) => n * a.valores.length, atributos.length ? 1 : 0);
  if (total > MAX_VARIACOES) return { atributos, erro: `Essas combinações dão ${total} variações; o máximo é ${MAX_VARIACOES}.` };
  return { atributos };
}

/** Todas as combinações dos valores, na ordem em que os atributos e os valores foram escritos */
export function combinacoes(atributos: AtributoVariacao[]): ValoresVariacao[] {
  if (!atributos.length) return [];
  return atributos.reduce<ValoresVariacao[]>(
    (acc, a) => acc.flatMap((parcial) => a.valores.map((v) => ({ ...parcial, [a.nome]: v }))),
    [{}],
  );
}

/** O nome da variação: o do principal seguido dos valores (ex.: "Ar split Inverter · 12.000 · Branco") */
export function nomeDaVariacao(nomePrincipal: string, atributos: AtributoVariacao[], valores: ValoresVariacao): string {
  return [limpo(nomePrincipal), ...atributos.map((a) => valores[a.nome]).filter(Boolean)].join(" · ").slice(0, 200);
}

/** Lê os atributos gravados (JSON) com segurança: o que não for lista de {nome, valores} vira lista vazia */
export function atributosGravados(json: unknown): AtributoVariacao[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((a): a is { nome: unknown; valores: unknown } => !!a && typeof a === "object")
    .map((a) => ({ nome: String(a.nome ?? ""), valores: Array.isArray(a.valores) ? a.valores.map(String) : [] }))
    .filter((a) => a.nome);
}

/** Lê os valores gravados na variação (JSON) */
export function valoresGravados(json: unknown): ValoresVariacao {
  if (!json || typeof json !== "object" || Array.isArray(json)) return {};
  return Object.fromEntries(Object.entries(json as Record<string, unknown>).map(([k, v]) => [k, String(v ?? "")]));
}

const preco = z.preprocess(
  (v) => (v === "" || v == null ? null : typeof v === "string" ? numeroDigitado(v) ?? NaN : v),
  z.number({ invalid_type_error: "Preço inválido. Confira o campo." }).min(0, "Preço não pode ser negativo. Informe zero ou mais.").max(99_999_999, "Preço muito alto.").nullable(),
);

/** O que a tela manda: os atributos e, por combinação (pela chave), o preço e o GTIN (vazio = o do principal / nenhum) */
export const variacoesSchema = z.object({
  atributos: z.array(z.object({ nome: z.string().max(200), valores: z.array(z.string().max(200)).max(200) })).max(10),
  variacoes: z.array(z.object({
    chave: z.string().max(2000),
    valorPadrao: preco.optional(),
    gtin: z.string().max(40).nullable().optional(),
    sku: z.string().max(SKU_MAX).nullable().optional(),
    // Só vale para a variação que nasce agora: a quantidade que já existe e o custo dela (depois, o saldo muda pelo Estoque)
    quantidade: preco.optional(),
    custo: preco.optional(),
  })).max(MAX_VARIACOES * 2).default([]),
});
export type EntradaVariacoes = z.infer<typeof variacoesSchema>;

/** O GTIN de uma variação: vazio = nenhum; inválido = erro com o nome da variação */
export function gtinDaVariacao(nome: string, bruto: string | null | undefined): { gtin: string | null; erro?: string } {
  const r = normalizarGtin(bruto ?? "");
  if (r.erro) return { gtin: null, erro: `${nome}: ${r.erro}` };
  return { gtin: r.valor };
}
