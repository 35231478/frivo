/**
 * Contas a Receber — gestão (regras puras, sem Prisma): de onde a conta veio, o que pode ser feito
 * com ela em cada situação (receber, cancelar, excluir, recibo) e quais campos ficam travados.
 * A tela usa estas regras para habilitar o menu ⋮ e o servidor usa as MESMAS para recusar.
 */
import { MSG_PAGO_PELO_BOLETO } from "@/lib/financeiro/perda-estorno";
import { emDuvida } from "@/lib/financeiro/boleto-pedido";
import { numeroFatura, rotuloMedicao } from "@/lib/faturamento/fatura";

export type OrigemConta = "MANUAL" | "MEDICAO" | "ORCAMENTO" | "CONTRATO" | "OBRA";

export interface ContaGestao {
  status: string;
  medicaoId?: string | null;
  orcamentoId?: string | null;
  contratoId?: string | null;
  /** O-4: a obra (o plano de recebimento da obra; a conta da medição da obra é "Medição") */
  projetoId?: string | null;
  boletoStatus?: string | null;
  /** O pedido de boleto que o banco ainda não resolveu (lib/financeiro/boleto-pedido) */
  boletoPedidoSituacao?: string | null;
  excluidaEm?: Date | string | null;
  /** Notas fiscais ligadas à conta (só o status importa; na parcela, as do lançamento) */
  notas?: { status: string }[];
  /** Baixa parcial: quanto já entrou */
  valorRecebido?: unknown;
  /** Parcela: o lançamento (conta PARCELADO) de onde ela saiu */
  lancamentoId?: string | null;
  /** Faz parte de uma RENEGOCIAÇÃO (a conta nova ou parcela dela): desfaz-se pelo "Desfazer renegociação" */
  renegociacao?: boolean;
  /** Receita avulsa com retenção na fonte: o valor da nota (o valor da conta é o líquido) */
  valorBruto?: unknown;
  /** Receita sem cliente (a entrada criada pela conciliação): informar o cliente pode mesmo depois de recebida */
  semCliente?: boolean;
}

/** Receita avulsa com retenção na fonte: o valor é o da nota menos as retenções gravadas */
export const MSG_VALOR_RETENCAO = "Receita com retenção na fonte: o valor é o da nota menos as retenções. Para mudar, cancele e lance de novo.";

export const MSG_VALOR_FATURA = "O valor vem da fatura. Para mudar, cancele a fatura e gere outra.";

/** Medição vem antes de contrato: a mensalidade aprovada é uma medição do contrato. */
export function origemDaConta(c: Pick<ContaGestao, "medicaoId" | "orcamentoId" | "contratoId" | "projetoId">): OrigemConta {
  if (c.medicaoId) return "MEDICAO";
  if (c.orcamentoId) return "ORCAMENTO";
  if (c.contratoId) return "CONTRATO";
  if (c.projetoId) return "OBRA";
  return "MANUAL";
}

export const ROTULO_ORIGEM: Record<OrigemConta, string> = {
  MANUAL: "Lançamento manual", MEDICAO: "Fatura", ORCAMENTO: "Orçamento", CONTRATO: "Contrato", OBRA: "Obra",
};

/** Nota fiscal que conta como "documento fiscal": em emissão ou autorizada (rejeitada/cancelada não). */
const STATUS_NOTA_VALIDA = new Set(["ENVIANDO", "PROCESSANDO", "CONCLUIDO"]);
export const temDocumentoFiscal = (notas: { status: string }[] = []) => notas.some((n) => STATUS_NOTA_VALIDA.has(n.status));

/** Os números das notas fiscais da conta ("1024, 1025"), só das que valem; null = sem nota */
export const numerosDasNotas = (notas: { status: string; numero?: string | null }[] = []): string | null =>
  notas.filter((n) => STATUS_NOTA_VALIDA.has(n.status) && n.numero).map((n) => n.numero).join(", ") || null;

/**
 * O "NF N" da linha da lista, como o "Venda N / NF" das parcelas do Conta Azul: o número da nota que vale (emitindo ou
 * autorizada). Sem nota válida com número: null (a rejeitada e a cancelada não aparecem na linha; ficam no detalhe).
 */
