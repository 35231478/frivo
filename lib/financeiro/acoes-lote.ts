/**
 * Ações em lote nas listas financeiras (Contas a Receber e a Pagar) — regras PURAS, as mesmas da
 * ação individual de cada conta: o lote nunca faz o que a tela de uma conta só recusaria.
 *  - "baixar": dar como recebido/pago pelo SALDO de cada conta (parcial quita o que falta);
 *  - "vencimento": uma data única para todas ou empurrar X dias a partir do vencimento de cada uma
 *    (no receber, também a previsão de recebimento: PR 7);
 *  - "cancelar": cancelamento (reversível, o registro fica), nunca exclusão.
 * Só no receber (PR 7, docs/contas-receber/proposta.md, Parte 3), com os nomes do Conta Azul:
 *  - "boletos": emite no banco o boleto de cada marcada que pode ter (Emitir boletos; rota própria, uma conta por vez);
 *  - "cobranca": os boletos das marcadas num PDF só (Download de cobrança);
 *  - "emAberto": desfaz os recebimentos, pelo mesmo estorno da linha (Definir como em aberto);
 *  - "valor": um valor novo, só onde o Editar da linha deixaria mudar o valor (Alterar valor);
 *  - "conta": a conta de recebimento, pelo cadastro (Alterar conta).
 * No pagar (P7, docs/contas-pagar/proposta.md, Parte 3), as do Conta Azul: Definir como pago, Definir como em aberto,
 * Marcar e Desmarcar como agendado ("agendado" só existe no pagar), Alterar vencimento e/ou previsão, Alterar valor,
 * Alterar conta e Cancelar (no lugar do Excluir).
 * Cada ação só pega as ELEGÍVEIS; as outras entram no resumo com o motivo. A tela usa estas regras
 * para o resumo antes de confirmar e o servidor usa as MESMAS para decidir item a item.
 */
