/**
 * Filtros (where do Prisma) das listas de OS, Clientes, Orçamentos e Contratos — usados pela
 * página da lista E pela ação em massa ("selecionar todos que batem no filtro"), para os dois
 * nunca divergirem. Sempre começam pelo empresaId da sessão.
 */

import { STATUS_A_APROVAR, situacaoDaUrl } from "@/lib/financeiro/aprovacao-pagamento";
import type { Prisma } from "@prisma/client";
import { whereOrigemOs } from "@/lib/solicitacoes";
import { literalNaBusca, variantesDocumento } from "@/lib/listagem";
import { daLista } from "@/lib/listagem/valor-do-endereco";
import { LABELS_PERIODICIDADE, LABELS_SEGMENTO } from "@/lib/utils";
import { whereStatusFinanceiroCliente } from "@/lib/clientes/status-financeiro-regra";
import { comPendencia } from "@/lib/clientes/pendencias";
import { anoBR, hojeDiaCivil, inicioMesDiaCivil, periodoDiaCivil, periodoInstanteBR } from "@/lib/fuso";
import { AVISO_PENDENTE, DIAS_SEM_AVISO, STATUS_RECEBER_EM_ABERTO } from "@/lib/financeiro-status";
import { STATUS_PAGAR_EM_ABERTO } from "@/lib/financeiro/fluxo-caixa";
import { BOLETO_PAGO, BOLETO_PROBLEMA, condBoletoComProblema, condBoletoPago, condForaCanceladasSemPagamento } from "@/lib/financeiro/boleto-problema";
import { DIAS_ORCAMENTO_VENCENDO_PADRAO, FILTRO_VENCENDO, lerSemResposta, whereEtapa, whereOrcamentoVencendo, whereSemResposta } from "@/lib/orcamentos/ciclo";
import { condicoesChips, lerLista } from "@/lib/orcamentos/filtros-chips";
import { FILTRO_RETORNO, whereRetornos } from "@/lib/orcamentos/retorno";
import { faixaDiaCivil, faixasDiaOuInstante, lerPeriodo, type Periodo } from "@/lib/periodo";
import { whereDoAvisoOs } from "@/lib/listas/avisos-os";
import { wherePrazo } from "@/lib/os/prazo-execucao";
import { FILTRO_AGUARDANDO_PEDIDO, whereMedicaoAguardando, whereOrcamentoAguardando, whereOsAguardando } from "@/lib/pedido-cliente/where";
import { FILTRO_SEM_NOTA, whereMedicaoSemNota } from "@/lib/nfse/nota";
import { FILTRO_MATERIAL_CONFERIR } from "@/lib/contratos/materiais-campo";
import { FILTRO_ORCAMENTO_A_FAZER, WHERE_OS_ORCAMENTO_A_FAZER } from "@/lib/orcamentos/pendencia";
import { condContratoAtivo, condContratoVencendo, condContratoVencido } from "@/lib/contratos/vigencia";
import { CONTRATO_AVISO_DIAS_PADRAO } from "@/lib/contratos/renovacao";
import { condCobrancaCombinada, condFaturaReceber, condOrigemReceber, contasDoFiltro } from "@/lib/financeiro/lista-receber";
import { SEM_DESPESA_EXCLUIDA } from "@/lib/financeiro/despesa-excluida";
import { condOrigemPagar } from "@/lib/financeiro/lista-pagar";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { buscaDaOs } from "@/lib/listas/busca-os";
import type { DonosDoTelefone } from "@/lib/clientes/busca-telefone-server";
import { valorPesquisado } from "@/lib/financeiro/valor-pesquisado";
import { SEM_CLASSIFICACAO, idsDoFiltro } from "@/lib/financeiro/rateio-parte";
import { PAGAR_NO_PREVISTO, RECEBER_NO_PREVISTO } from "@/lib/financeiro/fluxo-mensal";

/** As OS com material de campo esperando a conferência do escritório (PJ4.2, item 17) */
export const WHERE_MATERIAL_A_CONFERIR = { itensOrcamento: { some: { conferirCampo: true, materialCampoId: { not: null } } } } as const;
import { FILTRO_SEM_TECNICO, whereOsSemTecnico } from "@/lib/os/sem-tecnico";
import { FILTRO_SEM_CONTATO_RELATORIO, whereOsSemContatoRelatorio } from "@/lib/relatorio-envio/pendencia";
import { abaPerfil, whereClientesDaAba } from "@/lib/clientes/perfis";
import { FREQUENCIA_OUTRA } from "@/lib/financeiro/contrato-previsao";

export { literalNaBusca };

type SP = Record<string, string | undefined>;

/**
 * VF-23: os valores de enum do banco que a URL pode trazer. Um valor que não existe (link antigo, digitado à mão) é
 * ignorado, como se o filtro não viesse: o Prisma recusa enum desconhecido, e a tela caía em "Algo deu errado" e o
 * Exportar em erro 500. O teste (url-filtro-enum) confere cada lista com o schema.
 */
export const ENUMS_DA_URL = {
  statusOs: ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA", "CONCLUIDA", "CANCELADA"],
  prioridade: ["BAIXA", "NORMAL", "ALTA", "URGENTE", "CRITICO"],
  tipoOrcamento: ["COMUM", "PROPOSTA_CONTRATO"],
  formaPagamento: ["BOLETO", "PIX", "TRANSFERENCIA", "DINHEIRO", "CARTAO", "CHEQUE"],
  statusContaPagar: ["PENDENTE", "PAGO_PARCIAL", "PAGO_TOTAL", "VENCIDO", "CANCELADO"],
  tipoMedicao: ["MENSAL_FIXO", "ADICIONAL", "FATURA_UNICA"],
  statusMedicao: ["RASCUNHO", "AGUARDANDO_APROVACAO", "APROVADA", "AGUARDANDO_PC", "PC_RECEBIDO", "NF_EMITIDA", "BOLETO_GERADO", "PAGO", "CANCELADA"],
} as const satisfies Record<string, readonly string[]>;

