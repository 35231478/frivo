/**
 * PONTAS SOLTAS DE CADASTRO (leva 4): as regras puras de "pode apagar / cancelar / inativar?" que as
 * rotas e as telas usam. A regra da casa é uma só: o que já tem uso ARQUIVA (inativa, cancela), não
 * apaga; o que nunca saiu do rascunho pode ser excluído. Tudo aqui é puro (sem banco), para ser testado
 * e reaproveitado pela tela.
 */
import { formatarMoeda } from "@/lib/utils";

/* ───────── Medição (fatura): excluir de verdade só o rascunho que não gerou nada ───────── */

export interface MedicaoExclusao {
  status: string;
  nfNumero?: string | null;
  /** contas a receber ligadas (qualquer status) */
  contasReceber: number;
  /** notas fiscais (NFS-e) ligadas */
  notasFiscais: number;
}

/**
 * Excluir apaga a medição e os itens (cascata). Só vale para o RASCUNHO que não gerou conta nem nota:
 * o resto já é documento (foi ao cliente, virou cobrança ou nota) e segue o caminho do cancelamento.
 * Antes, a rota apagava em qualquer etapa (e com conta ligada estourava na chave estrangeira).
 */
export function motivoNaoExcluirMedicao(m: MedicaoExclusao): string | null {
  if (m.status !== "RASCUNHO") return "Só o rascunho pode ser excluído. Depois de enviada, a medição é cancelada, não apagada.";
  if (m.contasReceber > 0) return "Esta medição já gerou conta a receber. Cancele em vez de excluir.";
  if (m.notasFiscais > 0 || (m.nfNumero ?? "").trim()) return "Esta medição já tem nota fiscal. Cancele em vez de excluir.";
  return null;
}

/** D9: o que a rota de exclusão e a ficha leem da medição (o mesmo select nos dois lugares) */
export const SELECT_EXCLUSAO_MEDICAO = {
  status: true, nfNumero: true, _count: { select: { contasReceber: true, notasFiscais: true, nfs: true } },
} as const;
/** NFS-e do sistema e NF registrada à mão (medicao_nfs) contam as duas como nota */
export const exclusaoDaMedicao = (m: {
  status: string; nfNumero: string | null; _count: { contasReceber: number; notasFiscais: number; nfs: number };
}): MedicaoExclusao => ({
  status: m.status, nfNumero: m.nfNumero, contasReceber: m._count.contasReceber, notasFiscais: m._count.notasFiscais + m._count.nfs,
});

/* ───────── Conta a pagar: cancelar e editar ───────── */

export interface ContaPagarSituacao { status: string; valorPago?: unknown }
/** A mesma regra como condição do banco, para gravar o cancelamento só se nada mudou desde a leitura */
export const CANCELAVEL = { status: { notIn: ["PAGO_TOTAL", "PAGO_PARCIAL", "CANCELADO"] as ("PAGO_TOTAL" | "PAGO_PARCIAL" | "CANCELADO")[] }, valorPago: 0 };
export const MSG_CANCELAR_COM_PAGAMENTO = "Já tem pagamento lançado: estorne o pagamento antes de cancelar.";

/**
 * A conta que nasceu de despesa de campo aprovada (reembolso do colaborador ou paga pela empresa) segue a despesa: cancelada
 * ou com outro valor aqui, a despesa ficaria "Aprovada" para o colaborador, sem conta para pagar ou com valor diferente.
 */
export const MSG_CANCELAR_DESPESA_CAMPO = "A conta vem de despesa de campo. Para cancelar, desaprove a despesa na OS.";
export const MSG_VALOR_DESPESA_CAMPO = "O valor vem da despesa de campo. Para mudar, desaprove a despesa na OS.";
/** Alguma despesa aprovada está nesta conta? (o select de quem lê: lib/financeiro/despesa-campo-conta-server) */
export const temDespesaDeCampo = (c: { despesaCampo?: { id: string } | null; _count?: { despesasReembolso?: number } }) => !!c.despesaCampo || (c._count?.despesasReembolso ?? 0) > 0;

