/**
 * O período de cada relatório do agendamento (Relatórios › Agendador de relatórios), regra pura: o Tipo de período e o
 * Período, com 17 opções, contados a partir do dia do envio (Brasília).
 *
 * A semana vai de segunda a domingo. "Últimos" e "Próximos" contam o dia do envio, como o atalho "Últimos 30 dias" das
 * telas (lib/periodo).
 */
import { diaMais, inicioSemana, mesVizinho, rotuloMes } from "@/lib/periodo";

export const TIPOS_PERIODO = ["DIA", "SEMANA", "MES", "TRIMESTRE", "ANO", "INTERVALO"] as const;
export type TipoPeriodo = (typeof TIPOS_PERIODO)[number];
export const ROTULO_TIPO_PERIODO: Record<TipoPeriodo, string> = {
  DIA: "Dia", SEMANA: "Semana", MES: "Mês", TRIMESTRE: "Trimestre", ANO: "Ano", INTERVALO: "Últimos ou próximos dias",
};

export const PERIODOS_ENVIO = [
  { id: "dia-anterior", tipo: "DIA", nome: "Dia anterior" },
  { id: "dia-atual", tipo: "DIA", nome: "Dia atual" },
  { id: "dia-proximo", tipo: "DIA", nome: "Próximo dia" },
  { id: "semana-anterior", tipo: "SEMANA", nome: "Semana anterior" },
  { id: "semana-atual", tipo: "SEMANA", nome: "Semana atual" },
  { id: "semana-proxima", tipo: "SEMANA", nome: "Próxima semana" },
  { id: "mes-anterior", tipo: "MES", nome: "Mês anterior" },
  { id: "mes-atual", tipo: "MES", nome: "Mês atual" },
  { id: "mes-proximo", tipo: "MES", nome: "Próximo mês" },
  { id: "trimestre-anterior", tipo: "TRIMESTRE", nome: "Trimestre anterior" },
  { id: "trimestre-atual", tipo: "TRIMESTRE", nome: "Trimestre atual" },
  { id: "ano-anterior", tipo: "ANO", nome: "Ano anterior" },
  { id: "ano-atual", tipo: "ANO", nome: "Ano atual" },
  { id: "ultimos-7", tipo: "INTERVALO", nome: "Últimos 7 dias" },
  { id: "ultimos-30", tipo: "INTERVALO", nome: "Últimos 30 dias" },
  { id: "proximos-7", tipo: "INTERVALO", nome: "Próximos 7 dias" },
  { id: "proximos-30", tipo: "INTERVALO", nome: "Próximos 30 dias" },
] as const satisfies readonly { id: string; tipo: TipoPeriodo; nome: string }[];
export type PeriodoEscolhido = (typeof PERIODOS_ENVIO)[number]["id"];

const porId = new Map<string, (typeof PERIODOS_ENVIO)[number]>(PERIODOS_ENVIO.map((p) => [p.id, p]));
export const ehPeriodo = (v: unknown): v is PeriodoEscolhido => typeof v === "string" && porId.has(v);
export const nomeDoPeriodo = (id: string) => porId.get(id)?.nome ?? id;
export const tipoDoPeriodo = (id: string): TipoPeriodo => porId.get(id)?.tipo ?? "MES";
export const periodosDoTipo = (tipo: TipoPeriodo) => PERIODOS_ENVIO.filter((p) => p.tipo === tipo);

/** O período que cada frequência leva quando o agendamento não escolhe (o de antes da escolha por relatório) */
export const periodoPadrao = (frequencia: string): PeriodoEscolhido =>
  frequencia === "DIARIA" ? "dia-anterior" : frequencia === "SEMANAL" ? "semana-anterior" : frequencia === "ANUAL" ? "ano-anterior" : "mes-anterior";

export interface PeriodoEnvio {
  de: string;
  ate: string;
  /** Só quando é um mês inteiro: "AAAA-MM" */
  mes: string | null;
  /** "21/12/2026", "15/12/2026 a 21/12/2026", "Novembro de 2026", "2026" */
  rotulo: string;
  /** Para o nome dos arquivos: "2026-12-21", "2026-12-15-a-2026-12-21", "2026-11", "2026" */
  chave: string;
}

const br = (dia: string) => dia.split("-").reverse().join("/");
export const ultimoDiaDoMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
const fimDoMes = (mes: string) => `${mes}-${String(ultimoDiaDoMes(mes)).padStart(2, "0")}`;