/** O valor da URL, se for do enum; senão, nada */
export const doEnum = (valor: string | undefined, lista: readonly string[]) => (valor && lista.includes(valor) ? valor : undefined);
/** "A,B,C" da URL, só com os valores do enum */
export const listaDoEnum = (valor: string | undefined, lista: readonly string[]) => (valor ?? "").split(",").filter((v) => lista.includes(v));
/** Número da URL (valor mínimo e máximo); texto, vazio ou infinito: nada (VF-23, o Prisma recusa NaN) */
export const numeroDaUrl = (valor: string | undefined) => {
  const n = valor ? Number(valor) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/**
 * "Mostrar cancelados" (padrão da casa, compartilhado): por padrão as listas escondem os registros
 * cancelados — eles continuam existindo (auditoria/fiscal) e saem dos totais; `?cancelados=1` (o
 * filtro em "Mais filtros") os traz de volta. Também aceita o `inativos=1` antigo de Orçamentos.
 */
export const mostrarCancelados = (sp: SP) => sp.cancelados === "1" || sp.inativos === "1";

/**
 * O período da lista de OS (seletor da tela): por padrão TODAS as OS, da mais nova para a mais antiga, como no Field (decisão do
 * Edione, 23/12; antes era o mês atual). Links antigos continuam valendo: `?data=AAAA-MM-DD` (navegação por dia) vira "Hoje" navegado; `dataInicio`/`dataFim`
 * viram o período personalizado.
 */
/** Filtro rápido da lista de OS: as que não têm data agendada nenhuma (`?agenda=sem`) */
export const FILTRO_SEM_AGENDAMENTO = "sem";
export const DICA_SEM_AGENDAMENTO = "OS sem nenhuma atividade agendada nem previsão: ficam fora do filtro de período (que olha a data agendada), e aparecem aqui para não se perderem.";
/**
 * Sem agendamento: a OS sem DATA nenhuma das que o período olha — nenhuma atividade agendada, iniciada ou concluída, e
 * sem previsão. (A executada sem ter sido agendada tem data: entra no mês da execução, não aqui.)
 */
export const whereSemAgendamento = () => ({
  previsaoConclusao: null,
  atividades: { none: { OR: [{ dataAgendada: { not: null } }, { iniciadaEm: { not: null } }, { concluidaEm: { not: null } }] } },
});

/**
 * A busca, o número, a data de abertura da gaveta e as filas de trabalho (a conferir, a faturar, sem técnico, atrasadas…)
 * olham TODAS as OS: o recorte de 3 meses esconderia justo a antiga que falta resolver ou que a pessoa procura.
 */
const SEM_RECORTE_OS = ["busca", "numero", "localizacao", "cep", "criadoDe", "criadoAte", "chamadoDe", "chamadoAte", "prazoDe", "prazoAte", "agenda", "pedido", "material", "conferencia", "faturar", "orcamento", "tecnico", "prazo", "atendimento", "aviso"];

/** Com qualquer um dos marcadores escolhidos ("m1,m2") */
const comMarcador = (ids: string) => ({ some: { marcadorId: { in: ids.split(",").filter(Boolean) } } });

/** Sem período no endereço, a lista de OS abre como a do Field: as criadas nos últimos 3 meses (linha 20, decisão do Edione) */
export function periodoOrdens(sp: SP, agora = new Date()) {
  const semPeriodo = !sp.periodo && !sp.de && !sp.ate && !sp.mes;
  return lerPeriodo(
    { ...sp, ...(sp.data && semPeriodo ? { periodo: "hoje", ref: sp.data } : {}), de: sp.de ?? sp.dataInicio, ate: sp.ate ?? sp.dataFim },
    agora, { permitirTodos: true, permitirCriadas: true, padrao: SEM_RECORTE_OS.some((k) => sp[k]) ? "todos" : "criadas" },
  );
}

/**
 * `idsAtendimento`: as OS do filtro "Prazo de atendimento" (`?atendimento=`), já resolvidas por
 * `whereOrdensDaLista` (lib/listas/filtros-server.ts) — "vencendo" depende de uma fração do prazo de
 * cada OS, que o banco não calcula; a classificação é a regra única de lib/atendimento/prazo.ts.
 * `telefone`: os donos do número pesquisado, já resolvidos (lib/clientes/busca-telefone-server).
 */
export function whereOrdens(empresaId: string, sp: SP, agora = new Date(), idsAtendimento: string[] | null = null, telefone?: DonosDoTelefone | null) {
  const statusList = listaDoEnum(sp.status, ENUMS_DA_URL.statusOs);
  const prioridadeList = listaDoEnum(sp.prioridade, ENUMS_DA_URL.prioridade);
  const where: any = { empresaId };
  // Sem filtro de status, OS inativadas (CANCELADA) ficam fora; o chip "Cancelada" as mostra
  if (statusList.length) where.status = { in: statusList };
  else where.status = { not: "CANCELADA" };
  if (prioridadeList.length) where.prioridade = { in: prioridadeList };
  if (sp.origem) where.origem = whereOrigemOs(sp.origem);
  if (sp.clienteId) where.clienteId = sp.clienteId;
  if (sp.responsavelId) where.responsavelId = sp.responsavelId;
  if (sp.contratoId) where.contratoId = sp.contratoId;
  // Projetos (O-1, PR B): as OS de uma obra (geradas pelas etapas e ligadas à mão)
  if (sp.projetoId) where.projetoVinculo = { projetoId: sp.projetoId };
  // Um ou mais tipos, separados por vírgula: "qualquer um deles", como no Field
  if (sp.tipoOsId) where.atividades = { some: { tipoOsId: { in: sp.tipoOsId.split(",").filter(Boolean) } } };
  if (sp.numero) where.numero = { contains: sp.numero, mode: "insensitive" };
  // Os filtros da gaveta que vieram do Field: descrição, marcador (etiqueta), data de abertura, estado, localização e CEP
  if (sp.descricao) where.descricao = { contains: sp.descricao, mode: "insensitive" };
  if (sp.marcadorId) where.marcadores = comMarcador(sp.marcadorId);
  if (sp.marcadorClienteId) where.cliente = { marcadores: comMarcador(sp.marcadorClienteId) };
  const abertura = periodoInstanteBR(sp.criadoDe, sp.criadoAte);
  if (abertura) where.criadoEm = abertura;
  const unidade: any = {};
  if (sp.uf) unidade.estado = { in: sp.uf.split(",").filter(Boolean) };
  if (sp.localizacao) unidade.nome = { contains: sp.localizacao, mode: "insensitive" };
  const cep = (sp.cep ?? "").replace(/\D/g, "");
  if (cep) unidade.OR = [{ cep: { contains: cep } }, { cep: { contains: cep.length > 5 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep } }];
  if (sp.bairro) unidade.bairro = { contains: sp.bairro, mode: "insensitive" };
  if (sp.cidade) unidade.cidade = { contains: sp.cidade, mode: "insensitive" };
  if (Object.keys(unidade).length) where.unidade = unidade;
  if (sp.criadorId) where.criadoPorId = { in: sp.criadorId.split(",").filter(Boolean) };
  const chamado = periodoInstanteBR(sp.chamadoDe, sp.chamadoAte);
  if (chamado) where.chamadoAbertoEm = chamado;
  const e: any[] = [];
  // Quem executa: o responsável ou um dos outros técnicos de qualquer visita da OS (não o responsável do escritório)
  const colaboradores = (sp.colaboradorId ?? "").split(",").filter(Boolean);
  if (colaboradores.length) {
    e.push({ atividades: { some: { OR: [{ tecnicoId: { in: colaboradores } }, { tecnicosEquipe: { some: { tecnicoId: { in: colaboradores } } } }] } } });
  }
  // O prazo que vale: o próprio (dia civil) ou, sem ele, o dia previsto (a mesma regra da coluna Prazo)
  if (sp.prazoDe || sp.prazoAte) {
    const p = lerPeriodo({ de: sp.prazoDe, ate: sp.prazoAte }, agora, { permitirTodos: true, padrao: "todos" });
    if (p.dias) {
      const dia = { ...(p.dias.de && { gte: new Date(`${p.dias.de}T00:00:00.000Z`) }), ...(p.dias.ate && { lte: new Date(`${p.dias.ate}T00:00:00.000Z`) }) };
      e.push({ OR: [{ prazoExecucao: dia }, ...(faixasDiaOuInstante(p) ?? []).map((f) => ({ prazoExecucao: null, previsaoConclusao: f }))] });
    }
  }
  const semAgenda = sp.agenda === FILTRO_SEM_AGENDAMENTO;
  // "Sem agendamento" (filtro rápido): as OS sem data nenhuma — não cabem em período, então ele não se aplica
  if (semAgenda) e.push(whereSemAgendamento());
  // Período (Leva I): a DATA AGENDADA / DE EXECUÇÃO — atividade agendada, iniciada ou concluída no período, ou a
  // previsão da OS. A data de abertura não conta (a OS aberta em outubro e agendada para novembro é de novembro).
  // Instantes no fuso de Brasília; a previsão gravada como DIA CIVIL pela faixa de dia.
  const periodo = periodoOrdens(sp, agora);
  if (periodo.tipo === "criadas") e.push({ criadoEm: { gte: periodo.gte! } });
  else if (!semAgenda && (periodo.gte || periodo.lt)) {
    const instante = { ...(periodo.gte && { gte: periodo.gte }), ...(periodo.lt && { lt: periodo.lt }) };
    // A previsão é gravada como DIA CIVIL (só a data) ou com hora (OS do calendário): faixas que não deixam a última
    // noite do mês anterior nem o dia civil seguinte entrarem no período (lib/periodo › faixasDiaOuInstante)
    const previsao = faixasDiaOuInstante(periodo) ?? [];
    e.push({
      OR: [
        { atividades: { some: { OR: [{ dataAgendada: instante }, { iniciadaEm: instante }, { concluidaEm: instante }] } } },
        ...previsao.map((f) => ({ previsaoConclusao: f })),
      ],
    });
  }
  // Prazo: atrasadas, vencem hoje ou com atraso justificado — a regra única (lib/os/prazo-execucao.ts).
  // Entra num AND: não disputa o `status` nem o `OR` da busca.
  const prazo = wherePrazo(sp.prazo, agora);
  if (prazo) e.push(prazo);
  // Sem técnico (painel de pendências): a regra única de lib/os/sem-tecnico.ts
  if (sp.tecnico === FILTRO_SEM_TECNICO) e.push(whereOsSemTecnico());
  // Aguardando o pedido do cliente (filtro rápido e painel de pendências): a regra única de lib/pedido-cliente
  if (sp.pedido === FILTRO_AGUARDANDO_PEDIDO) e.push(whereOsAguardando());
  // PJ4.2 (item 17): material de campo esperando a conferência (filtro rápido, sino e painel de pendências)
  if (sp.material === FILTRO_MATERIAL_CONFERIR) e.push(WHERE_MATERIAL_A_CONFERIR);
  // R5: orçamento a fazer (filtro rápido, sino e painel de pendências): a regra única de lib/orcamentos/pendencia
  if (sp.orcamento === FILTRO_ORCAMENTO_A_FAZER) e.push(WHERE_OS_ORCAMENTO_A_FAZER);
  // As OS que um aviso do sino contou (ressalva, nota baixa, orçamento vencido…)
  const doAviso = whereDoAvisoOs(sp.aviso, agora);
  if (doAviso) e.push(doAviso);
  if (idsAtendimento) e.push({ id: { in: idsAtendimento } });
  if (e.length) where.AND = e;
  if (sp.busca) {
    where.OR = buscaDaOs(sp.busca, telefone);
  }
  return where;
}

/**
 * Clientes. O status financeiro é calculado (não é coluna), e o filtro vai para o banco pelas contas a receber
 * (lib/status-financeiro: a mesma regra do selo), sem ler todos os clientes (varredura VEL-07). A tela oferece só
 * "Só inadimplentes" (anotação do Edione: o status aparece só como aviso de inadimplente); ?status= dos links antigos
 * continua valendo.
 */
export function whereClientes(empresaId: string, sp: SP, semAcento: any[] = [], ve: { clientes: boolean; fornecedores: boolean } = { clientes: true, fornecedores: true }, escopoOs: Prisma.OrdemServicoWhereInput = {}) {
  const statusFiltro = sp.inadimplentes === "1" ? "INADIMPLENTE" as const
    : (["SEM_HISTORICO", "ADIMPLENTE", "INADIMPLENTE"] as const).find((s) => s === sp.status);
  // Por padrão lista só os ativos; Inativo (?inativos=1) mostra só os inativos e Todos (?inativos=todos), os dois
  const where: any = { empresaId, ...situacaoDoCadastro(sp.inativos) };
  if (statusFiltro) Object.assign(where, whereStatusFinanceiroCliente(statusFiltro));
  if (sp.busca) {
    where.OR = [
      { nome: { contains: sp.busca, mode: "insensitive" } },
      { nomeFantasia: { contains: sp.busca, mode: "insensitive" } },
      { cpfCnpj: { contains: sp.busca } },
      // CNPJ/CPF são gravados com máscara: "11222333" também acha "11.222.333/0001-81"
      ...variantesDocumento(sp.busca).map((v) => ({ cpfCnpj: { contains: v } })),
      // "clinica" também acha "Clínica" (lib/busca-sem-acento)
      ...semAcento,
      { codigo: { equals: sp.busca.trim(), mode: "insensitive" } },
    ];
  }
  const segmento = daLista(sp.segmento, LABELS_SEGMENTO);
  if (segmento) where.segmento = segmento;
  // Os marcadores do cliente (com qualquer um dos escolhidos). O link antigo por nome (`?etiqueta=`) continua achando
  if (sp.marcadorId) where.marcadores = comMarcador(sp.marcadorId);
  else if (sp.etiqueta?.trim()) where.marcadores = { some: { marcador: { nome: { equals: sp.etiqueta.trim(), mode: "insensitive" } } } };
  const mais = whereCadastro(sp);
  if (mais.length) where.AND = [...(where.AND ?? []), ...mais];
  // O item das Pendências "Cliente sem contato para receber relatório" (`escopoOs`: o "Ver só os próprios" de quem vê)
  if (sp.relatorio === FILTRO_SEM_CONTATO_RELATORIO) where.AND = [...(where.AND ?? []), { ordensServico: { some: whereOsSemContatoRelatorio(empresaId, new Date(), escopoOs) } }];
  // Com pendência: contrato em vigor, OS em aberto ou conta vencida (o inativo que ainda tem o que encerrar)
  if (sp.pendencia === "1") where.AND = [...(where.AND ?? []), comPendencia(escopoOs)];
  // Tela única (22/12): a aba Todos, Clientes (o padrão) ou Fornecedores, dentro do que a pessoa vê (lib/clientes/perfis)
  where.AND = [...(where.AND ?? []), whereClientesDaAba(abaPerfil(sp.perfil, ve), ve)];
  return { where };
}

/** Os países do cadastro: quem não é estrangeiro é do Brasil, mesmo sem o campo preenchido */
export const PAIS_BRASIL = "Brasil";
export const TIPOS_PESSOA = ["JURIDICA", "FISICA", "ESTRANGEIRA"] as const;

/** Cidade, UF, código, inscrições e data do cadastro: as mesmas colunas no cliente e em quem é só fornecedor */
const igualSemCaixa = (v: string) => ({ equals: v, mode: "insensitive" as const });
function whereDoCadastroComum(sp: SP) {
  const contem = (v: string) => ({ contains: v, mode: "insensitive" as const });
  const criadoEm = periodoInstanteBR(sp.cadastroDe, sp.cadastroAte);
  const cidade = sp.cidade?.trim(), uf = sp.uf?.trim();
  return {
    lugar: { ...(cidade && { cidade: igualSemCaixa(cidade) }), ...(uf && { estado: igualSemCaixa(uf) }) },
    resto: {
      ...(sp.codigo?.trim() && { codigo: contem(sp.codigo.trim()) }),
      ...(sp.ie?.trim() && { inscricaoEstadual: contem(sp.ie.trim()) }),
      ...(sp.im?.trim() && { inscricaoMunicipal: contem(sp.im.trim()) }),
      ...(criadoEm && { criadoEm }),
    },
  };
}

/**
 * Os filtros de cadastro do Mais filtros (como no Conta Azul): Cidade, UF e País (no endereço do cadastro ou num local
 * ativo dele), Tipo de pessoa, Código, Inscrição estadual, Inscrição municipal e Data do cadastro.
 */
function whereCadastro(sp: SP): any[] {
  const pais = sp.pais?.trim();
  const tipo = doEnum(sp.pessoa, TIPOS_PESSOA);
  const { lugar, resto } = whereDoCadastroComum(sp);
  return [
    // Cidade e UF no mesmo endereço: um local em Campinas e outro no Rio não é "Campinas, RJ"
    ...(Object.keys(lugar).length ? [{ OR: [lugar, { unidades: { some: { ativo: true, ...lugar } } }] }] : []),
    ...(pais ? [pais === PAIS_BRASIL ? { OR: [{ tipoPessoa: { not: "ESTRANGEIRA" } }, { pais: igualSemCaixa(pais) }] } : { tipoPessoa: "ESTRANGEIRA", pais: igualSemCaixa(pais) }] : []),
    ...(tipo ? [{ tipoPessoa: tipo }] : []),
    ...Object.entries(resto).map(([k, v]) => ({ [k]: v })),
  ];
}

/** A situação da lista de clientes e fornecedores (?inativos=): Ativo (o padrão), Inativo ou Todos */
export const situacaoDoCadastro = (inativos: string | undefined) => (inativos === "todos" ? {} : { ativo: inativos !== "1" });

/**
 * Quem existe só como fornecedor (sem cliente ligado), com a mesma busca e os mesmos filtros da lista. Os que só existem
 * no cliente (segmento e situação financeira) deixam esses de fora: null. O tipo de pessoa vem do documento,
 * gravado só com os dígitos: 14 = jurídica, 11 = física ("_" no LIKE é um caractere qualquer).
 */
export function whereFornecedoresAvulsos(empresaId: string, sp: SP) {
  if ([sp.segmento, sp.status, sp.inadimplentes, sp.relatorio, sp.pendencia].some((v) => v?.trim())) return null;
  const tipo = doEnum(sp.pessoa, TIPOS_PESSOA);
  if (tipo === "ESTRANGEIRA") return null;
  const pais = sp.pais?.trim();
  const { lugar, resto } = whereDoCadastroComum(sp);
  const busca = (sp.busca ?? "").trim();
  const dig = busca.replace(/\D/g, "");
  return {
    empresaId, clienteId: null, perfilFornecedor: true, ...situacaoDoCadastro(sp.inativos),
    ...lugar, ...resto,
    ...(sp.marcadorId ? { marcadores: comMarcador(sp.marcadorId) } : sp.etiqueta?.trim() ? { marcadores: { some: { marcador: { nome: { equals: sp.etiqueta.trim(), mode: "insensitive" as const } } } } } : {}),
    // Sem país gravado, o fornecedor é do Brasil (o país só é pedido no cadastro estrangeiro)
    ...(pais && (pais === PAIS_BRASIL ? { AND: [{ OR: [{ pais: null }, { pais: igualSemCaixa(pais) }] }] } : { pais: igualSemCaixa(pais) })),
    ...(tipo === "JURIDICA" && { documento: { startsWith: "_".repeat(14) } }),
    ...(tipo === "FISICA" && { documento: { startsWith: "_".repeat(11) }, NOT: { documento: { startsWith: "_".repeat(12) } } }),
    ...(busca && { OR: [
      { nome: { contains: busca, mode: "insensitive" as const } },
      { razaoSocial: { contains: busca, mode: "insensitive" as const } },
      { email: { contains: busca, mode: "insensitive" as const } },
      { codigo: igualSemCaixa(busca) },
      ...(dig.length >= 3 ? [{ documento: { contains: dig } }, { telefone: { contains: dig } }] : []),
    ] }),
  };
}

/** Status gravado antigo na URL → etapa do ciclo (links antigos continuam funcionando) */
const ETAPA_DO_STATUS: Record<string, string> = { REPROVADO: "RECUSADO", CONVERTIDA: "CONVERTIDO" };

/** Tipo de negociação e Tipo de item (como no Conta Azul): valem na lista e nos totais do período. A venda é o registro com a data da venda */
export function condNegociacao(sp: SP): object[] {
  return [
    ...(sp.negociacao === "VENDA" ? [{ dataVenda: { not: null } }] : sp.negociacao === "ORCAMENTO" ? [{ dataVenda: null }] : []),
    ...(sp.item === "SERVICO" ? [{ servicos: { some: {} } }] : sp.item === "PRODUTO" ? [{ produtos: { some: {} } }] : []),
  ];
}

export function whereOrcamentos(empresaId: string, sp: SP, agora = new Date(), diasVencendo = DIAS_ORCAMENTO_VENCENDO_PADRAO) {
  const where: any = { empresaId };
  const e: any[] = [];
  // Filtro pela etapa do ciclo (Visualizado/Vencido dependem das datas: lib/orcamentos/ciclo.ts)
  const etapa = sp.status ? ETAPA_DO_STATUS[sp.status] ?? sp.status : "";
  const porEtapa = etapa ? whereEtapa(etapa, hojeDiaCivil(agora)) : null;
  // Cancelado = orçamento inativado: fica fora da lista padrão (filtre o status ou marque "Mostrar cancelados")
  if (porEtapa) e.push(porEtapa);
  // Com o chip Situações ou o quadro Cancelados ligado, ele decide (escolher "Cancelado" traz os cancelados)
  else if (!mostrarCancelados(sp) && sp.card !== "CANCELADO" && !lerLista(sp.situacoes).length) where.status = { not: "CANCELADO" };
  // Os chips da lista (Field, op04): Situações, Moeda, Cliente e Criado por (lib/orcamentos/filtros-chips.ts)
  e.push(...condicoesChips(sp, hojeDiaCivil(agora)));
  // Sino: respostas do cliente (aprovou/recusou) que ninguém abriu ainda
  if (sp.resposta === "nova") e.push({ status: { in: ["APROVADO", "REPROVADO"] }, respostaVistaEm: null });
  // Painel de pendências: enviados que vencem até o prazo do aviso da empresa (lib/orcamentos/ciclo.ts)
  if (sp.validade === FILTRO_VENCENDO) e.push(whereOrcamentoVencendo(hojeDiaCivil(agora), diasVencendo));
  // Sem resposta do cliente há 7 ou 15 dias
  const semResposta = lerSemResposta(sp.semResposta);
  if (semResposta) e.push(whereSemResposta(semResposta, agora));
  // Retornos de hoje e atrasados
  if (sp.retorno === FILTRO_RETORNO) e.push(whereRetornos(agora));
  if (sp.pedido === FILTRO_AGUARDANDO_PEDIDO) e.push(whereOrcamentoAguardando());
  e.push(...condNegociacao(sp));
  if (e.length) where.AND = e;
  const tipoOrcamento = doEnum(sp.tipo, ENUMS_DA_URL.tipoOrcamento);
  if (tipoOrcamento) where.tipo = tipoOrcamento;
  if (sp.dataInicio || sp.dataFim) {
    where.criadoEm = periodoInstanteBR(sp.dataInicio, sp.dataFim) ?? {};
  }
  if (sp.busca) {
    where.OR = [
      { codigo: { contains: sp.busca, mode: "insensitive" } },
      { nome: { contains: sp.busca, mode: "insensitive" } },
      { cliente: { nome: { contains: sp.busca, mode: "insensitive" } } },
      // o nome que a equipe usa no dia a dia costuma ser o fantasia ("Mercado do Zé"), não a razão social
      { cliente: { nomeFantasia: { contains: sp.busca, mode: "insensitive" } } },
    ];
  }
  return where;
}

/**
 * A lista de Contratos abre em Ativos, como no Conta Azul: sem situação na URL, vale Ativos. `status=TODOS` mostra
 * todas (menos as canceladas), e "Mostrar cancelados" sem situação também. A busca, os links e a IA que chamam
 * `whereContratos` direto continuam olhando todas.
 */
export const spDaListaContratos = (sp: SP): SP => (sp.status || mostrarCancelados(sp) ? sp : { ...sp, status: "ATIVOS" });

/** "2026-01" → o primeiro e o último dia do mês, no calendário; texto que não é mês: nada */
function diasDoMes(mes: string | undefined): [string, string] | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(mes ?? "");
  return m ? [`${mes}-01`, `${mes}-${String(new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate()).padStart(2, "0")}`] : null;
}
/** Quantos anos para trás (e para a frente) o mês de aniversário olha o início do contrato */
const ANOS_DE_CONTRATO = [40, 10] as const;