export function numeroNotaDaLista(notas: { status: string; numero?: string | null }[] = []): string | null {
  return notas.find((n) => STATUS_NOTA_VALIDA.has(n.status) && n.numero)?.numero ?? null;
}

const quitada = (s: string) => s === "RECEBIDO" || s === "CANCELADO";
const temRecebimento = (c: ContaGestao) => Number(c.valorRecebido ?? 0) > 0;
const MSG_EXCLUIR_PARCELADA = "Conta parcelada: exclua pelo detalhe do lançamento.";
const MSG_EXCLUIR_PARCELA = "Parcela: exclua o lançamento parcelado inteiro ou use Cancelar.";
const MSG_PARCELADA = "Conta parcelada: as ações ficam em cada parcela.";
const MSG_PERDA = "Conta em perda: reverta a perda antes.";
export const MSG_RENEGOCIADA = "Conta renegociada: desfaça a renegociação antes.";
export const MSG_RENEGOCIACAO = "Renegociação: use “Desfazer renegociação”.";
const boletoAtivo = (b?: string | null) => b === "EMITIDO";

export const MSG_EXCLUIR_PEDIDO = "O banco ainda não confirmou o boleto desta conta. Procure no banco antes de excluir.";
export const MSG_EXCLUIR_NOTA = "Conta com nota fiscal: use Cancelar.";

/**
 * Excluir (lógico) só a conta MANUAL sem documento fiscal. Conta de medição, orçamento ou contrato
 * tem lastro (valor legal/comercial): fica e pode ser cancelada.
 */
export function motivoNaoExcluir(c: ContaGestao): string | null {
  if (c.excluidaEm) return "Esta conta já foi excluída.";
  // O lançamento parcelado sai inteiro, com as parcelas (lib/financeiro/excluir-lancamento); aqui, só a conta avulsa
  if (c.status === "PARCELADO") return MSG_EXCLUIR_PARCELADA;
  if (c.status === "PERDA") return MSG_PERDA;
  if (c.status === "RENEGOCIADO") return MSG_RENEGOCIADA;
  if (c.renegociacao) return MSG_RENEGOCIACAO;
  if (c.lancamentoId) return MSG_EXCLUIR_PARCELA;
  if (temRecebimento(c)) return c.boletoStatus === "PAGO" ? MSG_PAGO_PELO_BOLETO : "Já tem recebimento: estorne antes de excluir.";
  if (temDocumentoFiscal(c.notas)) return MSG_EXCLUIR_NOTA;
  const origem = origemDaConta(c);
  if (origem === "MEDICAO") return "Conta de fatura: use Cancelar.";
  if (origem === "ORCAMENTO") return "Conta de orçamento aprovado: use Cancelar.";
  if (origem === "CONTRATO") return "Conta de contrato: use Cancelar.";
  if (boletoAtivo(c.boletoStatus)) return "Cancele o boleto antes de excluir.";
  if (emDuvida(c.boletoPedidoSituacao)) return MSG_EXCLUIR_PEDIDO;
  return null;
}

export function motivoNaoCancelar(c: ContaGestao): string | null {
  if (c.excluidaEm) return "Esta conta foi excluída.";
  if (c.status === "CANCELADO") return "Esta conta já está cancelada.";
  if (c.status === "RECEBIDO") return c.boletoStatus === "PAGO" ? MSG_PAGO_PELO_BOLETO : "Conta recebida: estorne o recebimento antes de cancelar.";
  if (c.status === "PARCELADO") return MSG_PARCELADA;
  if (c.status === "PERDA") return MSG_PERDA;
  if (c.status === "RENEGOCIADO") return MSG_RENEGOCIADA;
  if (c.renegociacao) return MSG_RENEGOCIACAO;
  if (temRecebimento(c)) return "Já tem recebimento parcial: estorne antes de cancelar.";
  if (boletoAtivo(c.boletoStatus)) return "Cancele o boleto antes: o cliente ainda consegue pagá-lo.";
  return null;
}

