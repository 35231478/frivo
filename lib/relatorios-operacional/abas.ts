/**
 * RELATÓRIOS DO OPERACIONAL (/relatorios), como a página Relatórios do Field: as abas, os filtros e os endereços. Puro
 * (serve ao servidor e à tela).
 *
 * Todo número é um link para a lista que o formou: `hrefLista` monta o endereço da lista com os MESMOS filtros da aba, e
 * o servidor conta e lista pelo mesmo filtro (lib/relatorios-operacional/*-server). O total da lista é o número.
 */
import { lerPeriodo, PARAMS_PERIODO, type Periodo } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";

export const URL_RELATORIOS_OPERACIONAIS = "/relatorios";

export const ABAS = [
  { id: "atividades", label: "Atividades" },
  { id: "avaliacoes", label: "Avaliações" },
  { id: "colaboradores", label: "Colaboradores" },
  { id: "formularios", label: "Formulários" },
  { id: "pontuacao", label: "Pontuação de formulários" },
  { id: "mapa", label: "Mapa de calor" },
] as const;
export type AbaRelatorio = (typeof ABAS)[number]["id"];

export const lerAba = (v: string | string[] | undefined): AbaRelatorio => {
  const t = um(v);
  return ABAS.find((a) => a.id === t)?.id ?? "atividades";
};

/** Os filtros que valem em todas as abas: trocar de aba mantém o período, o cliente, o colaborador e o tipo de OS */
export const PARAMS_FILTRO = ["clienteId", "tecnicoId", "tipoOsId"] as const;

export interface FiltrosRelatorio {
  periodo: Periodo;
  clienteId: string | null;
  tecnicoId: string | null;
  /** O id do tipo de OS, ou SEM_TIPO (a atividade sem tipo) */
  tipoOsId: string | null;
}

/** A atividade sem tipo de OS (a fatia "Sem tipo" da distribuição) */
export const SEM_TIPO = "sem";

/** O período abre nos últimos 7 dias, como no Field */
export function lerFiltros(sp: ParamsUrl, agora: Date): FiltrosRelatorio {
  const texto = (k: string) => um(sp[k]).trim().slice(0, 64) || null;
  return {
    periodo: lerPeriodo(sp, agora, { permitirTodos: true, padrao: "7d" }),
    clienteId: texto("clienteId"), tecnicoId: texto("tecnicoId"), tipoOsId: texto("tipoOsId"),
  };
}

/** Os parâmetros da tela que seguem no link (o período e os filtros), na ordem fixa */
export function paramsDaTela(sp: ParamsUrl): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const k of [...Object.keys(PARAMS_PERIODO), ...PARAMS_FILTRO]) {
    const v = um(sp[k]).trim();
    if (v) saida[k] = v;
  }
  return saida;
}

/** `form`: o formulário escolhido na aba Formulários (só ela o guarda) */
export function hrefAba(aba: AbaRelatorio, sp: ParamsUrl = {}, form?: string | null): string {
  return `${URL_RELATORIOS_OPERACIONAIS}?${new URLSearchParams({ aba, ...paramsDaTela(sp), ...(form && { form }) })}`;
}

/* ───────── as listas (o que cada número abre) ───────── */

/** Os cartões da aba Atividades, na ordem do Field */
export const CARTOES_ATIVIDADES = ["pendentes", "agendadas", "deslocamento", "andamento", "pausadas", "impedidas", "concluidas", "canceladas"] as const;
export type CartaoAtividades = (typeof CARTOES_ATIVIDADES)[number];

export const ROTULO_CARTAO: Record<CartaoAtividades, string> = {
  pendentes: "Pendentes", agendadas: "Agendadas", deslocamento: "Em deslocamento", andamento: "Em andamento",
  pausadas: "Pausadas", impedidas: "Impedidas", concluidas: "Concluídas", canceladas: "Canceladas",
};

/**
 * `periodo`: todas as atividades do período (a distribuição por tipo de OS e o mapa) · `avaliacoes`: as OS avaliadas ·
 * `formularios`: os formulários respondidos · `pontuados`: os respondidos que valem pontos
 */
export const LISTAS = [...CARTOES_ATIVIDADES, "periodo", "avaliacoes", "formularios", "pontuados"] as const;
export type ListaRelatorio = (typeof LISTAS)[number];