import { motivoNaoCancelar, motivoNaoExcluir, motivoNaoReceber, travasDaConta, type ContaGestao } from "@/lib/financeiro/conta-receber-gestao";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { CONTA_OBRIGATORIA, SEM_CONTA_NO_LOTE } from "@/lib/financeiro/conta-obrigatoria";
import { MOTIVO_MINIMO, RECUPERACAO_POSTERIOR, motivoNaoEstornar, temBaixaAntiga } from "@/lib/financeiro/perda-estorno";
import { distribuirRateio, motivoRateioInvalido, temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { MSG_CANCELAR_DESPESA_CAMPO, MSG_VALOR_DESPESA_CAMPO, motivoNaoCancelarContaPagar, motivoNaoEditarContaPagar, motivoNaoExcluirContaPagar, temDespesaDeCampo } from "@/lib/cadastros/regras-arquivar";
import { motivoSemBoleto } from "@/lib/financeiro/boleto-motivo";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { MSG_APROVACAO, motivoNaoDecidir, motivoSemAprovacao, type SituacaoAprovacao } from "@/lib/financeiro/aprovacao-pagamento";

/** Todas as ações, na ordem dos menus (a do Conta Azul). "agendar" e "desagendar" só existem no pagar */
export const ACOES_LOTE = ["cobranca", "boletos", "baixar", "emAberto", "agendar", "desagendar", "vencimento", "valor", "conta", "cancelar", "excluir", "aprovar", "recusar"] as const;
export type AcaoLote = (typeof ACOES_LOTE)[number];
export type TipoLista = "receber" | "pagar";

/** As ações de cada lista, na ordem do menu do Conta Azul (a peça é comum; o tipo diz quais entram) */
export const ACOES_DA_LISTA: Record<TipoLista, readonly AcaoLote[]> = {
  receber: ["cobranca", "baixar", "emAberto", "vencimento", "valor", "conta", "cancelar", "excluir", "boletos"],
  pagar: ["baixar", "emAberto", "agendar", "desagendar", "vencimento", "valor", "conta", "cancelar", "excluir"],
};

/** Aprovar pagamento: só no pagar, com a exigência da empresa ligada e a permissão própria (lib/financeiro/aprovacao-pagamento) */
export const ACOES_APROVACAO = ["aprovar", "recusar"] as const satisfies readonly AcaoLote[];
export type AcaoAprovacao = (typeof ACOES_APROVACAO)[number];
export const ehAprovacao = (a: AcaoLote): a is AcaoAprovacao => (ACOES_APROVACAO as readonly AcaoLote[]).includes(a);

/**
 * O que muda em "Alterar vencimento ou previsão": o vencimento, a previsão ou os dois ("ambos", só no pagar: a
 * janela do Conta Azul é "Alterar vencimento e/ou previsão")
 */
export const CAMPOS_DATA = ["vencimento", "previsao", "ambos"] as const;
export type CampoData = (typeof CAMPOS_DATA)[number];
export const CAMPOS_DA_LISTA: Record<TipoLista, readonly CampoData[]> = { receber: ["vencimento", "previsao"], pagar: ["vencimento", "previsao", "ambos"] };
export const ROTULO_CAMPO_DATA: Record<CampoData, string> = { vencimento: "Vencimento", previsao: "Previsão de recebimento", ambos: "Os dois" };
/** O rótulo do campo na lista (no pagar, "Previsão de pagamento") */
export const rotuloCampoData = (tipo: TipoLista, c: CampoData) => (tipo === "pagar" && c === "previsao" ? "Previsão de pagamento" : ROTULO_CAMPO_DATA[c]);

/**
 * Como mudar a data. "datas" é a janela do Conta Azul: o vencimento e a previsão lado a lado, um ou os dois preenchidos
 * (dia civil "AAAA-MM-DD"). "dias" empurra N dias (pode ser negativo); "data" é uma data só. Nestes dois, `campo`: a
 * previsão em vez do vencimento, ou os dois (vazio = vencimento).
 */
export type ParamsVencimento =
  | (({ modo: "data"; data: string } | { modo: "dias"; dias: number }) & { campo?: CampoData })
  | { modo: "datas"; vencimento?: string | null; previsao?: string | null; campo?: undefined };

/** Definir como em aberto só confirma (como no Conta Azul): sem texto, o estorno guarda este motivo */
export const MOTIVO_EM_ABERTO_LOTE = "Definido como em aberto nas ações em lote";
export const motivoEmAberto = (m: string | null | undefined) => ((m ?? "").trim().length >= MOTIVO_MINIMO ? m!.trim() : MOTIVO_EM_ABERTO_LOTE);

/** O que mais as ações novas do receber levam: o valor novo (Alterar valor) */
export interface ExtraLote { valor?: number | null }

/** Por requisição (a seleção é da página: cabe folgado) */
export const MAX_LOTE = 200;
/** Empurrar no máximo ±2 anos (digitou errado) */
export const MAX_DIAS = 730;
/** O maior valor que a coluna guarda (DECIMAL(12,2)) */
export const MAX_VALOR = 9_999_999_999.99;

export interface RotuloLote { rotulo: string; feito: [singular: string, plural: string] }
export const ROTULOS: { receber: Partial<Record<AcaoLote, RotuloLote>>; pagar: Partial<Record<AcaoLote, RotuloLote>> } = {
  // Os nomes do Conta Azul (proposta, Parte 5: "Definir como recebido", "Alterar vencimento ou previsão"…)
  receber: {
    boletos: { rotulo: "Emitir boletos", feito: ["cobrada por boleto", "cobradas por boleto"] },
    cobranca: { rotulo: "Download de cobrança", feito: ["incluída no PDF", "incluídas no PDF"] },
    baixar: { rotulo: "Definir como recebido", feito: ["baixada", "baixadas"] },
    emAberto: { rotulo: "Definir como em aberto", feito: ["reaberta", "reabertas"] },
    // "e/ou", como no menu do Conta Azul (print de 11/12)
    vencimento: { rotulo: "Alterar vencimento e/ou previsão", feito: ["alterada", "alteradas"] },
    valor: { rotulo: "Alterar valor", feito: ["alterada", "alteradas"] },
    conta: { rotulo: "Alterar conta", feito: ["alterada", "alteradas"] },
    cancelar: { rotulo: "Cancelar", feito: ["cancelada", "canceladas"] },
    excluir: { rotulo: "Excluir", feito: ["excluída", "excluídas"] },
  },
  // P7: os nomes do Conta Azul (proposta, Parte 3); o Cancelar, com motivo, é só do Frivo
  pagar: {
    baixar: { rotulo: "Definir como pago", feito: ["baixada", "baixadas"] },
    emAberto: { rotulo: "Definir como em aberto", feito: ["reaberta", "reabertas"] },
    agendar: { rotulo: "Marcar como agendado", feito: ["agendada", "agendadas"] },
    desagendar: { rotulo: "Desmarcar como agendado", feito: ["desmarcada", "desmarcadas"] },
    vencimento: { rotulo: "Alterar vencimento e/ou previsão", feito: ["alterada", "alteradas"] },
    valor: { rotulo: "Alterar valor", feito: ["alterada", "alteradas"] },
    conta: { rotulo: "Alterar conta", feito: ["alterada", "alteradas"] },
    cancelar: { rotulo: "Cancelar", feito: ["cancelada", "canceladas"] },
    excluir: { rotulo: "Excluir", feito: ["excluída", "excluídas"] },
    aprovar: { rotulo: "Aprovar pagamento", feito: ["aprovada", "aprovadas"] },
    recusar: { rotulo: "Recusar pagamento", feito: ["recusada", "recusadas"] },
  },
};
/** O rótulo da ação na lista (a ação que a lista não tem cai no nome da outra, que nunca aparece) */
export const rotuloLote = (tipo: TipoLista, acao: AcaoLote): RotuloLote => ROTULOS[tipo][acao] ?? ROTULOS.receber[acao] ?? ROTULOS.pagar[acao]!;

/* ───────── Contas a Receber: as regras de lib/financeiro/conta-receber-gestao ───────── */
export type ContaReceberLote = ContaGestao & {
  valor: unknown; dataVencimento?: Date | string | null;
  /** A conta bancária da conta: no lote com "A de cada conta", é onde o recebimento entra */
  contaBancariaId?: string | null;
  /** PR 6: a data em que o cliente disse que paga */
  previsaoRecebimento?: Date | string | null;
  /** Rateio (PR 3): as linhas da conta; o valor novo é dividido nelas, na proporção */
  rateio?: readonly LinhaRateio[] | null;
  /** Os recebimentos que ainda valem (não estornados): o "Definir como em aberto" estorna cada um */
  recebimentos?: readonly { origem: string; estornadoEm?: Date | string | null }[] | null;
  /** Como o cliente paga esta conta: o Emitir boletos avisa quantas são por Pix */
  formaPagamento?: string | null;
};

/** Emitir boletos: as que são de cliente que paga por Pix. Só avisa: a emissão continua valendo para todas as marcadas */
export const contasPorPix = <T extends { id: string; formaPagamento?: string | null }>(contas: readonly T[], ids: readonly { id: string }[]): T[] => {
  const vai = new Set(ids.map((i) => i.id));
  return contas.filter((c) => vai.has(c.id) && c.formaPagamento === "PIX");
};
export const textoPorPix = (n: number, total: number) => (total === 1 ? "É de cliente que paga por Pix." : `${n} das ${total} ${n === 1 ? "é" : "são"} de cliente que paga por Pix.`);

export const SEM_BOLETO = "Sem boleto emitido.";
export const JA_EM_ABERTO = "Já está em aberto: não tem recebimento.";
export const MSG_RATEIO_LOTE = "Tem rateio que não fecha no valor novo: altere em Editar.";
const cent = (n: number) => Math.round(n * 100) / 100;

/** Download de cobrança: só a conta com boleto emitido (o mesmo "Download do boleto" da linha) */
export function motivoSemCobranca(c: ContaReceberLote): string | null {
  if (c.excluidaEm) return "Esta conta foi excluída.";
  return c.boletoStatus === "EMITIDO" ? null : SEM_BOLETO;
}

/**
 * Emitir boletos: a mesma regra da emissão da linha (lib/financeiro/boleto-motivo). Na lista não vem o id do boleto: o
 * boleto emitido ou pago já basta para ficar de fora.
 */
export function motivoNaoEmitirBoleto(c: { status: string; boletoStatus?: string | null; boletoId?: string | null; excluidaEm?: Date | string | null }): string | null {
  if (c.excluidaEm) return "Esta conta foi excluída.";
  return motivoSemBoleto({ status: c.status, boletoStatus: c.boletoStatus, boletoId: c.boletoId ?? (c.boletoStatus ? "sim" : null) });
}

/**
 * Definir como em aberto: o "Estornar recebimento" da linha, para todos os recebimentos da conta (ou a baixa antiga).
 * Um recebimento que a linha não estorna (o pago pelo boleto no banco) deixa a conta de fora: ela não voltaria inteira.
 */
export function motivoNaoDefinirEmAberto(c: ContaReceberLote): string | null {
  if (c.excluidaEm) return "Esta conta foi excluída.";
  if (c.status === "PARCELADO") return "Conta parcelada: as ações ficam em cada parcela.";
  if (c.status === "CANCELADO") return "Conta cancelada.";
  if (c.status === "PERDA" || c.status === "RENEGOCIADO") return motivoNaoEstornar(c);
  const ativos = (c.recebimentos ?? []).filter((r) => !r.estornadoEm);
  if (Number(c.valorRecebido ?? 0) > 0) {
    if (ativos.some((r) => r.origem === RECUPERACAO_POSTERIOR)) return "Perda recuperada: estorne o recebimento na conta.";
    for (const r of ativos) { const m = motivoNaoEstornar(c, r); if (m) return m; }
    return null;
  }
  if (temBaixaAntiga(c)) return motivoNaoEstornar(c, null);
  return JA_EM_ABERTO;
}

/** Alterar vencimento: a trava do vencimento no Editar da linha */
export function motivoNaoMudarVencimento(c: ContaReceberLote, params?: ParamsVencimento): string | null {
  if (c.status === "RECEBIDO") return "Conta recebida.";
  if (c.status === "CANCELADO") return "Conta cancelada.";
  const trava = travasDaConta(c).vencimento;
  if (trava) return trava;
  if (params?.modo === "dias" && !c.dataVencimento) return "Sem vencimento: escolha uma data única.";
  return null;
}
/** A previsão de recebimento só vale para a conta em aberto (não mexe no vencimento, no status nem no boleto) */
export function motivoNaoMudarPrevisao(c: ContaReceberLote, params?: ParamsVencimento): string | null {
  if (c.excluidaEm) return "Esta conta foi excluída.";
  if (["PARCELADO", "PERDA", "RENEGOCIADO", "RECEBIDO", "CANCELADO"].includes(c.status)) return travasDaConta(c).vencimento;
  if (params?.modo === "dias" && !c.previsaoRecebimento) return "Sem previsão: escolha uma data única.";
  return null;
}

/**
 * Alterar valor: a mesma trava do valor do Editar da linha (em aberto, sem recebimento, sem boleto emitido, sem nota
 * fiscal, não parcela). Com rateio, o valor novo é dividido nas linhas, na proporção (a regra do Editar); se uma linha
 * ficaria sem valor, a conta fica de fora.
 */
export function motivoNaoMudarValor(c: ContaReceberLote, valor?: number | null): string | null {
  if (c.excluidaEm) return "Esta conta foi excluída.";
  const trava = travasDaConta(c).valor;
  if (trava) return trava;
  if (!(valor && valor > 0)) return null;
  if (cent(Number(c.valor)) === cent(valor)) return "Já tem este valor.";
  if (c.rateio && temRateio(c.rateio) && motivoRateioInvalido(valor, distribuirRateio(c.rateio, valor))) return MSG_RATEIO_LOTE;
  return null;
}

/**
 * Alterar conta: o Editar da linha troca a conta de recebimento de qualquer conta, menos a parcelada (o lançamento). Como
 * no Conta Azul, a conta com boleto emitido fica de fora: o boleto é do banco que o emitiu, e o dinheiro entra lá.
 */
export const BOLETO_PRENDE_CONTA = "Boleto emitido: a conta é a do boleto.";
export function motivoNaoTrocarConta(c: ContaReceberLote, conta?: string | null): string | null {
  if (c.excluidaEm) return "Esta conta foi excluída.";
  if (c.status === "PARCELADO") return "Conta parcelada: edite as parcelas.";
  if (c.boletoStatus === "EMITIDO") return BOLETO_PRENDE_CONTA;
  if (conta && c.contaBancariaId === conta) return "Já está nesta conta.";
  return null;
}

/**
 * `contaDoLote`: na baixa, a conta escolhida no lote para todas (vazia = a de cada conta; sem nenhuma das duas, fica de
 * fora); em "Alterar conta", a conta nova. `extra`: o valor novo (Alterar valor).
 */
export function motivoLoteReceber(acao: AcaoLote, c: ContaReceberLote, params?: ParamsVencimento, contaDoLote?: string | null, extra?: ExtraLote): string | null {
  if (acao === "baixar") {
    return motivoNaoReceber(c) ?? (CONTA_OBRIGATORIA.receber && !contaDoLote && !c.contaBancariaId ? SEM_CONTA_NO_LOTE.receber : null);
  }
  if (acao === "cancelar") return motivoNaoCancelar(c);
  if (acao === "cobranca") return motivoSemCobranca(c);
  if (acao === "boletos") return motivoNaoEmitirBoleto(c);
  if (acao === "emAberto") return motivoNaoDefinirEmAberto(c);
  if (acao === "valor") return motivoNaoMudarValor(c, extra?.valor);
  if (acao === "conta") return motivoNaoTrocarConta(c, contaDoLote);
  if (acao === "excluir") return motivoNaoExcluir(c);
  if (params?.modo === "datas") {
    const vencimento = motivoNaoMudarVencimento(c), previsao = motivoNaoMudarPrevisao(c);
    // Nada preenchido ainda: fica de fora só a que não aceita nenhuma das duas
    if (!params.vencimento && !params.previsao) return vencimento && previsao ? vencimento : null;
    return (params.vencimento ? vencimento : null) ?? (params.previsao ? previsao : null);
  }
  if (params?.campo === "previsao") return motivoNaoMudarPrevisao(c, params);
  return motivoNaoMudarVencimento(c, params);
}

/* ───────── Contas a Pagar: as regras da linha (pagar, estornar, editar e cancelar) ───────── */
export interface ContaPagarLote {
  status: string; valorPago: unknown; saldoRestante: unknown; dataVencimento?: Date | string | null;
  /** A conta de pagamento da conta: no lote com "A de cada conta", é de onde o pagamento sai */
  contaBancariaId?: string | null;
  /** P7: o valor da conta (Alterar valor), a previsão de pagamento e a marca de agendado */
  valorTotal?: unknown;
  previsaoPagamento?: Date | string | null;
  agendadoEm?: Date | string | null;
  /** Rateio (P3): o valor novo é dividido nas linhas, na proporção (no servidor; a tela não tem as linhas) */
  rateio?: readonly LinhaRateio[] | null;
  /** Os pagamentos que ainda valem (não estornados): o "Definir como em aberto" estorna cada um (no servidor) */
  pagamentos?: readonly { estornadoEm?: Date | string | null }[] | null;
  /** A despesa de campo que gerou a conta (só no servidor; a tela não tem) */
  despesaCampo?: { id: string } | null;
  _count?: { despesasReembolso?: number };
  /** Parcela de um lançamento (a tela manda `ehParcela`; o servidor tem as colunas) */
  ehParcela?: boolean; lancamentoId?: string | null; parcelaNumero?: number | null;
  /** Aprovar pagamento: null = a empresa não exige (ou não há mais o que aprovar) */
  situacaoAprovacao?: SituacaoAprovacao | null;
  /** Quem está com a tela aberta lançou esta conta: não decide a própria */
  lancadaPorMim?: boolean;
}

export const JA_EM_ABERTO_PAGAR = "Já está em aberto: não tem pagamento.";
export const JA_AGENDADA = "Já está agendada.";
export const NAO_AGENDADA = "Não está agendada.";
export const COM_PAGAMENTO = "Já tem pagamento lançado.";

export function motivoNaoPagarPagar(c: ContaPagarLote): string | null {
  if (c.status === "CANCELADO") return "Conta cancelada não recebe baixa.";
  if (c.status === "PAGO_TOTAL" || Number(c.saldoRestante) <= 0) return "Esta conta já foi paga. Atualize a página.";
  return motivoSemAprovacao(c.situacaoAprovacao);
}
export function motivoNaoMudarVencimentoPagar(c: ContaPagarLote, params?: ParamsVencimento): string | null {
  if (c.status === "CANCELADO") return "Conta cancelada.";
  if (c.status === "PAGO_TOTAL") return "Conta paga.";
  const campo = params?.campo ?? "vencimento";
  if (params?.modo === "dias" && campo === "previsao" && !c.previsaoPagamento) return "Sem previsão: escolha uma data única.";
  if (params?.modo === "dias" && campo !== "previsao" && !c.dataVencimento) return "Sem vencimento: escolha uma data única.";
  return null;
}
/** A mesma regra da linha: paga, no todo ou em parte, não cancela (estorna antes); a despesa de campo também não */
export const motivoNaoCancelarPagar = (c: ContaPagarLote): string | null =>
  motivoNaoCancelarContaPagar(c) ?? (temDespesaDeCampo(c) ? MSG_CANCELAR_DESPESA_CAMPO : null);
export const MSG_EXCLUIR_PARCELA_PAGAR = "Parcela: exclua o lançamento parcelado inteiro ou use Cancelar.";
/** Excluir: a mesma regra da linha e do lote do receber (a parcela sai pelo lançamento). A origem é conferida no servidor */
export const motivoNaoExcluirPagar = (c: ContaPagarLote): string | null =>
  (c.ehParcela || (c.lancamentoId && c.parcelaNumero) ? MSG_EXCLUIR_PARCELA_PAGAR : null) ?? motivoNaoExcluirContaPagar(c);
/** Definir como em aberto: o "Estornar pagamento" da linha, para cada pagamento que vale */
export function motivoNaoDefinirEmAbertoPagar(c: ContaPagarLote): string | null {
  if (c.status === "CANCELADO") return "Conta cancelada.";
  const ativos = c.pagamentos ? c.pagamentos.filter((p) => !p.estornadoEm).length : null;
  if (ativos === 0 || (ativos === null && !(Number(c.valorPago) > 0))) return JA_EM_ABERTO_PAGAR;
  return null;
}
/** Agendado (pergunta 5): só a conta em aberto; não mexe em saldo, status nem nos cards */
export function motivoNaoAgendar(c: ContaPagarLote): string | null {
  if (c.status === "CANCELADO") return "Conta cancelada.";
  if (c.status === "PAGO_TOTAL") return "Esta conta já foi paga. Atualize a página.";
  if (c.agendadoEm) return JA_AGENDADA;
  return null;
}
export function motivoNaoDesagendar(c: ContaPagarLote): string | null {
  return c.agendadoEm ? null : NAO_AGENDADA;
}
/**
 * Alterar valor: só a conta em aberto e sem pagamento (proposta, Parte 3). Na conta que se repete muda só ela (a regra
 * não muda pelo lote). Com rateio, o valor novo é dividido nas linhas; se uma ficaria sem valor, a conta fica de fora.
 */
export function motivoNaoMudarValorPagar(c: ContaPagarLote, valor?: number | null): string | null {
  const trava = motivoNaoEditarContaPagar(c);
  if (trava) return trava;
  if (Number(c.valorPago) > 0) return COM_PAGAMENTO;
  if (temDespesaDeCampo(c)) return MSG_VALOR_DESPESA_CAMPO;
  if (!(valor && valor > 0)) return null;
  if (c.valorTotal !== undefined && cent(Number(c.valorTotal)) === cent(valor)) return "Já tem este valor.";
  if (c.rateio && temRateio(c.rateio) && motivoRateioInvalido(valor, distribuirRateio(c.rateio, valor))) return MSG_RATEIO_LOTE;
  return null;
}
/** Alterar conta: a conta de pagamento, pela mesma trava do Editar da linha (paga ou cancelada não muda) */
export function motivoNaoTrocarContaPagar(c: ContaPagarLote, conta?: string | null): string | null {
  const trava = motivoNaoEditarContaPagar(c);
  if (trava) return trava;
  if (conta && c.contaBancariaId === conta) return "Já está nesta conta.";
  return null;
}
/**
 * `contaDoLote`: na baixa, a conta escolhida no lote para todas (vazia = a de cada conta; conta obrigatória, pergunta 7:
 * sem nenhuma das duas, a conta fica de fora, com o motivo); em "Alterar conta", a conta nova. `extra`: o valor novo.
 */
export function motivoLotePagar(acao: AcaoLote, c: ContaPagarLote, params?: ParamsVencimento, contaDoLote?: string | null, extra?: ExtraLote): string | null {
  if (acao === "baixar") {
    return motivoNaoPagarPagar(c) ?? (CONTA_OBRIGATORIA.pagar && !contaDoLote && !c.contaBancariaId ? SEM_CONTA_NO_LOTE.pagar : null);
  }
  if (ehAprovacao(acao)) return motivoNaoDecidir(acao, c);
  if (acao === "cancelar") return motivoNaoCancelarPagar(c);
  if (acao === "excluir") return motivoNaoExcluirPagar(c);
  if (acao === "emAberto") return motivoNaoDefinirEmAbertoPagar(c);
  if (acao === "agendar") return motivoNaoAgendar(c);
  if (acao === "desagendar") return motivoNaoDesagendar(c);
  if (acao === "valor") return motivoNaoMudarValorPagar(c, extra?.valor);
  if (acao === "conta") return motivoNaoTrocarContaPagar(c, contaDoLote);
  return motivoNaoMudarVencimentoPagar(c, params);
}

/* ───────── Resumo (tela e servidor): quem entra, quem fica de fora e por quê ───────── */
export interface ItemLote { id: string; numero: string; motivo: string | null; saldo: number }
export interface ResumoLote {
  elegiveis: ItemLote[];
  ignoradas: ItemLote[];
  /** Soma do saldo das elegíveis (o que a baixa vai registrar) */
  total: number;
  /** Quantas por motivo, para o resumo curto ("2 já foram recebidas · 1 cancelada") */
  porMotivo: { motivo: string; n: number }[];
}
export function resumoLote(itens: { id: string; numero: string; motivo: string | null; saldo: number }[]): ResumoLote {
  const elegiveis = itens.filter((i) => !i.motivo);
  const ignoradas = itens.filter((i) => i.motivo);
  const contagem = new Map<string, number>();
  for (const i of ignoradas) contagem.set(i.motivo!, (contagem.get(i.motivo!) ?? 0) + 1);
  return {
    elegiveis, ignoradas,
    total: cent(elegiveis.reduce((s, i) => s + i.saldo, 0)),
    porMotivo: [...contagem].map(([motivo, n]) => ({ motivo, n })).sort((a, b) => b.n - a.n),
  };
}

/**
 * O motivo é escrito para uma conta ("já foi recebida", "não está agendada"); com mais de uma, o verbo e a situação vão
 * para o plural. O que não muda com a quantidade ("sem boleto emitido", "em perda") fica como está.
 */
const NO_PLURAL: [RegExp, string][] = [
  [/^já existe um boleto emitido para esta conta/, "já têm boleto emitido"],
  [/^(já )?foi ([a-zà-ú]+)/, "$1foram $2s"],
  [/^((?:já|não) )está (agendada|cancelada)/, "$1estão $2s"],
  [/^((?:já|não) )está /, "$1estão "],
  [/^(já )?tem /, "$1têm "],
  [/^recebida\/cancelada /, "recebidas/canceladas "],
  [/^(já )?(recebida|cancelada|paga|pago|parcelada|renegociada)(?=[ :]|$)/, "$1$2s"],
  [/não tem (?=pagamento|recebimento)/, "não têm "],
  [/não pode ser (excluída|cancelada)/, "não podem ser $1s"],
  [/^([^:]*) não (muda|recebe|emite)(?= |:|$)/, "$1 não $2m"],
];
/** O que houve, sem o próximo passo ("Atualize a página."): cabe no meio do resumo */
export const soOMotivo = (t: string) => t.trim().replace(/\. (Atualize|Escolha|Confira|Informe|Fale|Tente) .*$/, "").replace(/\.$/, "");
const motivoCurto = (motivo: string, n: number) => {
  const t = soOMotivo(motivo).replace(/^(Esta conta|Conta) /, ""), um = t.charAt(0).toLowerCase() + t.slice(1);
  return n === 1 ? um : NO_PLURAL.reduce((t, [de, para]) => t.replace(de, para), um);
};
/**
 * "1 já foi recebida · 2 canceladas": quantas por motivo, sem repetir "conta". Só a primeira letra muda (o motivo pode
 * citar uma tela pelo nome). O motivo de mais de uma frase, sozinho, dispensa a contagem, que já vem antes dele: "1
 * ignorada: dezembro de 2026 está fechado: … Para alterar, reabra em Fechamento do mês."
 */
export const textoIgnoradas = (porMotivo: { motivo: string; n: number }[]) =>
  porMotivo.map((m) => {
    const texto = motivoCurto(m.motivo, m.n);
    return porMotivo.length === 1 && texto.includes(". ") ? texto : `${m.n} ${texto}`;
  }).join(" · ");

/**
 * O aviso do canto depois do lote (como no Conta Azul, sem janela para fechar): o que foi feito, com a soma quando há, e
 * quantas ficaram de fora, com o motivo.
 */
export function avisoDoLote(tipo: TipoLista, acao: AcaoLote, r: { feitas: unknown[]; ignoradas: { motivo: string }[]; total?: string | null }): { texto: string; tipo: "sucesso" | "info"; temIgnoradas: boolean } {
  const { feito } = rotuloLote(tipo, acao);
  const f = r.feitas.length, i = r.ignoradas.length;
  const feitas = f ? `${f} ${f === 1 ? `conta ${feito[0]}` : `contas ${feito[1]}`}${r.total ? ` · ${r.total}` : ""}.` : `Nenhuma conta ${feito[0]}.`;
  const { porMotivo } = resumoLote(r.ignoradas.map((x) => ({ id: "", numero: "", motivo: x.motivo, saldo: 0 })));
  return { texto: i ? `${feitas}\n${i} ${i === 1 ? "ignorada" : "ignoradas"}: ${textoIgnoradas(porMotivo)}.` : feitas, tipo: f ? "sucesso" : "info", temIgnoradas: i > 0 };
}

export const resumoReceber = (acao: AcaoLote, contas: (ContaReceberLote & { id: string; numero: string })[], params?: ParamsVencimento, contaDoLote?: string | null, extra?: ExtraLote) =>
  resumoLote(contas.map((c) => ({ id: c.id, numero: c.numero, motivo: motivoLoteReceber(acao, c, params, contaDoLote, extra), saldo: saldoDaConta(c) })));
export const resumoPagar = (acao: AcaoLote, contas: (ContaPagarLote & { id: string; numero: string })[], params?: ParamsVencimento, contaDoLote?: string | null, extra?: ExtraLote) =>
  resumoLote(contas.map((c) => ({ id: c.id, numero: c.numero, motivo: motivoLotePagar(acao, c, params, contaDoLote, extra), saldo: Number(c.saldoRestante) })));

/**
 * No menu do Conta Azul, a ação que não serve para nenhuma das marcadas fica apagada, com o motivo ao passar o mouse.
 * Null = serve para pelo menos uma (a janela mostra quais ficam de fora). A baixa sem conta não apaga: escolhe-se lá.
 */
export function motivoAcaoApagada(
  lista: { tipo: "receber"; contas: (ContaReceberLote & { id: string; numero: string })[] } | { tipo: "pagar"; contas: (ContaPagarLote & { id: string; numero: string })[] },
  acao: AcaoLote,
): string | null {
  if (!lista.contas.length) return null;
  const params: ParamsVencimento | undefined = acao === "vencimento" ? { modo: "datas" } : undefined;
  const conta = acao === "baixar" ? "escolhida-na-janela" : null;
  const r = lista.tipo === "receber" ? resumoReceber(acao, lista.contas, params, conta) : resumoPagar(acao, lista.contas, params, conta);
  return r.elegiveis.length ? null : r.porMotivo.map((m) => m.motivo).join(" ");
}

/* ───────── Vencimento novo ───────── */
const dois = (n: number) => String(n).padStart(2, "0");
/** Chave do dia civil ("AAAA-MM-DD") de um vencimento gravado (meia-noite UTC = dia civil) */
export function chaveDoVencimento(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const x = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(x.getTime())) return null;
  return `${x.getUTCFullYear()}-${dois(x.getUTCMonth() + 1)}-${dois(x.getUTCDate())}`;
}
/** "2026-11-20" + 30 → "2026-12-20" (no calendário, sem fuso) */
export function empurrarDiaCivil(chave: string, dias: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(chave);
  if (!m) throw new Error("Data inválida. Confira o campo.");
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + dias));
  return `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}-${dois(d.getUTCDate())}`;
}
/** O vencimento que a conta vai ter (null = não dá: sem vencimento e modo "dias") */
export function novoVencimento(atual: Date | string | null | undefined, p: ParamsVencimento): string | null {
  if (p.modo === "datas") return p.vencimento?.slice(0, 10) || null;
  if (p.modo === "data") return p.data.slice(0, 10);
  const chave = chaveDoVencimento(atual);
  return chave ? empurrarDiaCivil(chave, p.dias) : null;
}
/** O vencimento e a previsão que a conta vai ter (null = essa data não muda) */
export function datasNovas(p: ParamsVencimento, atual: { vencimento: Date | string | null | undefined; previsao: Date | string | null | undefined }): { vencimento: string | null; previsao: string | null } {
  if (p.modo === "datas") return { vencimento: p.vencimento?.slice(0, 10) || null, previsao: p.previsao?.slice(0, 10) || null };
  const campo = p.campo ?? "vencimento";
  return { vencimento: campo === "previsao" ? null : novoVencimento(atual.vencimento, p), previsao: campo === "vencimento" ? null : novoVencimento(atual.previsao, p) };
}

