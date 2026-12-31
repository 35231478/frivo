/**
 * Ações da linha e em lote do extrato (docs/fluxo-extrato/proposta.md, Parte 2; PR F5). Regras PURAS: a tela usa
 * para o resumo antes de confirmar e o servidor (extrato-lote-server) usa as MESMAS, com o registro relido e
 * trancado. O extrato não tem regra própria de baixa, vencimento ou estorno: manda cada linha para a regra da
 * lista dela (lib/financeiro/acoes-lote, perda-estorno, pagamento-pagar). Aqui fica só o que é do extrato: de
 * que registro a linha veio e quais ações cabem nela.
 *
 * As ações em lote, na ordem do Conta Azul (print de 11/12): Definir como quitado, Definir como em aberto, Marcar
 * como agendado, Desmarcar como agendado, Alterar data prevista, Alterar conta. O "Pagar pelo CA de Bolso" é do
 * banco deles e não entra. Marcar e Desmarcar como agendado são o MESMO lote do Contas a pagar (P7): o agendado
 * só existe na despesa em aberto.
 */
import { MAX_LOTE, resumoLote, type ResumoLote } from "@/lib/financeiro/acoes-lote";
import { SEM_CONTA_NO_LOTE } from "@/lib/financeiro/conta-obrigatoria";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";

export { MAX_LOTE };

export const ACOES_LOTE_EXTRATO = ["quitar", "abrir", "agendar", "desagendar", "data", "conta"] as const;
export type AcaoLoteExtrato = (typeof ACOES_LOTE_EXTRATO)[number];

export const ROTULO_LOTE_EXTRATO: Record<AcaoLoteExtrato, { rotulo: string; feito: [string, string] }> = {
  quitar: { rotulo: "Definir como quitado", feito: ["quitado", "quitados"] },
  abrir: { rotulo: "Definir como em aberto", feito: ["voltou para em aberto", "voltaram para em aberto"] },
  agendar: { rotulo: "Marcar como agendado", feito: ["agendado", "agendados"] },
  desagendar: { rotulo: "Desmarcar como agendado", feito: ["desmarcado", "desmarcados"] },
  data: { rotulo: "Alterar data prevista", feito: ["com data nova", "com data nova"] },
  conta: { rotulo: "Alterar conta", feito: ["com conta nova", "com conta nova"] },
};

/**
 * De que registro a linha veio, pelo prefixo do id (lib/financeiro/extrato e movimentos):
 *  - "ar-" conta a receber em aberto; "ap-" conta a pagar em aberto;
 *  - "r-" recebimento; "a-" conta recebida antiga (sem recebimento gravado); "p-" pagamento;
 *  - "ts-"/"te-" transferência; "si-" saldo inicial.
 */
export type AlvoLinha =
  | { tipo: "receber"; id: string }
  | { tipo: "pagar"; id: string }
  | { tipo: "recebimento"; id: string }
  | { tipo: "antiga"; id: string }
  | { tipo: "pagamento"; id: string }
  | { tipo: "transferencia"; id: string }
  | { tipo: "saldo"; id: string };

const PREFIXOS: [string, AlvoLinha["tipo"]][] = [
  ["ar-", "receber"], ["ap-", "pagar"], ["ts-", "transferencia"], ["te-", "transferencia"], ["si-", "saldo"],
  ["r-", "recebimento"], ["a-", "antiga"], ["p-", "pagamento"],
];

export function alvoDaLinha(linhaId: string): AlvoLinha | null {
  for (const [prefixo, tipo] of PREFIXOS) {
    if (linhaId.startsWith(prefixo)) {
      const id = linhaId.slice(prefixo.length);
      return id ? { tipo, id } : null;
    }
  }
  return null;
}

/** A linha é de Contas a receber (precisa da permissão de Contas a receber para mexer) */
export const ehDoReceber = (a: AlvoLinha) => a.tipo === "receber" || a.tipo === "recebimento" || a.tipo === "antiga";

/** A linha pode ser marcada: o saldo inicial não é lançamento */
export const linhaSelecionavel = (linhaId: string) => {
  const a = alvoDaLinha(linhaId);
  return !!a && a.tipo !== "saldo";
};

export const SEM_ACESSO_RECEBER = "Sem acesso a Contas a receber.";
export const MOTIVO_TRANSFERENCIA = "Transferência: altere pela própria transferência.";
export const SO_DESPESA_AGENDA = "Agendado só existe na despesa.";

