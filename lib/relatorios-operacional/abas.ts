/**
 * RELATÓRIOS DO OPERACIONAL (/relatorios), como a página Relatórios do Field: as abas, os filtros e os endereços. Puro
 * (serve ao servidor e à tela).
 *
 * Todo número é um link para a lista que o formou: `hrefLista` monta o endereço da lista com os MESMOS filtros da aba, e
 * o servidor conta e lista pelo mesmo filtro (lib/relatorios-operacional/*-server). O total da lista é o número.
 */
import { chaveDiaBR } from "@/lib/fuso";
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
  { id: "orcamentos", label: "Orçamentos" },
  { id: "ordens", label: "Ordens de serviço" },
  { id: "prazos", label: "Prazos" },
  { id: "veiculos", label: "Veículos" },
  { id: "despesas", label: "Despesas" },
  { id: "climatizacao", label: "Climatização" },
] as const;
export type AbaRelatorio = (typeof ABAS)[number]["id"];

export const lerAba = (v: string | string[] | undefined): AbaRelatorio => {
  const t = um(v);
  return ABAS.find((a) => a.id === t)?.id ?? "atividades";
};

/** Os filtros da tela. Trocar de aba mantém todos; cada aba mostra e usa os seus (`filtrosDaAba`) */
export const PARAMS_FILTRO = ["clienteId", "unidadeId", "tecnicoId", "tipoOsId", "vendedorId", "contratoId", "veiculoId", "categoria", "situacao"] as const;
export type ParamFiltro = (typeof PARAMS_FILTRO)[number];

/** O orçamento não tem colaborador nem tipo de OS: a aba filtra pelo vendedor. Os prazos são os do contrato. */
const FILTROS_DA_ABA: Partial<Record<AbaRelatorio, readonly ParamFiltro[]>> = {
  orcamentos: ["clienteId", "situacao", "unidadeId", "vendedorId"], prazos: ["clienteId", "unidadeId", "contratoId", "tecnicoId", "tipoOsId"],
  veiculos: ["tecnicoId", "veiculoId"], despesas: ["clienteId", "tecnicoId", "categoria"], climatizacao: ["clienteId", "tecnicoId"],
};
export const filtrosDaAba = (aba: AbaRelatorio): readonly ParamFiltro[] => FILTROS_DA_ABA[aba] ?? ["clienteId", "tecnicoId", "tipoOsId"];

export interface FiltrosRelatorio {
  periodo: Periodo;
  clienteId: string | null;
  /** A localização da OS (aba Prazos) ou do orçamento (aba Orçamentos) */
  unidadeId: string | null;
  /** Vazio = todos. Mais de um vale "qualquer um deles", como no Field */
  tecnicoIds: string[];
  /** Os ids dos tipos de OS, ou SEM_TIPO (a atividade sem tipo) */
  tipoOsIds: string[];
  /** O vendedor do orçamento (aba Orçamentos) e o contrato da OS (aba Prazos) */
  vendedorId: string | null;
  contratoId: string | null;
  /** O veículo (aba Veículos) e o tipo de despesa (aba Despesas) */
  veiculoId: string | null;
  categoria: string | null;
  /** A situação do orçamento respondido (aba Orçamentos) */
  situacao: SituacaoOrcamento | null;
}

/** O que a aba Orçamentos conta: o respondido. O convertido em OS ou contrato entra nos aprovados */
export const SITUACOES_ORCAMENTO = [{ value: "aprovado", label: "Aprovado" }, { value: "convertido", label: "Convertido" }, { value: "recusado", label: "Recusado" }] as const;
export type SituacaoOrcamento = (typeof SITUACOES_ORCAMENTO)[number]["value"];

/** A atividade sem tipo de OS (a fatia "Sem tipo" da distribuição) */
export const SEM_TIPO = "sem";
/** A OS sem tipo próprio cujas atividades são de tipos diferentes (a distribuição da aba Ordens de serviço) */
export const VARIOS_TIPOS = "varios";

/** "a,b" do endereço: os valores do filtro de várias escolhas, sem repetir */
const MAX_ESCOLHAS = 50;
export const lerEscolhas = (v: ParamsUrl[string]): string[] => [...new Set(um(v).split(",").map((x) => x.trim().slice(0, 64)).filter(Boolean))].slice(0, MAX_ESCOLHAS);