/**
 * Cancelar UMA conta (pela tela dela). Paga não cancela: o dinheiro já saiu, e cancelar sumiria com a
 * saída do caixa. Paga em parte também não, pelo mesmo motivo (e como no contas a receber): os R$ 300 que
 * saíram do banco voltariam ao saldo e ao extrato. Estorna o pagamento, ou quita o resto com desconto.
 */
export function motivoNaoCancelarContaPagar(c: ContaPagarSituacao): string | null {
  if (c.status === "CANCELADO") return "Esta conta já está cancelada.";
  if (c.status === "PAGO_TOTAL") return "Conta paga: estorne o pagamento antes de cancelar.";
  if (c.status === "PAGO_PARCIAL" || Number(c.valorPago ?? 0) > 0) return MSG_CANCELAR_COM_PAGAMENTO;
  return null;
}

/**
 * O "Excluir lançamento" da despesa (linha, lote e Extrato): a paga estorna antes. A origem (compra, folha, OS), o mês
 * fechado e a conciliação quem confere é o servidor (lib/financeiro/excluir-lancamento-server), e a janela mostra.
 */
export const MSG_EXCLUIR_PAGA = "Despesa paga: estorne o pagamento antes.";
export function motivoNaoExcluirContaPagar(c: ContaPagarSituacao): string | null {
  if (c.status === "PAGO_TOTAL") return MSG_EXCLUIR_PAGA;
  return c.status === "PAGO_PARCIAL" || Number(c.valorPago ?? 0) > 0 ? "Já tem pagamento: estorne antes de excluir." : null;
}

/** Editar: conta paga ou cancelada está encerrada; a tela já esconde o botão e a rota passa a recusar. */
export function motivoNaoEditarContaPagar(c: ContaPagarSituacao): string | null {
  if (c.status === "CANCELADO") return "Conta cancelada não muda.";
  // a mesma frase da despesa recorrente (lib/financeiro/conta-pagar-recorrencia-server)
  if (c.status === "PAGO_TOTAL") return "Conta já paga não muda: lance um estorno ou um ajuste.";
  return null;
}

/**
 * A despesa PAGA aceita corrigir a classificação, como a receita recebida (decisão do Edione, 24/12): categoria,
 * competência e centro de custo (o rateio são as linhas deles). Valor, vencimento, conta e forma pedem o estorno.
 */
export const CAMPOS_LIVRES_PAGA = ["categoriaId", "dataCompetencia", "centroCustoId", "rateio"] as const;
export const MSG_PAGA_SO_CLASSIFICACAO = "Conta paga: só categoria, competência e centro de custo mudam. Para o resto, estorne o pagamento.";
export const ehPagaPorInteiro = (c: ContaPagarSituacao): boolean => c.status === "PAGO_TOTAL";

/** Abrir o Editar: só a cancelada não abre (a paga abre com os três campos) */
export const motivoNaoAbrirEditarPagar = (c: ContaPagarSituacao): string | null => (ehPagaPorInteiro(c) ? null : motivoNaoEditarContaPagar(c));

/** O pedido de edição como a rota confere: na paga, qualquer campo fora dos livres é recusado */
export function motivoEdicaoContaPagar(c: ContaPagarSituacao, corpo: Record<string, unknown>): string | null {
  if (!ehPagaPorInteiro(c)) return motivoNaoEditarContaPagar(c);
  const fora = Object.keys(corpo).some((k) => corpo[k] !== undefined && !(CAMPOS_LIVRES_PAGA as readonly string[]).includes(k));
  return fora ? MSG_PAGA_SO_CLASSIFICACAO : null;
}

/* ───────── Modelo de checklist: o do checklist diário obrigatório não sai ───────── */

export interface ConfigChecklistDiario { checklistDiarioAtivo: boolean; checklistDiarioTemplateId: string | null }

