/**
 * LOGIN COM IMAGEM DE FUNDO QUE TROCA POR DIA — as regras PURAS (navegador e testes).
 *
 *  - UMA imagem por dia, a mesma para todos: o dia do ano no relógio de Brasília escolhe (sem banco, sem sorteio).
 *  - A lista é o arquivo de créditos (public/login/CREDITOS.md): cada linha da tabela é uma imagem — trocar ou
 *    adicionar = pôr o arquivo na pasta e uma linha na tabela, sem mexer em código.
 *  - Cada imagem tem a versão de tela grande (`nome.webp`) e a de celular (`nome-celular.webp`).
 *  - O fundo limpo de sempre fica quando: a imagem falha, o aparelho pede menos dados (Save-Data / prefers-reduced-data)
 *    ou a pessoa prefere menos movimento. No celular (inclusive o app do técnico instalado) vai a versão leve: medido,
 *    custa ~5–12 KB e não atrasa o formulário (docs/login-fundo-do-dia.md).
 */
import { partesBR } from "@/lib/fuso";

export interface FundoLogin {
  /** Nome base do arquivo em public/login/ (sem extensão): `ceu-01` → ceu-01.webp e ceu-01-celular.webp */
  arquivo: string;
  origem: string;
  autor: string;
  licenca: string;
  baixadaEm: string;
}

export const PASTA = "/login";
export const LISTA = `${PASTA}/CREDITOS.md`;
/** Largura até a qual vale a versão de celular */
export const LARGURA_CELULAR = 640;

/** 1..366: o dia do ano no relógio de Brasília */
export function diaDoAnoBR(agora: Date = new Date()): number {
  const { ano, mes, dia } = partesBR(agora);
  return Math.round((Date.UTC(ano, mes, dia) - Date.UTC(ano, 0, 1)) / 86_400_000) + 1;
}

/** A imagem do dia (null = lista vazia → fundo limpo). A mesma o dia inteiro, para todos; o dia seguinte, a próxima. */
export function fundoDoDia(lista: readonly FundoLogin[], agora: Date = new Date()): FundoLogin | null {
  if (!lista.length) return null;
  return lista[(diaDoAnoBR(agora) - 1) % lista.length];
}

/**
 * A tabela de créditos → a lista. Uma linha por imagem:
 * | arquivo | origem (URL) | autor | licença | baixada em |
 * O cabeçalho, o separador e qualquer linha cujo arquivo não seja um nome simples ficam de fora.
 */
export function lerCreditos(md: string): FundoLogin[] {
  const lista: FundoLogin[] = [];
  for (const linha of md.split(/\r?\n/)) {
    if (!linha.trim().startsWith("|")) continue;
    const c = linha.trim().replace(/^\||\|$/g, "").split("|").map((x) => x.trim().replace(/^`|`$/g, ""));
    if (c.length < 5) continue;
    const [arquivo, origem, autor, licenca, baixadaEm] = c;
    if (arquivo === "arquivo" || !/^[a-z0-9][a-z0-9-]*$/.test(arquivo) || arquivo.endsWith("-celular")) continue;
    lista.push({ arquivo, origem, autor, licenca, baixadaEm });
  }
  return lista;
}

/** `?fundo=<nome>`: mostra aquela imagem da lista (conferir/aprovar uma foto); nome fora da lista = a do dia */
export function fundoPedido(lista: readonly FundoLogin[], pedido: string | null | undefined, agora: Date = new Date()): FundoLogin | null {
  return (pedido && lista.find((f) => f.arquivo === pedido)) || fundoDoDia(lista, agora);
}

/** O endereço da versão certa para a tela */
export function enderecoDoFundo(f: FundoLogin, celular: boolean): string {
  return `${PASTA}/${f.arquivo}${celular ? "-celular" : ""}.webp`;
}

/** Fica o fundo limpo (não baixa imagem)? */
export function semFundo(p: { economiaDeDados?: boolean; menosDados?: boolean; menosMovimento?: boolean }): boolean {
  return !!(p.economiaDeDados || p.menosDados || p.menosMovimento);
}

/* ───────── contraste (WCAG) ───────── */

const canal = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.replace("#", "").slice(i - 1, i + 1), 16)) as [number, number, number];
export const luminancia = ([r, g, b]: readonly number[]) => 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
export function contraste(a: string | readonly number[], b: string | readonly number[]): number {
  const [la, lb] = [typeof a === "string" ? rgb(a) : a, typeof b === "string" ? rgb(b) : b].map(luminancia).sort((x, y) => y - x);
  return (la + 0.05) / (lb + 0.05);
}
/** A cor que se vê de uma camada `cor` com opacidade `alfa` sobre um pixel `fundo` */
export const sobre = (cor: string, alfa: number, fundo: readonly number[]) => rgb(cor).map((c, i) => Math.round(c * alfa + fundo[i] * (1 - alfa)));

/** A faixa clara atrás do logo, do subtítulo e do rodapé quando há foto: opacidade que garante AA sobre QUALQUER foto */
export const OPACIDADE_FAIXA = 0.95;
/** O escurecido leve sobre a foto (o cartão e as faixas são brancos: o escurecido é só estética) */
export const ESCURECIDO = 0.25;

/**
 * A faixa branca atrás do que fica fora do cartão (logo, subtítulo, rodapé): só com a foto; sem ela, nada muda.
 * Mora aqui (módulo comum), e não no componente "use client": a página do login é do servidor, e uma constante que
 * vem de um módulo de cliente chega lá como referência, não como o texto das classes.
 */
export const FAIXA = "group-data-[com-foto]:bg-white/95 group-data-[com-foto]:rounded-card group-data-[com-foto]:px-4 group-data-[com-foto]:py-2 group-data-[com-foto]:shadow-card";
