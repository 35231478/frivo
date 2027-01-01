import { statusVisualReceber } from "@/lib/financeiro-status";
import { atividadeEncerrada, situacaoPrazoAtividade, textoPrazo } from "@/lib/os/prazos";
import { situacaoPrazoExecucao } from "@/lib/os/prazo-execucao";
import { medicaoValida, resumoStatus, type EstagioOs } from "@/lib/os/status";
import { aDevolver, semConsumoInformado, type MaterialSeparavel } from "@/lib/estoque/separacao";
import { contarEquipamentosAtendidos } from "@/lib/os/equipamentos-atendidos";
import { progressoDasVisitas } from "@/lib/os/visitas";
import { estadoDoAceite } from "@/lib/os/aceite";

/**
 * A "central de controle" da OS em dados: tudo o que o cabeçalho e o Resumo mostram para
 * atender o cliente batendo o olho — status, o que falta, prazo e valor. Função pura sobre o que
 * a página já carrega (testável sem tela nem banco).
 */
export interface AtividadeCentral {
  id: string; titulo: string; status: string;
  dataAgendada: Date | string | null; prazo: Date | string | null;
  tecnico?: { nome: string } | null; equipe?: { nome: string } | null; tecnicosEquipe?: unknown[];
  /** `equipamentoId` identifica o equipamento: o mesmo, atendido em duas atividades, conta uma vez */
  equipamentos?: { feito: boolean; equipamentoId?: string | null }[];
  /** Os toques do técnico (o "Cheguei" que atravessou a meia-noite: lib/os/comecou) */
  avisosCliente?: { evento: string; registradoEm: Date | string }[];
  /** A atividade é uma VISITA do plano de visitas da OS (OS em campanha) */
  planoVisitasId?: string | null;
}
export interface OsCentralEntrada {
  status: string; statusManual: boolean;
  /** Loja de Módulos: a empresa desligou o Financeiro — "Faturar" e "Cobrança vencida" não são passos a fazer */
  semFinanceiro?: boolean;
  /** OS de garantia: não gera cobrança, então não pede para faturar */
  emGarantia?: boolean;
  /** QA-04: concluída sem nada a cobrar; na de contrato, a medição da OS seria recusada */
  nadaACobrar?: boolean;
  /** Contrato com cobrança à parte: materiais de campo conferidos à espera do "Faturar materiais" */
  materiaisAFaturar?: number;
  /** DATA PREVISTA (agenda): decide o status automático da OS sem atividade */
  previsaoConclusao: Date | string | null;
  /** PRAZO DE EXECUÇÃO: é por ele que a OS atrasa (sem ele, vale o dia previsto) */
  prazoExecucao?: Date | string | null;
  /** Equipamento principal da OS (OS antiga, concluída sem equipamento vinculado: era ele o atendido) */
  equipamentoId?: string | null;
  atividades: AtividadeCentral[];
  medicoes: {
    status: string; valorTotal: unknown;
    /** Conta PARCELADA traz as parcelas: a situação é a delas */
    contasReceber?: { status: string; dataVencimento: Date | string | null; valor?: unknown; parcelas?: { status: string; dataVencimento: Date | string | null }[] }[];
  }[];
  /** `executado` ausente = desconhecido (o "que falta" não muda); false em todos = nada a faturar ainda */
  itensOrcamento: { valorTotal: unknown; executado?: boolean; tipo?: string }[];
  /** A empresa paga comissão de técnico (regra de Executor ativa, Desempenho ligado): a OS sem serviço não gera nada */
  comissaoExecutor?: boolean;
  /** OS de contrato fatura pela medição do contrato; a avulsa, pelo "Faturar" da própria OS */
  contratoId?: string | null;
  orcamentos: { orcamentoId?: string; orcamento: { status: string; tipo?: string; totalGeral: unknown } }[];
  /** Orçamento que GEROU a OS: os itens dele já estão em itensOrcamento (não somar o total de novo) */
  orcamentoOrigemId?: string | null;
  servicosAdicionais?: { statusCobranca: string }[];
  prazosSla?: { status: string }[];
  /** E4.2: materiais da OS (snapshot) e a amarra da empresa — "informar o consumo" entra no que falta */
  materiais?: MaterialSeparavel[];
  exigirPrestacaoMaterial?: boolean;
  /** Aceite do cliente na conclusão (null/ausente = OS sem aceite) */
  aceite?: { situacao: string } | null;
  /**
   * Parte 5a: a etapa "A conferir" (lib/os/conferencia). A_CONFERIR põe "Conferir o material e os valores" no que falta;
   * com "Faturar espera a conferência", o passo de faturar só entra depois de conferida (o servidor recusa antes)
   */
  conferencia?: { situacao: string; espera: boolean } | null;
}