/**
 * Com o checklist diário ligado, o app do técnico só cobra o checklist se o modelo configurado
 * estiver ATIVO (lib/checklist-diario/servidor › resumoPorteiro). Inativá-lo desligaria a obrigação
 * em silêncio, sem ninguém perceber. Desligado (ou outro modelo), inativa normalmente.
 */
export function motivoNaoInativarModeloChecklist(modeloId: string, cfg: ConfigChecklistDiario | null): string | null {
  if (cfg?.checklistDiarioAtivo && cfg.checklistDiarioTemplateId === modeloId) {
    return "Modelo do checklist diário obrigatório: troque o modelo do checklist diário antes de inativar.";
  }
  return null;
}

/* ───────── Colaborador e veículo: a opção "Inativo" do status ───────── */

/**
 * Inativar exige a permissão de excluir do módulo ("Equipes › Excluir" para colaborador, "Veículos ›
 * Excluir" para veículo), como o botão Inativar. No formulário, quem só edita não vê a opção, a não ser
 * que o registro já esteja inativo (o valor atual precisa continuar visível).
 */
export function mostrarOpcaoInativo(podeInativar: boolean, statusAtual: string | null | undefined): boolean {
  return podeInativar || statusAtual === "INATIVO";
}

/* ───────── O texto da confirmação: um jeito só ───────── */

export type Genero = "m" | "f";

export interface TextoInativar {
  titulo: string;
  mensagem: string;
  confirmar: string;
}

/**
 * O mesmo texto em todo lugar que inativa: título "Inativar {entidade} {nome}?" e "Tem certeza? O
 * {entidade} sai das listas e seletores; nada é apagado e pode ser reativado depois." (desde a leva 5,
 * endereço e contato também reativam pela tela: a promessa vale para todos).
 */
/**
 * "{entidade} {nome}", sem repetir a entidade quando o nome já começa por ela: a equipe "Equipe
 * Preventiva" vira "Equipe Preventiva", não "equipe Equipe Preventiva". Sem nome, só a entidade.
 */
export function entidadeENome(entidade: string, nome: string | null | undefined): string {
  const n = (nome ?? "").trim();
  if (!n) return entidade;
  const e = entidade.toLocaleLowerCase("pt-BR");
  const inicio = n.toLocaleLowerCase("pt-BR");
  return inicio === e || inicio.startsWith(`${e} `) ? n : `${entidade} ${n}`;
}

export function textoInativar(entidade: string, nome: string | null | undefined, genero: Genero = "m"): TextoInativar {
  const art = genero === "f" ? "A" : "O";
  const fim = genero === "f" ? "a" : "o";
  return {
    titulo: `Inativar ${entidadeENome(entidade, nome)}?`,
    mensagem: `Tem certeza? ${art} ${entidade} sai das listas e seletores; nada é apagado e pode ser reativad${fim} depois.`,
    confirmar: "Sim, inativar",
  };
}

export function textoReativar(entidade: string, nome: string | null | undefined, genero: Genero = "m"): TextoInativar {
  const art = genero === "f" ? "A" : "O";
  return {
    titulo: `Reativar ${entidadeENome(entidade, nome)}?`,
    mensagem: `${art} ${entidade} volta a aparecer nas listas e nos seletores.`,
    confirmar: "Reativar",
  };
}

/* ───────── Cliente: inativar não bloqueia, mas avisa o que continua andando ───────── */

export interface UsoCliente {
  contratosAtivos: string[];
  osAbertas: string[];
  orcamentosAbertos: number;
  contasAbertas: number;
  pmocsAtivos: number;
  /** Das contas em aberto, quantas já venceram */
  contasVencidas?: number;
  contratosSuspensos?: string[];
  /** As obras em andamento (número) */
  obras?: string[];
  /** Contas a pagar em aberto do fornecedor ligado ao mesmo cadastro */
  contasAPagar?: number;
  /** Contatos que entram no Portal do Cliente */
  acessosPortal?: number;
}

