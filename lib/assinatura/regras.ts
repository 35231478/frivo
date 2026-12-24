/**
 * Assinatura do Frivo (o Frivo cobrando as empresas pelo Asaas): as regras PURAS, sem banco e sem rede, que valem no
 * servidor, no middleware (Edge) e na tela.
 *
 * O que decide o acesso da empresa (estadoDoAcesso):
 *  - sem assinatura: uso livre, como sempre foi (nenhuma empresa que já existe muda por este PR);
 *  - isenta (ex.: a Termofrio, empresa da casa): uso livre;
 *  - teste grátis: uso normal até o último dia do teste (testeAte, um dia civil);
 *  - em dia: nenhuma fatura vencida em aberto;
 *  - em atraso, até CARENCIA_DIAS dias: uso normal com aviso no topo (carência);
 *  - em atraso, depois da carência: SOMENTE LEITURA. Tudo continua visível e exportável; só gravar é recusado, menos o
 *    que é da própria conta e a tela de assinatura, para pagar. Nada é apagado, de ninguém, em fase nenhuma.
 *
 * "Em atraso" conta do dia seguinte ao vencimento da fatura em aberto mais antiga. O teste que acabou sem assinatura
 * conta igual, do dia seguinte ao último dia do teste. Pagou: volta ao normal no aviso do Asaas, sem esperar nada.
 */
import { lerNota, type NotaLida } from "@/lib/assinatura/nota-regras";
import { diasAteDiaCivil } from "@/lib/fuso";

/** No máximo 2 planos (decisão do Edione, 22/12). Nome, valor e dias de teste ficam com o dono do Frivo. */
export const MAX_PLANOS = 2;

/**
 * Dias de carência depois do vencimento, com uso normal e aviso, antes do somente leitura. PROPOSTA (o Edione pode
 * trocar): 7 dias. A fatura que vence dia 5 fica em aviso de 6 a 12 e o sistema fica somente leitura no dia 13.
 */
export const CARENCIA_DIAS = 7;

/** Dias de teste aceitos no cadastro do plano (0 = o plano não tem teste grátis). */
export const MAX_DIAS_TESTE = 120;

/** Até quantos dias antes do fim do teste a faixa do topo lembra de escolher o plano. */
export const AVISO_FIM_DO_TESTE_DIAS = 7;
/** Os dias (faltando, hoje conta) em que sai o aviso do fim do teste por e-mail (o aviso no sistema aparece todos os dias). */
export const DIAS_AVISO_FIM_DO_TESTE = [7, 3, 1] as const;

export const FORMAS_PAGAMENTO = ["CARTAO", "PIX", "BOLETO"] as const;
export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number];

export const ROTULO_FORMA: Record<FormaPagamento, string> = { CARTAO: "Cartão de crédito", PIX: "Pix", BOLETO: "Boleto" };

/** A forma no Asaas (billingType da assinatura). */
export const BILLING_TYPE: Record<FormaPagamento, "CREDIT_CARD" | "PIX" | "BOLETO"> = { CARTAO: "CREDIT_CARD", PIX: "PIX", BOLETO: "BOLETO" };

export function formaDoBillingType(b: unknown): FormaPagamento | null {
  if (b === "CREDIT_CARD") return "CARTAO";
  if (b === "PIX") return "PIX";
  if (b === "BOLETO") return "BOLETO";
  return null;
}

// CANCELADA: a cobrança parou no Asaas; a empresa usa até `acessoAte` (o fim do mês pago) e depois fica em somente leitura
export const SITUACOES_ASSINATURA = ["TESTE", "ATIVA", "ISENTA", "CANCELADA"] as const;
export type SituacaoAssinatura = (typeof SITUACOES_ASSINATURA)[number];

export const SITUACOES_COBRANCA = ["PENDENTE", "PAGA", "VENCIDA", "ESTORNADA", "CANCELADA"] as const;
export type SituacaoCobranca = (typeof SITUACOES_COBRANCA)[number];

export const ROTULO_COBRANCA: Record<SituacaoCobranca, string> = {
  PENDENTE: "A vencer", PAGA: "Paga", VENCIDA: "Vencida", ESTORNADA: "Estornada", CANCELADA: "Cancelada",
};