export type SituacaoPagamento = "SEM_COBRANCA" | "PREVISTO" | "A_RECEBER" | "VENCIDO" | "PAGO" | "PERDA";
export const ROTULO_PAGAMENTO: Record<SituacaoPagamento, string> = {
  SEM_COBRANCA: "Sem cobrança", PREVISTO: "Previsto", A_RECEBER: "Em aberto", VENCIDO: "Vencido", PAGO: "Pago", PERDA: "Perda",
};

export interface Pendencia { chave: string; texto: string; aba: string; nivel: "alerta" | "acao" }

/**
 * O passo de faturar da OS concluída, "Faturar" nos dois casos (30/12): a de contrato entra na fatura do contrato;
 * a avulsa tem "Faturar" — e, se nenhum item foi marcado como executado (nem há adicional "Cobrar"),
 * não há o que faturar ainda: o passo leva à aba Comercial, onde os itens são marcados.
 */
export function pendenciaFaturar(os: Pick<OsCentralEntrada, "contratoId" | "itensOrcamento" | "servicosAdicionais">): Pendencia {
  if (os.contratoId) return { chave: "faturar", texto: "Faturar a OS", aba: "financeiro", nivel: "acao" };
  const itens = os.itensOrcamento;
  const nadaExecutado = itens.length > 0 && itens.every((i) => i.executado === false)
    && !(os.servicosAdicionais ?? []).some((a) => a.statusCobranca === "COBRAR");
  if (nadaExecutado) return { chave: "faturar", texto: "Marcar os itens executados para faturar a OS", aba: "comercial", nivel: "acao" };
  return { chave: "faturar", texto: "Faturar a OS", aba: "financeiro", nivel: "acao" };
}

const num = (v: unknown) => Number(v ?? 0) || 0;

/**
 * Situação do pagamento da OS pelas contas a receber das medições em que ela entrou:
 * tudo pago → Pago; alguma vencida → Vencido; alguma liberada → A receber; só previsões →
 * Previsto (a da fatura já vencida é Vencido, mesmo sem a nota). Sem medição: "Previsto" se há valor orçado, senão "Sem cobrança".
 */
export function situacaoPagamento(os: OsCentralEntrada, orcado: number): SituacaoPagamento {
  const contas = os.medicoes.filter(medicaoValida).flatMap((m) => (m.contasReceber ?? []).map((c) => ({ ...c, medicaoPaga: m.status === "PAGO" })))
    .flatMap((c) => (c.status === "PARCELADO" ? (c.parcelas ?? []).map((x) => ({ ...x, medicaoPaga: c.medicaoPaga })) : [c])).filter((c) => c.status !== "CANCELADO");
  if (!contas.length) return orcado > 0 || os.medicoes.some(medicaoValida) ? "PREVISTO" : "SEM_COBRANCA";
  // Renegociada: o dinheiro está na renegociação — paga quando ela foi quitada (a fatura fica PAGA), senão a receber
  const vis = contas.map((c) => (c.status === "RENEGOCIADO" ? (c.medicaoPaga ? "PAGO" : "A_VENCER") : statusVisualReceber(c.status, c.dataVencimento, undefined, true).chave));
  if (vis.every((v) => v === "PAGO")) return "PAGO";
  if (vis.some((v) => v === "VENCIDO")) return "VENCIDO";
  if (vis.some((v) => v === "A_VENCER" || v === "VENCE_HOJE")) return "A_RECEBER";
  // Nada mais a receber, mas parte foi dada como perdida
  if (vis.some((v) => v === "PERDA") && vis.every((v) => v === "PAGO" || v === "PERDA")) return "PERDA";
  return "PREVISTO";
}