const doDia = (dia: string): PeriodoEnvio => ({ de: dia, ate: dia, mes: null, rotulo: br(dia), chave: dia });
const intervalo = (de: string, ate: string): PeriodoEnvio => ({ de, ate, mes: null, rotulo: `${br(de)} a ${br(ate)}`, chave: `${de}-a-${ate}` });
const doMes = (mes: string): PeriodoEnvio => ({ de: `${mes}-01`, ate: fimDoMes(mes), mes, rotulo: rotuloMes(mes), chave: mes });
const doTrimestre = (mes: string): PeriodoEnvio => {
  const ano = mes.slice(0, 4), t = Math.ceil(Number(mes.slice(5, 7)) / 3), p = (n: number) => `${ano}-${String(n).padStart(2, "0")}`;
  return { de: `${p(t * 3 - 2)}-01`, ate: fimDoMes(p(t * 3)), mes: null, rotulo: `${t}º trimestre de ${ano}`, chave: `${ano}-${t}-trimestre` };
};
const doAno = (ano: number): PeriodoEnvio => ({ de: `${ano}-01-01`, ate: `${ano}-12-31`, mes: null, rotulo: String(ano), chave: String(ano) });

/** Os dias de uma opção, num envio feito em `hoje` ("AAAA-MM-DD") */
export function diasDoPeriodo(id: PeriodoEscolhido, hoje: string): PeriodoEnvio {
  const mes = hoje.slice(0, 7), ano = Number(hoje.slice(0, 4)), segunda = inicioSemana(hoje);
  const semana = (n: number) => intervalo(diaMais(segunda, 7 * n), diaMais(segunda, 7 * n + 6));
  switch (id) {
    case "dia-anterior": return doDia(diaMais(hoje, -1));
    case "dia-atual": return doDia(hoje);
    case "dia-proximo": return doDia(diaMais(hoje, 1));
    case "semana-anterior": return semana(-1);
    case "semana-atual": return semana(0);
    case "semana-proxima": return semana(1);
    case "mes-anterior": return doMes(mesVizinho(mes, -1));
    case "mes-atual": return doMes(mes);
    case "mes-proximo": return doMes(mesVizinho(mes, 1));
    case "trimestre-anterior": return doTrimestre(mesVizinho(mes, -3));
    case "trimestre-atual": return doTrimestre(mes);
    case "ano-anterior": return doAno(ano - 1);
    case "ano-atual": return doAno(ano);
    case "ultimos-7": return intervalo(diaMais(hoje, -6), hoje);
    case "ultimos-30": return intervalo(diaMais(hoje, -29), hoje);
    case "proximos-7": return intervalo(hoje, diaMais(hoje, 6));
    case "proximos-30": return intervalo(hoje, diaMais(hoje, 29));
  }
}

/** O período do envio inteiro (o assunto do e-mail e o histórico): o dos relatórios, quando é um só; senão do primeiro ao último dia */
export function periodoDoConjunto(periodos: PeriodoEnvio[]): PeriodoEnvio {
  const [p] = periodos;
  if (periodos.every((x) => x.chave === p.chave)) return p;
  return intervalo(periodos.map((x) => x.de).sort()[0], periodos.map((x) => x.ate).sort().at(-1)!);
}

/**
 * Como o relatório usa o período. `periodo`: os dias escolhidos. `mes` e `ano`: a tela é de um mês ou de um ano só, e vai
 * o do fim do período (`mesOuAno`: o ano inteiro, quando o período é um ano). `acumulado`: de janeiro até o mês do fim
 * do período. `dia`: a situação no dia do envio.
 */
export type AlcanceRelatorio = "periodo" | "mes" | "mesOuAno" | "ano" | "acumulado" | "dia";
export const NOTA_ALCANCE: Record<AlcanceRelatorio, string | null> = {
  periodo: null,
  mes: "Leva o mês em que o período termina.",
  mesOuAno: "Leva o mês em que o período termina ou, no período de um ano, o ano inteiro.",
  ano: "Leva o ano em que o período termina.",
  acumulado: "Leva de janeiro até o mês em que o período termina.",
  dia: "Leva a situação no dia do envio.",
};

/** O período como os parâmetros do endereço da tela (lib/periodo e o `ano`/`mes` das telas anuais e mensais) */
export function paramsDoPeriodo(alcance: AlcanceRelatorio, p: PeriodoEnvio): Record<string, string> {
  const ano = p.ate.slice(0, 4), mes = p.ate.slice(5, 7), anoInteiro = p.chave === ano;
  switch (alcance) {
    case "dia": return {};
    case "mes": return { mes: `${ano}-${mes}` };
    case "mesOuAno": return anoInteiro ? { ano } : { ano, mes: String(Number(mes)) };
    case "ano": return { ano };
    case "acumulado": return { ano, meses: Array.from({ length: Number(mes) }, (_, i) => String(i + 1).padStart(2, "0")).join(",") };
    default: return p.mes ? { mes: p.mes } : anoInteiro ? { periodo: "ano", ref: `${ano}-01-01` } : { de: p.de, ate: p.ate };
  }
}