/** Fatura em aberto: conta para o atraso. Estornada e cancelada não contam (não há o que pagar nelas). */
export const emAberto = (s: string) => s === "PENDENTE" || s === "VENCIDA";

/* ───────────────────────── O acesso da empresa ───────────────────────── */

export type FaseAcesso = "SEM_ASSINATURA" | "ISENTA" | "TESTE" | "EM_DIA" | "CARENCIA" | "LEITURA";

export interface AssinaturaParaAcesso {
  situacao: string;
  /** Último dia do teste grátis (dia civil). */
  testeAte: Date | string | null;
  /** Já pagou alguma fatura (o primeiro pagamento encerra o teste de vez). */
  pagou: boolean;
  /** Cancelada: o último dia de uso normal (o fim do mês pago). */
  acessoAte?: Date | string | null;
}

export interface EstadoDoAcesso {
  fase: FaseAcesso;
  /** Dia civil a partir do qual conta o atraso (o vencimento em aberto mais antigo, ou o último dia do teste). */
  pendenteDesde: string | null;
  /** Dias de atraso (0 sem atraso). */
  diasAtraso: number;
  /** Dias que ainda restam de teste (hoje conta), só na fase TESTE. */
  diasDeTeste: number | null;
  /** Dias de carência que restam antes do somente leitura (hoje conta), só na fase CARENCIA. */
  diasAteLeitura: number | null;
  /** O vencimento da fatura vencida mais antiga; null = assinou depois do teste e a 1ª fatura ainda não venceu. Só na CARENCIA. */
  faturaVencidaEm?: string | null;
  /** Somente leitura porque o teste acabou sem assinatura (e não por fatura em atraso). */
  testeAcabou?: boolean;
  /** Somente leitura porque a assinatura foi cancelada (e o mês pago acabou). */
  cancelada?: boolean;
}

const chave = (d: Date | string) => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

/**
 * A fase do acesso agora. `vencimentosEmAberto` = os vencimentos (dia civil) das faturas em aberto (PENDENTE ou VENCIDA),
 * em qualquer ordem. Não depende do que o Asaas disse ser "vencida": o atraso é contado aqui, pelo calendário de Brasília.
 */
export function estadoDoAcesso(a: AssinaturaParaAcesso | null, vencimentosEmAberto: (Date | string)[], agora: Date = new Date()): EstadoDoAcesso {
  const base = { pendenteDesde: null, diasAtraso: 0, diasDeTeste: null, diasAteLeitura: null };
  if (!a) return { fase: "SEM_ASSINATURA", ...base };
  if (a.situacao === "ISENTA") return { fase: "ISENTA", ...base };
  // Cancelada: nada mais a pagar (as faturas em aberto foram canceladas); usa até o fim do mês pago, depois só leitura
  if (a.situacao === "CANCELADA") {
    const resta = a.acessoAte ? diasAteDiaCivil(a.acessoAte, agora) : null;
    if (resta !== null && resta >= 0) return { fase: "EM_DIA", ...base };
    return { ...base, fase: "LEITURA", pendenteDesde: a.acessoAte ? chave(a.acessoAte) : null, diasAtraso: resta === null ? 0 : -resta, cancelada: true };
  }

  const datas: string[] = [];
  for (const v of vencimentosEmAberto) {
    const d = diasAteDiaCivil(v, agora);
    if (d !== null && d < 0) datas.push(chave(v));
  }
  const diasTeste = a.testeAte ? diasAteDiaCivil(a.testeAte, agora) : null;
  // O teste acabou e a empresa não assinou: somente leitura (e exportação) no dia seguinte ao último dia, sem carência.
  // Os avisos de 7, 3 e 1 dia antes são o prazo. Nada é apagado; assinar devolve o uso (a 1ª fatura tem a carência)
  if (a.situacao === "TESTE" && a.testeAte && diasTeste !== null && diasTeste < 0) {
    return { ...base, fase: "LEITURA", pendenteDesde: chave(a.testeAte), diasAtraso: -diasTeste, testeAcabou: true };
  }
  // O teste que acabou sem nenhum pagamento: o atraso conta do dia seguinte ao último dia do teste. Assinar sem pagar não
  // zera o atraso (a 1ª fatura vence no último dia do teste, ou no dia em que assinou, se o teste já tinha acabado)
  const faturaVencidaEm = [...datas].sort()[0] ?? null;
  if (!a.pagou && a.testeAte && diasTeste !== null && diasTeste < 0) datas.push(chave(a.testeAte));
  datas.sort();
  const pendenteDesde = datas[0] ?? null;
  if (!pendenteDesde) {
    // Pagou a 1ª fatura antes do fim do teste: já é pagante (o teste acabou para ela). Quem já pagou um dia, cancelou e
    // ganhou outro teste (situação TESTE, sem assinatura) está no teste de novo
    if ((a.situacao === "TESTE" || !a.pagou) && diasTeste !== null && diasTeste >= 0) return { ...base, fase: "TESTE", diasDeTeste: diasTeste + 1 };
    return { fase: "EM_DIA", ...base };
  }
  const diasAtraso = -(diasAteDiaCivil(pendenteDesde, agora) ?? 0);
  if (diasAtraso <= CARENCIA_DIAS) {
    return { ...base, fase: "CARENCIA", pendenteDesde, diasAtraso, diasAteLeitura: CARENCIA_DIAS - diasAtraso + 1, faturaVencidaEm };
  }
  return { ...base, fase: "LEITURA", pendenteDesde, diasAtraso };
}