/** O recorte de uma lista além dos filtros da tela */
export interface RecorteLista {
  lista: ListaRelatorio;
  /** O ponto do gráfico: "AAAA-MM-DD" ou "AAAA-MM" */
  em: string | null;
  /** A nota (1 a 5), nas avaliações */
  nota: number | null;
  /** O colaborador da linha da tabela (o filtro da tela continua valendo) */
  colab: string | null;
  /** O tipo de OS da fatia da distribuição (id ou SEM_TIPO) */
  tipo: string | null;
  /** O formulário (lib/relatorios-operacional/formularios › chaveForm) */
  form?: string | null;
  /** A pergunta do formulário e, nela, a resposta marcada */
  campo?: string | null;
  valor?: string | null;
  /** O mapa: o id do local, COM_LOCAL (as que estão no mapa) ou SEM_LOCAL (as que não têm o endereço no mapa) */
  local?: string | null;
}
export const COM_LOCAL = "com";
export const SEM_LOCAL = "sem";

/** O recorte que vai no endereço, além de `lista` */
const RECORTES = ["em", "nota", "colab", "tipo", "form", "campo", "valor", "local"] as const;

const RE_EM = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;

/** A lista pedida no endereço, ou null (a tela mostra a aba) */
export function lerLista(sp: ParamsUrl): RecorteLista | null {
  const lista = LISTAS.find((l) => l === um(sp.lista));
  if (!lista) return null;
  const nota = Number(um(sp.nota));
  return {
    lista, em: RE_EM.test(um(sp.em)) ? um(sp.em) : null, nota: Number.isInteger(nota) && nota >= 1 && nota <= 5 ? nota : null,
    colab: um(sp.colab).slice(0, 64) || null, tipo: um(sp.tipo).slice(0, 64) || null,
    ...Object.fromEntries((["form", "campo", "valor", "local"] as const).flatMap((k) => { const v = um(sp[k]).slice(0, 300); return v ? [[k, v]] : []; })),
  };
}

/** O endereço da lista que formou o número */
export function hrefLista(aba: AbaRelatorio, sp: ParamsUrl, r: { lista: ListaRelatorio } & Partial<Record<(typeof RECORTES)[number], string | number | null>>): string {
  const q = new URLSearchParams({ aba, ...paramsDaTela(sp), lista: r.lista });
  for (const k of RECORTES) if (r[k] !== null && r[k] !== undefined && r[k] !== "") q.set(k, String(r[k]));
  return `${URL_RELATORIOS_OPERACIONAIS}?${q}`;
}

export const PARAMS_LISTA = ["lista", ...RECORTES, "pagina"] as const;

/** O Exportar: a aba (ou a lista aberta) com os filtros da tela */
export function hrefExportar(aba: AbaRelatorio, sp: ParamsUrl, formato: "pdf" | "xlsx" | "csv"): string {
  const q = new URLSearchParams({ aba, ...paramsDaTela(sp), formato });
  for (const k of PARAMS_LISTA) { const v = um(sp[k]); if (v && k !== "pagina") q.set(k, v); }
  return `/api/relatorios/operacional?${q}`;
}

/* ───────── os pontos dos gráficos ───────── */

const DIA_MS = 86_400_000;
const utc = (dia: string) => new Date(`${dia}T00:00:00Z`).getTime();
/** Até aqui o gráfico vai dia a dia; acima, mês a mês */
export const MAX_DIAS_GRAFICO = 62;

/**
 * Os pontos do gráfico do período: um por dia ou, em período longo, um por mês, sem buraco (o dia zerado aparece).
 * "Todo o período" (ou aberto de um lado) usa os meses que têm dado.
 */
export function pontosDoPeriodo(dias: Periodo["dias"], comDado: readonly string[]): { porMes: boolean; chaves: string[] } {
  const ordenados = [...comDado].sort();
  const de = dias?.de ?? ordenados[0], ate = dias?.ate ?? ordenados[ordenados.length - 1];
  if (!de || !ate || ate < de) return { porMes: false, chaves: [] };
  const n = Math.round((utc(ate) - utc(de)) / DIA_MS) + 1;
  if (n <= MAX_DIAS_GRAFICO) return { porMes: false, chaves: Array.from({ length: n }, (_, i) => new Date(utc(de) + i * DIA_MS).toISOString().slice(0, 10)) };
  const chaves: string[] = [];
  let [ano, mes] = de.split("-").map(Number);
  for (const fim = ate.slice(0, 7); ;) {
    const c = `${ano}-${String(mes).padStart(2, "0")}`;
    if (c > fim) break;
    chaves.push(c);
    if (mes === 12) { ano++; mes = 1; } else mes++;
  }
  return { porMes: true, chaves };
}

/** 210.780.000 ms → "58h 33min"; zero → "0min" (como o cartão do Field) */
export function textoHorasMin(horas: number): string {
  const min = Math.round(horas * 60);
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h ${m}min` : `${m}min`;
}

/** "4,67" (duas casas, como no Desempenho e no Field); sem avaliação, "—" */
export const textoMedia = (m: number | null) => (m === null ? "—" : m.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
