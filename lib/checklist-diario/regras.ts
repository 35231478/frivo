/**
 * Checklist de veículo OBRIGATÓRIO no app — o "porteiro" (regras PURAS: servidor, app e testes usam as mesmas).
 *
 * - Nos dias da semana que a empresa escolher (dia civil de Brasília), o colaborador obrigado — com veículo padrão
 *   ativo — só usa o app depois do checklist do dia ou de "Hoje não vou usar o veículo". Feito uma vez, libera o dia.
 * - Quem é obrigado: todos com veículo padrão (o padrão) ou só os colaboradores escolhidos pela empresa.
 * - FR 4 (18/12): a frequência do modelo vale. Diário = um por dia (como sempre); semanal, quinzenal ou mensal = nos
 *   dias escolhidos o app cobra até o checklist do PERÍODO ser feito (lib/veiculos/frequencia-checklist). O "não vou
 *   usar" libera só o dia.
 * - Problema na inspeção não trava: o checklist fica "Com alertas", o gestor vê no sino, o técnico segue.
 * - NUNCA prende o técnico: o que o aparelho já registrou hoje libera (mesmo sem ter subido); sem o resumo do dia
 *   (opção desligada, módulo Frota desligado, sem veículo…), não há porteiro.
 * - Um registro por colaborador por dia: o "não vou usar" pode virar "feito" (com o rastro da troca); o "feito" nunca
 *   volta a "não vou usar"; reenviar (mesmo client_id) não duplica.
 */
import { chaveDiaBR } from "@/lib/fuso";
import type { ItemDoModelo } from "@/lib/veiculos/checklist";
import type { FotosPedidasPorteiro } from "@/lib/veiculos/pedido-fotos";
import { frequenciaValida, mesmoPeriodo, type FrequenciaChecklist } from "@/lib/veiculos/frequencia-checklist";

export type SituacaoDiario = "FEITO" | "NAO_VAI_USAR";

export interface ConfigChecklistDiario {
  ativo: boolean;
  /** 0 = domingo … 6 = sábado */
  dias: number[];
  templateId: string | null;
  /** true = todos com veículo padrão; false = só os de `tecnicos` */
  todos: boolean;
  tecnicos: string[];
  /**
   * QA-56: o dia (AAAA-MM-DD, Brasília) em que a regra foi ligada (a última vez). O histórico não cobra antes dele.
   * null = sem limite (ligada antes de o sistema guardar esse dia).
   */
  desde: string | null;
  /** FR 4: a frequência do modelo escolhido (vem do modelo; diário sem modelo) */
  frequencia: FrequenciaChecklist;
}

/**
 * O que a tela de Configurações grava; o `desde` é do sistema (o dia em que a regra foi ligada) e a frequência é do
 * modelo (Configurações › Checklists de veículo › o modelo)
 */
export type ConfigDiarioEditavel = Omit<ConfigChecklistDiario, "desde" | "frequencia">;

export const CONFIG_DIARIO_PADRAO: ConfigChecklistDiario = { ativo: false, dias: [1, 2, 3, 4, 5], templateId: null, todos: true, tecnicos: [], desde: null, frequencia: "DIARIO" };

export const NOMES_DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;
export const SIGLAS_DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