const pl = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
const ate3 = (xs: string[]) => xs.slice(0, 3).join(", ") + (xs.length > 3 ? ` e mais ${xs.length - 3}` : "");

/**
 * Cliente nunca é apagado e inativar nunca é bloqueado (o histórico é dele). O que já está em
 * andamento continua: o aviso diz o quê, para a pessoa decidir se encerra antes.
 */
export function avisosInativarCliente(u: UsoCliente): string[] {
  const a: string[] = [];
  const ct = u.contratosAtivos, os = u.osAbertas;
  if (ct.length) {
    const qtd = pl(ct.length, "contrato ativo", "contratos ativos");
    const segue = ct.length === 1 ? "continua" : "continuam";
    a.push(`Tem ${qtd} (${ate3(ct)}): ${segue} gerando OS e cobrança até o encerramento.`);
  }
  const suspensos = u.contratosSuspensos ?? [], obras = u.obras ?? [];
  if (suspensos.length) a.push(`Tem ${pl(suspensos.length, "contrato suspenso", "contratos suspensos")} (${ate3(suspensos)}).`);
  if (os.length) {
    const segue = os.length === 1 ? "segue" : "seguem";
    a.push(`Tem ${pl(os.length, "OS em aberto", "OS em aberto")} (${ate3(os)}): ${segue} normalmente.`);
  }
  if (obras.length) a.push(`Tem ${pl(obras.length, "obra em andamento", "obras em andamento")} (${ate3(obras)}).`);
  if (u.orcamentosAbertos) a.push(`Tem ${pl(u.orcamentosAbertos, "orçamento em aberto", "orçamentos em aberto")}.`);
  const vencidas = u.contasVencidas ? `, ${pl(u.contasVencidas, "vencida", "vencidas")}` : "";
  const aReceber = pl(u.contasAbertas, "conta a receber em aberto", "contas a receber em aberto") + vencidas;
  if (u.contasAbertas) a.push(`Tem ${aReceber}: a cobrança continua.`);
  if (u.contasAPagar) a.push(`Tem ${pl(u.contasAPagar, "conta a pagar em aberto", "contas a pagar em aberto")} como fornecedor.`);
  if (u.pmocsAtivos) a.push(`Tem ${pl(u.pmocsAtivos, "PMOC ativo", "PMOCs ativos")}.`);
  if (u.acessosPortal) a.push(`${pl(u.acessosPortal, "contato entra", "contatos entram")} no Portal do Cliente.`);
  return a;
}

/* ───────── Endereço (unidade): o que bloqueia e o que continua andando naquele local ───────── */

export interface UsoEndereco {
  principal: boolean;
  equipamentosAtivos: number;
  /** contratos ATIVOS que incluem este local */
  contratosAtivos: string[];
  /** PMOC ativos deste local (nome) */
  pmocsAtivos: string[];
  /** OS em aberto neste local (número) */
  osAbertas: string[];
}

/**
 * Bloqueia só o que deixaria um dado sem lugar: o principal (o cliente ficaria sem endereço padrão) e
 * os equipamentos ativos (ficariam num local que some dos seletores).
 */
export function bloqueioInativarEndereco(u: Pick<UsoEndereco, "principal" | "equipamentosAtivos">): string | null {
  if (u.principal) return "O local principal não pode ser inativado: marque outro local como principal antes.";
  if (u.equipamentosAtivos > 0) {
    const qtd = pl(u.equipamentosAtivos, "equipamento ativo", "equipamentos ativos");
    return `Tem ${qtd} neste local: mova ou inative os equipamentos antes.`;
  }
  return null;
}