/** `diasVencendo`: os dias de aviso do fim da vigência da empresa (Configurações › contratoAvisoDias, proposta 5.4) */
export function whereContratos(empresaId: string, sp: SP, agora = new Date(), diasVencendo = CONTRATO_AVISO_DIAS_PADRAO) {
  const where: any = { empresaId };
  if (sp.busca) {
    where.OR = [
      { numero: { contains: sp.busca, mode: "insensitive" } },
      // como no Field: o nome do contrato e o texto da descrição
      { nome: { contains: sp.busca, mode: "insensitive" } },
      { descricaoServicos: { contains: sp.busca, mode: "insensitive" } },
      { cliente: { nome: { contains: sp.busca, mode: "insensitive" } } },
      // o nome que a equipe usa no dia a dia costuma ser o fantasia ("Mercado do Zé"), não a razão social
      { cliente: { nomeFantasia: { contains: sp.busca, mode: "insensitive" } } },
    ];
  }
  // O intervalo sem nome próprio (a cada 4 meses) guarda a periodicidade de baixo: só aparece em "Outro intervalo"
  const frequencia = daLista(sp.frequencia, LABELS_PERIODICIDADE);
  if (sp.frequencia === FREQUENCIA_OUTRA) where.intervaloMeses = { not: null };
  else if (frequencia) Object.assign(where, { periodicidade: frequencia, intervaloMeses: null });
  if (sp.clienteId) where.clienteId = sp.clienteId;
  // Mais filtros, como no Conta Azul: o serviço dos itens (ou o serviço padrão), a forma de pagamento e a conta do contrato
  const e: any[] = [];
  if (sp.servicoId) e.push({ OR: [{ servicoId: sp.servicoId }, { itens: { some: { servicoId: sp.servicoId } } }] });
  const forma = doEnum(sp.formaPagamento, ENUMS_DA_URL.formaPagamento);
  if (forma) where.formaPagamento = forma;
  if (sp.contaBancariaId) where.contaBancariaId = sp.contaBancariaId;
  // Equipe da preventiva: a equipe, o colaborador ("t:<id>") ou os contratos sem nenhum dos dois ("SEM")
  if (sp.equipeId === "SEM") Object.assign(where, { equipePreventivaId: null, tecnicoPreventivaId: null });
  else if (sp.equipeId?.startsWith("t:")) where.tecnicoPreventivaId = sp.equipeId.slice(2);
  else if (sp.equipeId) where.equipePreventivaId = sp.equipeId;
  // Mês do ÚLTIMO reajuste: houve um reajuste aplicado (e não desfeito) no mês, e nenhum depois dele
  const doReajuste = diasDoMes(sp.ultimoReajuste);
  if (doReajuste) {
    const noMes = periodoInstanteBR(...doReajuste)!;
    const aplicado = { situacao: "APLICADO", desfeitoEm: null };
    e.push({ reajustes: { some: { ...aplicado, data: noMes }, none: { ...aplicado, data: { gte: noMes.lt } } } });
  }
  // Mês de aniversário: o do reajuste, quando o contrato tem um próprio; sem ele, o mês do início (lib/contratos/reajuste)
  const mes = Number(sp.aniversario);
  if (Number.isInteger(mes) && mes >= 1 && mes <= 12) {
    const ano = anoBR(agora), [antes, depois] = ANOS_DE_CONTRATO;
    const inicios = Array.from({ length: antes + depois + 1 }, (_, i) => periodoDiaCivil(...diasDoMes(`${ano - antes + i}-${String(mes).padStart(2, "0")}`)!)!);
    e.push({ OR: [
      { reajusteDataBase: null, OR: [{ reajusteMesAniversario: mes }, { reajusteMesAniversario: null, OR: inicios.map((dataInicio) => ({ dataInicio })) }] },
      { OR: inicios.map((reajusteDataBase) => ({ reajusteDataBase })) }, // contrato público: o mês da data-base
    ] });
  }
  if (e.length) where.AND = e;
  const vigencia = periodoDiaCivil(sp.vigenciaInicio, sp.vigenciaFim);
  if (vigencia) where.dataInicio = vigencia;
  const termino = periodoDiaCivil(sp.terminoDe, sp.terminoAte);
  // Num AND: a situação "Vencido" ou "Próximos do término" também olha a data de término
  if (termino) where.AND = [...(where.AND ?? []), { dataFim: termino }];
  const minimoContrato = numeroDaUrl(sp.valorMin), maximoContrato = numeroDaUrl(sp.valorMax);
  if (minimoContrato !== undefined) where.valorMensal = { ...(where.valorMensal ?? {}), gte: minimoContrato };
  if (maximoContrato !== undefined) where.valorMensal = { ...(where.valorMensal ?? {}), lte: maximoContrato };
  // Filtro de status: valores diretos do enum + computados (VENCIDO/VENCENDO)
  const STATUS_ENUM = ["ATIVO", "SUSPENSO", "ENCERRADO", "CANCELADO", "EM_RENOVACAO", "AGUARDANDO_ASSINATURA"];
  if (sp.status && STATUS_ENUM.includes(sp.status)) where.status = sp.status;
  else if (sp.status === "INATIVO") where.status = { in: ["SUSPENSO", "ENCERRADO", "CANCELADO"] };
  // "Ativos" (o contador principal da lista): Ativo e Em renovação, a mesma regra do número (lib/contratos/vigencia)
  else if (sp.status === "ATIVOS") Object.assign(where, condContratoAtivo());
  // D14: "Vencido" é a regra única de lib/contratos/vigencia (Ativo ou Em renovação com o fim antes de hoje)
  else if (sp.status === "VENCIDO") Object.assign(where, condContratoVencido(agora));
  else if (sp.status === "VENCENDO") Object.assign(where, condContratoVencendo(diasVencendo, agora));
  // Cancelado fora da lista padrão (como em OS e orçamentos): o status "Cancelado" ou "Mostrar cancelados" traz
  else if (!mostrarCancelados(sp)) where.status = { not: "CANCELADO" };
  return where;
}