export function motivoNaoReceber(c: ContaGestao): string | null {
  if (c.excluidaEm) return "Esta conta foi excluída.";
  if (c.status === "RECEBIDO") return "Esta conta já foi recebida. Atualize a página.";
  if (c.status === "CANCELADO") return "Conta cancelada não recebe baixa.";
  if (c.status === "PARCELADO") return "Conta parcelada: informe o recebimento em cada parcela.";
  if (c.status === "PERDA") return "Conta em perda: use \"Reverter perda\" para registrar o que o cliente pagou.";
  if (c.status === "RENEGOCIADO") return "Conta renegociada: receba pelas parcelas da renegociação.";
  return null;
}

export const motivoNaoRecibo = (c: ContaGestao): string | null =>
  c.status === "RECEBIDO" ? null : "O recibo sai depois de informar o recebimento.";

/**
 * Campos que não mudam mais (null = livre):
 *  - recebida/cancelada: valor e vencimento ficam como estão;
 *  - nota fiscal emitida: o valor é o da nota, com ou sem boleto;
 *  - boleto emitido: o banco já tem valor e vencimento (cancele o boleto para mudar).
 */
export const MSG_VENCIMENTO_BOLETO = "Boleto emitido: mude o vencimento na janela do boleto.";

export function travasDaConta(c: ContaGestao): { valor: string | null; vencimento: string | null } {
  if (c.status === "PARCELADO") return { valor: MSG_PARCELADA, vencimento: MSG_PARCELADA };
  if (c.status === "PERDA") return { valor: MSG_PERDA, vencimento: MSG_PERDA };
  if (c.status === "RENEGOCIADO") return { valor: MSG_RENEGOCIADA, vencimento: MSG_RENEGOCIADA };
  if (quitada(c.status)) {
    const m = c.status === "RECEBIDO" ? "Conta recebida." : "Conta cancelada.";
    return { valor: m, vencimento: m };
  }
  const valor = travaDoValor(c);
  // O vencimento muda no banco, pela janela do boleto; o valor, só cancelando o boleto, e só quando nada mais o prende:
  // cancelar o boleto não tem volta, e com a nota emitida (ou a parcela) o valor continuaria preso depois dele
  if (boletoAtivo(c.boletoStatus)) return { valor: valor ?? "Boleto emitido: cancele o boleto para mudar.", vencimento: MSG_VENCIMENTO_BOLETO };
  return { valor, vencimento: null };
}

/** O que prende o valor da conta em aberto, fora o boleto */
function travaDoValor(c: ContaGestao): string | null {
  if (temRecebimento(c)) return "Já tem recebimento: o valor não muda.";
  if (c.lancamentoId) return "Parcela: o valor vem do parcelamento.";
  if (c.renegociacao) return "Renegociação: o valor vem das contas renegociadas.";
  if (c.valorBruto != null) return MSG_VALOR_RETENCAO;
  // 37ª volta: a cobrança valia uma coisa e a fatura (e a nota que sai dela), outra. Como a parcela da venda no Conta Azul
  if (c.medicaoId) return MSG_VALOR_FATURA;
  return temDocumentoFiscal(c.notas) ? "Valor da nota fiscal emitida." : null;
}

/**
 * A conta e a forma da recebida são as da baixa: trocar só no lançamento dizia "atualizada" e o dinheiro continuava na
 * conta errada (Extrato, saldo e fluxo). O caminho é estornar e informar de novo, com o rastro das duas baixas.
 */
export const MSG_TROCAR_CONTA_DA_BAIXA = "Para trocar a conta ou a forma, estorne o recebimento e informe de novo.";
export const travaDaBaixa = (c: { status: string }): string | null => (c.status === "RECEBIDO" ? MSG_TROCAR_CONTA_DA_BAIXA : null);

/* ───────── Repetir lançamento (PR 4): editar e cancelar com alcance ───────── */

/**
 * Editar ou cancelar uma ocorrência da repetição pergunta o alcance (docs/contas-receber/proposta.md, 1.4): só esta, ou
 * esta e as próximas em aberto. As datas nunca vão junto: cada ocorrência tem o vencimento e a competência dela.
 */