export function centralDaOs(os: OsCentralEntrada, agora: Date = new Date()) {
  const status = resumoStatus({ status: os.status, statusManual: os.statusManual, previsaoConclusao: os.previsaoConclusao, atividades: os.atividades, medicoes: os.medicoes });
  const encerrada = status.exibido === "CONCLUIDA" || status.exibido === "FATURADA" || status.exibido === "CANCELADA";

  const ativas = os.atividades.filter((a) => a.status !== "CANCELADA");
  const concluidas = ativas.filter((a) => a.status === "CONCLUIDA").length;
  // Equipamento DISTINTO — a mesma conta do card "Equipamentos atendidos" e do relatório (antes somava
  // os vínculos: o mesmo equipamento atendido em duas atividades aparecia como 2)
  const equipamentosAtendidos = contarEquipamentosAtendidos(
    os.atividades.map((a, i) => ({
      status: a.status,
      equipamentos: (a.equipamentos ?? []).map((e, j) => ({ feito: e.feito, equipamento: { id: e.equipamentoId ?? `sem-id:${i}:${j}` } })),
    })),
    os.equipamentoId ?? null, os.status === "CONCLUIDA",
  );

  // OS em campanha: o progresso SOMADO das visitas ("180 de 300 equipamentos"); null = OS sem plano de visitas
  const doPlano = os.atividades.filter((a) => a.planoVisitasId);
  const visitas = doPlano.length
    ? progressoDasVisitas(doPlano.map((a, i) => ({ status: a.status, equipamentos: (a.equipamentos ?? []).map((e, j) => ({ id: e.equipamentoId ?? `sem-id:${i}:${j}`, feito: e.feito, ordem: "" })) })))
    : null;

  // Valor: orçado = itens da OS + orçamentos vinculados APROVADOS (menos o de origem, cujos itens
  // já vieram para a OS, e a venda recorrente, que se cobra pelo contrato); medido = medições válidas
  const orcado = os.itensOrcamento.reduce((s, i) => s + num(i.valorTotal), 0)
    + os.orcamentos.filter((o) => o.orcamento.status === "APROVADO" && o.orcamento.tipo !== "PROPOSTA_CONTRATO" && !(os.orcamentoOrigemId && o.orcamentoId === os.orcamentoOrigemId))
      .reduce((s, o) => s + num(o.orcamento.totalGeral), 0);
  const medido = os.medicoes.filter(medicaoValida).reduce((s, m) => s + num(m.valorTotal), 0);
  const pagamento = situacaoPagamento(os, orcado);

  const prazoOs = situacaoPrazoExecucao({ ...os, status: encerrada ? "CONCLUIDA" : os.status }, agora);
  const prazosAtividades = ativas.map((a) => ({ id: a.id, ...situacaoPrazoAtividade(a, agora) }));
  const atividadesAtrasadas = prazosAtividades.filter((p) => p.situacao === "ATRASADO").length;

  // O que falta — do mais urgente ao mais burocrático; cada item leva à aba onde se resolve
  const falta: Pendencia[] = [];
  if (status.exibido !== "CANCELADA") {
    // Concluída ou faturada: o serviço já foi feito; não pede visita (a próxima ação passa a ser Faturar / cobrar)
    const visitaEncerrada = status.exibido === "CONCLUIDA" || status.exibido === "FATURADA";
    if (!ativas.length && !visitaEncerrada) falta.push({ chave: "sem-atividade", texto: "Criar a primeira atividade (quem executa e quando)", aba: "atividades", nivel: "acao" });
    const semExecutor = ativas.filter((a) => !atividadeEncerrada(a.status) && !a.tecnico && !a.equipe && !(a.tecnicosEquipe ?? []).length).length;
    if (semExecutor && !visitaEncerrada) falta.push({ chave: "sem-executor", texto: `${semExecutor} atividade${semExecutor > 1 ? "s" : ""} sem quem execute`, aba: "atividades", nivel: "alerta" });
    const semData = ativas.filter((a) => a.status === "AGENDADA" && !a.dataAgendada).length;
    if (semData && !visitaEncerrada) falta.push({ chave: "sem-data", texto: `Agendar ${semData} atividade${semData > 1 ? "s" : ""} sem data`, aba: "atividades", nivel: "acao" });
    if (atividadesAtrasadas) falta.push({ chave: "atividade-atrasada", texto: `${atividadesAtrasadas} atividade${atividadesAtrasadas > 1 ? "s" : ""} fora do prazo`, aba: "atividades", nivel: "alerta" });
    if (prazoOs.situacao === "ATRASADO") falta.push({ chave: "os-atrasada", texto: `Prazo da OS vencido (${textoPrazo(prazoOs, false).toLowerCase()})`, aba: "resumo", nivel: "alerta" });
    const slaAtrasado = (os.prazosSla ?? []).filter((p) => p.status === "ATRASADO").length;
    // as etapas com prazo (por modelo) vivem no Resumo, ao lado do prazo de execução
    if (slaAtrasado) falta.push({ chave: "sla-atrasado", texto: `${slaAtrasado} etapa${slaAtrasado > 1 ? "s" : ""} com prazo atrasada${slaAtrasado > 1 ? "s" : ""}`, aba: "resumo", nivel: "alerta" });
    const aAvaliar = (os.servicosAdicionais ?? []).filter((s) => s.statusCobranca === "A_AVALIAR").length;
    if (aAvaliar) falta.push({ chave: "adicional", texto: `Decidir a cobrança de ${aAvaliar} serviço${aAvaliar > 1 ? "s" : ""} adicional${aAvaliar > 1 ? "is" : ""}`, aba: "resumo", nivel: "acao" });
    const aguardando = os.orcamentos.filter((o) => o.orcamento.status === "ENVIADO").length;
    if (aguardando) falta.push({ chave: "orcamento-enviado", texto: `${aguardando} orçamento${aguardando > 1 ? "s" : ""} aguardando aprovação do cliente`, aba: "comercial", nivel: "acao" });
    // E4.2: material separado sem consumo informado — com a amarra ligada, trava a conclusão (alerta); sem ela, só lembra
    const semConsumo = semConsumoInformado(os.materiais ?? []).length;
    if (semConsumo) falta.push({
      chave: "consumo-material", aba: "materiais", nivel: os.exigirPrestacaoMaterial ? "alerta" : "acao",
      texto: `Informar o consumo de ${semConsumo} ${semConsumo > 1 ? "materiais separados" : "material separado"}${os.exigirPrestacaoMaterial ? " — a OS não conclui sem isso" : ""}`,
    });
    // E4.3: sobra separada sem devolução — com a amarra ligada, trava faturar/gerar medição (alerta); sem ela, só lembra
    const aDev = (os.materiais ?? []).filter((m) => aDevolver(m, false) > 0).length;
    if (aDev) falta.push({
      chave: "devolucao-material", aba: "materiais", nivel: os.exigirPrestacaoMaterial ? "alerta" : "acao",
      texto: `Devolver a sobra de ${aDev} ${aDev > 1 ? "materiais" : "material"} ao estoque${os.exigirPrestacaoMaterial ? " — a OS não fatura sem isso" : ""}`,
    });
    // Comissão do técnico: ela nasce das linhas de serviço da OS. Sem nenhuma, ninguém ficava sabendo que o técnico não
    // ganha nada por esta OS — um lembrete discreto (não trava nada), até a OS ser faturada
    if (os.comissaoExecutor && status.exibido !== "FATURADA" && !os.itensOrcamento.some((i) => i.tipo !== "PRODUTO"))
      falta.push({ chave: "sem-servico-comissao", texto: "Sem serviço lançado, esta OS não gera comissão para o técnico", aba: "comercial", nivel: "acao" });
    const aConferir = os.conferencia?.situacao === "A_CONFERIR";
    if (aConferir) falta.push({ chave: "conferir", texto: "Conferir o material e os valores antes de faturar", aba: "materiais", nivel: "acao" });
    if (status.exibido === "CONCLUIDA" && !os.semFinanceiro && !os.emGarantia && !(aConferir && os.conferencia?.espera)) {
      // A de contrato sem nada a medir não pede uma medição que seria recusada
      if (!(os.contratoId && os.nadaACobrar)) falta.push(pendenciaFaturar(os));
      if (os.materiaisAFaturar) falta.push({ chave: "faturar-materiais", texto: "Faturar os materiais de campo", aba: "produtos", nivel: "acao" });
    }
    // Aceite do cliente: fica "a fazer" enquanto a OS está concluída (ou já faturada) sem a confirmação — não trava nada
    if (estadoDoAceite(os.status, os.aceite) === "AGUARDANDO") falta.push({ chave: "aceite", texto: "Aguardando a confirmação do cliente (aceite do serviço)", aba: "resumo", nivel: "acao" });
    if (pagamento === "VENCIDO" && !os.semFinanceiro) falta.push({ chave: "cobranca-vencida", texto: "Cobrança vencida: acompanhar o recebimento", aba: "financeiro", nivel: "alerta" });
  }

  return {
    status,
    atividades: { total: ativas.length, concluidas },
    equipamentosAtendidos,
    visitas,
    valor: { orcado, medido },
    pagamento,
    prazoOs,
    prazosAtividades,
    falta,
  };
}

export type CentralOs = ReturnType<typeof centralDaOs>;
export type { EstagioOs };