/** Validação do pedido (tela e rota): o que está errado no formulário, antes de tocar em qualquer conta */
export function motivoPedidoInvalido(acao: AcaoLote, dados: {
  data?: string | null; vencimento?: ParamsVencimento | null; motivo?: string | null; valor?: number | null; contaBancariaId?: string | null;
}, tipo: TipoLista = "receber"): string | null {
  const dia = /^\d{4}-\d{2}-\d{2}$/;
  if (acao === "baixar") {
    if (!dados.data || !dia.test(dados.data)) return "Informe a data.";
    if (Number.isNaN(new Date(`${dados.data}T00:00:00Z`).getTime())) return "Data inválida. Confira o dia, o mês e o ano.";
    // D-14: a baixa não tem data futura (a mesma regra do Informar recebimento ou pagamento)
    if (baixaFutura(dados.data)) return msgBaixaFutura(tipo === "pagar" ? "Data do pagamento" : "Data do recebimento");
  }
  if (acao === "vencimento") {
    const v = dados.vencimento;
    if (!v) return "Escolha como alterar o vencimento.";
    if (v.modo === "datas") {
      const datas = [v.vencimento, v.previsao].filter((x): x is string => !!x);
      if (!datas.length) return `Informe o novo vencimento ou a nova previsão de ${tipo === "pagar" ? "pagamento" : "recebimento"}.`;
      return datas.every((x) => dia.test(x) && !Number.isNaN(new Date(`${x}T00:00:00Z`).getTime())) ? null : "Data inválida. Confira o dia, o mês e o ano.";
    }
    const nome = v.campo === "previsao" ? `a nova previsão de ${tipo === "pagar" ? "pagamento" : "recebimento"}` : v.campo === "ambos" ? "a nova data" : "a nova data de vencimento";
    if (v.modo === "data" && (!dia.test(v.data) || Number.isNaN(new Date(`${v.data}T00:00:00Z`).getTime()))) return `Informe ${nome}.`;
    if (v.modo === "dias" && (!Number.isInteger(v.dias) || v.dias === 0 || Math.abs(v.dias) > MAX_DIAS)) return `Informe quantos dias empurrar (até ${MAX_DIAS}, diferente de zero).`;
  }
  if (acao === "cancelar" && (dados.motivo ?? "").trim().length < 3) return "Informe o motivo do cancelamento.";
  if (acao === "recusar" && (dados.motivo ?? "").trim().length < 3) return MSG_APROVACAO.motivo;
  if (acao === "valor") {
    const v = Number(dados.valor);
    if (!dados.valor || !Number.isFinite(v) || v <= 0) return "Informe o novo valor, maior que zero.";
    if (v > MAX_VALOR || cent(v) !== v) return "Valor inválido. Confira o campo.";
  }
  if (acao === "conta" && !dados.contaBancariaId) return `Escolha a conta de ${tipo === "pagar" ? "pagamento" : "recebimento"}.`;
  return null;
}