/* ───────── Financeiro (UX-4/E4): o filtro roda no BANCO — nada some por corte de fatia ───────── */

/** Tudo menos a conta de fatura ou da obra com o vencimento passado (por extenso: o NOT do banco perderia a conta sem data) */
const semCombinadaVencida = (hoje: Date) => ({ OR: [
  { dataVencimento: null }, { dataVencimento: { gte: hoje } },
  { medicaoId: null, projetoId: null, OR: [{ lancamentoId: null }, { lancamento: { medicaoId: null, projetoId: null } }] },
] });
/** Condição Prisma de cada status VISUAL das contas a receber (mesma régua de statusVisualReceber). */
export function condStatusVisualReceber(chave: string, agora = new Date()) {
  // Vencimento é dia civil: "hoje" pelo calendário de Brasília (vence hoje até a meia-noite BR)
  const hoje = hojeDiaCivil(agora);
  const amanha = hojeDiaCivil(agora, 1);
  switch (chave) {
    // Previsão do contrato (ou conta liberada sem data): não é cobrança vencida; a de fatura e a da obra vencidas são (cobrancaCombinada)
    case "PREVISTO": return { OR: [{ status: "PREVISTO", ...semCombinadaVencida(hoje) }, { status: { in: ["A_RECEBER", "ATRASADO"] }, dataVencimento: null }] };
    case "A_VENCER": return { status: "A_RECEBER", dataVencimento: { gte: amanha } };
    case "VENCE_HOJE": return { status: "A_RECEBER", dataVencimento: { gte: hoje, lt: amanha } };
    case "VENCIDO": return { OR: [{ status: "ATRASADO" }, { status: "A_RECEBER", dataVencimento: { lt: hoje } }, { status: "PREVISTO", dataVencimento: { lt: hoje }, ...condCobrancaCombinada() }] };
    case "PAGO": return { status: "RECEBIDO" };
    case "CANCELADO": return { status: "CANCELADO" };
    // Baixa parcial: entrou uma parte e ainda falta (o status continua o do vencimento)
    case "PARCIAL": return { status: { in: ["A_RECEBER", "ATRASADO"] }, valorRecebido: { gt: 0 } };
    // Inadimplência dada como perdida (fora do a receber)
    case "PERDA": return { status: "PERDA" };
    // O saldo foi para uma renegociação (fora do a receber; a cobrança nova está na lista)
    case "RENEGOCIADO": return { status: "RENEGOCIADO" };
    default: return null;
  }
}

/** Os 4 cartões de resumo de Contas a Receber (sempre sobre o conjunto completo da empresa). */
export function condCardReceber(card: string, agora = new Date()) {
  const inicioMes = inicioMesDiaCivil(agora);
  switch (card) {
    // Varredura 16/12 (item 6): os abertos pela regra única dos cards (condCardPeriodoReceber)
    case "A_RECEBER": case "VENCIDO": case "VENCE_HOJE": return condCardPeriodoReceber(card, agora);
    case "RECEBIDO": return { status: "RECEBIDO", dataRecebimento: { gte: inicioMes } };
    default: return null;
  }
}

/**
 * Categoria e centro de custo juntos na conta com rateio: os dois na MESMA linha do rateio. A lista mostra só a parte
 * filtrada da conta (lib/financeiro/rateio-parte), e em linhas diferentes não há parte que seja dos dois.
 */