/** Dias válidos (0–6), sem repetir, em ordem */
export function diasValidos(dias: readonly unknown[] | null | undefined): number[] {
  return [...new Set((dias ?? []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
}

/** A configuração do banco (colunas checklist_diario_*) no formato das regras; ausente = desligado */
export function normalizarConfigDiario(row: {
  checklistDiarioAtivo?: boolean | null; checklistDiarioDias?: readonly number[] | null; checklistDiarioTemplateId?: string | null;
  checklistDiarioTodos?: boolean | null; checklistDiarioTecnicos?: readonly string[] | null;
  checklistDiarioDesde?: Date | string | null;
  checklistDiarioTemplate?: { frequencia?: string | null } | null;
} | null | undefined): ConfigChecklistDiario {
  if (!row) return { ...CONFIG_DIARIO_PADRAO, dias: [...CONFIG_DIARIO_PADRAO.dias] };
  const desde = row.checklistDiarioDesde instanceof Date ? row.checklistDiarioDesde.toISOString().slice(0, 10) : row.checklistDiarioDesde ?? null;
  return {
    ativo: row.checklistDiarioAtivo === true,
    dias: diasValidos(row.checklistDiarioDias ?? CONFIG_DIARIO_PADRAO.dias),
    templateId: row.checklistDiarioTemplateId || null,
    todos: row.checklistDiarioTodos !== false,
    tecnicos: [...new Set((row.checklistDiarioTecnicos ?? []).filter(Boolean))],
    desde: chaveValida(desde) ? desde : null,
    frequencia: row.checklistDiarioTemplateId ? frequenciaValida(row.checklistDiarioTemplate?.frequencia) : "DIARIO",
  };
}

/**
 * QA-56: o dia em que a regra começa a cobrar, ao salvar. Ligar (estava desligada) = hoje; continuar ligada = o que
 * já estava (vazio fica vazio); desligar = mantém (não cobra nada enquanto desligada).
 */
export function desdeAoSalvar(antes: { ativo: boolean; desde: string | null }, ativoAgora: boolean, hoje: string): string | null {
  if (ativoAgora && !antes.ativo) return hoje;
  return antes.desde;
}

const CHAVE = /^\d{4}-\d{2}-\d{2}$/;
export const chaveValida = (chave: unknown): chave is string => typeof chave === "string" && CHAVE.test(chave) && !Number.isNaN(Date.parse(`${chave}T12:00:00Z`));

/** "AAAA-MM-DD" → "DD/MM/AAAA" */
export const dataDaChave = (chave: string) => `${chave.slice(8, 10)}/${chave.slice(5, 7)}/${chave.slice(0, 4)}`;

/** Dia da semana (0 = domingo) de uma chave "AAAA-MM-DD" (dia civil; o meio-dia evita qualquer fuso) */
export function diaDaSemana(chave: string): number {
  return new Date(`${chave}T12:00:00Z`).getUTCDay();
}

/** "Hoje" em Brasília (chave AAAA-MM-DD), pelo relógio dado */
export const hojeBR = (agora: Date | number = Date.now()) => chaveDiaBR(agora);

/** A chave do dia `n` dias depois (ou antes, com n negativo) */
export function somarDias(chave: string, n: number): string {
  const d = new Date(`${chave}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * O dia exige checklist? Opção ligada, com modelo, o dia da semana está entre os escolhidos e o dia não é anterior ao
 * dia em que a regra foi ligada (QA-56).
 */
export function diaExigeChecklist(config: Pick<ConfigChecklistDiario, "ativo" | "templateId" | "dias"> & { desde?: string | null }, chave: string): boolean {
  if (config.desde && chave < config.desde) return false;
  return config.ativo && !!config.templateId && config.dias.includes(diaDaSemana(chave));
}

/** O colaborador é obrigado? (todos com veículo padrão, ou só os escolhidos) */
export function colaboradorObrigado(config: ConfigChecklistDiario, tecnicoId: string): boolean {
  return config.todos || config.tecnicos.includes(tecnicoId);
}

/** Veículo que dá porteiro: existe e está em uso (inativo ou em manutenção, não há checklist a fazer) */
export const veiculoEmUso = (v: { status?: string | null } | null | undefined) => !!v && v.status !== "INATIVO" && v.status !== "MANUTENCAO";

/**
 * O que a página do app leva para o porteiro funcionar até sem sinal (a cópia guardada pelo navegador): os dias da
 * semana, o veículo, o modelo com os itens e o que o servidor já sabe de hoje. null = este colaborador não tem porteiro.
 */
export interface HodometroFeito { km: number; temFoto: boolean }
export interface ResumoPorteiro {
  dias: number[];
  /** Hoje, pelo servidor, na hora em que a página foi montada */
  diaServidor: string;
  veiculo: { id: string; placa: string; modelo: string };
  /** O veículo mudou hoje: a placa do que já teve o checklist. Ausente = não mudou */
  trocouDe?: string;
  modelo: { id: string; nome: string; itens: ItemDoModelo[] };
  /** O registro do servidor no dia `diaServidor` (null = nenhum ainda) */
  registro: { dia: string; situacao: SituacaoDiario } | null;
  /** FR 4: a frequência do modelo. Ausente = diário (a página guardada no aparelho antes desta mudança) */
  frequencia?: FrequenciaChecklist;
  /** FR 4: o dia do checklist FEITO no período de `diaServidor` (semanal, quinzenal, mensal). Ausente = nenhum */
  feitoNoPeriodo?: string | null;
  /** D13 — o checklist feito hoje, para corrigir até o fim do dia (as respostas; a foto só "tem"). Ausente = nenhum. */
  feitoHoje?: { itens: { itemTemplateId: string; valor: string | null; temFoto: boolean }[]; observacaoGeral: string | null; hodometro?: HodometroFeito | null } | null;
  /** O checklist pede a quilometragem; `anterior` = a última conhecida e `anteriorDia`, o dia dela (para o aviso do número errado). Ausente = não pede */
  hodometro?: { anterior: number | null; anteriorDia?: string | null };
  /**
   * Fotos do veículo pelo app: o escritório pediu fotos DESTE veículo ao colaborador ("Pedir fotos ao responsável") —
   * o último passo do checklist. Ausente = nenhum pedido aberto.
   */
  fotosPedidas?: FotosPedidasPorteiro | null;
}

/**
 * Hoje o porteiro aparece? Só com resumo (o servidor decidiu que o colaborador é obrigado), num dia de checklist, e
 * sem registro de hoje — nem no servidor nem no aparelho (o que ficou guardado para subir depois também libera).
 * FR 4: com frequência semanal, quinzenal ou mensal, o checklist FEITO no período também libera (o "não vou usar"
 * libera só o dia dele).
 */
export function porteiroAberto(
  resumo: ResumoPorteiro | null | undefined, hoje: string,
  registradosNoAparelho: readonly (string | { dia: string; situacao: SituacaoDiario })[] = [],
): boolean {
  if (!resumo || !chaveValida(hoje)) return false;
  if (!resumo.dias.includes(diaDaSemana(hoje))) return false;
  if (resumo.registro?.dia === hoje) return false;
  const doAparelho = registradosNoAparelho.map((r) => (typeof r === "string" ? { dia: r, situacao: null } : r));
  if (doAparelho.some((r) => r.dia === hoje)) return false;
  return !feitoNoPeriodo(resumo, hoje, doAparelho);
}

/**
 * FR 4: o checklist do período já foi feito (servidor ou aparelho)? Diário: nunca (cada dia pede o seu). O dia do
 * feito, ou null.
 */
export function feitoNoPeriodo(
  resumo: Pick<ResumoPorteiro, "frequencia" | "feitoNoPeriodo" | "registro">, hoje: string,
  doAparelho: readonly { dia: string; situacao: SituacaoDiario | null }[] = [],
): string | null {
  const freq = frequenciaValida(resumo.frequencia);
  if (freq === "DIARIO") return null;
  const candidatos = [
    resumo.feitoNoPeriodo ?? null,
    resumo.registro?.situacao === "FEITO" ? resumo.registro.dia : null,
    ...doAparelho.filter((r) => r.situacao === "FEITO").map((r) => r.dia),
  ];
  return candidatos.find((d): d is string => !!d && d <= hoje && mesmoPeriodo(freq, d, hoje)) ?? null;
}

/** O que o servidor faz com um envio do aparelho, diante do que já existe naquele dia para o colaborador */
export type DecisaoGravacao = "criar" | "repetido" | "trocar" | "manter" | "corrigir" | "outroVeiculo";

export function decidirGravacao(
  existente: { situacao: SituacaoDiario; clientId: string; veiculoId?: string | null } | null | undefined,
  nova: { situacao: SituacaoDiario; clientId: string; correcao?: boolean; veiculoId?: string },
): DecisaoGravacao {
  if (!existente) return "criar";
  if (existente.clientId === nova.clientId) return "repetido";
  if (existente.situacao === "NAO_VAI_USAR" && nova.situacao === "FEITO") return "trocar";
  // D13: o colaborador corrige o checklist feito (pedido explícito; um 2º checklist comum não passa por cima)
  if (existente.situacao === "FEITO" && nova.situacao === "FEITO" && nova.correcao) return "corrigir";
  // A troca de veículo no meio do dia: o checklist do segundo veículo entra, e o do primeiro continua
  if (existente.situacao === "FEITO" && nova.situacao === "FEITO" && existente.veiculoId && nova.veiculoId && existente.veiculoId !== nova.veiculoId) return "outroVeiculo";
  return "manter";
}

export const MSG_CORRECAO_FORA_DO_DIA = "O checklist do veículo só pode ser corrigido no mesmo dia.";
export const MSG_CORRECAO_OUTRO_VEICULO = "O veículo de hoje mudou. Só o último checklist do dia pode ser corrigido.";
export const MSG_CORRECAO_INATIVADO = "Checklist excluído pelo escritório: a correção não é possível.";

/**
 * D13 — a correção vale até o fim do dia do checklist: o toque (relógio do aparelho, já conferido com a chegada) tem
 * de ser no mesmo dia civil (Brasília). Feita sem sinal às 23h50 e enviada de manhã: vale (o toque foi no dia).
 */
export const correcaoNoPrazo = (diaDoChecklist: string, diaDoToque: string) => diaDoChecklist === diaDoToque;

/** D13 — o que mudou na correção, item a item (na ordem do modelo), e a observação. Nada mudou = []. */
export function mudancasDoChecklist(
  itens: readonly { id: string; descricao: string }[],
  antes: { itens: Record<string, { valor: string | null; temFoto: boolean }>; observacao: string | null },
  depois: { itens: Record<string, { valor: string | null; fotoNova: boolean }>; observacao: string | null },
): string[] {
  const m: string[] = [];
  const v = (x: string | null | undefined) => (x ?? "").trim();
  for (const it of itens) {
    const a = antes.itens[it.id], d = depois.itens[it.id];
    if (v(a?.valor) !== v(d?.valor)) m.push(`${it.descricao}: ${v(a?.valor) || "(sem)"} → ${v(d?.valor) || "(sem)"}`);
    if (d?.fotoNova) m.push(a?.temFoto ? `${it.descricao}: foto trocada` : `${it.descricao}: foto incluída`);
  }
  if (v(antes.observacao) !== v(depois.observacao)) m.push(`Observação: ${v(antes.observacao) ? `“${v(antes.observacao)}”` : "(sem)"} → ${v(depois.observacao) ? `“${v(depois.observacao)}”` : "(sem)"}`);
  return m;
}

/** Tolerância entre o toque e a chegada para não chamar de "sem sinal" um envio comum */
export const TOLERANCIA_ENVIO_MS = 5 * 60_000;
/** Até quantos dias atrás um registro guardado no aparelho ainda é aceito */
export const DIAS_ACEITOS_ATRAS = 30;

/**
 * Hora do toque (relógio do aparelho) conferida com a chegada: aparelho adiantado não grava "no futuro" (vale a
 * chegada). Chegou bem depois do toque = foi enviado sem sinal.
 */
export function horarioDoToque(feitoEm: string | Date | null | undefined, recebidoEm: Date): { feitoEm: Date; offline: boolean } {
  const t = feitoEm ? new Date(feitoEm) : null;
  if (!t || Number.isNaN(t.getTime()) || t.getTime() > recebidoEm.getTime() + TOLERANCIA_ENVIO_MS) return { feitoEm: recebidoEm, offline: false };
  return { feitoEm: t, offline: recebidoEm.getTime() - t.getTime() > TOLERANCIA_ENVIO_MS };
}

/** O dia informado pelo aparelho é aceito? Não pode ser depois de hoje (servidor) nem velho demais */
export function diaAceito(dia: string, hojeServidor: string): boolean {
  return chaveValida(dia) && dia <= hojeServidor && dia >= somarDias(hojeServidor, -DIAS_ACEITOS_ATRAS);
}

/** Situação de um dia no histórico do gestor */
export type SituacaoHistorico = "FEITO" | "COM_ALERTAS" | "NAO_VAI_USAR" | "SEM_REGISTRO" | "PENDENTE";

export const ROTULO_SITUACAO_HISTORICO: Record<SituacaoHistorico, string> = {
  FEITO: "Feito", COM_ALERTAS: "Com alertas", NAO_VAI_USAR: "Não vai usar", SEM_REGISTRO: "Sem registro", PENDENTE: "Ainda não fez",
};

/** Sem registro: dia passado = "Sem registro"; hoje (ainda pode fazer) = "Ainda não fez" */
export function situacaoNoHistorico(
  registro: { situacao: SituacaoDiario; comAlertas?: boolean } | null | undefined,
  dia: string, hoje: string,
): SituacaoHistorico {
  if (registro) return registro.situacao === "NAO_VAI_USAR" ? "NAO_VAI_USAR" : registro.comAlertas ? "COM_ALERTAS" : "FEITO";
  return dia < hoje ? "SEM_REGISTRO" : "PENDENTE";
}

export interface ObrigadoHistorico { tecnicoId: string; nome: string; veiculo: string | null }
export interface RegistroHistorico {
  id: string; tecnicoId: string; nome: string; dia: string; situacao: SituacaoDiario; comAlertas: boolean; veiculo: string | null;
  feitoEm: string; enviadoOffline: boolean; motivo: string | null; checklistId: string | null;
  situacaoAnterior: SituacaoDiario | null; trocadoEm: string | null;
}
export interface LinhaHistorico {
  chave: string; dia: string; tecnicoId: string; nome: string; veiculo: string | null; situacao: SituacaoHistorico;
  registro: RegistroHistorico | null;
}

/**
 * As linhas do histórico no período: cada registro gravado e, para cada dia de checklist (pela configuração ATUAL) e
 * cada colaborador obrigado HOJE sem registro naquele dia, uma linha "Sem registro" (dia passado) ou "Ainda não fez"
 * (hoje). Dias futuros não entram. FR 4: semanal, quinzenal ou mensal, o dia coberto pelo checklist FEITO do mesmo
 * período não é cobrado. Mais novo primeiro; no mesmo dia, por nome.
 */
export function linhasDoHistorico(p: {
  config: ConfigChecklistDiario; obrigados: readonly ObrigadoHistorico[]; registros: readonly RegistroHistorico[];
  de: string; ate: string; hoje: string;
}): LinhaHistorico[] {
  const linhas: LinhaHistorico[] = p.registros.filter((r) => r.dia >= p.de && r.dia <= p.ate && r.dia <= p.hoje).map((r) => ({
    chave: r.id, dia: r.dia, tecnicoId: r.tecnicoId, nome: r.nome, veiculo: r.veiculo, registro: r,
    situacao: situacaoNoHistorico(r, r.dia, p.hoje),
  }));
  const feitos = new Set(p.registros.map((r) => `${r.tecnicoId}|${r.dia}`));
  // FR 4: semanal, quinzenal ou mensal — o checklist FEITO no período cobre os outros dias dele
  const freq = frequenciaValida(p.config.frequencia);
  const feitosNoPeriodo = p.registros.filter((r) => r.situacao === "FEITO");
  const cobertoNoPeriodo = (tecnicoId: string, dia: string) =>
    freq !== "DIARIO" && feitosNoPeriodo.some((r) => r.tecnicoId === tecnicoId && mesmoPeriodo(freq, r.dia, dia));
  const fim = p.ate < p.hoje ? p.ate : p.hoje;
  // limite de segurança: no máximo ~1 ano de dias
  for (let dia = p.de, n = 0; dia <= fim && n < 400; dia = somarDias(dia, 1), n++) {
    if (!diaExigeChecklist(p.config, dia)) continue;
    for (const o of p.obrigados) {
      if (feitos.has(`${o.tecnicoId}|${dia}`) || cobertoNoPeriodo(o.tecnicoId, dia)) continue;
      linhas.push({ chave: `${o.tecnicoId}|${dia}`, dia, tecnicoId: o.tecnicoId, nome: o.nome, veiculo: o.veiculo, registro: null, situacao: situacaoNoHistorico(null, dia, p.hoje) });
    }
  }
  return linhas.sort((a, b) => (a.dia === b.dia ? a.nome.localeCompare(b.nome, "pt-BR") : a.dia < b.dia ? 1 : -1));
}

export const MAX_MOTIVO = 300;
export const MSG_PORTEIRO_SEM_MODELO = "Escolha o modelo de checklist para ligar o checklist obrigatório.";