/** O que segue valendo naquele local: avisa, não bloqueia (a pessoa decide se encerra antes). */
export function avisosInativarEndereco(u: Pick<UsoEndereco, "contratosAtivos" | "pmocsAtivos" | "osAbertas">): string[] {
  const a: string[] = [];
  const ct = u.contratosAtivos, pm = u.pmocsAtivos, os = u.osAbertas;
  if (ct.length) {
    const qtd = pl(ct.length, "contrato ativo", "contratos ativos"), segue = ct.length === 1 ? "continua" : "continuam";
    a.push(`Está em ${qtd} (${ate3(ct)}): ${segue} atendendo este local até ser alterado.`);
  }
  if (pm.length) {
    const qtd = pl(pm.length, "PMOC ativo", "PMOCs ativos"), segue = pm.length === 1 ? "continua" : "continuam";
    a.push(`Tem ${qtd} (${ate3(pm)}): ${segue} valendo até ser inativado.`);
  }
  if (os.length) {
    const segue = os.length === 1 ? "segue" : "seguem";
    a.push(`Tem ${pl(os.length, "OS em aberto", "OS em aberto")} (${ate3(os)}): ${segue} normalmente.`);
  }
  return a;
}

/* ───────── Contato do cliente: inativar nunca bloqueia ───────── */

export interface UsoContato { principal: boolean; temAcessoPortal: boolean }

/** O login do portal só aceita contato ativo (lib/auth-portal): inativar corta o acesso na hora. */
export function avisosInativarContato(c: UsoContato): string[] {
  const a: string[] = [];
  if (c.temAcessoPortal) a.push("Tem acesso ao Portal do Cliente: o acesso fica bloqueado enquanto estiver inativo.");
  if (c.principal) a.push("É o contato principal: use \"Tornar principal\" em outro contato.");
  return a;
}

/* ───────── Contrato: cancelar tem permissão própria; sair de Ativo mostra o que é cancelado junto ───────── */

/**
 * Cancelar o contrato exige "Contratos › Excluir" (como cancelar OS e orçamento); as outras trocas de
 * status (suspender, encerrar, renovar, reativar) seguem com "Contratos › Editar".
 */
export function acaoDoStatusContrato(novo: string): "editar" | "excluir" {
  return novo === "CANCELADO" ? "excluir" : "editar";
}

export interface SaidaContrato {
  /** OS agendadas e intocadas que a saída de Ativo cancela */
  osACancelar: string[];
  /** previsões de cobrança em aberto que são canceladas */
  previsoes: number;
  valorPrevisoes: number;
  /** a cobrança do mês corrente e as de antes, ainda não faturadas: ficam (como no Conta Azul, a parcela atual fica) */
  ficam?: number;
  valorFicam?: number;
  /** cobranças já emitidas e ainda em aberto (o saldo): a saída de Ativo não mexe nelas */
  emitidas?: number;
  valorEmitidas?: number;
  /** D5: o modal do Encerrar já sugere o proporcional (a dica de editar a parcela não aparece) */
  proporcionalSugerido?: boolean;
  /** OS do contrato que já andaram: seguem */
  osSeguem: string[];
  /** OS agendadas em que ninguém mexeu e cuja data já passou: continuam na agenda, atrasadas */
  osAtrasadas?: string[];
}