/** O período abre nos últimos 7 dias, como no Field */
export function lerFiltros(sp: ParamsUrl, agora: Date): FiltrosRelatorio {
  const texto = (k: string) => um(sp[k]).trim().slice(0, 64) || null;
  return {
    periodo: lerPeriodo(sp, agora, { permitirTodos: true, padrao: "7d" }),
    clienteId: texto("clienteId"), unidadeId: texto("unidadeId"), tecnicoIds: lerEscolhas(sp.tecnicoId), tipoOsIds: lerEscolhas(sp.tipoOsId),
    vendedorId: texto("vendedorId"), contratoId: texto("contratoId"),
    veiculoId: texto("veiculoId"), categoria: texto("categoria"),
    situacao: SITUACOES_ORCAMENTO.find((s) => s.value === texto("situacao"))?.value ?? null,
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

/**
 * O Cumprimento de prazos abre no mês, como sempre abriu: no endereço antigo e no PDF do cliente, sem período pedido, o
 * mês de hoje vai escrito no endereço (a aba, sem nada, abre nos últimos 7 dias).
 */
export function comMesPadrao(sp: ParamsUrl, agora: Date): ParamsUrl {
  return Object.keys(PARAMS_PERIODO).some((k) => um(sp[k])) ? sp : { ...sp, mes: chaveDiaBR(agora).slice(0, 7) };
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
 * `formularios`: os formulários respondidos · `pontuados`: os respondidos que valem pontos ·
 * `os-*`: as ordens de serviço (`os-atendidas`: as das atividades concluídas de um colaborador) · `orc-*`: os orçamentos · `prazos`: as OS com prazo · `vei-*`: os veículos (e `vei-usos`,
 * os dias de uso) · `des-*`: as despesas de campo · `pmoc`: as manutenções do plano · `retornos` e `garantias`: as OS que voltaram
 */
export const LISTAS_OS = ["os-abertas", "os-concluidas", "os-atrasadas", "os-atendidas"] as const;
export type ListaOs = (typeof LISTAS_OS)[number];
export const LISTAS_ORCAMENTO = ["orc-aprovados", "orc-recusados", "orc-produtos", "orc-servicos", "orc-despesas"] as const;
export type ListaOrcamento = (typeof LISTAS_ORCAMENTO)[number];
export const LISTAS_VEICULO = ["vei-uso", "vei-parados", "vei-manutencao", "vei-todos", "vei-usos"] as const;
export type ListaVeiculo = (typeof LISTAS_VEICULO)[number];
export const LISTAS_DESPESA = ["des-total", "des-reembolsadas", "des-pendentes", "des-aprovar", "des-empresa"] as const;
export type ListaDespesa = (typeof LISTAS_DESPESA)[number];
/** Cada despesa está em uma situação só; a que espera aprovação é parte das pendentes */
export type SituacaoDespesa = Exclude<ListaDespesa, "des-total" | "des-aprovar">;
export const LISTAS = [...CARTOES_ATIVIDADES, "periodo", "avaliacoes", "formularios", "pontuados", ...LISTAS_OS, ...LISTAS_ORCAMENTO, "prazos", ...LISTAS_VEICULO, ...LISTAS_DESPESA, "pmoc", "retornos", "garantias"] as const;
export type ListaRelatorio = (typeof LISTAS)[number];
export const ehListaOs = (l: ListaRelatorio): l is ListaOs => (LISTAS_OS as readonly string[]).includes(l);
export const ehListaOrcamento = (l: ListaRelatorio): l is ListaOrcamento => (LISTAS_ORCAMENTO as readonly string[]).includes(l);
export const ehListaVeiculo = (l: ListaRelatorio): l is ListaVeiculo => (LISTAS_VEICULO as readonly string[]).includes(l);
export const ehListaDespesa = (l: ListaRelatorio): l is ListaDespesa => (LISTAS_DESPESA as readonly string[]).includes(l);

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
  /** Os prazos (lib/prazos/cumprimento): qual deles, em que situação e com que motivo. `sit` é também a situação no PMOC */
  prazo?: string | null;
  sit?: string | null;
  motivo?: string | null;
  /** O veículo da linha, o tipo de despesa da barra e o equipamento que voltou */
  veiculo?: string | null;
  cat?: string | null;
  equip?: string | null;
}
export const COM_LOCAL = "com";
export const SEM_LOCAL = "sem";

/** O recorte que vai no endereço, além de `lista` */
const RECORTES = ["em", "nota", "colab", "tipo", "form", "campo", "valor", "local", "prazo", "sit", "motivo", "veiculo", "cat", "equip"] as const;

const RE_EM = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;

/** A lista pedida no endereço, ou null (a tela mostra a aba) */
export function lerLista(sp: ParamsUrl): RecorteLista | null {
  const lista = LISTAS.find((l) => l === um(sp.lista));
  if (!lista) return null;
  const nota = Number(um(sp.nota));
  return {
    lista, em: RE_EM.test(um(sp.em)) ? um(sp.em) : null, nota: Number.isInteger(nota) && nota >= 1 && nota <= 5 ? nota : null,
    colab: um(sp.colab).slice(0, 64) || null, tipo: um(sp.tipo).slice(0, 64) || null,
    ...Object.fromEntries((["form", "campo", "valor", "local", "prazo", "sit", "motivo", "veiculo", "cat", "equip"] as const).flatMap((k) => { const v = um(sp[k]).slice(0, 300); return v ? [[k, v]] : []; })),
  };
}

/** O endereço da lista que formou o número */
export function hrefLista(aba: AbaRelatorio, sp: ParamsUrl, r: { lista: ListaRelatorio } & Partial<Record<(typeof RECORTES)[number], string | number | null>>): string {
  const q = new URLSearchParams({ aba, ...paramsDaTela(sp), lista: r.lista });
  for (const k of RECORTES) if (r[k] !== null && r[k] !== undefined && r[k] !== "") q.set(k, String(r[k]));
  return `${URL_RELATORIOS_OPERACIONAIS}?${q}`;
}

export const PARAMS_LISTA = ["lista", ...RECORTES, "pagina"] as const;

/** O PDF do cliente do Cumprimento de prazos, com o período e os filtros da tela */
export function hrefPdfDoCliente(sp: ParamsUrl): string {
  const p = paramsDaTela(sp);
  if (!Object.keys(PARAMS_PERIODO).some((k) => p[k])) p.periodo = "7d";
  return `/api/relatorios/cumprimento-prazos?${new URLSearchParams(p)}`;
}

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