export const ALCANCES = ["esta", "proximas"] as const;
export type Alcance = (typeof ALCANCES)[number];
export const ROTULO_ALCANCE: Record<Alcance, string> = {
  esta: "Só esta",
  proximas: "Esta e as próximas em aberto",
};

/**
 * A ocorrência que "esta e as próximas" alcança: em aberto, sem recebimento, sem boleto emitido e sem nota fiscal (as
 * travas de sempre). Conta recebida nunca muda; cancelada, em perda ou renegociada também não.
 */
export const ocorrenciaEmAberto = (c: ContaGestao): boolean => !travasDaConta(c).valor && !motivoNaoCancelar(c);

/** Cliente só muda na conta manual sem boleto nem nota (nas outras, ele vem da origem). */
export function motivoNaoTrocarCliente(c: ContaGestao): string | null {
  if (c.semCliente && origemDaConta(c) === "MANUAL" && c.status !== "CANCELADO") return null;
  if (c.lancamentoId || c.status === "PARCELADO") return "O cliente vem do lançamento parcelado.";
  if (origemDaConta(c) !== "MANUAL") return "O cliente vem da origem da conta.";
  if (boletoAtivo(c.boletoStatus)) return "Boleto emitido para este cliente: cancele o boleto para trocar.";
  if (temDocumentoFiscal(c.notas)) return "Nota fiscal emitida para este cliente.";
  if (c.status === "PERDA") return MSG_PERDA;
  if (c.status === "RENEGOCIADO") return MSG_RENEGOCIADA;
  if (c.renegociacao) return "O cliente vem das contas renegociadas.";
  if (quitada(c.status)) return c.status === "RECEBIDO" ? "Conta recebida." : "Conta cancelada.";
  return null;
}

export interface AlteracaoConta {
  cliente?: string | null; descricao?: string; valor?: number; dataVencimento?: string | null; formaPagamento?: string | null;
  categoria?: string | null; centroCusto?: string | null; contaBancaria?: string | null; observacao?: string | null;
  dataCompetencia?: string | null; codigoReferencia?: string | null; nsu?: string | null;
  /** PR 6: a data em que o cliente disse que paga */
  previsaoRecebimento?: string | null;
}