/** O que acontece ao sair de Ativo (lib/financeiro-server › encerrarFinanceiroDoContrato), dito antes. */
export function avisosSaidaContrato(s: SaidaContrato): string[] {
  const a: string[] = [];
  const os = s.osACancelar, seguem = s.osSeguem;
  if (os.length) {
    const um = os.length === 1, qtd = pl(os.length, "OS agendada", "OS agendadas");
    const comecou = um ? "ainda não começou" : "ainda não começaram", sai = um ? "sai" : "saem";
    a.push(`Cancela ${qtd} que ${comecou} (${ate3(os)}): ${sai} da agenda.`);
  }
  if (s.previsoes > 0) {
    const qtd = pl(s.previsoes, "previsão de cobrança", "previsões de cobrança"), valor = formatarMoeda(s.valorPrevisoes);
    a.push(`Cancela ${qtd} em aberto (${valor}): o que já foi faturado ou recebido não muda.`);
  }
  if (s.ficam) {
    const um = s.ficam === 1, qtd = pl(s.ficam, "cobrança", "cobranças"), valor = formatarMoeda(s.valorFicam ?? 0);
    const fica = um ? "Fica" : "Ficam", faturada = um ? "faturada" : "faturadas", sai = um ? "sai" : "saem";
    a.push(`${fica} ${qtd} deste mês ou de antes (${valor}), ainda não ${faturada}: ${sai} no Faturar o mês.`);
    // D5: ao Encerrar, o proporcional já vem sugerido no modal (a dica fica para Suspenso e os outros)
    if (!s.proporcionalSugerido) a.push("Para cobrar só a parte usada do mês, edite o valor só desta parcela antes de faturar.");
  }
  if (s.emitidas) {
    const continua = s.emitidas === 1 ? "Continua" : "Continuam", qtd = pl(s.emitidas, "cobrança já emitida", "cobranças já emitidas");
    a.push(`${continua} em aberto ${qtd} (${formatarMoeda(s.valorEmitidas ?? 0)}): receba ou cancele em Contas a receber.`);
  }
  if (seguem.length) {
    const qtd = pl(seguem.length, "OS já em andamento", "OS já em andamento");
    a.push(`Tem ${qtd} (${ate3(seguem)}): ${seguem.length === 1 ? "segue" : "seguem"} normalmente.`);
  }
  const atrasadas = s.osAtrasadas ?? [];
  if (atrasadas.length) {
    const um = atrasadas.length === 1, qtd = pl(atrasadas.length, "OS atrasada", "OS atrasadas");
    const [comecou, continua] = um ? ["começou", "continua"] : ["começaram", "continuam"];
    a.push(`Tem ${qtd} que não ${comecou} (${ate3(atrasadas)}): ${continua} na agenda até concluir ou cancelar.`);
  }
  return a;
}

type Competencia = { ano: number; mes: number };
const comp = (c: Competencia) => `${String(c.mes).padStart(2, "0")}/${c.ano}`;

export interface VoltaContrato {
  /** OS que a saída de Ativo cancelou e voltam para a agenda */
  osVoltam: string[];
  /** canceladas pela saída cuja data já passou: ficam canceladas */
  osPassadas: number;
  /** cobranças ainda não faturadas, até o mês do cancelamento, que ele tirou */
  cobrancasVoltam?: number;
  valorCobrancas?: number;
  /** as cobranças que entram na previsão, do mês atual em diante */
  previstas?: { quantas: number; valor: number; desde: Competencia } | null;
  /** contrato que nunca cobrou: as cobranças de antes do mês atual, que a previsão não cria */
  semPrevisao?: { quantas: number; valor: number; de: Competencia; ate: Competencia } | null;
}

/** O que acontece ao voltar para Ativo (lib/financeiro-server › reabrirOsDoContrato), dito antes. */
export function avisosVoltaContrato(v: VoltaContrato): string[] {
  const a: string[] = [];
  const n = v.osVoltam.length;
  if (n) {
    const voltam = n === 1 ? "Volta" : "Voltam", canceladas = n === 1 ? "cancelada" : "canceladas";
    a.push(`${voltam} para a agenda ${n} OS ${canceladas} quando o contrato saiu de Ativo (${ate3(v.osVoltam)}).`);
  }
  if (v.osPassadas > 0) {
    const um = v.osPassadas === 1, canceladas = um ? "cancelada" : "canceladas";
    const ficam = um ? "já passou da data e fica cancelada" : "já passaram da data e ficam canceladas";
    a.push(`${v.osPassadas} OS ${canceladas} nesse período ${ficam}.`);
  }
  if (v.cobrancasVoltam) {
    const um = v.cobrancasVoltam === 1, qtd = pl(v.cobrancasVoltam, "cobrança", "cobranças"), valor = formatarMoeda(v.valorCobrancas ?? 0);
    const voltam = um ? "Volta" : "Voltam", saem = um ? "sai" : "saem";
    a.push(`${voltam} ${qtd} de antes do cancelamento (${valor}): ${saem} no Faturar o mês.`);
  }
  if (v.previstas) {
    const { quantas, valor, desde } = v.previstas;
    const entram = `${quantas === 1 ? "Entra" : "Entram"} ${pl(quantas, "cobrança prevista", "cobranças previstas")}`;
    a.push(`${entram} a partir de ${comp(desde)} (${formatarMoeda(valor)}).`);
  }
  if (v.semPrevisao) {
    const { quantas, valor, de, ate } = v.semPrevisao, um = quantas === 1;
    const quais = `${pl(quantas, "cobrança", "cobranças")} de ${um ? comp(de) : `${comp(de)} a ${comp(ate)}`} (${formatarMoeda(valor)})`;
    const passaram = um ? "passou e não entra" : "passaram e não entram";
    a.push(`${quais} já ${passaram} na previsão: cobre pelo Faturar o mês.`);
  }
  return a;
}

