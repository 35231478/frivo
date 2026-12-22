import { z } from "zod";
import type { GrupoRelatorios, Relatorio } from "@/lib/financeiro/relatorios";

/**
 * RELATÓRIOS PERSONALIZADOS (a aba Personalizados de Relatórios, como no Conta Azul): um relatório do catálogo com os
 * filtros escolhidos, guardado com um nome. É só o endereço da tela (o caminho e os filtros da URL), nas preferências da
 * pessoa (PreferenciaUsuario, chave "relatorios:personalizados"), sem tabela nova. Abrir o personalizado abre o
 * relatório com os filtros dele; a permissão é a do relatório (a lista só mostra o que casa com um relatório que a
 * pessoa vê, e a tela do relatório confere de novo).
 * Regras PURAS: a rota das preferências valida com o schema; a aba e o botão "Salvar filtros" usam o resto.
 */
export const CHAVE_PERSONALIZADOS = "relatorios:personalizados";
export const MAX_PERSONALIZADOS = 50;

export const TITULO_SALVAR_PERSONALIZADO = "Salvar como relatório personalizado";
export const AJUDA_SALVAR_PERSONALIZADO =
  "Guarda este relatório com os filtros de agora (período, centro, situação) na aba Personalizados de Relatórios. Só quem salvou vê.";
export const VAZIO_PERSONALIZADOS =
  "Nenhum relatório personalizado ainda. Abra um relatório, escolha os filtros e use Salvar filtros, ao lado do título.";

/** Os parâmetros que não fazem parte do filtro (a página da lista, o formato do Exportar) */
const FORA_DO_FILTRO = new Set(["pagina", "por", "formato"]);

/** Um caminho DO FRIVO (nunca outro site): começa com "/" e uma letra, sem espaço, sem "//" nem "\" */
export function hrefInterno(href: string): boolean {
  return /^\/[a-z][^\s\\#]*$/i.test(href) && !href.includes("//") && href.length <= 800;
}

/** O endereço que se guarda: o caminho e os filtros, sem a página nem o formato */
export function hrefDoFiltro(caminho: string, busca: string): string {
  const q = new URLSearchParams(busca.startsWith("?") ? busca.slice(1) : busca);
  for (const k of [...q.keys()]) if (FORA_DO_FILTRO.has(k)) q.delete(k);
  const s = q.toString();
  return `${caminho}${s ? `?${s}` : ""}`;
}

export const personalizadoSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{4,40}$/),
  nome: z.string().trim().min(1, "Dê um nome").max(80, "No máximo 80 caracteres"),
  href: z.string().refine(hrefInterno, "Endereço inválido"),
  criadoEm: z.string().max(40),
}).strict();
export type Personalizado = z.infer<typeof personalizadoSchema>;

export const personalizadosSchema = z.object({ itens: z.array(personalizadoSchema).max(MAX_PERSONALIZADOS) }).strict();
export type Personalizados = z.infer<typeof personalizadosSchema>;

/** O que vem do banco ou do navegador, sem confiar: o que não passa no schema some, sem id repetido */
export function lerPersonalizados(v: unknown): Personalizados {
  const bruto = (v && typeof v === "object" && Array.isArray((v as { itens?: unknown }).itens)) ? (v as { itens: unknown[] }).itens : [];
  const vistos = new Set<string>();
  const itens: Personalizado[] = [];
  for (const x of bruto) {
    const r = personalizadoSchema.safeParse(x);
    if (r.success && !vistos.has(r.data.id) && itens.length < MAX_PERSONALIZADOS) { vistos.add(r.data.id); itens.push(r.data); }
  }
  return { itens };
}