/**
 * Por que a linha fica fora da ação (null = entra). Só olha o tipo da linha; a regra da conta (cancelada, com nota,
 * renegociada…) é a da lista dela, reavaliada no servidor.
 */
export function motivoForaDoLote(acao: AcaoLoteExtrato, linhaId: string, podeReceber: boolean): string | null {
  const a = alvoDaLinha(linhaId);
  if (!a || a.tipo === "saldo") return "Não é lançamento.";
  if (a.tipo === "transferencia") return MOTIVO_TRANSFERENCIA;
  if (ehDoReceber(a) && !podeReceber) return SEM_ACESSO_RECEBER;
  const emAberto = a.tipo === "receber" || a.tipo === "pagar";
  if (acao === "agendar" || acao === "desagendar") {
    if (ehDoReceber(a)) return SO_DESPESA_AGENDA;
    return emAberto ? null : "Já está quitado.";
  }
  if (acao === "quitar") return emAberto ? null : "Já está quitado.";
  if (acao === "data") return emAberto ? null : "Já está quitado: a data é a do dinheiro.";
  if (acao === "abrir") return emAberto ? "Já está em aberto." : null;
  // conta
  if (a.tipo === "antiga") return "Baixa antiga, sem o registro do recebimento: defina como em aberto e informe o recebimento de novo.";
  return null;
}

/**
 * Conta obrigatória ao quitar (pergunta 7, Edione): sem conta escolhida no lote, vale a de cada lançamento, e o que
 * não tem conta fica de fora, com o motivo (o mesmo do lote das listas). `contaDoLote` é a escolhida.
 */
export function motivoSemContaNoLote(linhaId: string, contaDaLinha: string | null | undefined, contaDoLote: string | null | undefined): string | null {
  if (contaDoLote || contaDaLinha) return null;
  const a = alvoDaLinha(linhaId);
  if (!a || (a.tipo !== "receber" && a.tipo !== "pagar")) return null;
  return SEM_CONTA_NO_LOTE[a.tipo];
}

/** As linhas marcadas que entram e as que ficam de fora, com o motivo (o mesmo resumo das listas) */
export function resumoLoteExtrato(
  acao: AcaoLoteExtrato,
  linhas: { id: string; numero: string; valor: number; contaBancariaId?: string | null }[],
  podeReceber: boolean,
  contaDoLote?: string | null,
): ResumoLote {
  return resumoLote(linhas.map((l) => {
    const motivo = motivoForaDoLote(acao, l.id, podeReceber)
      ?? (acao === "quitar" && l.contaBancariaId !== undefined ? motivoSemContaNoLote(l.id, l.contaBancariaId, contaDoLote) : null);
    return { id: l.id, numero: l.numero || "", motivo, saldo: l.valor };
  }));
}

/** Os ids de cada lista, na ordem em que vieram, sem repetir */
export function separarPorLista(linhaIds: string[]) {
  const g = { receber: [] as string[], pagar: [] as string[], recebimentos: [] as string[], antigas: [] as string[], pagamentos: [] as string[] };
  const vistos = new Set<string>();
  for (const linhaId of linhaIds) {
    if (vistos.has(linhaId)) continue;
    vistos.add(linhaId);
    const a = alvoDaLinha(linhaId);
    if (!a) continue;
    if (a.tipo === "receber") g.receber.push(a.id);
    else if (a.tipo === "pagar") g.pagar.push(a.id);
    else if (a.tipo === "recebimento") g.recebimentos.push(a.id);
    else if (a.tipo === "antiga") g.antigas.push(a.id);
    else if (a.tipo === "pagamento") g.pagamentos.push(a.id);
  }
  return g;
}

/** Validação do pedido (tela e rota), antes de tocar em qualquer registro */
export function motivoPedidoExtratoInvalido(acao: AcaoLoteExtrato, d: { data?: string | null; contaBancariaId?: string | null; motivo?: string | null }): string | null {
  const dia = /^\d{4}-\d{2}-\d{2}$/;
  const valida = (x?: string | null) => !!x && dia.test(x) && !Number.isNaN(new Date(`${x}T00:00:00Z`).getTime());
  if (acao === "quitar" && !valida(d.data)) return "Informe a data.";
  // D-14: a baixa não tem data futura (a mesma regra do Informar recebimento ou pagamento)
  if (acao === "quitar" && baixaFutura(d.data)) return msgBaixaFutura("Data da baixa");
  if (acao === "data" && !valida(d.data)) return "Informe a nova data prevista.";
  if (acao === "conta" && !d.contaBancariaId) return "Escolha a conta.";
  if (acao === "abrir" && (d.motivo ?? "").trim().length < 3) return "Informe o motivo.";
  return null;
}

