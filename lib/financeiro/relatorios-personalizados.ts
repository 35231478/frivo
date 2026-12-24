import { z } from "zod";
import type { GrupoRelatorios, Relatorio } from "@/lib/financeiro/relatorios";
import { URL_MONTADO } from "@/lib/relatorios/modelos";
import { PARAMS_RECEITA } from "@/lib/relatorios/montador";

/**
 * Relatório personalizado salvo (lacunas do Conta Azul, 22/12; Relatórios › aba Personalizados).
 *
 * Um só jeito de criar, como no Conta Azul: "Salvar filtros", ao lado do título do relatório aberto, guarda a tela
 * com os filtros de agora e um nome. O que fica salvo é o ENDEREÇO da tela (o caminho do catálogo e a consulta, sem a
 * página da lista nem o formato do Exportar), então cada relatório continua sendo a sua tela, com as suas regras e
 * permissões. A aba Personalizados lista os da empresa; Editar troca o nome e Excluir tira da lista (quem criou ou o
 * administrador). Para trocar os filtros, abre-se o personalizado, ajustam-se os filtros e salva-se com o mesmo nome.
 *
 * "Abrir sempre no período atual" (padrão): o período sai do endereço salvo, e o relatório abre no período padrão da
 * tela (o mês ou o ano de hoje). Desmarcado, o período escolhido fica salvo como está.
 *
 * Guardado na tabela relatorios_personalizados (prisma/sql/2027-06-30_relatorios_personalizados.sql).
 */

/** Os parâmetros que não são filtro: a página da lista, o formato do Exportar, a edição aberta e o próprio personalizado */
export const PARAMS_FORA_DO_FILTRO = ["pagina", "por", "formato", "editar", "personalizado"] as const;
/** Os parâmetros de período das telas (lib/periodo › PARAMS_PERIODO, e o `ano` da DRE, Fluxo mensal e Retenções) */
export const PARAMS_PERIODO_RELATORIO = ["mes", "de", "ate", "periodo", "ref", "ano"] as const;

export const NOME_MAX = 80;