export const condMesmaLinhaDoRateio = (categorias: string, centros: string) => ({
  OR: [{ rateios: { none: {} } }, { rateios: { some: { ...condIds("categoriaId", idsDoFiltro(categorias).filter((c) => c !== SEM_CLASSIFICACAO)), ...condCentrosDoRateio(centros) } } }],
});
const condIds = (campo: string, ids: readonly string[]) => ({ [campo]: ids.length === 1 ? ids[0] : { in: [...ids] } });
/** A linha do rateio com um dos centros; "sem" = a linha sem centro */
function condCentrosDoRateio(centros: string): object {
  const pedidos = idsDoFiltro(centros), ids = pedidos.filter((c) => c !== SEM_CLASSIFICACAO), sem = pedidos.length > ids.length;
  const com = { centros: { some: condIds("centroCustoId", ids) } };
  return !sem ? com : { OR: [{ centros: { none: {} } }, ...(ids.length ? [com] : [])] };
}

/**
 * O filtro de categoria e de centro de custo das duas listas: a conta aparece por QUALQUER linha do rateio, não só pela
 * maior (a que a conta guarda nos campos dela). Um id ou vários, separados por vírgula; "sem" = sem categoria ou sem
 * centro. `textos`: os textos antigos de Contas a receber que a tela mostra como uma das categorias pedidas
 */
function condClassificacao(sp: SP, textos?: readonly string[]): object[] {
  const and: object[] = [];
  if (sp.categoria) {
    const pedidas = idsDoFiltro(sp.categoria), ids = pedidas.filter((c) => c !== SEM_CLASSIFICACAO && !c.startsWith("texto:"));
    and.push({ OR: [
      ...(ids.length ? [condIds("categoriaId", ids), { rateios: { some: condIds("categoriaId", ids) } }] : []),
      ...(textos?.length ? [{ categoriaId: null, categoria: { in: [...textos] } }] : []),
      ...(pedidas.includes(SEM_CLASSIFICACAO) ? [{ categoriaId: null, rateios: { none: {} }, ...(textos && { OR: [{ categoria: null }, { categoria: "" }] }) }] : []),
    ] });
  }
  if (sp.centro) {
    const pedidos = idsDoFiltro(sp.centro), ids = pedidos.filter((c) => c !== SEM_CLASSIFICACAO);
    and.push({ OR: [
      ...(ids.length ? [condIds("centroCustoId", ids), { rateios: { some: { centros: { some: condIds("centroCustoId", ids) } } } }] : []),
      ...(pedidos.length > ids.length ? [{ centroCustoId: null, rateios: { none: {} } }, { rateios: { some: { centros: { none: {} } } } }] : []),
    ] });
  }
  if (sp.categoria && sp.centro) and.push(condMesmaLinhaDoRateio(sp.categoria, sp.centro));
  return and;
}

/** `previsto=1`: só o que forma o Previsto do Fluxo de caixa mensal (o valor de lá abre a lista com este filtro) */
export const soPrevisto = (sp: SP) => sp.previsto === "1";

/** where de Contas a Receber a partir da URL (busca, painel de filtros, chips de status e cartão). */
/** A busca pelos números da origem da conta a receber: contrato, OS, venda (orçamento), fatura (medição) e nota fiscal */
export function buscaPelaOrigemReceber(q: string): object[] {
  const tem = { contains: q, mode: "insensitive" as const };
  return [
    { contrato: { numero: tem } },
    { orcamento: { OR: [{ codigo: tem }, { ordensServico: { some: { ordemServico: { numero: tem } } } }] } },
    { medicao: { OR: [{ numero: tem }, { nfNumero: tem }, { contrato: { numero: tem } }] } },
    { notasFiscais: { some: { OR: [{ numero: tem }, { ordemServico: { numero: tem } }] } } },
  ];
}

/** `textosCategoria`: os textos antigos que valem pelas categorias do filtro (lista-receber-server › textosDaCategoria) */
export interface ExtrasReceber { textosCategoria?: string[] }

export function whereContasReceber(empresaId: string, sp: SP, agora = new Date(), extras: ExtrasReceber = {}) {
  // Excluída (exclusão lógica) não aparece em lugar nenhum da lista/exportação; a conta PARCELADA
  // (o lançamento) também não — as cobranças dela são as parcelas, que aparecem cada uma na sua linha
  const where: any = { empresaId, excluidaEm: null };
  const and: any[] = [{ status: { not: "PARCELADO" } }];
  const q = literalNaBusca((sp.q ?? "").trim());
  const valorQ = valorPesquisado(sp.q);
  if (q) {
    and.push({
      OR: [
        // Como no Conta Azul: "1.234,56" também acha pelo valor
        ...(valorQ !== null ? [{ valor: valorQ }] : []),
        { numero: { contains: q, mode: "insensitive" } },
        { descricao: { contains: q, mode: "insensitive" } },
        // Nova receita: o código que o cliente usa (pedido de compra) também acha a conta
        { codigoReferencia: { contains: q, mode: "insensitive" } },
        // PR 6: o texto antigo do banco (as contas velhas que só têm ele; o filtro "Banco" saiu)
        { banco: { contains: q, mode: "insensitive" } },
        { cliente: { OR: [{ nome: { contains: q, mode: "insensitive" } }, { nomeFantasia: { contains: q, mode: "insensitive" } }] } },
        // 22/12 (como no CA): o número do contrato, da OS, da venda (orçamento), da fatura e da nota também acham a conta.
        // A parcela não tem origem própria: acha pela do lançamento dela
        ...buscaPelaOrigemReceber(q),
        { lancamento: { OR: buscaPelaOrigemReceber(q) } },
      ],
    });
  }
  if (sp.clienteId) where.clienteId = sp.clienteId;
  // Por id: renomear não tira do filtro
  and.push(...condClassificacao(sp, extras.textosCategoria));
  if (soPrevisto(sp)) and.push({ status: { in: [...RECEBER_NO_PREVISTO] } });
  const forma = doEnum(sp.forma, ENUMS_DA_URL.formaPagamento);
  if (forma) where.formaPagamento = forma;
  // PR 6: a Conta (de recebimento), pelo cadastro: "contas=id1,id2,branco" ("branco" = sem conta; sem o parâmetro =
  // todas). O texto livre "Banco" saiu: o texto antigo é achado pela busca
  const contas = contasDoFiltro(sp.contas);
  if (contas) {
    const ids = contas.filter((c) => c !== CONTA_EM_BRANCO);
    and.push({ OR: [...(ids.length ? [{ contaBancariaId: { in: ids } }] : []), ...(contas.includes(CONTA_EM_BRANCO) ? [{ contaBancariaId: null }] : []), ...(contas.length ? [] : [{ id: { in: [] } }])] });
  }
  // PR 6 (Mais filtros do Conta Azul): origem, data do lançamento (quando foi criada) e previsão de recebimento
  const origem = condOrigemReceber(sp.origem ?? "");
  if (origem) and.push(origem);
  // Faturar o mês (PR2): a aba "Faturas" (as contas que vêm de uma fatura)
  if (sp.fatura === "1") and.push(condFaturaReceber());
  // Os 12 do Conta Azul (prints de 11/12): "Data do lançamento" é a data da receita (a competência; sem ela, o
  // vencimento, como na Visão de competência) e "Data de cadastro" é quando foi criada no sistema
  const lancamento = periodoDiaCivil(sp.lancDe, sp.lancAte);
  if (lancamento) and.push({ OR: [{ dataCompetencia: lancamento }, { dataCompetencia: null, dataVencimento: lancamento }] });
  const cadastro = periodoInstanteBR(sp.cadDe, sp.cadAte);
  if (cadastro) and.push({ criadoEm: cadastro });
  const previsao = periodoDiaCivil(sp.prevDe, sp.prevAte);
  // A conta sem previsão vale pelo vencimento, como no Conta Azul e no Previsto do Fluxo de caixa mensal
  if (previsao) and.push({ OR: [{ previsaoRecebimento: previsao }, { previsaoRecebimento: null, dataVencimento: previsao }] });
  // Como o "Recebido este mês" do painel: o recebimento gravado com hora vale pelo dia de Brasília
  const recebimento = faixasDiaOuInstante(lerPeriodo({ de: sp.recDe, ate: sp.recAte }, agora, { padrao: "todos" }));
  if (recebimento) and.push(condRecebidaNoPeriodo(recebimento));
  if (sp.recorrencia === "SIM") and.push({ recorrenciaId: { not: null } });
  else if (sp.recorrencia === "NAO") and.push({ recorrenciaId: null });
  const minimo = numeroDaUrl(sp.valorMin), maximo = numeroDaUrl(sp.valorMax);
  if (minimo !== undefined) where.valor = { ...(where.valor ?? {}), gte: minimo };
  if (maximo !== undefined) where.valor = { ...(where.valor ?? {}), lte: maximo };
  const venc = periodoDiaCivil(sp.vencDe, sp.vencAte);
  if (venc) where.dataVencimento = { ...(where.dataVencimento ?? {}), ...venc };
  const statusSel = (sp.status ?? "").split(",").filter(Boolean);
  const chips = statusSel.map((s) => condStatusVisualReceber(s, agora)).filter(Boolean);
  if (chips.length) and.push({ OR: chips });
  // Cancelados fora da lista padrão (continuam existindo; já saem dos cards/totais). O chip "Cancelado"
  // ou "Mostrar cancelados" os traz de volta.
  if (!statusSel.includes("CANCELADO") && !mostrarCancelados(sp)) and.push(sp.boleto === BOLETO_PROBLEMA ? condForaCanceladasSemPagamento() : { status: { not: "CANCELADO" } });
  const card = condCardReceber(sp.card ?? "", agora);
  if (card) and.push(card);
  if (sp.aviso === AVISO_PENDENTE) and.push(condVencidaSemAviso(agora));
  // Boletos com problema (lib/financeiro/boleto-problema): o que o escritório precisa resolver
  if (sp.boleto === BOLETO_PROBLEMA) and.push(condBoletoComProblema(agora));
  else if (sp.boleto === BOLETO_PAGO) and.push(condBoletoPago());
  if (and.length) where.AND = and;
  return where;
}

export { AVISO_PENDENTE, DIAS_SEM_AVISO };