/* ───────── Ações da linha (Ações ▾), na ordem do Conta Azul ───────── */
export type AcaoLinha = "editar" | "desfazer" | "comprovante" | "detalhes" | "clonar" | "excluir";
/** As ações que só leem: o que o perfil somente leitura (Contador) ainda vê no Ações ▾ da linha */
export const ACOES_DE_LEITURA: readonly AcaoLinha[] = ["comprovante", "detalhes"];

/**
 * As ações da linha de receita ou despesa, na ordem do Conta Azul (docs/financeiro/paridade-demais-telas.md, Parte 1):
 * Editar lançamento, Desfazer conciliação (só a conciliada), Ver comprovante (só o pagamento com comprovante), Ver
 * detalhes do lançamento, Clonar lançamento e Excluir lançamento (o lançamento sai de vez, com as
 * parcelas e o motivo). Cada uma leva ao fluxo que já existe. Sem a permissão da lista dela, nada.
 */
export function acoesDaLinha(linhaId: string, pode: { receber: boolean; pagar: boolean }, l: { conciliada?: boolean; comprovante?: boolean } = {}): AcaoLinha[] {
  const a = alvoDaLinha(linhaId);
  if (!a || a.tipo === "saldo" || a.tipo === "transferencia") return [];
  if (ehDoReceber(a) ? !pode.receber : !pode.pagar) return [];
  const acoes: AcaoLinha[] = ["editar"];
  if (l.conciliada) acoes.push("desfazer");
  if (l.comprovante && a.tipo === "pagamento") acoes.push("comprovante");
  acoes.push("detalhes", "clonar", "excluir");
  return acoes;
}

/**
 * Por que o Excluir lançamento da linha vem apagado (null = pode): o que já foi pago ou recebido não se exclui. Antes a
 * janela pedia o motivo e só então recusava.
 */
export function motivoNaoExclui(linhaId: string, conciliada?: boolean): string | null {
  const a = alvoDaLinha(linhaId);
  if (a?.tipo !== "pagamento" && a?.tipo !== "recebimento") return null;
  if (conciliada) return "Conciliado com o extrato do banco: use Desfazer conciliação.";
  return a.tipo === "pagamento" ? "Despesa paga: estorne o pagamento antes." : "Receita recebida: estorne o recebimento antes.";
}

/** Os endereços de cada ação, pela conta por trás da linha (a receita abre na lista dela; a despesa, na ficha) */
export function enderecosDaLinha(c: { lista: "receber" | "pagar"; id: string }, linhaId: string) {
  const id = encodeURIComponent(c.id);
  const a = alvoDaLinha(linhaId);
  return {
    detalhes: c.lista === "pagar" ? `/financeiro/contas-pagar/${id}` : `/financeiro/contas-receber?conta=${id}`,
    // A despesa tem a página de editar; a receita edita a partir do detalhe dela (o Editar da lista)
    editar: c.lista === "pagar" ? `/financeiro/contas-pagar/${id}/editar` : `/financeiro/contas-receber?conta=${id}`,
    clonar: c.lista === "pagar" ? `/financeiro/contas-pagar/nova?clonar=${id}` : `/financeiro/contas-receber/nova?clonar=${id}`,
    comprovante: a?.tipo === "pagamento" ? `/api/financeiro/extrato/comprovante?pagamento=${encodeURIComponent(a.id)}` : null,
  };
}

/** A conta (a receber ou a pagar) por trás da linha, para Editar e Excluir */
export function contaDaLinha(l: { id: string; contaId: string }): { lista: "receber" | "pagar"; id: string } | null {
  const a = alvoDaLinha(l.id);
  if (!a || a.tipo === "saldo" || a.tipo === "transferencia") return null;
  return { lista: ehDoReceber(a) ? "receber" : "pagar", id: l.contaId };
}

/** O que sai e o que fica, na exclusão de vários lançamentos */
export const MENSAGEM_EXCLUIR: Record<"receber" | "pagar", string> = {
  receber: "As receitas saem das listas e dos totais, com todas as parcelas. Com recebimento, boleto ou nota, a receita fica.",
  pagar: "As despesas saem das listas e dos totais, com todas as parcelas. Com pagamento ou nota, a despesa fica.",
};