/** A empresa está em somente leitura por falta de pagamento? */
export const acessoBloqueado = (e: Pick<EstadoDoAcesso, "fase">) => e.fase === "LEITURA";

/* ───────────────────────── O plano ───────────────────────── */

export interface PlanoTela {
  id: string;
  ordem: number;
  nome: string;
  /** Centavos por mês; null = a definir (o plano ainda não pode ser contratado). */
  valorCentavos: number | null;
  diasTeste: number;
  ativo: boolean;
  /** O que o plano inclui, em uma frase. */
  descricao: string | null;
  /** Técnicos ativos e usuários de escritório ativos; null = sem limite (ou a preencher). */
  limiteTecnicos: number | null;
  limiteUsuariosEscritorio: number | null;
  frivoIa: boolean;
  licitacoes: boolean;
  /** Pedidos à Frivo IA feitos pela pessoa durante o teste grátis (o resumo automático da OS não conta); null = sem limite. */
  limiteIaTeste: number | null;
}

/** Os campos do plano que a tela do dono grava (lerPlano). */
export type DadosPlano = Omit<PlanoTela, "id" | "ordem">;

/** O plano pode ser contratado (ou testado)? Ativo e com o valor definido. */
export const planoContratavel = (p: Pick<PlanoTela, "ativo" | "valorCentavos">) => p.ativo && p.valorCentavos !== null && p.valorCentavos > 0;

export type ErrosPlano = Partial<Record<"nome" | "valor" | "diasTeste" | "descricao" | "limiteTecnicos" | "limiteUsuariosEscritorio" | "limiteIaTeste", string>>;

/** Um limite: vazio = sem limite (null); senão um inteiro de 1 a 100.000. NaN = inválido. */
export function limiteDoTexto(t: unknown): number | null {
  if (t === null || t === undefined || String(t).trim() === "") return null;
  const n = Number(String(t).trim());
  return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : NaN;
}

/** "149,90", "149.90", "1.149,90", "R$ 149" → centavos. Vazio → null (a definir). Inválido → NaN. */
export function centavosDoTexto(t: unknown): number | null {
  if (t === null || t === undefined) return null;
  if (typeof t === "number") return Number.isFinite(t) ? Math.round(t * 100) : NaN;
  const s = String(t).replace(/R\$\s?/i, "").trim();
  if (!s) return null;
  const normal = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return NaN;
  return Math.round(Number(normal) * 100);
}