/**
 * Filtro "Recebimento" (recDe/recAte): a conta que recebeu dinheiro no período, pela data de cada recebimento (o
 * parcial também; o estornado não; a data com hora vale pelo dia de Brasília) ou, na recebida antiga sem recebimento gravado, pela data de recebimento. É o que o
 * "Recebido este mês" do Painel conta (lib/financeiro/parcelas-server › recebidoNoPeriodo), e o link dele abre este
 * filtro (varredura 16/12, item 7).
 */
export function condRecebidaNoPeriodo(faixas: readonly { gte?: Date; lt?: Date; gt?: Date; equals?: Date }[]) {
  return { OR: faixas.flatMap((faixa) => [{ dataRecebimento: faixa }, { recebimentos: { some: { data: faixa, estornadoEm: null } } }]) };
}

/** As contas do filtro "Conta": a regra mora em lib/financeiro/lista-receber (a tela e o texto do filtro também a usam) */
export { contasDoFiltro };
/**
 * A conta vencida há mais de DIAS_SEM_AVISO dias sem aviso ao cliente: o alerta do painel conta, e o filtro da lista
 * mostra, as mesmas contas. A A_RECEBER de vencimento passado também entra (a lista a trata como vencida).
 */
export function condVencidaSemAviso(agora = new Date()) {
  return { status: { in: ["A_RECEBER" as const, "ATRASADO" as const] }, dataVencimento: { lt: hojeDiaCivil(agora, -DIAS_SEM_AVISO) }, notificacaoEnviadaEm: null };
}

/* ───────── Contas a Receber: período + cards (padrão da casa) ───────── */

/** Os cards do período de Contas a Receber, na ordem da tela */
export const CARDS_PERIODO_RECEBER = ["VENCIDO", "VENCE_HOJE", "A_VENCER", "RECEBIDO", "PERDA", "TOTAL"] as const;
export type CardPeriodoReceber = (typeof CARDS_PERIODO_RECEBER)[number];

/**
 * Condição de cada card (o período já limita o vencimento): Vencidos · Vencem hoje · A vencer
 * (previsões + a vencer, como o antigo "A receber") · Recebidos · Total (tudo menos as canceladas e as
 * renegociadas: no lugar delas entram as cobranças da renegociação; o que já tinha entrado antes de renegociar continua
 * em Recebidos e no Total).
 * "A_RECEBER" (links antigos) = A vencer. Parcela é uma cobrança como outra: a vencida conta em
 * "Vencidos"; o lançamento parcelado fica de fora (CARD_SO_COBRANCAS).
 * Varredura 16/12 (itens 6 e 8): a regra de lib/financeiro-status › cardEmAbertoReceber, no banco. Cada conta em aberto
 * cai em UM dos três cards (a previsão que vence hoje em "Vencem hoje", como o Painel conta); "EM_ABERTO" (o link do
 * "A receber este mês" do Painel) é a soma deles.
 */
export function condCardPeriodoReceber(card: string, agora = new Date()) {
  const hoje = hojeDiaCivil(agora);
  const amanha = hojeDiaCivil(agora, 1);
  switch (card) {
    case "VENCIDO": return condStatusVisualReceber("VENCIDO", agora);
    case "VENCE_HOJE": return { status: { in: ["PREVISTO", "A_RECEBER"] }, dataVencimento: { gte: hoje, lt: amanha } };
    case "A_VENCER": case "A_RECEBER": return { OR: [
      // A previsão de outro dia (ou sem data) não é cobrança vencida (C6/F5): fica em "A vencer"
      { status: "PREVISTO", AND: [{ OR: [{ dataVencimento: null }, { dataVencimento: { lt: hoje } }, { dataVencimento: { gte: amanha } }] }, semCombinadaVencida(hoje)] },
      { status: "A_RECEBER", OR: [{ dataVencimento: null }, { dataVencimento: { gte: amanha } }] },
    ] };
    case "EM_ABERTO": return { status: { in: [...STATUS_RECEBER_EM_ABERTO] } };
    case "RECEBIDO": return RECEBIDA_OU_PARCIAL;
    case "PERDA": return { status: "PERDA" };
    // A renegociada sai e as cobranças novas entram (22/12, como no Conta Azul); dela fica só o que já tinha entrado
    case "TOTAL": return { OR: [{ status: { notIn: ["CANCELADO", "RENEGOCIADO"] } }, { status: "RENEGOCIADO", valorRecebido: { gt: 0 } }] };
    default: return null;
  }
}

/**
 * "Recebidos" como no Conta Azul: o que já entrou nas contas do período, a recebida em parte também (o que falta dela
 * continua em Vencidos, Vencem hoje ou A vencer). Assim os cards somam o Total do período.
 */
const COM_PARTE_RECEBIDA = { status: { notIn: ["CANCELADO", "PARCELADO", "RECEBIDO"] }, valorRecebido: { gt: 0 } };
const RECEBIDA_OU_PARCIAL = { OR: [{ status: "RECEBIDO" }, COM_PARTE_RECEBIDA] };
/** O valor do card "Recebidos": a recebida pelo valor da conta; a recebida em parte, pelo que entrou */
export const valorCardRecebidos = (porStatus: readonly { status: string; _sum: { valor: unknown; valorRecebido: unknown } }[]) =>
  porStatus.reduce((c, g) => c + Math.round(Number((g.status === "RECEBIDO" ? g._sum.valor : g._sum.valorRecebido) ?? 0) * 100), 0) / 100;

/** O valor do card "Total": as contas pelo valor; da renegociada, só o que já tinha entrado (o saldo foi para as novas) */
export const valorCardTotal = (porStatus: readonly { status: string; _sum: { valor: unknown; valorRecebido: unknown } }[]) =>
  porStatus.reduce((c, g) => c + Math.round(Number((g.status === "RENEGOCIADO" ? g._sum.valorRecebido : g._sum.valor) ?? 0) * 100), 0) / 100;

/**
 * As cobranças que NÃO são renegociação (nem a conta nova à vista, nem parcela do lançamento dela). No
 * faturamento e na competência vale a cobrança original: o mesmo dinheiro não conta duas vezes,
 * e juros/multa da renegociação (receita financeira) não inflam o faturamento.
 */
export const NAO_E_RENEGOCIACAO = {
  renegociadas: { none: {} },
  OR: [{ lancamentoId: null }, { lancamento: { renegociadas: { none: {} } } }],
};

/** Os cards contam só cobranças: o lançamento parcelado (o total dividido) fica de fora */
export const CARD_SO_COBRANCAS = { status: { not: "PARCELADO" } } as const;

/**
 * O que cada card soma: os abertos pelo SALDO (a baixa parcial conta pelo que falta: valor −
 * valorRecebido); "Perdas" pelo valor perdido (o saldo na hora da marcação); "Recebidos" pelo que
 * entrou (valorCardRecebidos); "Total" pelo valor das contas (valorCardTotal).
 */
export const CAMPO_CARD_RECEBER: Record<CardPeriodoReceber, "saldo" | "valorPerda" | "recebido" | "total"> = {
  VENCIDO: "saldo", VENCE_HOJE: "saldo", A_VENCER: "saldo", RECEBIDO: "recebido", PERDA: "valorPerda", TOTAL: "total",
};

/**
 * O período dos cards das duas listas. Aberta pelo Previsto do Fluxo de caixa (`previsto=1`), a data de previsão escolhida
 * também limita os cards: eles somam o mesmo mês do valor clicado.
 */
export function condPeriodoDosCards(p: Periodo, sp: SP, lado: "receber" | "pagar"): object[] {
  const previsao = soPrevisto(sp) ? periodoDiaCivil(sp.prevDe, sp.prevAte) : null;
  const campo = lado === "receber" ? "previsaoRecebimento" : "previsaoPagamento";
  return [
    condPeriodoVencimento(p) ?? {},
    ...(previsao ? [{ OR: [{ [campo]: previsao }, { [campo]: null, dataVencimento: previsao }] }, { status: { in: [...(lado === "receber" ? RECEBER_NO_PREVISTO : PAGAR_NO_PREVISTO)] } }] : []),
  ];
}

/** Condição do período sobre o VENCIMENTO (dia civil); todo o período = sem condição */
export function condPeriodoVencimento(p: Periodo) {
  const faixa = faixaDiaCivil(p);
  return faixa ? { dataVencimento: faixa } : null;
}

/**
 * where da LISTA de Contas a Receber (tela e exportação): os filtros da URL (whereContasReceber,
 * sem o card antigo) + o período pelo vencimento + o card do período clicado.
 */
export function whereListaReceber(empresaId: string, sp: SP, periodo: Periodo, agora = new Date(), extras: ExtrasReceber = {}) {
  const base = whereContasReceber(empresaId, { ...sp, card: undefined }, agora, extras);
  const and: object[] = [...(base.AND ?? [])];
  const per = condPeriodoVencimento(periodo);
  if (per) and.push(per);
  const card = condCardPeriodoReceber(sp.card ?? "", agora);
  if (card) and.push(card);
  return { ...base, ...(and.length ? { AND: and } : {}) };
}

/* ───────── Orçamentos: período + cards de funil (o mesmo padrão das telas financeiras) ───────── */

/** Os cards de funil do período de Orçamentos, na ordem da tela */
export const CARDS_PERIODO_ORCAMENTOS = ["CANCELADO", "PREVISTO", "APROVADO", "TOTAL"] as const;
export type CardPeriodoOrcamentos = (typeof CARDS_PERIODO_ORCAMENTOS)[number];

/**
 * where de um card de funil (a validade é dia civil de Brasília, como no ciclo):
 * Previstos = ainda sem resposta (rascunho e enviado, na validade ou não); Aprovados inclui os que já viraram contrato;
 * Cancelados = cancelados e recusados; Total = previstos e aprovados, como no Conta Azul. Em aberto, Recusado e
 * Vencido não têm mais quadro: continuam valendo nos links que já existem.
 */
