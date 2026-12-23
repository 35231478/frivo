/**
 * Agendador de relatórios (Relatórios › Agendador de relatórios), a regra pura. Como o do Conta Azul: escolher os
 * relatórios, a frequência e quem recebe por e-mail. Os relatórios são gerados na hora do envio, com o período que
 * acabou de fechar, e saem com a permissão de quem salvou o agendamento (o responsável).
 *
 *  - Todo dia: o dia anterior.
 *  - Toda semana, no dia escolhido: a semana anterior, de segunda a domingo.
 *  - Todo mês, no dia escolhido (1 a 28, para existir em todo mês): o mês anterior.
 * A DRE e a Visão de caixa são anuais: vão de janeiro até o mês do fim do período, com o acumulado. A Relação de contas
 * é mensal: vai o mês do fim do período.
 *
 * O envio automático sai de manhã (cron diário, vercel.json) e uma chave por agendamento e dia não deixa repetir.
 */
import { z } from "zod";
import { diaMais, inicioSemana, mesVizinho, rotuloMes } from "@/lib/periodo";
import type { Dre } from "@/lib/financeiro/dre";
import type { LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";

/** O relatório que o agendador sabe gerar (o id é o do catálogo da página Relatórios: a mesma permissão da tela) */
export interface RelatorioAgendavel {
  id: string;
  nome: string;
  grupo: string;
}

export const RELATORIOS_AGENDAVEIS: readonly RelatorioAgendavel[] = [
  { id: "dre", nome: "DRE Gerencial", grupo: "DRE" },
  { id: "dre-centro-custo", nome: "DRE por centro de custo", grupo: "DRE" },
  { id: "visao-de-caixa", nome: "Visão de caixa", grupo: "Visão de caixa" },
  { id: "baixas", nome: "Análise de pagamentos e recebimentos", grupo: "Análise financeira" },
  { id: "relacao-contas", nome: "Relação de contas a receber/pagar", grupo: "Análise financeira" },
  { id: "margem", nome: "Margem por OS, obra e contrato", grupo: "Análise financeira" },
];
const IDS = new Set(RELATORIOS_AGENDAVEIS.map((r) => r.id));
export const nomeDoRelatorio = (id: string) => RELATORIOS_AGENDAVEIS.find((r) => r.id === id)?.nome ?? id;

export const FREQUENCIAS = ["DIARIA", "SEMANAL", "MENSAL"] as const;
export type Frequencia = (typeof FREQUENCIAS)[number];
export const ROTULO_FREQUENCIA: Record<Frequencia, string> = { DIARIA: "Todo dia", SEMANAL: "Toda semana", MENSAL: "Todo mês" };

export const FORMATOS_AGENDAMENTO = ["PDF", "XLSX"] as const;
export type FormatoAgendamento = (typeof FORMATOS_AGENDAMENTO)[number];
export const ROTULO_FORMATO_AGENDAMENTO: Record<FormatoAgendamento, string> = { PDF: "PDF", XLSX: "Planilha (Excel)" };

export const DIAS_DA_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"] as const;

/** Até 10 destinatários e 20 agendamentos por empresa; anexos até 10 MB por e-mail */
export const MAX_DESTINATARIOS = 10;
export const MAX_AGENDAMENTOS = 20;
export const LIMITE_ANEXOS_BYTES = 10 * 1024 * 1024;
/** O histórico de cada agendamento na tela */
export const HISTORICO_POR_AGENDAMENTO = 10;

export type SituacaoEnvioAgendado = "ENVIANDO" | "ENVIADO" | "PARCIAL" | "FALHOU";
export const ROTULO_SITUACAO_ENVIO: Record<SituacaoEnvioAgendado, string> = {
  ENVIANDO: "Enviando", ENVIADO: "Enviado", PARCIAL: "Enviado em parte", FALHOU: "Não enviado",
};

export const MSG_SEM_EMAIL = "O e-mail da empresa não está configurado (Configurações › E-mail): o relatório não tem como sair.";
export const MSG_SEM_PERMISSAO = "Só quem vê todos os relatórios do agendamento pode mexer nele.";
export const MSG_LIMITE = `No máximo ${MAX_AGENDAMENTOS} agendamentos por empresa.`;

export interface DadosAgendamento {
  nome: string;
  relatorios: string[];
  formato: FormatoAgendamento;
  frequencia: Frequencia;
  diaSemana: number | null;
  diaMes: number | null;
  destinatarios: string[];
}

const email = z.string().trim().toLowerCase().email();

/**
 * Confere e normaliza o que veio da tela. Devolve os dados ou os erros por campo (o texto que a tela mostra).
 * `podeVer(id)`: a pessoa vê o relatório (a mesma permissão da tela dele).
 */
export function lerAgendamento(corpo: unknown, podeVer: (id: string) => boolean):
  { ok: true; dados: DadosAgendamento } | { ok: false; campos: Record<string, string> } {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const campos: Record<string, string> = {};
  const nome = typeof c.nome === "string" ? c.nome.trim().replace(/\s+/g, " ") : "";
  if (!nome) campos.nome = "Dê um nome ao agendamento.";
  else if (nome.length > 80) campos.nome = "Até 80 caracteres.";

  const relatorios = [...new Set(Array.isArray(c.relatorios) ? c.relatorios.filter((r): r is string => typeof r === "string" && IDS.has(r)) : [])];
  if (!relatorios.length) campos.relatorios = "Escolha ao menos um relatório.";
  else if (relatorios.some((r) => !podeVer(r))) campos.relatorios = "Há relatório fora das permissões do usuário.";
  // na ordem do catálogo
  relatorios.sort((a, b) => RELATORIOS_AGENDAVEIS.findIndex((r) => r.id === a) - RELATORIOS_AGENDAVEIS.findIndex((r) => r.id === b));

  const formato = (FORMATOS_AGENDAMENTO as readonly unknown[]).includes(c.formato) ? (c.formato as FormatoAgendamento) : "PDF";
  const frequencia = (FREQUENCIAS as readonly unknown[]).includes(c.frequencia) ? (c.frequencia as Frequencia) : null;
  if (!frequencia) campos.frequencia = "Escolha a frequência.";
  const diaSemana = frequencia === "SEMANAL" ? Number(c.diaSemana) : null;
  if (frequencia === "SEMANAL" && !(Number.isInteger(diaSemana) && diaSemana! >= 0 && diaSemana! <= 6)) campos.diaSemana = "Escolha o dia da semana.";
  const diaMes = frequencia === "MENSAL" ? Number(c.diaMes) : null;
  if (frequencia === "MENSAL" && !(Number.isInteger(diaMes) && diaMes! >= 1 && diaMes! <= 28)) campos.diaMes = "Escolha um dia de 1 a 28.";

  const brutos = Array.isArray(c.destinatarios) ? c.destinatarios.filter((d): d is string => typeof d === "string" && d.trim() !== "") : [];
  const destinatarios: string[] = [];
  for (const d of brutos) {
    const r = email.safeParse(d);
    if (!r.success) { campos.destinatarios = `E-mail inválido: ${d.trim()}`; break; }
    if (!destinatarios.includes(r.data)) destinatarios.push(r.data);
  }
  if (!campos.destinatarios && !destinatarios.length) campos.destinatarios = "Informe ao menos um e-mail.";
  if (!campos.destinatarios && destinatarios.length > MAX_DESTINATARIOS) campos.destinatarios = `No máximo ${MAX_DESTINATARIOS} e-mails.`;

  if (Object.keys(campos).length) return { ok: false, campos };
  return { ok: true, dados: { nome, relatorios, formato, frequencia: frequencia!, diaSemana, diaMes, destinatarios } };
}

type Quando = { frequencia: string; diaSemana: number | null; diaMes: number | null };

/** "Todo dia", "Toda segunda-feira", "Todo mês, no dia 5" */
export function textoFrequencia(a: Quando): string {
  if (a.frequencia === "SEMANAL" && a.diaSemana != null) {
    const d = DIAS_DA_SEMANA[a.diaSemana];
    return `${a.diaSemana === 0 || a.diaSemana === 6 ? "Todo" : "Toda"} ${d}`;
  }
  if (a.frequencia === "MENSAL" && a.diaMes != null) return `Todo mês, no dia ${a.diaMes}`;
  return "Todo dia";
}

/** O que vai em cada envio: "o dia anterior", "a semana anterior"… */
export function textoDoPeriodo(frequencia: string): string {
  return frequencia === "SEMANAL" ? "a semana anterior (segunda a domingo)" : frequencia === "MENSAL" ? "o mês anterior" : "o dia anterior";
}

const dow = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const dom = (dia: string) => Number(dia.slice(8, 10));
const br = (dia: string) => dia.split("-").reverse().join("/");

/** O automático sai hoje ("AAAA-MM-DD" de Brasília)? */
export function saiNoDia(a: Quando, dia: string): boolean {
  if (a.frequencia === "SEMANAL") return a.diaSemana === dow(dia);
  if (a.frequencia === "MENSAL") return a.diaMes === dom(dia);
  return a.frequencia === "DIARIA";
}

/** FX-26: até quantos dias depois o envio que a rotina não fez ainda sai */
export const DIAS_ATRASO_ENVIO = 3;
/**
 * FX-26: os dias de envio que a rotina de hoje atende: os que passaram sem ela rodar (até 3 dias) e o de hoje, do mais antigo
 * para o mais novo. `salvoEm`: o dia em que o agendamento foi salvo; antes dele, inclusive, nada é recuperado.
 */
export function diasDeEnvio(a: Quando, hoje: string, salvoEm: string): string[] {
  const dias: string[] = [];
  for (let i = DIAS_ATRASO_ENVIO; i >= 0; i--) {
    const dia = diaMais(hoje, -i);
    if (saiNoDia(a, dia) && (i === 0 || dia > salvoEm)) dias.push(dia);
  }
  return dias;
}

/** O próximo dia de envio a partir de `hoje` (hoje mesmo, se ainda não saiu) */
export function proximoEnvio(a: Quando, hoje: string, jaSaiuHoje: boolean): string {
  let dia = jaSaiuHoje ? diaMais(hoje, 1) : hoje;
  for (let i = 0; i < 62; i++, dia = diaMais(dia, 1)) if (saiNoDia(a, dia)) return dia;
  return dia;
}

export interface PeriodoEnvio {
  de: string;
  ate: string;
  /** Só no mensal: "AAAA-MM" */
  mes: string | null;
  /** "21/12/2026", "15/12/2026 a 21/12/2026", "Novembro de 2026" */
  rotulo: string;
  /** Para o nome dos arquivos: "2026-12-21", "2026-12-15-a-2026-12-21", "2026-11" */
  chave: string;
}

/** O período que um envio feito em `hoje` leva: o que acabou de fechar */
export function periodoDoEnvio(frequencia: string, hoje: string): PeriodoEnvio {
  if (frequencia === "MENSAL") {
    const mes = mesVizinho(hoje.slice(0, 7), -1);
    const ultimo = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
    return { de: `${mes}-01`, ate: `${mes}-${String(ultimo).padStart(2, "0")}`, mes, rotulo: rotuloMes(mes), chave: mes };
  }
  if (frequencia === "SEMANAL") {
    const de = diaMais(inicioSemana(hoje), -7), ate = diaMais(de, 6);
    return { de, ate, mes: null, rotulo: `${br(de)} a ${br(ate)}`, chave: `${de}-a-${ate}` };
  }
  const ontem = diaMais(hoje, -1);
  return { de: ontem, ate: ontem, mes: null, rotulo: br(ontem), chave: ontem };
}

/** A chave do automático: um por agendamento e dia */
export const chaveAutomatica = (agendamentoId: string, dia: string) => `${agendamentoId}:${dia}`;

export const situacaoDosEnvios = (ok: number, total: number): SituacaoEnvioAgendado => (ok === total ? "ENVIADO" : ok > 0 ? "PARCIAL" : "FALHOU");

export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A lista do e-mail (HTML montado aqui; o nome do arquivo escapado) */
export function listaDoEmail(arquivos: string[], pendencias: string[]): string {
  const itens = arquivos.map((a) => `<li>${escapar(a)}</li>`).join("");
  const fora = pendencias.length
    ? `<p>Ficou de fora:</p><ul>${pendencias.map((p) => `<li>${escapar(p)}</li>`).join("")}</ul>`
    : "";
  return `<ul>${itens}</ul>${fora}`;
}

/** O agendamento como a tela mostra */
export interface EnvioAgendadoTela {
  id: string;
  periodo: string;
  situacao: SituacaoEnvioAgendado;
  destinatarios: string[];
  arquivos: string[];
  tamanho: number;
  pendencias: string[];
  erro: string | null;
  automatico: boolean;
  enviadoPor: string | null;
  criadoEm: string;
}

export interface AgendamentoTela extends DadosAgendamento {
  id: string;
  ativo: boolean;
  responsavel: string;
  /** "AAAA-MM-DD" do próximo automático (null quando pausado) */
  proximo: string | null;
  /** Quem está vendo pode editar (vê todos os relatórios dele) */
  podeEditar: boolean;
  envios: EnvioAgendadoTela[];
}

const MESES_CURTOS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

/**
 * A DRE (ou a Visão de caixa) como tabela do Exportar: de janeiro até o mês do fim do período, mais o acumulado. Grupo e
 * categoria sem valor nos meses da tabela não entram; as seções e os resultados entram sempre.
 */
export function tabelaDre(dre: Dre, base: "competencia" | "caixa", ate: string): RelatorioTabela {
  const ultimo = Number(ate.slice(5, 7)); // 1..12
  const meses = Array.from({ length: ultimo }, (_, i) => i);
  const linha = (v: number[]) => { const m = meses.map((i) => v[i] ?? 0); return [...m, Math.round(m.reduce((a, b) => a + b, 0) * 100) / 100]; };
  const tem = (v: number[]) => meses.some((i) => (v[i] ?? 0) !== 0);
  const linhas: LinhaTabela[] = [];
  for (const l of dre.linhas) {
    if (l.tipo === "resultado") { linhas.push({ celulas: [l.rotulo, ...linha(l.valores)], estilo: "total" }); continue; }
    linhas.push({ celulas: [l.secao.rotulo, ...linha(l.secao.valores)], estilo: "secao" });
    for (const g of l.secao.grupos) {
      if (!tem(g.valores)) continue;
      linhas.push({ celulas: [g.rotulo, ...linha(g.valores)], nivel: 1 });
      for (const c of g.categorias) if (tem(c.valores)) linhas.push({ celulas: [c.rotulo, ...linha(c.valores)], nivel: 2 });
    }
  }
  const nome = base === "caixa" ? "Visão de caixa" : "DRE Gerencial";
  const periodo = ultimo === 1 ? `Janeiro de ${dre.ano}` : `Janeiro a ${rotuloMes(ate.slice(0, 7)).toLowerCase()}`;
  return {
    titulo: nome,
    filtros: [`Período: ${periodo}`, base === "caixa" ? "Pelo que entrou e saiu das contas" : "Pela competência"],
    arquivo: `${base === "caixa" ? "visao-de-caixa" : "dre"}-${ate.slice(0, 7)}`,
    secoes: [{
      titulo: nome,
      colunas: [{ titulo: "Descrição", largura: 44 }, ...meses.map((i) => ({ titulo: `${MESES_CURTOS[i]}/${dre.ano}`, tipo: "valor" as const })), { titulo: "Acumulado", tipo: "valor" as const }],
      linhas: dre.quantidade ? linhas : [],
      vazio: "Nenhum lançamento no período.",
    }],
  };
}