/** Lê o cadastro do plano vindo da tela do dono do Frivo. */
export function lerPlano(corpo: unknown): { ok: true; dados: DadosPlano } | { ok: false; erros: ErrosPlano } {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const erros: ErrosPlano = {};
  const nome = String(c.nome ?? "").trim();
  if (nome.length < 2) erros.nome = "Informe o nome do plano.";
  else if (nome.length > 60) erros.nome = "Use até 60 caracteres.";
  const valorCentavos = centavosDoTexto(c.valor);
  if (valorCentavos !== null && (!Number.isFinite(valorCentavos) || valorCentavos <= 0)) erros.valor = "Informe o valor por mês, como 149,90, ou deixe vazio.";
  else if (valorCentavos !== null && valorCentavos > 100_000_00) erros.valor = "Valor acima do permitido.";
  const diasTeste = Number(c.diasTeste ?? 0);
  if (!Number.isInteger(diasTeste) || diasTeste < 0 || diasTeste > MAX_DIAS_TESTE) erros.diasTeste = `De 0 a ${MAX_DIAS_TESTE} dias.`;
  const descricao = String(c.descricao ?? "").trim().replace(/\s+/g, " ");
  if (descricao.length > 300) erros.descricao = "Use até 300 caracteres.";
  const limites = { limiteTecnicos: limiteDoTexto(c.limiteTecnicos), limiteUsuariosEscritorio: limiteDoTexto(c.limiteUsuariosEscritorio), limiteIaTeste: limiteDoTexto(c.limiteIaTeste) };
  for (const [k, v] of Object.entries(limites)) if (Number.isNaN(v)) erros[k as keyof ErrosPlano] = "Um número inteiro, ou vazio para ilimitado.";
  if (Object.keys(erros).length) return { ok: false, erros };
  return {
    ok: true,
    dados: { nome, valorCentavos, diasTeste, ativo: c.ativo !== false, descricao: descricao || null, ...limites, frivoIa: c.frivoIa === true, licitacoes: c.licitacoes === true },
  };
}

/* ───────────────────────── Os avisos do Asaas ───────────────────────── */

/** A situação da fatura pelo status da cobrança no Asaas. */
export function situacaoDoStatus(status: unknown): SituacaoCobranca | null {
  switch (status) {
    case "PENDING": case "AWAITING_RISK_ANALYSIS": return "PENDENTE";
    // DUNNING_RECEIVED = recuperada: o cliente pagou a cobrança negativada
    case "CONFIRMED": case "RECEIVED": case "RECEIVED_IN_CASH": case "DUNNING_RECEIVED": return "PAGA";
    case "OVERDUE": case "DUNNING_REQUESTED": return "VENCIDA";
    case "REFUNDED": case "REFUND_REQUESTED": case "REFUND_IN_PROGRESS":
    case "CHARGEBACK_REQUESTED": case "CHARGEBACK_DISPUTE": case "AWAITING_CHARGEBACK_REVERSAL": return "ESTORNADA";
    default: return null;
  }
}

/** A situação que o aviso traz: removida vira CANCELADA; o resto, pelo status da cobrança que vem junto. */
export function situacaoDoAviso(evento: string, statusDaCobranca: unknown, removida = false): SituacaoCobranca | null {
  if (evento === "PAYMENT_DELETED" || removida) return "CANCELADA";
  return situacaoDoStatus(statusDaCobranca);
}

/**
 * Aviso fora de ordem: o Asaas pode entregar "atualizada" (ainda PENDING) depois de "recebida". Fatura PAGA só sai de
 * PAGA por estorno ou cancelamento; um status de "ainda não paga" que chega depois é antigo e não desfaz o pagamento.
 *
 * `desfeito`: o recebimento em dinheiro que o dono desfez no Asaas (PAYMENT_RECEIVED_IN_CASH_UNDONE) volta a ficar em aberto.
 */
export function proximaSituacao(atual: string, nova: SituacaoCobranca, desfeito = false): SituacaoCobranca {
  if (!desfeito && atual === "PAGA" && (nova === "PENDENTE" || nova === "VENCIDA")) return "PAGA";
  return nova;
}

