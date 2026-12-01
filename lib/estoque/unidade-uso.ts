/**
 * UNIDADE DE USO do produto (ESTOQUE-CONTAGEM, parte 2) — REGRA PURA (tela, servidor e testes).
 *
 * O produto é ESTOCADO numa unidade (ex.: tubo de cobre em kg) e USADO em outra (ex.: m). Com a unidade de uso e o fator
 * (1 m = 0,123 kg), no kit, na composição do serviço, no orçamento e na OS a pessoa digita em metro e o sistema guarda e
 * baixa em kg — e mostra os dois: "5 m · 0,615 kg". Opcional: sem a unidade de uso, tudo continua como sempre.
 *
 * O que fica gravado é sempre a quantidade na unidade de ESTOQUE (até 3 casas, como o razão). A de uso é conta na hora
 * (estoque ÷ fator, até 2 casas). Mudar o fator depois não muda o que foi gravado: só o "m" mostrado.
 */
import { formatarQtd } from "@/lib/estoque/regras";

export interface ProdutoComUso {
  unidade?: string | null;
  unidadeUso?: string | null;
  fatorUso?: unknown;
}

export interface UsoAtivo { unidadeUso: string; fator: number; unidade: string }

const num = (v: unknown) => { const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v); return Number.isFinite(n) ? n : NaN; };
const arred3 = (n: number) => Math.round(n * 1000) / 1000;
const arred2 = (n: number) => Math.round(n * 100) / 100;

/** A unidade de uso que vale para o produto (com o fator válido); null = sem unidade de uso */
export function usoDoProduto(p: ProdutoComUso | null | undefined): UsoAtivo | null {
  const u = (p?.unidadeUso ?? "").trim();
  const f = num(p?.fatorUso);
  if (!u || !(f > 0)) return null;
  return { unidadeUso: u, fator: f, unidade: (p?.unidade ?? "").trim() || "un" };
}

/** Uso → estoque (o que grava e baixa): 5 m × 0,123 = 0,615 kg */
export const paraEstoque = (qUso: number, fator: number) => arred3(qUso * fator);
/** Estoque → uso (o que a tela mostra): 0,615 kg ÷ 0,123 = 5 m */
export const paraUso = (qEstoque: number, fator: number) => arred2(qEstoque / fator);

/** "5 m · 0,615 kg" (com unidade de uso) ou "0,615 kg" */
export function textoQuantidade(qEstoque: number, p: ProdutoComUso | null | undefined, unidadeEstoque?: string | null): string {
  const uso = usoDoProduto(p);
  const un = (unidadeEstoque ?? p?.unidade ?? "un") || "un";
  if (!uso) return `${formatarQtd(qEstoque)} ${un}`;
  return `${formatarQtd(paraUso(qEstoque, uso.fator))} ${uso.unidadeUso} · ${formatarQtd(qEstoque)} ${un}`;
}

/** Conferência do cadastro: os dois juntos ou nenhum; fator > 0; a unidade de uso diferente da de estoque. */
export function erroUnidadeUso(p: ProdutoComUso): string | null {
  const u = (p.unidadeUso ?? "").trim();
  const temFator = p.fatorUso !== null && p.fatorUso !== undefined && p.fatorUso !== "";
  if (!u && !temFator) return null;
  if (!u) return "Escolha a unidade de uso (ou apague o fator).";
  if (!temFator) return "Informe o fator: quanto vale 1 unidade de uso na unidade de estoque.";
  const f = num(p.fatorUso);
  if (!(f > 0) || f >= 1_000_000) return "O fator precisa ser maior que zero.";
  if (Math.abs(f * 1e6 - Math.round(f * 1e6)) > 1e-6) return "O fator vai até 6 casas decimais.";
  if (u.length > 20) return "Unidade de uso: no máximo 20 caracteres.";
  if (u.toLowerCase() === (p.unidade ?? "un").trim().toLowerCase()) return "A unidade de uso precisa ser diferente da unidade de estoque.";
  return null;
}
