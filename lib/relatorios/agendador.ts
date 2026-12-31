/**
 * Agendador de relatórios (Relatórios › Agendador de relatórios), a regra pura: os relatórios, cada um com o seu
 * período (lib/relatorios/agendador-periodos), a recorrência (lib/relatorios/agendador-recorrencia) e quem recebe por
 * e-mail. Os relatórios são gerados na hora do envio e saem com a permissão de quem salvou o agendamento (o responsável).
 *
 * O agendamento de antes, sem período por relatório, leva o que acabou de fechar: o dia, a semana (de segunda a
 * domingo) ou o mês anterior. A DRE e a Visão de caixa vão de janeiro até o mês do fim do período, com o acumulado.
 *
 * O envio automático sai de manhã (cron diário, vercel.json) e uma chave por agendamento e dia não deixa repetir.
 */
import { z } from "zod";
import { diaMais, rotuloMes } from "@/lib/periodo";
import type { Dre } from "@/lib/financeiro/dre";
import type { LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import {
  diasDoPeriodo, ehPeriodo, periodoPadrao, type AlcanceRelatorio, type PeriodoEnvio, type PeriodoEscolhido,
} from "@/lib/relatorios/agendador-periodos";
import { chavePersonalizado, idDoPersonalizado } from "@/lib/financeiro/relatorios-personalizados";
import { LIVRES, modeloPorId } from "@/lib/relatorios/modelos";
import { lerRecorrencia, regraDaRecorrencia, type Frequencia, type Quando } from "@/lib/relatorios/agendador-recorrencia";

export type { PeriodoEnvio } from "@/lib/relatorios/agendador-periodos";
export { DIAS_DA_SEMANA, FREQUENCIAS, proximoEnvio, saiNoDia, textoFrequencia, type Frequencia } from "@/lib/relatorios/agendador-recorrencia";

/** O relatório que o agendador sabe gerar (o id é o do catálogo da página Relatórios: a mesma permissão da tela) */
export interface RelatorioAgendavel {
  id: string;
  nome: string;
  grupo: string;
  /** Como o relatório usa o período escolhido */
  alcance: AlcanceRelatorio;
}

const PESSOAL = "Pessoal", SERVICOS = "Serviços";
const DRE = "DRE", FLUXO = "Fluxo de caixa", ANALISE = "Análise financeira", VENDAS = "Vendas", COMPRAS = "Compras", ESTOQUE = "Estoque";
export const GRUPO_PERSONALIZADOS = "Personalizados";
/** Os relatórios prontos do montador entram com o nome e o grupo deles */
const doModelo = (id: string): RelatorioAgendavel => { const m = modeloPorId(id)!; return { id, nome: m.nome, grupo: m.grupo, alcance: "periodo" }; };

export const RELATORIOS_AGENDAVEIS: readonly RelatorioAgendavel[] = [
  { id: "dre", nome: "DRE Gerencial", grupo: DRE, alcance: "acumulado" },
  { id: "dre-centro-custo", nome: "DRE por centro de custo", grupo: DRE, alcance: "periodo" },
  { id: "fluxo-diario", nome: "Fluxo de caixa diário", grupo: FLUXO, alcance: "mes" },
  { id: "fluxo-mensal", nome: "Fluxo de caixa mensal", grupo: FLUXO, alcance: "ano" },
  { id: "visao-de-caixa", nome: "Visão de caixa", grupo: "Visão de caixa", alcance: "acumulado" },
  { id: "visao-caixa-centro", nome: "Visão de caixa por centro de custo", grupo: "Visão de caixa", alcance: "periodo" },
  { id: "inadimplentes", nome: "Inadimplentes", grupo: ANALISE, alcance: "dia" },
  { id: "baixas", nome: "Análise de recebimentos e pagamentos", grupo: ANALISE, alcance: "periodo" },
  { id: "baixas-pagar", nome: "Análise de pagamentos", grupo: ANALISE, alcance: "periodo" },
  { id: "analise-categorias", nome: "Análise por categorias", grupo: ANALISE, alcance: "periodo" },
  doModelo("categorias-situacao"),
  { id: "categorias-mensal", nome: "Gráfico de receitas e despesas por categoria", grupo: ANALISE, alcance: "periodo" },
  { id: "analise-centros", nome: "Análise por centros de custo", grupo: ANALISE, alcance: "periodo" },
  { id: "lancamentos-centros", nome: "Lançamentos por categoria e centro de custo", grupo: ANALISE, alcance: "periodo" },
  doModelo("centros-situacao"),
  { id: "relacao-contas", nome: "Relação de contas a receber/pagar", grupo: ANALISE, alcance: "periodo" },
  { id: "posicao-contas", nome: "Posição de contas por cliente/fornecedor", grupo: ANALISE, alcance: "periodo" },
  doModelo("vencimento-grafico"),
  doModelo("vendedores-situacao"),
  { id: "retencoes", nome: "Retenções na fonte", grupo: ANALISE, alcance: "mesOuAno" },
  doModelo("relacao-lancamentos"),
  { id: "vendas-clientes", nome: "Vendas por cliente", grupo: VENDAS, alcance: "periodo" },
  { id: "vendas-vendedores", nome: "Vendas por vendedor", grupo: VENDAS, alcance: "periodo" },
  { id: "vendas-relacao", nome: "Relação de vendas", grupo: VENDAS, alcance: "periodo" },
  doModelo("vendas-mes"),
  { id: "servicos-prestados", nome: "Serviços prestados", grupo: VENDAS, alcance: "periodo" },
  doModelo("servicos-detalhe"),
  doModelo("cliente-servico"),
  { id: "produtos-vendidos", nome: "Produtos vendidos", grupo: VENDAS, alcance: "periodo" },
  doModelo("produtos-detalhe"),
  doModelo("produtos-vendedor"),
  doModelo("cmv"),
  { id: "faturamento-contratos", nome: "Faturamento de contratos", grupo: VENDAS, alcance: "mes" },
  { id: "situacao-contratos", nome: "Situação dos contratos", grupo: VENDAS, alcance: "periodo" },
  { id: "situacao-orcamentos", nome: "Situação dos orçamentos", grupo: VENDAS, alcance: "periodo" },
  { id: "impostos-notas", nome: "Impostos por nota fiscal", grupo: VENDAS, alcance: "periodo" },
  { id: "margem", nome: "Margem de lucro", grupo: VENDAS, alcance: "periodo" },
  { id: "compras-categorias", nome: "Compras por categoria e por mês", grupo: COMPRAS, alcance: "periodo" },
  { id: "compras-produtos", nome: "Compras por produto", grupo: COMPRAS, alcance: "periodo" },
  { id: "compras-notas", nome: "Relação das compras", grupo: COMPRAS, alcance: "periodo" },
  doModelo("compras-fornecedor"),
  { id: "compras-itens", nome: "Relação dos produtos comprados", grupo: COMPRAS, alcance: "periodo" },
  { id: "posicao-estoque", nome: "Posição de estoque", grupo: ESTOQUE, alcance: "dia" },
  { id: "giro-abc", nome: "Giro de estoque", grupo: ESTOQUE, alcance: "periodo" },
  { id: "curva-abc", nome: "Curva ABC", grupo: ESTOQUE, alcance: "periodo" },
  { id: "movimentacoes-estoque", nome: "Movimentações de estoque", grupo: ESTOQUE, alcance: "periodo" },
  { id: "custo-pessoal", nome: "Custo de pessoal", grupo: PESSOAL, alcance: "mes" },
  { id: "manutencoes", nome: "Manutenções de contratos", grupo: SERVICOS, alcance: "mes" },
  { id: "cumprimento-prazos", nome: "Cumprimento de prazos", grupo: SERVICOS, alcance: "periodo" },
];
/** Os que só entram num agendamento como base de um relatório personalizado (não aparecem na lista) */
export const BASES_DE_PERSONALIZADO: readonly string[] = LIVRES.map((m) => m.id);
const IDS = new Set(RELATORIOS_AGENDAVEIS.map((r) => r.id));
export const alcanceDoRelatorio = (id: string): AlcanceRelatorio => RELATORIOS_AGENDAVEIS.find((r) => r.id === id)?.alcance ?? "periodo";
export const nomeDoRelatorio = (id: string) => RELATORIOS_AGENDAVEIS.find((r) => r.id === id)?.nome ?? modeloPorId(id)?.nome ?? (idDoPersonalizado(id) ? "Relatório personalizado" : id);

/** O relatório personalizado (Relatórios › Personalizados) entra com o id dele: "personalizado:<id>" */
export { chavePersonalizado, idDoPersonalizado };

/** Um relatório do agendamento com o período dele */
export interface ItemAgendado { relatorio: string; periodo: PeriodoEscolhido }

export const FORMATOS_AGENDAMENTO = ["PDF", "XLSX"] as const;
export type FormatoAgendamento = (typeof FORMATOS_AGENDAMENTO)[number];
export const ROTULO_FORMATO_AGENDAMENTO: Record<FormatoAgendamento, string> = { PDF: "PDF", XLSX: "Planilha (Excel)" };

/** Até 10 destinatários e 20 agendamentos por empresa; anexos até 10 MB por e-mail */
export const MAX_DESTINATARIOS = 10;
export const MAX_AGENDAMENTOS = 20;
export const MAX_ITENS = 20;
export const MAX_MENSAGEM = 1000;
export const LIMITE_ANEXOS_BYTES = 10 * 1024 * 1024;
/** O histórico de cada agendamento na tela */
export const HISTORICO_POR_AGENDAMENTO = 10;

export type SituacaoEnvioAgendado = "ENVIANDO" | "ENVIADO" | "PARCIAL" | "FALHOU";
export const ROTULO_SITUACAO_ENVIO: Record<SituacaoEnvioAgendado, string> = {
  ENVIANDO: "Enviando", ENVIADO: "Enviado", PARCIAL: "Enviado em parte", FALHOU: "Não enviado",
};

export const MSG_SEM_EMAIL = "O e-mail da empresa não está configurado (Configurações › E-mail): o relatório não tem como sair.";
export const MSG_SEM_PERMISSAO = "Só quem vê todos os relatórios do agendamento pode alterar o agendamento.";
export const MSG_LIMITE = `No máximo ${MAX_AGENDAMENTOS} agendamentos por empresa.`;

export interface DadosAgendamento {
  nome: string;
  itens: ItemAgendado[];
  formato: FormatoAgendamento;
  frequencia: Frequencia;
  intervalo: number;
  diaSemana: number | null;
  diasSemana: number[];
  diaMes: number | null;
  modoMes: string | null;
  semanaMes: number | null;
  mesAno: number | null;
  /** "AAAA-MM-DD": nada sai antes dele */
  inicio: string | null;
  mensagem: string | null;
  destinatarios: string[];
}

/** Os relatórios do agendamento, sem repetir (a permissão é por relatório, não por período) */
export const relatoriosDosItens = (itens: readonly ItemAgendado[]) => [...new Set(itens.map((i) => i.relatorio))];

/** Os itens gravados; o agendamento de antes só tem os relatórios e leva o período da frequência */
export function itensDoAgendamento(a: { itens?: unknown; relatorios: string[]; frequencia: string }): ItemAgendado[] {
  const lidos = Array.isArray(a.itens)
    ? a.itens.filter((i): i is ItemAgendado => !!i && typeof i === "object" && typeof (i as ItemAgendado).relatorio === "string" && ehPeriodo((i as ItemAgendado).periodo))
      .map((i) => ({ relatorio: i.relatorio, periodo: i.periodo }))
    : [];
  return lidos.length ? lidos : a.relatorios.map((relatorio) => ({ relatorio, periodo: periodoPadrao(a.frequencia) }));
}

const email = z.string().trim().toLowerCase().email();

/**
 * Confere e normaliza o que veio da tela. Devolve os dados ou os erros por campo (o texto que a tela mostra).
 * `podeVer(id)`: a pessoa vê o relatório (a mesma permissão da tela dele).
 */
export function lerAgendamento(corpo: unknown, podeVer: (id: string) => boolean, hoje: string | null = null):
  { ok: true; dados: DadosAgendamento } | { ok: false; campos: Record<string, string> } {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const campos: Record<string, string> = {};
  const nome = typeof c.nome === "string" ? c.nome.trim().replace(/\s+/g, " ") : "";
  if (!nome) campos.nome = "Dê um nome ao agendamento.";
  else if (nome.length > 80) campos.nome = "Até 80 caracteres.";

  const quando = lerRecorrencia(c, campos, hoje);
  // Quem manda só a lista de relatórios leva o período da frequência
  const pedidos: unknown[] = Array.isArray(c.itens) ? c.itens : Array.isArray(c.relatorios) ? c.relatorios.map((relatorio) => ({ relatorio, periodo: periodoPadrao(quando.frequencia) })) : [];
  const itens: ItemAgendado[] = [];
  for (const p of pedidos) {
    const { relatorio, periodo } = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
    if (typeof relatorio !== "string" || !(IDS.has(relatorio) || idDoPersonalizado(relatorio))) continue;
    if (!ehPeriodo(periodo)) { campos.relatorios = "Escolha o período de cada relatório."; continue; }
    if (!itens.some((i) => i.relatorio === relatorio && i.periodo === periodo)) itens.push({ relatorio, periodo });
  }
  if (!itens.length) campos.relatorios ??= "Escolha ao menos um relatório.";
  else if (itens.length > MAX_ITENS) campos.relatorios = `No máximo ${MAX_ITENS} relatórios.`;
  else if (itens.some((i) => !podeVer(i.relatorio))) campos.relatorios = "Há relatório fora das permissões do usuário.";
  // na ordem do catálogo, os personalizados no fim; o mesmo relatório, na ordem em que foi posto
  const ordem = (id: string) => { const i = RELATORIOS_AGENDAVEIS.findIndex((r) => r.id === id); return i < 0 ? RELATORIOS_AGENDAVEIS.length : i; };
  itens.sort((a, b) => ordem(a.relatorio) - ordem(b.relatorio));

  const formato = (FORMATOS_AGENDAMENTO as readonly unknown[]).includes(c.formato) ? (c.formato as FormatoAgendamento) : "PDF";
  const mensagem = typeof c.mensagem === "string" ? c.mensagem.replace(/\r\n?/g, "\n").trim() : "";
  if (mensagem.length > MAX_MENSAGEM) campos.mensagem = `Até ${MAX_MENSAGEM} caracteres.`;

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
  return { ok: true, dados: { nome, itens, formato, ...quando, mensagem: mensagem || null, destinatarios } };
}

/** FX-26: até quantos dias depois o envio que a rotina não fez ainda sai */
export const DIAS_ATRASO_ENVIO = 3;
/**
 * FX-26: os dias de envio que a rotina de hoje atende: os que passaram sem ela rodar (até 3 dias) e o de hoje, do mais antigo
 * para o mais novo. `salvoEm`: o dia em que o agendamento foi salvo; antes dele, inclusive, nada é recuperado.
 */
export function diasDeEnvio(a: Quando, hoje: string, salvoEm: string): string[] {
  const dias: string[] = [], sai = regraDaRecorrencia(a);
  for (let i = DIAS_ATRASO_ENVIO; i >= 0; i--) {
    const dia = diaMais(hoje, -i);
    if (sai(dia) && (i === 0 || dia > salvoEm)) dias.push(dia);
  }
  return dias;
}

/** A hora em que a rotina diária roda, em UTC (vercel.json): depois dela, o envio de hoje já passou */
export const HORA_DA_ROTINA_UTC = { hora: 9, minuto: 51 } as const;
/** O primeiro dia em que um agendamento salvo agora pode sair: hoje, se a rotina ainda não rodou; senão, amanhã */
export function proximaRotina(agora: Date, hoje: string): string {
  const passou = agora.getUTCHours() * 60 + agora.getUTCMinutes() >= HORA_DA_ROTINA_UTC.hora * 60 + HORA_DA_ROTINA_UTC.minuto;
  // De 21h a meia-noite de Brasília, o dia em UTC já é o seguinte: a rotina de hoje passou de manhã
  return passou || agora.toISOString().slice(0, 10) > hoje ? diaMais(hoje, 1) : hoje;
}

/** O período de antes, pela frequência: o que acabou de fechar no dia do envio */
export const periodoDoEnvio = (frequencia: string, hoje: string): PeriodoEnvio => diasDoPeriodo(periodoPadrao(frequencia), hoje);

/** A chave do automático: um por agendamento e dia */
export const chaveAutomatica = (agendamentoId: string, dia: string) => `${agendamentoId}:${dia}`;

export const situacaoDosEnvios = (ok: number, total: number): SituacaoEnvioAgendado => (ok === total ? "ENVIADO" : ok > 0 ? "PARCIAL" : "FALHOU");

export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A mensagem de quem agendou, no corpo do e-mail: texto puro, uma linha em branco separa os parágrafos */
export const mensagemDoEmail = (texto: string | null | undefined): string =>
  (texto ?? "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${escapar(p).replace(/\n/g, "<br>")}</p>`).join("");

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
  /** O nome de cada relatório do agendamento, com o dos personalizados */
  nomes: Record<string, string>;
  criadoEm: string;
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

/** O aviso ao salvar: quem está na lista e não é usuário da empresa */
export const mensagemDeFora = (emails: string[]) =>
  `${emails.length > 1 ? "Não são de usuários ativos da empresa" : "Não é de usuário ativo da empresa"}: ${emails.join(", ")}. Os relatórios têm dados financeiros. Confira antes de confirmar.`;