/* ───────── Modelos de checklist e de formulário: o uso aparece antes de inativar ───────── */

/** O que já foi feito com o modelo continua no histórico; o aviso diz quanto. */
export function avisosInativarModeloChecklist(preenchimentos: number): string[] {
  if (preenchimentos <= 0) return [];
  const vezes = pl(preenchimentos, "vez", "vezes");
  return [`Já foi preenchido ${vezes}: os preenchimentos continuam no histórico.`];
}

export function avisosInativarFormulario(vinculos: number, tiposOs = 0): string[] {
  const qtd = pl(vinculos, "combinação", "combinações");
  return [
    ...(vinculos > 0 ? [`Em uso em ${qtd} de equipamento e tipo de OS: sai das próximas OS; as respostas já dadas ficam.`] : []),
    ...(tiposOs > 0 ? [`Vinculado a ${pl(tiposOs, "tipo", "tipos")} de OS: sai das próximas atividades; as respostas já dadas ficam.`] : []),
  ];
}

/* ───────── Nota de compra: descartar só a importada por engano, antes de lançar ───────── */

export interface NotaDescarte {
  status: string;
  /** contas a pagar ligadas (só existem depois de lançar) */
  contasPagar: number;
}

/**
 * Descartar APAGA a nota (com os itens e a conciliação) e deixa o registro em NotaCompraDescarte. Vale
 * só antes de lançar: a lançada já virou entrada no estoque e conta a pagar, e o caminho é o estorno.
 */
export function motivoNaoDescartarNota(n: NotaDescarte): string | null {
  if (n.status === "LANCADA" || n.contasPagar > 0) {
    return "Nota já lançada não se descarta: use Devolver ao fornecedor, na nota.";
  }
  return null;
}

/* ───────── Nota de compra descartada: restaurar (Leva I.2) ───────── */

export const MSG_DESCARTE_SEM_XML = "Este descarte é de antes de guardar o XML da nota: importe o XML de novo.";
export const MSG_DESCARTE_JA_RESTAURADO = "Esta nota já foi restaurada. Atualize a página.";

/**
 * Restaurar reimporta a nota pelo XML guardado no descarte (o mesmo caminho da importação). Não dá
 * quando o descarte é antigo (sem o XML) ou já foi restaurado. A chave já importada de novo é conferida
 * no servidor (precisa do banco): restaurarNotaDescartada.
 */
export function motivoNaoRestaurarNota(d: { temXml: boolean; restauradaEm: Date | string | null }): string | null {
  if (d.restauradaEm) return MSG_DESCARTE_JA_RESTAURADO;
  if (!d.temXml) return MSG_DESCARTE_SEM_XML;
  return null;
}

/** A nota já foi importada de novo (alguém subiu o XML depois do descarte): restaurar duplicaria. */
export const msgNotaJaImportadaDeNovo = (n: { numero: string; serie: string; em: string }) =>
  `A NF ${n.numero}/${n.serie} já foi importada de novo em ${n.em}. Abra a nota importada.`;