/** Acrescenta no fim; com o mesmo nome (sem diferenciar maiúscula), troca o endereço do que já existe */
export function salvarPersonalizado(lista: readonly Personalizado[], novo: { nome: string; href: string }, id: string, agora: Date): Personalizado[] {
  const nome = novo.nome.trim();
  const igual = lista.find((p) => p.nome.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"));
  if (igual) return lista.map((p) => (p.id === igual.id ? { ...p, nome, href: novo.href } : p));
  return [...lista, { id, nome, href: novo.href, criadoEm: agora.toISOString() }].slice(-MAX_PERSONALIZADOS);
}
export const renomearPersonalizado = (lista: readonly Personalizado[], id: string, nome: string) =>
  lista.map((p) => (p.id === id ? { ...p, nome: nome.trim() } : p));
export const excluirPersonalizado = (lista: readonly Personalizado[], id: string) => lista.filter((p) => p.id !== id);

/* ───────── O relatório de cada personalizado ───────── */

const partes = (href: string) => {
  const [caminho, busca = ""] = href.split("?");
  return { caminho, q: new URLSearchParams(busca) };
};

/**
 * O relatório do catálogo de que o personalizado saiu: o mesmo caminho e todos os parâmetros do endereço do catálogo
 * (a "visao=lancamentos", o "tipo=servico"); com mais de um, o mais específico.
 */
export function relatorioDoHref(grupos: readonly GrupoRelatorios[], href: string): Relatorio | null {
  const p = partes(href);
  let melhor: { r: Relatorio; n: number } | null = null;
  for (const g of grupos) for (const r of g.relatorios) {
    const c = partes(r.href);
    if (c.caminho !== p.caminho) continue;
    if ([...c.q.entries()].some(([k, v]) => k !== "voltar" && p.q.get(k) !== v)) continue;
    const n = [...c.q.keys()].length;
    if (!melhor || n > melhor.n) melhor = { r, n };
  }
  return melhor?.r ?? null;
}

/** Os personalizados que a pessoa pode abrir (o relatório de origem está no catálogo dela), na ordem em que foram salvos */
export function personalizadosVisiveis(grupos: readonly GrupoRelatorios[], itens: readonly Personalizado[]) {
  return itens.flatMap((p) => {
    const r = relatorioDoHref(grupos, p.href);
    return r ? [{ ...p, relatorio: r.nome, resumo: resumoDosFiltros(p.href, [...partes(r.href).q.keys()]) }] : [];
  });
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const dataBr = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d);
/** Os atalhos de período (lib/periodo): sem "ref" andam com o calendário (o personalizado de "Este ano" é sempre o ano de hoje) */
const ROTULO_PERIODO: Record<string, string> = {
  hoje: "hoje", semana: "esta semana", mes: "este mês", ano: "este ano", "30d": "os últimos 30 dias", "12m": "os últimos 12 meses", todos: "todo o período",
};

/**
 * Uma linha do que o personalizado guarda: o período e quantos filtros a mais ("Período: mar/2026 · mais 2 filtros").
 * `doRelatorio`: os parâmetros que já estão no endereço do catálogo (a "visao" de uma visão), que não são filtro.
 */
export function resumoDosFiltros(href: string, doRelatorio: readonly string[] = []): string {
  const { q } = partes(href);
  const mes = q.get("mes"), de = q.get("de"), ate = q.get("ate"), periodo = q.get("periodo"), ref = q.get("ref");
  let per: string | null = null;
  if (mes && /^\d{4}-\d{2}$/.test(mes)) per = `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;
  else if (de || ate) per = `${de ? dataBr(de) : "início"} a ${ate ? dataBr(ate) : "hoje"}`;
  else if (periodo === "ano" && ref) per = ref.slice(0, 4);
  else if (periodo) per = `${ROTULO_PERIODO[periodo] ?? periodo}${ref ? ` (referência ${dataBr(ref)})` : ""}`;
  const outros = [...new Set(q.keys())].filter((k) => !["mes", "de", "ate", "periodo", "ref", "voltar", ...doRelatorio].includes(k)).length;
  const textos = [per ? `Período: ${per}` : "Período padrão do relatório"];
  if (outros) textos.push(outros === 1 ? "mais 1 filtro" : `mais ${outros} filtros`);
  return textos.join(" · ");
}
