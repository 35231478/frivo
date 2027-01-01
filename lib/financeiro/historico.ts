/**
 * Financeiro › Histórico (docs/financeiro/paridade-demais-telas.md, Parte 5): o que cada pessoa fez no financeiro, na
 * ordem do tempo, como a página de mesmo nome do Conta Azul (Data e hora, Usuário, Ação, Valor). Somente leitura.
 *
 * Não tem tabela própria: cada linha sai de um registro que já existe (lib/financeiro/historico-server.ts). Aqui ficam
 * as regras puras: o texto de cada ação, a busca e a ordem.
 */

/** De onde a linha saiu (e, com o id do registro, a chave única dela) */
export type FonteHistorico =
  | "receita-criada" | "receita-evento" | "recebimento" | "recebimento-estorno"
  | "despesa-criada" | "despesa-evento" | "pagamento" | "pagamento-estorno"
  | "conciliacao" | "conciliacao-desfeita" | "transferencia" | "transferencia-excluida"
  // As ações sensíveis sem histórico próprio (lib/auditoria/trilha): perfil, usuário, preço, comissão, exportação…
  | "trilha";

export interface LinhaHistorico {
  /** `${fonte}:${id do registro}`: única na página */
  id: string;
  fonte: FonteHistorico;
  /** Quando aconteceu (instante, ISO) */
  quando: string;
  /** Nome de quem fez; nulo = o próprio Frivo (geração automática, banco, cron) */
  usuario: string | null;
  /** O texto da coluna Ação ("Adicionou a despesa “Aluguel”") */
  acao: string;
  /** Um complemento curto (o que mudou, o motivo), embaixo da ação */
  detalhe: string | null;
  /** Na trilha: o que mudou, um por linha ("Campo: antes → depois"); o `detalhe` é o mesmo texto junto, para a busca */
  mudancas?: string[];
  /** Valor da coluna Valor (R$), sempre positivo; nulo quando a ação não tem valor */
  valor: number | null;
  /** ENTRADA, SAIDA ou nada (transferência): a cor do valor */
  sentido: "ENTRADA" | "SAIDA" | null;
  /** Onde abrir o lançamento (nulo = já não existe, ou é transferência) */
  href: string | null;
  /** Lado do lançamento, para a tela esconder o link de quem não pode abrir */
  lado: "receber" | "pagar" | null;
}

/** O nome que aparece quando foi o próprio Frivo (como o "Conta Azul" de lá) */
export const USUARIO_FRIVO = "Frivo";

/** Aspas do Conta Azul em volta do nome do lançamento */
export const entreAspas = (s: string) => `“${s.trim()}”`;

/**
 * Os eventos da receita (conta_receber_eventos) que viram linha, com o verbo. Ficam de fora os que já têm a sua
 * própria linha por outro registro: CRIADA (a receita criada), RECEBIDA, RECEBIMENTO_PARCIAL e ESTORNADA (as baixas e
 * os estornos em conta_receber_recebimentos). Assim nada aparece duas vezes.
 */
export const ACAO_EVENTO_RECEITA: Record<string, string> = {
  EDITADA: "Editou a receita",
  CANCELADA: "Cancelou a receita",
  DESCANCELADA: "Reabriu a receita",
  EXCLUIDA: "Excluiu a receita",
  BOLETO_EMITIDO: "Emitiu o boleto da receita",
  BOLETO_CANCELADO: "Cancelou o boleto da receita",
  BOLETO_PAGO_ENCERRADA: "Informou o boleto pago no banco, sem baixa, da receita",
  BOLETO_VENCIMENTO: "Alterou o vencimento do boleto da receita",
  COBRANCA_ENVIADA: "Enviou a cobrança da receita",
  CONFIRMACAO_ENVIADA: "Enviou a confirmação de pagamento da receita",
  FATURADA: "Faturou a receita",
  LIBERADA_SEM_NOTA: "Liberou sem a nota fiscal a receita",
  REABERTA: "Voltou para previsão a receita",
  RETENCOES: "Alterou as retenções da receita",
  TARIFA_LANCADA: "Lançou a tarifa do banco na receita",
  TARIFA_RETIRADA: "Retirou a tarifa do banco da receita",
  PARCELADA: "Parcelou a receita",
  REAJUSTADA: "Reajustou as parcelas da receita",
  PERDA: "Marcou como perda a receita",
  PERDA_REVERTIDA: "Reverteu a perda da receita",
  RENEGOCIADA: "Renegociou a receita",
  RENEGOCIACAO: "Criou a renegociação",
  RENEGOCIACAO_DESFEITA: "Desfez a renegociação da receita",
  ANEXO_ADICIONADO: "Anexou um arquivo à receita",
  ANEXO_REMOVIDO: "Removeu um anexo da receita",
};

/** Os eventos da despesa (conta_pagar_eventos): o que só ali fica registrado (a criação e a baixa têm registro próprio) */
export const ACAO_EVENTO_DESPESA: Record<string, string> = {
  EDITADA: "Editou a despesa",
  CANCELADA: "Cancelou a despesa",
  EXCLUIDA: "Excluiu a despesa",
  DESCANCELADA: "Reabriu a despesa",
  DUPLICIDADE_CONFERIDA: "Conferiu que não é duplicada a despesa",
  APROVADA: "Aprovou o pagamento da despesa",
  RECUSADA: "Recusou o pagamento da despesa",
  VOLTOU_APROVACAO: "Voltou para aprovação a despesa",
  ANEXO_ADICIONADO: "Anexou um arquivo à despesa",
  ANEXO_REMOVIDO: "Removeu um anexo da despesa",
};

export const TIPOS_EVENTO_RECEITA = Object.keys(ACAO_EVENTO_RECEITA);
export const TIPOS_EVENTO_DESPESA = Object.keys(ACAO_EVENTO_DESPESA);

/** O texto da ação de um evento, com o nome do lançamento; tipo desconhecido não vira linha */
export function acaoDoEvento(lado: "receber" | "pagar", tipo: string, descricao: string): string | null {
  const verbo = (lado === "receber" ? ACAO_EVENTO_RECEITA : ACAO_EVENTO_DESPESA)[tipo];
  return verbo ? `${verbo} ${entreAspas(descricao)}` : null;
}

/** Sem diferença de acento nem de maiúscula */
const simples = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** A busca "Pesquisar no período selecionado": no usuário, na ação e no detalhe */
export function filtrarHistorico(linhas: LinhaHistorico[], q: string): LinhaHistorico[] {
  const t = simples(q.trim());
  if (!t) return linhas;
  return linhas.filter((l) => simples([l.usuario ?? USUARIO_FRIVO, l.acao, l.detalhe ?? ""].join(" ")).includes(t));
}

const porId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A ordem da coluna Data e hora: a mais recente primeiro (padrão) ou a mais antiga; no empate, o id na mesma direção */
export function ordenarHistorico(linhas: LinhaHistorico[], dir: "asc" | "desc" = "desc"): LinhaHistorico[] {
  const s = dir === "asc" ? 1 : -1;
  return [...linhas].sort((a, b) => (a.quando === b.quando ? porId(a.id, b.id) : a.quando < b.quando ? -1 : 1) * s);
}
