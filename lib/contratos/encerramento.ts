/**
 * D5 (Edione, 23/12): ao Encerrar, o Frivo CALCULA e SUGERE (nada é cobrado sozinho):
 *  - o proporcional dos dias usados no mês: só na cobrança deste mês que fica (a que ainda é previsão);
 *  - a multa de rescisão, só se o contrato tiver multa cadastrada: % sobre o que faltava da vigência (as cobranças que
 *    o Encerrar cancela) ou o valor fixo.
 * Os valores são editáveis, a conta aparece no (i), e só viram cobrança quando a pessoa confirma.
 * O servidor: lib/contratos/encerramento-server.ts.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { formatarMoeda } from "@/lib/utils";
import { chaveCategoria, compararCodigo } from "@/lib/financeiro/plano-categorias";

export type TipoMulta = "PERCENTUAL" | "VALOR";

/** A cobrança deste mês que fica, com o proporcional sugerido */
export interface SugestaoProporcional {
  contaId: string;
  refAno: number;
  refMes: number;
  /** O valor da cobrança como está */
  valor: number;
  /** Os dias usados: do 1º ao dia do encerramento (com ele) */
  dias: number;
  diasNoMes: number;
  proporcional: number;
  conta: string;
}

export interface SugestaoMulta {
  tipo: TipoMulta;
  /** O percentual ou o valor cadastrado */
  taxa: number;
  /** PERCENTUAL: o que faltava da vigência (as cobranças que saem); VALOR: 0 */
  base: number;
  /** Quantas cobranças saem (a base da multa percentual) */
  cobrancas: number;
  valor: number;
  conta: string;
  /** O vencimento sugerido (AAAA-MM-DD) */
  vencimento: string;
  /** Em que categoria a multa entra, quando não é a "Multas recebidas" (avisoDaCategoriaDaMulta) */
  aviso?: string;
}

export interface SugestaoEncerramento {
  proporcional: SugestaoProporcional | null;
  multa: SugestaoMulta | null;
}

/** Os dias do mês (mes 1-12) */
export const diasNoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/** O proporcional dos dias usados: valor × dias ÷ dias do mês, em centavos */
export function proporcionalDosDias(valor: number, dias: number, diasDoMes: number): number {
  if (diasDoMes <= 0) return valor;
  return r2((valor * Math.min(Math.max(dias, 0), diasDoMes)) / diasDoMes);
}

/** A multa cadastrada vale? (tipo e valor maior que zero) */
export function multaCadastrada(tipo: string | null | undefined, taxa: number | null | undefined): { tipo: TipoMulta; taxa: number } | null {
  if ((tipo !== "PERCENTUAL" && tipo !== "VALOR") || taxa == null || !(Number(taxa) > 0)) return null;
  return { tipo, taxa: Number(taxa) };
}

/** A multa: % sobre o que faltava da vigência, ou o valor fixo */
export function valorDaMulta(tipo: TipoMulta, taxa: number, base: number): number {
  return tipo === "PERCENTUAL" ? r2((base * taxa) / 100) : r2(taxa);
}

const pct = (v: number) => `${String(v).replace(".", ",")}%`;
const mesAno = (ano: number, mes: number) => `${String(mes).padStart(2, "0")}/${ano}`;

/** A conta do (i) do proporcional: "R$ 1.320,00 × 14 de 29 dias de 02/2028 = R$ 637,24" */
export function contaDoProporcional(s: Pick<SugestaoProporcional, "valor" | "dias" | "diasNoMes" | "refAno" | "refMes" | "proporcional">): string {
  return `${formatarMoeda(s.valor)} × ${s.dias} de ${s.diasNoMes} dias de ${mesAno(s.refAno, s.refMes)} = ${formatarMoeda(s.proporcional)}`;
}

/** A conta do (i) da multa */
export function contaDaMulta(s: Pick<SugestaoMulta, "tipo" | "taxa" | "base" | "cobrancas" | "valor">): string {
  if (s.tipo === "VALOR") return `Valor fixo da multa de rescisão do contrato: ${formatarMoeda(s.valor)}`;
  const qtd = s.cobrancas === 1 ? "1 cobrança que sai" : `${s.cobrancas} cobranças que saem`;
  return `${pct(s.taxa)} de ${formatarMoeda(s.base)} (${qtd}) = ${formatarMoeda(s.valor)}`;
}

/** A categoria em que toda multa recebida entra (Configurações › Categorias padrão) */
export const CATEGORIA_DA_MULTA = "Multas recebidas";
/** Sem ela, nesta ordem: outra de multa, a de outras receitas, a de juros e a de receitas a identificar */
const NO_LUGAR_DA_MULTA = ["outras receitas", "juros recebidos", "receitas a identificar"];
export interface CategoriaDeReceita { id: string; nome: string; tipo?: string | null; codigo?: string | null }

/**
 * A categoria da multa de rescisão entre as de receita ativas da empresa: "Multas recebidas" ou, sem ela, uma que exista
 * (a parecida; a do contrato; a primeira de receita do plano), para a multa nunca entrar sem categoria. `propria`: é a
 * "Multas recebidas". null = a empresa não tem nenhuma categoria de receita.
 */
export function escolherCategoriaDaMulta(cats: readonly CategoriaDeReceita[], doContrato?: string | null): { id: string; nome: string; propria: boolean } | null {
  const nome = (c: CategoriaDeReceita) => chaveCategoria(c.nome);
  const propria = cats.find((c) => nome(c) === chaveCategoria(CATEGORIA_DA_MULTA));
  if (propria) return { id: propria.id, nome: propria.nome, propria: true };
  const noPlano = [...cats].sort((a, b) => Number(b.tipo === "RECEITA") - Number(a.tipo === "RECEITA") || compararCodigo(a.codigo, b.codigo) || a.nome.localeCompare(b.nome, "pt-BR"));
  const receitas = noPlano.filter((c) => c.tipo === "RECEITA");
  const c = receitas.find((x) => /\bmultas?\b/.test(nome(x)))
    ?? NO_LUGAR_DA_MULTA.map((n) => receitas.find((x) => nome(x) === chaveCategoria(n))).find(Boolean)
    ?? noPlano.find((x) => x.id === doContrato) ?? receitas[0];
  return c ? { id: c.id, nome: c.nome, propria: false } : null;
}

/** O que a janela do Encerrar diz quando a multa não vai para "Multas recebidas"; null = vai */
export function avisoDaCategoriaDaMulta(c: { nome: string; propria: boolean } | null): string | null {
  if (c?.propria) return null;
  return c ? `Sem a categoria “${CATEGORIA_DA_MULTA}”, a multa entra em “${c.nome}”.` : "A empresa não tem categoria de receita: a multa entra sem categoria.";
}

/** O valor que a pessoa confirmou: número com até 2 casas, maior que zero; senão null (nada é lançado) */
export function valorConfirmado(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > 99999999) return null;
  return r2(n);
}

/** A linha do Histórico: o que a pessoa confirmou cobrar ao encerrar. null = não cobrou nada */
export function textoCobradoAoEncerrar(o: { proporcional: number | null; multa: { valor: number; numero: string } | null }): string | null {
  const partes = [
    o.proporcional != null ? `proporcional do mês ${formatarMoeda(o.proporcional)}` : null,
    o.multa ? `multa de rescisão ${formatarMoeda(o.multa.valor)} (${o.multa.numero})` : null,
  ].filter(Boolean);
  return partes.length ? `Cobrado ao encerrar: ${partes.join(" e ")}` : null;
}