export function condCardPeriodoOrcamentos(card: string, agora = new Date()) {
  const hoje = hojeDiaCivil(agora);
  switch (card) {
    case "EM_ABERTO": return { status: "ENVIADO", OR: [{ validadeEm: null }, { validadeEm: { gte: hoje } }] };
    case "APROVADO": return { status: { in: ["APROVADO", "CONVERTIDA"] } };
    case "RECUSADO": return { status: "REPROVADO" };
    case "VENCIDO": return { status: "ENVIADO", validadeEm: { lt: hoje } };
    case "CANCELADO": return { status: { in: ["CANCELADO", "REPROVADO"] } };
    case "PREVISTO": return { status: { in: ["RASCUNHO", "ENVIADO"] } };
    case "TOTAL": return { status: { notIn: ["CANCELADO", "REPROVADO"] } };
    default: return null;
  }
}

/** O período sobre um INSTANTE (data de criação): [gte, lt) do relógio de Brasília; todo o período (sem limites) = null */
export function condPeriodoCriacao(p: Periodo) {
  if (!p.gte && !p.lt) return null;
  return { criadoEm: { ...(p.gte && { gte: p.gte }), ...(p.lt && { lt: p.lt }) } };
}

/**
 * O período de Orçamentos e vendas pela DATA do registro (dia civil): a da venda ou a do orçamento. O registro de antes
 * da coluna tem a data vazia: vale a da criação, a mesma que a lista mostra.
 */
export function condPeriodoOrcamentos(p: Periodo) {
  const faixa = faixaDiaCivil(p);
  return faixa ? { OR: [{ dataOrcamento: faixa }, { dataOrcamento: null, ...condPeriodoCriacao(p) }] } : null;
}

/**
 * where da LISTA de Orçamentos: os filtros da URL (whereOrcamentos, sem as datas antigas do painel —
 * o período faz esse papel) + o período pela data do orçamento ou da venda + o card de funil clicado.
 */
export function whereListaOrcamentos(empresaId: string, sp: SP, periodo: Periodo, agora = new Date(), diasVencendo = DIAS_ORCAMENTO_VENCENDO_PADRAO) {
  const base = whereOrcamentos(empresaId, { ...sp, dataInicio: undefined, dataFim: undefined }, agora, diasVencendo);
  const and: object[] = [...(base.AND ?? [])];
  const per = condPeriodoOrcamentos(periodo);
  if (per) and.push(per);
  const card = condCardPeriodoOrcamentos(sp.card ?? "", agora);
  if (card) and.push(card);
  return { ...base, ...(and.length ? { AND: and } : {}) };
}

/* ───────── Contas a Pagar: período + cards (o mesmo padrão de Contas a Receber) ───────── */

/** Os cards do período de Contas a Pagar, na ordem da tela */
export const CARDS_PERIODO_PAGAR = ["VENCIDO", "VENCE_HOJE", "A_VENCER", "PAGO", "TOTAL"] as const;
export type CardPeriodoPagar = (typeof CARDS_PERIODO_PAGAR)[number];

/** Conta a pagar ainda devendo algo (o "pago parcial" entra aqui, pelo saldo) */
// A mesma "em aberto" do Painel e do Previsto do fluxo de caixa (lib/financeiro/fluxo-caixa)
const PAGAR_ABERTA: string[] = [...STATUS_PAGAR_EM_ABERTO];

/**
 * O que cada card soma: abertos pelo SALDO RESTANTE (o pago parcial conta pelo que falta),
 * "Pagos" pelo VALOR PAGO e o "Total" pelo valor das contas do período.
 */
export const CAMPO_CARD_PAGAR: Record<CardPeriodoPagar, "saldoRestante" | "valorPago" | "valorTotal"> = {
  VENCIDO: "saldoRestante", VENCE_HOJE: "saldoRestante", A_VENCER: "saldoRestante", PAGO: "valorPago", TOTAL: "valorTotal",
};

/** where de um card do período de Contas a Pagar (vencimento é dia civil de Brasília) */
export function condCardPeriodoPagar(card: string, agora = new Date()) {
  const hoje = hojeDiaCivil(agora);
  const amanha = hojeDiaCivil(agora, 1);
  switch (card) {
    case "VENCIDO": return { status: { in: PAGAR_ABERTA }, dataVencimento: { lt: hoje } };
    case "VENCE_HOJE": return { status: { in: PAGAR_ABERTA }, dataVencimento: { gte: hoje, lt: amanha } };
    // Sem vencimento ainda não venceu: fica em "A vencer"
    case "A_VENCER": return { status: { in: PAGAR_ABERTA }, OR: [{ dataVencimento: { gte: amanha } }, { dataVencimento: null }] };
    // Os três de cima juntos: o link do "A pagar este mês" do Painel (varredura 16/12, item 8)
    case "EM_ABERTO": return { status: { in: PAGAR_ABERTA } };
    // A paga em parte também: o que falta dela está nos cards de cima, e os cards somam o Total (como no Conta Azul)
    case "PAGO": return { status: { in: ["PAGO_TOTAL", "PAGO_PARCIAL"] } };
    case "TOTAL": return { status: { not: "CANCELADO" } };
    default: return null;
  }
}

/**
 * where da LISTA de Contas a Pagar: os filtros da URL (whereContasPagar, sem as datas antigas do
 * painel — o período faz esse papel) + o período pelo vencimento + o card do período clicado.
 */
export function whereListaPagar(empresaId: string, sp: SP, periodo: Periodo, agora = new Date(), extras: ExtrasPagar = {}) {
  const base = whereContasPagar(empresaId, { ...sp, dataInicio: undefined, dataFim: undefined }, extras);
  const and: object[] = [];
  const per = condPeriodoVencimento(periodo);
  if (per) and.push(per);
  const card = condCardPeriodoPagar(sp.card ?? "", agora);
  if (card) and.push(card);
  // Soma ao AND da base (categoria, centro, Conta, origem e os Mais filtros), sem trocar: com o período escolhido esses
  // filtros sumiam da consulta
  return { ...base, ...(and.length ? { AND: [...(base.AND ?? []), ...and] } : {}) };
}

/** O que o filtro precisa buscar antes: as contas de veículo (o documento do veículo guarda o id da conta, sem FK) */
export interface ExtrasPagar { idsVeiculo?: string[] }

/** where de Contas a Pagar a partir da URL (os filtros da tela e, no P6, os do "Mais filtros" do Conta Azul). */
export function whereContasPagar(empresaId: string, sp: SP, extras: ExtrasPagar = {}) {
  const where: any = { empresaId };
  const status = doEnum(sp.status, ENUMS_DA_URL.statusContaPagar);
  if (status) where.status = status;
  // Cancelados fora da lista padrão (continuam existindo; já saem dos cards/totais). Filtrar o status
  // "Cancelado" ou marcar "Mostrar cancelados" os traz de volta.
  else if (!mostrarCancelados(sp)) where.status = { not: "CANCELADO" };
  // Busca por texto: no nome do cadastro ligado, no texto antigo, na descrição e no número
  const buscaFornecedor = sp.fornecedor ? literalNaBusca(sp.fornecedor) : "";
  const valorBusca = valorPesquisado(sp.fornecedor);
  if (buscaFornecedor) where.OR = [
    // Como no Conta Azul: "1.234,56" também acha pelo valor
    ...(valorBusca !== null ? [{ valorTotal: valorBusca }] : []),
    { fornecedorCadastro: { nome: { contains: buscaFornecedor, mode: "insensitive" } } },
    { fornecedor: { contains: buscaFornecedor, mode: "insensitive" } },
    { descricao: { contains: buscaFornecedor, mode: "insensitive" } },
    { numero: { contains: buscaFornecedor, mode: "insensitive" } },
    // Nova despesa (P1): o código de referência (nota, pedido) também acha a conta
    { codigoReferencia: { contains: buscaFornecedor, mode: "insensitive" } },
    // P6: o texto antigo do banco do fornecedor
    { banco: { contains: buscaFornecedor, mode: "insensitive" } },
  ];
  if (sp.fornecedorId) where.fornecedorId = sp.fornecedorId;
  const porRateio: any[] = condClassificacao(sp);
  // A excluída não volta nem com as canceladas à vista
  if (status === "CANCELADO" || (!status && mostrarCancelados(sp))) porRateio.push(SEM_DESPESA_EXCLUIDA);
  if (soPrevisto(sp)) porRateio.push({ status: { in: [...PAGAR_NO_PREVISTO] } });
  // Aprovar pagamento: só o que ainda falta pagar tem o que aprovar; sem decisão gravada = aguardando
  const aprovacao = situacaoDaUrl(sp.aprovacao);
  if (aprovacao) porRateio.push({ status: { in: [...STATUS_A_APROVAR] }, aprovacao: aprovacao === "AGUARDANDO" ? null : aprovacao });
  // P6: a Conta da barra ("contas=id1,id2,branco"; sem o parâmetro = todas): pela conta da despesa e, nas pagas, pela
  // conta do pagamento. "branco" = sem conta
  const contas = contasDoFiltro(sp.contas);
  if (contas) {
    const ids = contas.filter((c) => c !== CONTA_EM_BRANCO);
    porRateio.push({ OR: [
      // O previsto é pela conta da despesa, como no Fluxo de caixa: a do pagamento é do realizado
      ...(ids.length ? [{ contaBancariaId: { in: ids } }, ...(soPrevisto(sp) ? [] : [{ pagamentos: { some: { contaBancariaId: { in: ids } } } }])] : []),
      ...(contas.includes(CONTA_EM_BRANCO) ? [{ contaBancariaId: null }] : []),
      ...(contas.length ? [] : [{ id: { in: [] } }]),
    ] });
  }
  // Origem (P6): manual, repetição, nota, pedido, despesa de campo, veículo, comissão ("RECORRENTE" de antes = repetição)
  const origem = condOrigemPagar(sp.origem, extras.idsVeiculo);
  if (origem) porRateio.push(origem);
  // P6, Mais filtros do Conta Azul: forma, data do lançamento, previsão, pagamento, recorrência, boleto, valor
  const forma = doEnum(sp.forma, ENUMS_DA_URL.formaPagamento);
  if (forma) where.formaPagamento = forma;
  // Como no receber (#759): "Data do lançamento" é a data da despesa (a competência; sem ela, o vencimento, como na
  // Visão de competência) e "Data de cadastro" é quando foi criada no sistema
  const lancamento = periodoDiaCivil(sp.lancDe, sp.lancAte);
  if (lancamento) porRateio.push({ OR: [{ dataCompetencia: lancamento }, { dataCompetencia: null, dataVencimento: lancamento }] });
  const cadastro = periodoInstanteBR(sp.cadDe, sp.cadAte);
  if (cadastro) porRateio.push({ criadoEm: cadastro });
  const previsao = periodoDiaCivil(sp.prevDe, sp.prevAte);
  // A conta sem previsão vale pelo vencimento, como no receber
  if (previsao) porRateio.push({ OR: [{ previsaoPagamento: previsao }, { previsaoPagamento: null, dataVencimento: previsao }] });
  // Como no "Recebimento" do receber: a conta que teve pagamento no período, o parcial também; o estornado não
  const pagamento = periodoDiaCivil(sp.pagDe, sp.pagAte);
  if (pagamento) porRateio.push({ OR: [{ dataPagamento: pagamento }, { pagamentos: { some: { dataPagamento: pagamento, estornadoEm: null } } }] });
  if (sp.recorrencia === "SIM") porRateio.push({ recorrenciaId: { not: null } });
  else if (sp.recorrencia === "NAO") porRateio.push({ recorrenciaId: null });
  if (sp.boleto === "SIM") porRateio.push({ linhaDigitavel: { not: null } });
  else if (sp.boleto === "NAO") porRateio.push({ linhaDigitavel: null });
  // P7: situação do agendamento (agendada = marcada e ainda não paga nem cancelada, como o selo da lista)
  if (sp.agendado === "SIM") porRateio.push({ agendadoEm: { not: null }, status: { notIn: ["PAGO_TOTAL", "CANCELADO"] } });
  else if (sp.agendado === "NAO") porRateio.push({ OR: [{ agendadoEm: null }, { status: { in: ["PAGO_TOTAL", "CANCELADO"] } }] });
  const minimo = numeroDaUrl(sp.valorMin), maximo = numeroDaUrl(sp.valorMax);
  if (minimo !== undefined) porRateio.push({ valorTotal: { gte: minimo } });
  if (maximo !== undefined) porRateio.push({ valorTotal: { lte: maximo } });
  if (porRateio.length) where.AND = [...(where.AND ?? []), ...porRateio];
  if (sp.dataInicio || sp.dataFim) {
    where.dataVencimento = {};
    Object.assign(where.dataVencimento, periodoDiaCivil(sp.dataInicio, sp.dataFim) ?? {});
  }
  return where;
}