/** Os eventos de cobrança que mudam a fatura. Os demais (visualizou o boleto, etc.) só ficam registrados. */
export const EVENTOS_DE_COBRANCA = new Set([
  "PAYMENT_CREATED", "PAYMENT_UPDATED", "PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_DELETED",
  "PAYMENT_RESTORED", "PAYMENT_REFUNDED", "PAYMENT_PARTIALLY_REFUNDED", "PAYMENT_REFUND_IN_PROGRESS",
  "PAYMENT_RECEIVED_IN_CASH_UNDONE", "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE",
  "PAYMENT_AWAITING_CHARGEBACK_REVERSAL", "PAYMENT_AWAITING_RISK_ANALYSIS", "PAYMENT_APPROVED_BY_RISK_ANALYSIS",
  "PAYMENT_REPROVED_BY_RISK_ANALYSIS", "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED", "PAYMENT_DUNNING_REQUESTED", "PAYMENT_DUNNING_RECEIVED",
]);

/** A cobrança como vem do Asaas (só os campos usados; o resto do corpo nem é lido). */
export interface CobrancaAsaas {
  id: string;
  subscription?: string | null;
  customer?: string | null;
  value: number;
  dueDate: string;
  status: string;
  billingType?: string | null;
  invoiceUrl?: string | null;
  paymentDate?: string | null;
  confirmedDate?: string | null;
  deleted?: boolean;
  /** O Asaas só devolve os 4 últimos dígitos e a bandeira. Ler sempre por `cartaoDaCobranca`. */
  creditCard?: { creditCardNumber?: string | null; creditCardBrand?: string | null } | null;
}

export interface CartaoDaFatura { bandeira: string | null; final: string }

const BANDEIRAS: Record<string, string> = {
  VISA: "Visa", MASTERCARD: "Mastercard", ELO: "Elo", AMEX: "American Express", HIPERCARD: "Hipercard", DINERS: "Diners", DISCOVER: "Discover", CABAL: "Cabal",
};

/** A bandeira e os 4 últimos dígitos do cartão que pagou. Se um dia vier o número inteiro, só os 4 últimos saem daqui. */
export function cartaoDaCobranca(c: Pick<CobrancaAsaas, "billingType" | "creditCard">): CartaoDaFatura | null {
  if (c.billingType !== "CREDIT_CARD") return null;
  const digitos = String(c.creditCard?.creditCardNumber ?? "").replace(/\D/g, "");
  if (digitos.length < 4) return null;
  const b = String(c.creditCard?.creditCardBrand ?? "").replace(/[^A-Za-z ]/g, "").trim().toUpperCase().slice(0, 20);
  return { bandeira: b && b !== "UNKNOWN" ? (BANDEIRAS[b] ?? b.charAt(0) + b.slice(1).toLowerCase()) : null, final: digitos.slice(-4) };
}

export const rotuloDoCartao = (c: CartaoDaFatura) => `${c.bandeira ?? "Cartão"} final ${c.final}`;

