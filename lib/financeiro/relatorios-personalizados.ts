import { z } from "zod";
import type { GrupoRelatorios, Relatorio } from "@/lib/financeiro/relatorios";

/**
 * Relatório personalizado salvo (lacunas do Conta Azul, 22/12; Relatórios › aba Personalizados).
 *
 * No Conta Azul, "Novo relatório personalizado" escolhe o tipo (DRE, Fluxo de caixa, Visão de caixa, Análise financeira,
 * Vendas, Compras, Estoque) e guarda o relatório com um nome. Aqui é o mesmo: a pessoa escolhe um relatório do catálogo
 * que ela pode abrir e dá o nome; o relatório abre com uma barra "Salvar relatório personalizado"; ela ajusta os
 * filtros da própria tela e salva. O que fica salvo é o ENDEREÇO da tela com os filtros (só o caminho da tela do
 * catálogo e a consulta), então cada relatório continua sendo a sua tela, com as suas regras e permissões.
 *
 * "Abrir sempre no período atual" (padrão): o período sai do endereço salvo, e o relatório abre no período padrão da
 * tela (o mês ou o ano de hoje). Desmarcado, o período escolhido fica salvo como está.
 */

/** Os parâmetros do fluxo de personalizar: nunca vão para o endereço salvo */
export const PARAMS_PERSONALIZAR = ["personalizar", "pnome", "patual", "prel"] as const;
/** Os parâmetros de período das telas (lib/periodo › PARAMS_PERIODO, e o `ano` da DRE, Fluxo mensal e Retenções) */
export const PARAMS_PERIODO_RELATORIO = ["mes", "de", "ate", "periodo", "ref", "ano"] as const;

export const NOME_MAX = 80;

export const MSG_PERSONALIZADO = {
  novo: "Novo relatório personalizado",
  aba: "Personalizados",
  vazio: "Nenhum relatório personalizado ainda. Use “Novo relatório personalizado” para guardar um relatório com os filtros que você usa sempre.",
  barra: "Ajuste os filtros desta tela e salve.",
  salvar: "Salvar relatório",
  salvo: "Relatório personalizado salvo.",
  atualizado: "Relatório personalizado atualizado.",
  excluido: "Relatório personalizado excluído.",
  renomeado: "Nome alterado.",
  periodoAtual: "Abrir sempre no período atual",
  periodoAtualDica: "O período sai do relatório salvo: ele abre no mês (ou no ano) de hoje. Desmarque para guardar o período escolhido na tela.",
  nomeRepetido: "Já existe um relatório personalizado com esse nome.",
  semPermissao: "Você não pode abrir esse relatório.",
  soQuemCriou: "Só quem criou o relatório ou um administrador pode alterá-lo.",
  urlInvalida: "O endereço não é da tela desse relatório.",
  excluirPergunta: "O relatório personalizado sai da aba Personalizados para todos da empresa. O relatório de base não muda. Excluir?",
} as const;

/** Os relatórios que podem virar personalizados: os que abrem como tela (não a impressão nem o PDF baixado) */
export function relatoriosPersonalizaveis(grupos: GrupoRelatorios[]): GrupoRelatorios[] {
  return grupos
    .map((g) => ({ ...g, relatorios: g.relatorios.filter((r) => r.modo === "pagina") }))
    .filter((g) => g.relatorios.length > 0);
}

export function acharRelatorio(grupos: GrupoRelatorios[], id: string): (Relatorio & { grupo: string }) | null {
  for (const g of grupos) {
    const r = g.relatorios.find((x) => x.id === id);
    if (r) return { ...r, grupo: g.nome };
  }
  return null;
}

const caminhoDe = (href: string) => href.split(/[?#]/)[0];

/**
 * O endereço que fica salvo, a partir do endereço aberto na tela: sem os parâmetros do fluxo de personalizar e, com
 * `periodoAtual`, sem os de período. A ordem dos parâmetros é a da tela.
 */
export function urlParaSalvar(caminho: string, consulta: string, periodoAtual: boolean): string {
  const q = new URLSearchParams(consulta.startsWith("?") ? consulta.slice(1) : consulta);
  for (const k of PARAMS_PERSONALIZAR) q.delete(k);
  if (periodoAtual) for (const k of PARAMS_PERIODO_RELATORIO) q.delete(k);
  const s = q.toString();
  return `${caminho}${s ? `?${s}` : ""}`;
}

/** O endereço salvo é da tela do relatório de base: caminho relativo, o mesmo caminho do catálogo, sem esquema nem host */
export function urlDoRelatorio(url: string, relatorio: Pick<Relatorio, "href">): boolean {
  if (!url.startsWith("/") || url.startsWith("//") || /[\\\s]/.test(url) || url.length > 2000) return false;
  try {
    const u = new URL(url, "http://frivo.local");
    if (u.host !== "frivo.local") return false;
    return u.pathname === caminhoDe(relatorio.href);
  } catch {
    return false;
  }
}

/**
 * Abrir o relatório de base no fluxo de personalizar: o endereço do catálogo com o nome e a escolha do período (novo)
 * ou com o id do salvo (alterar os filtros, a partir do endereço salvo).
 */
export function hrefPersonalizar(base: string, p: { relatorioId: string; nome: string; periodoAtual: boolean; id?: string }): string {
  const [caminho, resto = ""] = base.split("?");
  const q = new URLSearchParams(resto);
  q.set("personalizar", p.id ?? "novo");
  q.set("prel", p.relatorioId);
  q.set("pnome", p.nome);
  q.set("patual", p.periodoAtual ? "1" : "0");
  return `${caminho}?${q.toString()}`;
}

/** Quem pode renomear, alterar os filtros ou excluir: quem criou e o administrador */
export const podeAlterarPersonalizado = (r: { criadoPorId: string | null }, u: { id: string; role?: string | null }) =>
  u.role === "ADMIN" || (!!r.criadoPorId && r.criadoPorId === u.id);

const nome = z.string().trim().min(1, "Dê um nome ao relatório.").max(NOME_MAX, `O nome tem até ${NOME_MAX} caracteres.`);

export const schemaCriarPersonalizado = z.object({
  nome, relatorioId: z.string().min(1).max(60), url: z.string().min(1).max(2000), periodoAtual: z.boolean(),
});
export const schemaAlterarPersonalizado = z.object({
  nome: nome.optional(), url: z.string().min(1).max(2000).optional(), periodoAtual: z.boolean().optional(),
}).refine((v) => v.nome !== undefined || v.url !== undefined, "Nada a alterar.");

/** Uma linha da aba Personalizados (o que a tela recebe do servidor) */
export interface LinhaPersonalizado {
  id: string; nome: string; url: string; periodoAtual: boolean;
  relatorioId: string; relatorioNome: string; grupo: string;
  criadoPor: string | null; atualizadoEm: string; podeAlterar: boolean;
}