const ROTULO_CAMPO: Record<keyof AlteracaoConta, string> = {
  cliente: "Cliente", descricao: "Descrição", valor: "Valor", dataVencimento: "Vencimento", formaPagamento: "Forma de pagamento",
  categoria: "Categoria", centroCusto: "Centro de custo", contaBancaria: "Conta bancária", observacao: "Observações",
  dataCompetencia: "Competência", codigoReferencia: "Código de referência", nsu: "NSU", previsaoRecebimento: "Previsão de recebimento",
};
const DATAS: (keyof AlteracaoConta)[] = ["dataVencimento", "dataCompetencia", "previsaoRecebimento"];
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dia = (v: string) => v.slice(0, 10).split("-").reverse().join("/");
const mostrar = (k: keyof AlteracaoConta, v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : k === "valor" ? brl(Number(v)) : DATAS.includes(k) ? dia(String(v)) : String(v);

/** Texto do evento "Editada": só o que mudou, no formato "Campo: antes → depois" (descrição e observações: só "alterada(s)"). */
export function descreverAlteracoes(antes: AlteracaoConta, depois: AlteracaoConta): string {
  const partes: string[] = [];
  for (const k of Object.keys(ROTULO_CAMPO) as (keyof AlteracaoConta)[]) {
    if (!(k in depois)) continue;
    const a = antes[k] ?? null, d = depois[k] ?? null;
    const igual = k === "valor" ? Number(a) === Number(d) : DATAS.includes(k) ? String(a ?? "").slice(0, 10) === String(d ?? "").slice(0, 10) : (a ?? "") === (d ?? "");
    if (igual) continue;
    partes.push(k === "observacao" ? `${ROTULO_CAMPO[k]} alteradas` : k === "descricao" ? `${ROTULO_CAMPO[k]} alterada` : `${ROTULO_CAMPO[k]}: ${mostrar(k, a)} → ${mostrar(k, d)}`);
  }
  return partes.join("; ");
}

export const ROTULO_EVENTO_CR: Record<string, string> = {
  CRIADA: "Criada", EDITADA: "Editada", RECEBIDA: "Recebimento informado", CANCELADA: "Cancelada", DESCANCELADA: "Reaberta", EXCLUIDA: "Excluída",
  BOLETO_EMITIDO: "Boleto emitido", BOLETO_CANCELADO: "Boleto cancelado", BOLETO_PAGO_ENCERRADA: "Boleto pago no banco, sem baixa", BOLETO_VENCIMENTO: "Vencimento do boleto alterado", COBRANCA_ENVIADA: "Cobrança enviada", CONFIRMACAO_ENVIADA: "Confirmação de pagamento enviada",
  COBRANCA_DEVOLVIDA: "E-mail devolvido",
  FATURADA: "Faturada", LIBERADA_SEM_NOTA: "Liberada sem a nota fiscal", REABERTA: "Voltou a ser previsão", RETENCOES: "Retenções",
  PARCELADA: "Parcelada", RECEBIMENTO_PARCIAL: "Recebimento parcial", TARIFA_LANCADA: "Tarifa do banco lançada", TARIFA_RETIRADA: "Tarifa do banco retirada", REAJUSTADA: "Parcelas reajustadas",
  PERDA: "Marcada como perda", PERDA_REVERTIDA: "Perda revertida", ESTORNADA: "Recebimento estornado",
  RENEGOCIADA: "Renegociada", RENEGOCIACAO: "Renegociação", RENEGOCIACAO_DESFEITA: "Renegociação desfeita",
  // A régua tentou e não saiu (vem de cobranca_lembretes, não de conta_receber_eventos)
  LEMBRETE_NAO_ENVIADO: "Lembrete não enviado",
  // PR 5: os anexos da conta (o detalhe é o nome do arquivo)
  ANEXO_ADICIONADO: "Anexo adicionado", ANEXO_REMOVIDO: "Anexo removido",
};

/**
 * DOC-62: a descrição no recibo sem o nome do pagador no fim ("Contrato de manutenção — Clínica Vitta" vira
 * "Contrato de manutenção"): o recibo já diz de quem recebeu. Só tira quando o nome é o fim exato, depois de "—", "-"
 * ou "·"; a descrição que é só o nome fica como está.
 */
export function descricaoSemPagador(descricao: string, nomes: (string | null | undefined)[]): string {
  const d = descricao.trim();
  for (const nome of nomes) {
    const n = (nome ?? "").trim();
    if (!n) continue;
    const m = d.match(/^(.*\S)\s*[—–·-]\s*(.+)$/);
    if (m && m[2].trim().toLocaleLowerCase("pt-BR") === n.toLocaleLowerCase("pt-BR")) return m[1];
  }
  return d;
}

/** Valor por extenso (reais e centavos) para o recibo. Até 999.999.999,99. */
export function valorPorExtenso(valor: number): string {
  const U = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze",
    "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
  const D = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const C = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
  const ate999 = (n: number): string => {
    if (n === 100) return "cem";
    const c = Math.floor(n / 100), r = n % 100;
    const dez = r < 20 ? U[r] : [D[Math.floor(r / 10)], U[r % 10]].filter(Boolean).join(" e ");
    return [C[c], dez].filter(Boolean).join(" e ");
  };
  const total = Math.round(Math.abs(valor) * 100);
  const inteiro = Math.floor(total / 100), centavos = total % 100;
  const mi = Math.floor(inteiro / 1_000_000), mil = Math.floor((inteiro % 1_000_000) / 1000), resto = inteiro % 1000;
  const grupos: { texto: string; valor: number }[] = [];
  if (mi) grupos.push({ texto: `${ate999(mi)} ${mi === 1 ? "milhão" : "milhões"}`, valor: mi });
  if (mil) grupos.push({ texto: mil === 1 ? "mil" : `${ate999(mil)} mil`, valor: mil });
  if (resto) grupos.push({ texto: ate999(resto), valor: resto });
  // "e" antes do último grupo quando ele é < 100 ou centena redonda (mil e cem; dois milhões e quinhentos mil)
  const ultimo = grupos[grupos.length - 1];
  let reais = grupos.length > 1 && (ultimo.valor < 100 || ultimo.valor % 100 === 0)
    ? `${grupos.slice(0, -1).map((g) => g.texto).join(" ")} e ${ultimo.texto}`
    : grupos.map((g) => g.texto).join(" ");
  if (inteiro) reais += `${mi && !mil && !resto ? " de" : ""} ${inteiro === 1 ? "real" : "reais"}`;
  const cents = centavos ? `${ate999(centavos)} ${centavos === 1 ? "centavo" : "centavos"}` : "";
  if (!inteiro && !centavos) return "zero real";
  return [reais, cents].filter(Boolean).join(" e ");
}

/** Links das origens (mesmas rotas das telas de cada uma). */
export const hrefOrcamento = (id: string) => `/orcamentos/${id}`;
export const hrefMedicao = (id: string) => `/financeiro/faturas/${id}`;
export const hrefContrato = (id: string) => `/contratos/${id}`;
export const hrefObra = (id: string) => `/projetos/${id}?aba=financeiro`;
/** O-4 (PR C): a medição da obra, aberta na aba Medições */
export const hrefMedicaoObra = (projetoId: string, medicaoId: string) => `/projetos/${projetoId}?aba=medicoes&medicao=${medicaoId}`;
export const hrefOs = (id: string) => `/ordens/${id}`;
/** A fatura avulsa ("Faturar") abre a mesma tela da medição, com o breadcrumb "Faturas" */
export const hrefFatura = (id: string) => `/financeiro/faturas/${id}`;
/** Abre a conta direto na gaveta de detalhes da lista de Contas a Receber. */
export const hrefContaReceber = (id: string) => `/financeiro/contas-receber?conta=${id}`;

/** Origem em uma linha, com link: "Orçamento ORC-…", "Medição MED-…", "Contrato CT-…" (manual = null). */
export function origemComLink(c: {
  medicaoId?: string | null; orcamentoId?: string | null; contratoId?: string | null;
  medicaoNumero?: string | null; orcamentoCodigo?: string | null; contratoNumero?: string | null;
  /** O-4: a obra (plano de recebimento): "Obra OBR-N" */
  projetoId?: string | null; projetoNumero?: string | null;
  /** O-4 (PR C): a medição da obra ("Medição 3 · Obra OBR-N", abre a medição) ou a liberação da retenção */
  projetoMedicaoId?: string | null; projetoMedicaoNumero?: number | null; projetoRetencao?: boolean | null;
  /** Fatura avulsa ("Faturar"): aparece como "Fatura 2026-0012" */
  medicaoAvulsa?: boolean | null;
}): { rotulo: string; href: string } | null {
  // Faturar o mês (PR2): a medição do contrato, a do Faturar o mês e a do Faturar da origem são todas faturas
  if (c.medicaoId) return { rotulo: c.medicaoNumero ? `Fatura ${numeroFatura(c.medicaoNumero)}` : "Fatura", href: hrefFatura(c.medicaoId) };
  if (c.orcamentoId) return { rotulo: `Orçamento ${c.orcamentoCodigo ?? ""}`.trim(), href: hrefOrcamento(c.orcamentoId) };
  if (c.contratoId) return { rotulo: `Contrato ${c.contratoNumero ?? ""}`.trim(), href: hrefContrato(c.contratoId) };
  if (c.projetoId && c.projetoMedicaoId) return { rotulo: `Medição${c.projetoMedicaoNumero ? ` ${c.projetoMedicaoNumero}` : ""} · Obra ${c.projetoNumero ?? ""}`.trim(), href: hrefMedicaoObra(c.projetoId, c.projetoMedicaoId) };
  if (c.projetoId && c.projetoRetencao) return { rotulo: `Retenção · Obra ${c.projetoNumero ?? ""}`.trim(), href: `/projetos/${c.projetoId}?aba=medicoes` };
  if (c.projetoId) return { rotulo: `Obra ${c.projetoNumero ?? ""}`.trim(), href: hrefObra(c.projetoId) };
  return null;
}