export const MSG_PERSONALIZADO = {
  aba: "Personalizados",
  botao: "Salvar filtros",
  titulo: "Salvar como relatório personalizado",
  ajuda: "Guarda este relatório com os filtros de agora (centro, situação, cliente) na aba Personalizados de Relatórios, para toda a empresa.",
  vazio: "Nenhum relatório personalizado. Use Novo relatório personalizado ou, num relatório aberto, Editar ou Salvar filtros.",
  salvo: "Salvo em Relatórios › Personalizados.",
  atualizado: "Filtros trocados em Relatórios › Personalizados.",
  excluido: "Relatório personalizado excluído.",
  renomeado: "Nome trocado.",
  periodoAtual: "Abrir sempre no período atual",
  periodoAtualDica: "O período sai do relatório salvo: ele abre no mês (ou no ano) de hoje. Desmarque para guardar o período escolhido na tela.",
  nomeRepetido: "Já existe um relatório personalizado com esse nome.",
  substituir: "Já existe um relatório personalizado com esse nome. Trocar os filtros dele pelos de agora?",
  semPermissao: "Sem permissão para abrir esse relatório.",
  soQuemCriou: "Só quem criou o relatório ou um administrador pode mudá-lo.",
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

const partes = (href: string) => {
  const [caminho, busca = ""] = href.split(/[?#]/);
  return { caminho, q: new URLSearchParams(busca) };
};

/** Os parâmetros do endereço do catálogo que não identificam o relatório: o período (o `ano` da DRE) e o `voltar` */
const naoIdentifica = (k: string) => k === "voltar" || (PARAMS_PERIODO_RELATORIO as readonly string[]).includes(k);

/**
 * O relatório do catálogo de uma tela: o mesmo caminho e os parâmetros que identificam o relatório no endereço do
 * catálogo (a "visao=lancamentos", o "tipo=servico"); com mais de um, o mais específico.
 */
export function relatorioDoHref(grupos: readonly GrupoRelatorios[], href: string): (Relatorio & { grupo: string }) | null {
  const p = partes(href);
  let melhor: { r: Relatorio & { grupo: string }; n: number } | null = null;
  for (const g of grupos) for (const r of g.relatorios) {
    const c = partes(r.href);
    if (c.caminho !== p.caminho) continue;
    const chaves = [...c.q.entries()].filter(([k]) => !naoIdentifica(k));
    if (chaves.some(([k, v]) => p.q.get(k) !== v)) continue;
    const n = chaves.length;
    if (!melhor || n > melhor.n) melhor = { r: { ...r, grupo: g.nome }, n };
  }
  return melhor?.r ?? null;
}

/**
 * O endereço que fica salvo, a partir do endereço aberto na tela: sem a página nem o formato e, com `periodoAtual`,
 * sem a data escolhida: o atalho fica ("Últimos 12 meses", "Todo o período", e o mês aberto vira "este mês") e anda com
 * o calendário. A ordem dos parâmetros é a da tela.
 */
export function urlParaSalvar(caminho: string, consulta: string, periodoAtual: boolean): string {
  const q = new URLSearchParams(consulta.startsWith("?") ? consulta.slice(1) : consulta);
  for (const k of PARAMS_FORA_DO_FILTRO) q.delete(k);
  if (periodoAtual) {
    if (!q.get("periodo") && /^\d{4}-\d{2}$/.test(q.get("mes") ?? "")) q.set("periodo", "mes");
    for (const k of PARAMS_PERIODO_RELATORIO) if (k !== "periodo" || !(q.get(k)! in ROTULO_PERIODO)) q.delete(k);
  }
  const s = q.toString();
  return `${caminho}${s ? `?${s}` : ""}`;
}

/** O endereço salvo é da tela do relatório de base: caminho relativo, o mesmo caminho do catálogo, sem esquema nem host */
export function urlDoRelatorio(url: string, relatorio: Pick<Relatorio, "href">): boolean {
  if (!url.startsWith("/") || url.startsWith("//") || /[\\\s]/.test(url) || url.length > 2000) return false;
  try {
    const u = new URL(url, "http://frivo.local");
    if (u.host !== "frivo.local") return false;
    return u.pathname === partes(relatorio.href).caminho;
  } catch {
    return false;
  }
}

/** O personalizado aberto na tela do montador */
export interface PersonalizadoAberto { id: string; nome: string; periodoAtual: boolean; podeAlterar: boolean }
/** O id de um personalizado nos Favoritos e no Agendador, onde ele divide a lista com os relatórios prontos */
const PREFIXO = "personalizado:";
export const chavePersonalizado = (id: string) => `${PREFIXO}${id}`;
export const idDoPersonalizado = (id: string): string | null => (id.startsWith(PREFIXO) && /^[\w-]{1,60}$/.test(id.slice(PREFIXO.length)) ? id.slice(PREFIXO.length) : null);

/** O endereço de um personalizado na lista. Só a tela do montador sabe mostrar o nome e gravar a edição */
export const hrefDoPersonalizado = (url: string, id: string): string =>
  (url.split("?")[0] === URL_MONTADO ? `${url}${url.includes("?") ? "&" : "?"}personalizado=${id}` : url);

/** Quem pode editar o nome, trocar os filtros ou excluir: quem criou e o administrador */
export const podeAlterarPersonalizado = (r: { criadoPorId: string | null }, u: { id: string; role?: string | null }) =>
  u.role === "ADMIN" || (!!r.criadoPorId && r.criadoPorId === u.id);

const nome = z.string().trim().min(1, "Dê um nome ao relatório.").max(NOME_MAX, `O nome tem até ${NOME_MAX} caracteres.`);

/** Salvar filtros: o relatório de base sai do endereço (o servidor acha pelo catálogo de quem pede) */
export const schemaCriarPersonalizado = z.object({
  nome, url: z.string().min(1).max(2000), periodoAtual: z.boolean(), substituir: z.boolean().optional(),
});
export const schemaAlterarPersonalizado = z.object({
  nome: nome.optional(), url: z.string().min(1).max(2000).optional(), periodoAtual: z.boolean().optional(),
}).refine((v) => v.nome !== undefined || v.url !== undefined, "Nada a mudar.");

/** Uma linha da aba Personalizados (o que a tela recebe do servidor) */
export interface LinhaPersonalizado {
  id: string; nome: string; url: string; periodoAtual: boolean;
  /** O endereço que a lista abre: o relatório montado leva o personalizado, para a tela mostrar o nome e deixar editar */
  href: string;
  relatorioId: string; relatorioNome: string; grupo: string; resumo: string;
  criadoPor: string | null; atualizadoEm: string; podeAlterar: boolean;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const dataBr = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d);
/** Os atalhos de período (lib/periodo): sem "ref" andam com o calendário */
const ROTULO_PERIODO: Record<string, string> = {
  hoje: "hoje", semana: "esta semana", mes: "este mês", ano: "este ano", "7d": "os últimos 7 dias", "30d": "os últimos 30 dias", "12m": "os últimos 12 meses", todos: "todo o período",
};

/**
 * Uma linha do que o personalizado guarda: o período e quantos filtros a mais ("Período: dez/2026 · mais 1 filtro").
 * `doRelatorio`: os parâmetros que já estão no endereço do catálogo (a "visao" de uma visão), que não são filtro.
 */
export function resumoDosFiltros(href: string, periodoAtual: boolean, doRelatorio: readonly string[] = []): string {
  const { q } = partes(href);
  const mes = q.get("mes"), de = q.get("de"), ate = q.get("ate"), periodo = q.get("periodo"), ref = q.get("ref"), ano = q.get("ano");
  let per: string | null = null;
  if (periodoAtual) per = ROTULO_PERIODO[periodo ?? ""] ?? "o atual";
  else if (mes && /^\d{4}-\d{2}$/.test(mes)) per = `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;
  else if (de || ate) per = `${de ? dataBr(de) : "início"} a ${ate ? dataBr(ate) : "hoje"}`;
  else if (periodo === "ano" && ref) per = ref.slice(0, 4);
  else if (periodo) per = `${ROTULO_PERIODO[periodo] ?? periodo}${ref ? ` (referência ${dataBr(ref)})` : ""}`;
  else if (ano && /^\d{4}$/.test(ano)) per = ano;
  const montado = href.split("?")[0] === URL_MONTADO;
  const fora: string[] = [...PARAMS_PERIODO_RELATORIO, ...PARAMS_FORA_DO_FILTRO, "voltar", ...(montado ? PARAMS_RECEITA : []), ...doRelatorio];
  const outros = [...new Set(q.keys())].filter((k) => !fora.includes(k)).length;
  const textos = [per ? `Período: ${per}` : "Período padrão do relatório"];
  if (montado && PARAMS_RECEITA.some((k) => q.has(k))) textos.push("campos próprios");
  if (outros) textos.push(outros === 1 ? "mais 1 filtro" : `mais ${outros} filtros`);
  return textos.join(" · ");
}

/** Os parâmetros do endereço do catálogo de um relatório (para o resumo não contar a "visao" como filtro) */
export const paramsDoCatalogo = (r: Pick<Relatorio, "href">) => [...partes(r.href).q.keys()].filter((k) => !naoIdentifica(k));