/** Status que a lista de pedidos de compra filtra (os legados entram junto do equivalente novo) */
const STATUS_PEDIDO_FILTRO: Record<string, string[]> = {
  SOLICITADO: ["SOLICITADO"], COTANDO: ["COTANDO", "COMPRADO"], PARCIAL: ["PARCIAL"],
  CONCLUIDO: ["CONCLUIDO", "ENTREGUE"], CANCELADO: ["CANCELADO"],
};

/**
 * Lista central de Compras: status (os legados junto do equivalente), comprador, origem (OS,
 * orçamento, avulso), "abertos" (nem concluído nem cancelado), "Mostrar cancelados" (oculto por
 * padrão) e a busca no número, nos itens, no fornecedor, na OS/orçamento de origem e no motivo.
 */
/** `ids`: as compras achadas pelo valor digitado na busca (lib/compras/lista-server) */
export function wherePedidosCompra(empresaId: string, sp: SP, { ids = [] }: { ids?: string[] } = {}) {
  const where: any = { empresaId };
  const and: any[] = [];
  if (sp.status && STATUS_PEDIDO_FILTRO[sp.status]) where.status = { in: STATUS_PEDIDO_FILTRO[sp.status] };
  else if (sp.abertos === "1") where.status = { in: ["SOLICITADO", "COTANDO", "COMPRADO", "PARCIAL"] };
  // Cancelado fora da lista padrão: o status "Cancelado" ou "Mostrar cancelados" traz de volta
  else if (!mostrarCancelados(sp)) where.status = { not: "CANCELADO" };
  if (sp.compradorId) where.compradorId = sp.compradorId;
  if (sp.tipo === "PRODUTO" || sp.tipo === "SERVICO") where.tipoCompra = sp.tipo;
  if (sp.origem === "OS") and.push({ OR: [{ ordemServicoId: { not: null } }, { orcamento: { ordensServico: { some: {} } } }] });
  else if (sp.origem === "ORCAMENTO") and.push({ ordemServicoId: null, orcamentoId: { not: null }, orcamento: { ordensServico: { none: {} } } });
  else if (sp.origem === "OBRA") and.push({ ordemServicoId: null, orcamentoId: null, projetoId: { not: null } });
  else if (sp.origem === "AVULSO") and.push({ ordemServicoId: null, orcamentoId: null, projetoId: null });
  const q = sp.q?.trim();
  if (q) {
    const c = { contains: q, mode: "insensitive" };
    and.push({ OR: [
      { numero: c }, { motivo: c }, { observacao: c },
      { itens: { some: { descricao: c } } },
      { fornecedor: { nome: c } },
      { ordemServico: { numero: c } },
      { orcamento: { codigo: c } },
      { projeto: { numero: c } },
      { codigoReferencia: c },
      { vinculos: { some: { nota: { numero: c } } } }, { notasCompra: { some: { numero: c } } },
      { contasPagar: { some: { status: { not: "CANCELADO" }, notasRecebidas: { some: { tipo: "NFSE", numero: c } } } } },
      ...(ids.length ? [{ id: { in: ids } }] : []),
    ] });
  }
  if (and.length) where.AND = and;
  return where;
}

const STATUS_NOTA_COMPRA = ["IMPORTADA", "CONCILIADA", "LANCADA"];

/**
 * Lista de notas de compra: a situação (Importada, Conciliada, Lançada) e a busca no número, no
 * fornecedor (nome como veio na nota), no CNPJ e na chave de acesso (só os dígitos digitados).
 */
/** A data do período da lista de notas: a emissão (padrão) ou a entrada (o lançamento no estoque, `?data=entrada`) */
export const campoDataNota = (sp: SP) => (sp.data === "entrada" ? "lancadaEm" : "dataEmissao") as "lancadaEm" | "dataEmissao";

/**
 * O período da lista de notas: abre no mês atual, como no Conta Azul (a lista avisa das que ficaram sem lançar antes). O
 * atalho "Sem obra" (aviso das obras) já traz as suas notas e vale em todo o período.
 */
export const periodoNotas = (sp: SP, agora = new Date()) => lerPeriodo(sp, agora, { permitirTodos: true, padrao: sp.semObra === "1" ? "todos" : "mes" });

export function whereNotasCompra(empresaId: string, sp: SP, agora = new Date()) {
  const where: any = { empresaId };
  if (sp.status && STATUS_NOTA_COMPRA.includes(sp.status)) where.status = sp.status;
  // Período (instantes de Brasília) pela emissão ou pela entrada; a nota não lançada não tem entrada
  const per = periodoNotas(sp, agora);
  if (per.gte || per.lt) where[campoDataNota(sp)] = { ...(per.gte && { gte: per.gte }), ...(per.lt && { lt: per.lt }) };
  const q = sp.q?.trim();
  if (q) {
    const c = { contains: q, mode: "insensitive" };
    const digitos = q.replace(/\D/g, "");
    where.OR = [
      { numero: c }, { emitenteNome: c }, { fornecedor: { nome: c } },
      ...(digitos.length >= 3 ? [{ emitenteCnpj: { contains: digitos } }, { chaveAcesso: { contains: digitos } }] : []),
    ];
  }
  return where;
}

/**
 * Lista de medições: status, cliente, tipo, período (pela criação) e a busca. A cancelada fica fora da
 * lista padrão (como em contas e orçamentos): o status "Cancelada" ou "Mostrar canceladas" a traz.
 */
/** O-6: a origem da medição — "OBRA" = algum item aponta uma OS de obra ou o orçamento que originou uma obra (da empresa) */
export const ORIGEM_OBRA = "OBRA";
export const whereItemDeObra = (empresaId: string) => ({
  OR: [{ ordemServico: { projetoVinculo: { is: { empresaId } } } }, { orcamento: { projetos: { some: { empresaId } } } }],
});

export function whereMedicoes(empresaId: string, sp: SP, periodo: { gte?: Date | null; lt?: Date | null } = {}) {
  const where: any = { empresaId };
  const status = doEnum(sp.status, ENUMS_DA_URL.statusMedicao);
  if (status) where.status = status;
  else if (!mostrarCancelados(sp)) where.status = { not: "CANCELADA" };
  if (sp.clienteId) where.clienteId = sp.clienteId;
  const tipo = doEnum(sp.tipo, ENUMS_DA_URL.tipoMedicao);
  if (tipo) where.tipo = tipo;
  if (sp.origem === ORIGEM_OBRA) where.itens = { some: whereItemDeObra(empresaId) };
  if (periodo.gte || periodo.lt) where.criadoEm = { ...(periodo.gte && { gte: periodo.gte }), ...(periodo.lt && { lt: periodo.lt }) };
  const e: object[] = [];
  if (sp.pedido === FILTRO_AGUARDANDO_PEDIDO) e.push(whereMedicaoAguardando());
  if (sp.nota === FILTRO_SEM_NOTA) e.push(whereMedicaoSemNota());
  if (e.length) where.AND = e;
  if (sp.busca) {
    const busca = literalNaBusca(sp.busca);
    where.OR = [
      { numero: { contains: busca, mode: "insensitive" } },
      { descricao: { contains: busca, mode: "insensitive" } },
      { cliente: { nome: { contains: busca, mode: "insensitive" } } },
      // Caçada FA-8: a lista mostra o nome fantasia; buscar por ele acha a fatura
      { cliente: { nomeFantasia: { contains: busca, mode: "insensitive" } } },
    ];
  }
  return where;
}