/** O desconto da fatura sobre o preço cheio, como texto ("20%"); null = sem desconto. */
export function descontoDaFatura(valorCentavos: number, cheioCentavos: number | null): string | null {
  if (!cheioCentavos || cheioCentavos <= valorCentavos) return null;
  return `${(((cheioCentavos - valorCentavos) / cheioCentavos) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}

export interface AvisoAsaasLido {
  id: string;
  evento: string;
  cobranca: CobrancaAsaas | null;
  /** Nos avisos da assinatura (SUBSCRIPTION_*): o id e o que o corpo diz dela (só um aviso: o Frivo relê no Asaas). */
  assinatura?: { id: string; deleted: boolean; status: string } | null;
  /** Nos avisos da nota fiscal (INVOICE_*): a nota como o corpo diz (o Frivo relê no Asaas). */
  nota?: NotaLida | null;
}

/** Os avisos da assinatura que encerram a cobrança: removida no painel do Asaas, ou inativada. */
export const EVENTOS_DE_FIM_DA_ASSINATURA = new Set(["SUBSCRIPTION_DELETED", "SUBSCRIPTION_INACTIVATED"]);

/** A assinatura no Asaas já não cobra (removida, inativa ou expirada)? null = não existe mais lá. */
export const assinaturaEncerradaNoAsaas = (s: { deleted?: boolean; status?: string | null } | null) =>
  !s || s.deleted === true || (!!s.status && s.status !== "ACTIVE");

/** Lê o corpo do aviso. null = corpo que não é um aviso do Asaas (sem id do evento ou sem o nome do evento). */
export function lerAviso(corpo: unknown): AvisoAsaasLido | null {
  if (!corpo || typeof corpo !== "object") return null;
  const c = corpo as Record<string, unknown>;
  const id = typeof c.id === "string" ? c.id.trim() : "";
  const evento = typeof c.event === "string" ? c.event.trim() : "";
  if (!id || !evento || id.length > 200 || evento.length > 80) return null;
  const p = c.payment && typeof c.payment === "object" ? (c.payment as Record<string, unknown>) : null;
  let cobranca: CobrancaAsaas | null = null;
  if (p && typeof p.id === "string" && p.id) {
    cobranca = {
      id: p.id,
      subscription: typeof p.subscription === "string" ? p.subscription : null,
      customer: typeof p.customer === "string" ? p.customer : null,
      value: Number(p.value) || 0,
      dueDate: typeof p.dueDate === "string" ? p.dueDate : "",
      status: typeof p.status === "string" ? p.status : "",
      billingType: typeof p.billingType === "string" ? p.billingType : null,
      invoiceUrl: typeof p.invoiceUrl === "string" ? p.invoiceUrl : null,
      paymentDate: typeof p.paymentDate === "string" ? p.paymentDate : null,
      confirmedDate: typeof p.confirmedDate === "string" ? p.confirmedDate : null,
      deleted: p.deleted === true,
    };
  }
  const sa = c.subscription && typeof c.subscription === "object" ? (c.subscription as Record<string, unknown>) : null;
  const assinatura = sa && typeof sa.id === "string" && sa.id
    ? { id: sa.id, deleted: sa.deleted === true, status: typeof sa.status === "string" ? sa.status : "" }
    : null;
  const nota = evento.startsWith("INVOICE_") ? lerNota(c.invoice) : null;
  return { id, evento, cobranca, assinatura, ...(nota ? { nota } : {}) };
}

/* ───────────────────────── Textos ───────────────────────── */

export const reais = (centavos: number | null | undefined) =>
  centavos === null || centavos === undefined ? "A definir" : (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const dataBR = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");

export const MENSAGEM_ASSINATURA_BLOQUEADA = "Assinatura pendente: o sistema está somente leitura. Nada foi apagado.";
/** A recusa de gravar para a empresa que cancelou (não há nada pendente: é assinar de novo). */
export const MENSAGEM_ASSINATURA_CANCELADA_BLOQUEIO = "Assinatura cancelada: o sistema está somente leitura até assinar de novo. Nada foi apagado.";
export const MENSAGEM_ASSINATURA_CANCELADA = "Assinatura cancelada: o sistema está somente leitura até assinar de novo. Nada foi apagado.";
export const MENSAGEM_TESTE_ACABOU = "O teste grátis acabou: o sistema está somente leitura até assinar. Nada foi apagado.";

/** Assinou depois do teste e a 1ª fatura ainda não venceu: falta pagar, mas nada está em atraso. */
export const primeiraFaturaEmAberto = (e: Pick<EstadoDoAcesso, "fase" | "faturaVencidaEm">) => e.fase === "CARENCIA" && e.faturaVencidaEm === null;

/** O texto curto da faixa do topo (null = sem faixa). Curto de propósito: a faixa é uma linha. */
export function textoDaFaixa(e: EstadoDoAcesso, testeAte: string | null): string | null {
  if (e.fase === "TESTE" && e.diasDeTeste !== null && e.diasDeTeste <= AVISO_FIM_DO_TESTE_DIAS) {
    const d = e.diasDeTeste;
    return `O teste grátis termina em ${dataBR(testeAte)} (${d === 1 ? "último dia" : `faltam ${d} dias`}).`;
  }
  if (e.fase === "CARENCIA") {
    const dias = e.diasAteLeitura ?? 0;
    return `${primeiraFaturaEmAberto(e) ? "Primeira fatura do Frivo em aberto" : "Fatura do Frivo em atraso"}. Sem o pagamento, o sistema fica somente leitura em ${dias} ${dias === 1 ? "dia" : "dias"}.`;
  }
  if (e.fase === "LEITURA" && e.cancelada) return MENSAGEM_ASSINATURA_CANCELADA;
  if (e.fase === "LEITURA") return e.testeAcabou ? MENSAGEM_TESTE_ACABOU : "Assinatura em atraso: o sistema está somente leitura até o pagamento.";
  return null;
}

/** A situação em uma etiqueta: a da fase, menos a 1ª fatura que ainda não venceu, que não é atraso. */
export const rotuloDoEstado = (e: Pick<EstadoDoAcesso, "fase" | "faturaVencidaEm">) => (primeiraFaturaEmAberto(e) ? "Fatura em aberto" : rotuloDaFase(e.fase));

/** O que a tela de assinatura diz da situação (título curto). */
export function rotuloDaFase(f: FaseAcesso): string {
  switch (f) {
    case "SEM_ASSINATURA": return "Uso livre";
    case "ISENTA": return "Isenta";
    case "TESTE": return "Teste grátis";
    case "EM_DIA": return "Em dia";
    case "CARENCIA": return "Em atraso";
    case "LEITURA": return "Somente leitura";
  }
}

export { dataBR };

/* ───────────────────────── A Frivo IA no teste grátis ───────────────────────── */

/**
 * O limite da IA no teste conta só os pedidos feitos pela pessoa. O que a IA faz sozinha não conta: a empresa não pediu,
 * e seria injusto o limite acabar sem ninguém perguntar nada (decisão do Edione, 22/12). São as perguntas gravadas em
 * `ia_uso` com estes começos: o resumo da OS feito ao concluir, ao abrir a OS ou pelo link do cliente (o "refazer" é
 * pedido e conta), o "Antes de começar" que o app pede ao abrir o bloco e o resumo da conclusão que o app pede ao concluir.
 */
export const IA_AUTOMATICA_NO_TESTE = [
  "[os] resumo IA — conclusão da OS",
  "[os] resumo IA — link do cliente",
  "[os] resumo IA — ao abrir",
  "[app] antes de começar IA",
  "[app] resumo da conclusão IA",
] as const;

/**
 * As origens de `ia_uso` que a IA (ou a regra) grava sozinha: a leitura do "Sua semana" no Painel (só consulta, sem o
 * modelo) e o que a rotina do nível 3 de autonomia faz. Nenhuma é pedido da pessoa.
 */
export const ORIGENS_AUTOMATICAS_NO_TESTE = ["sua_semana", "ia_automatica"] as const;

/** O pedido conta no limite do teste? (a pergunta gravada em `ia_uso`) */
export function contaNoLimiteDoTeste(pergunta: string, origem = "chat"): boolean {
  if ((ORIGENS_AUTOMATICAS_NO_TESTE as readonly string[]).includes(origem)) return false;
  return !IA_AUTOMATICA_NO_TESTE.some((p) => pergunta.startsWith(p));
}

/** A partir de 80% dos pedidos do teste, a empresa é avisada */
export const PARTE_AVISO_IA_TESTE = 0.8;

export type FaseIaNoTeste = "livre" | "aviso" | "acabou";

export function faseIaNoTeste(usados: number, limite: number): FaseIaNoTeste {
  if (usados >= limite) return "acabou";
  return usados >= Math.ceil(limite * PARTE_AVISO_IA_TESTE) ? "aviso" : "livre";
}

/** O texto quando os pedidos do teste acabam: o que aconteceu e o que fazer */
export function msgIaTesteAcabou(limite: number): string {
  return `Os ${limite} pedidos à Frivo IA do teste grátis acabaram. Para continuar, assine em Configurações › Plano e faturamento.`;
}

/** O aviso a partir de 80%: quantos pedidos ainda restam */
export function msgIaTesteAviso(usados: number, limite: number): string {
  const resta = Math.max(0, limite - usados);
  return `Resta${resta === 1 ? "" : "m"} ${resta} dos ${limite} pedidos à Frivo IA do teste grátis.`;
}
