/**
 * Assinatura do Frivo: a conversa com o Asaas. Três modos, decididos só pelas variáveis de ambiente (modoAsaas):
 *  - "real": ASAAS_API_KEY existe (o Edione cadastra na Vercel). Ambiente padrão: o SANDBOX do Asaas; produção só com
 *    ASAAS_AMBIENTE=producao. A chave nunca sai do servidor, nunca vai para log, tela ou banco;
 *  - "simulado": sem chave, fora de produção (desenvolvimento, testes, base de QA). Nada sai para a rede: os ids são
 *    gerados aqui e o "pagamento" é uma tela de simulação do próprio Frivo, que dispara o mesmo tratamento do aviso;
 *  - "desligado": sem chave, em produção. A tela mostra os planos, mas não deixa assinar nem começar teste.
 *
 * Dado de cartão nunca passa pelo Frivo: a assinatura é criada sem cartão e quem paga digita o cartão (ou paga o Pix ou
 * o boleto) na página de pagamento do próprio Asaas (invoiceUrl da cobrança).
 */
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { CobrancaAsaas } from "@/lib/assinatura/regras";
import { lerNota, type NotaLida } from "@/lib/assinatura/nota-regras";

export type ModoAsaas = "real" | "simulado" | "desligado";

export function modoAsaas(env: NodeJS.ProcessEnv = process.env): ModoAsaas {
  if (env.ASAAS_API_KEY?.trim()) return "real";
  return env.NODE_ENV === "production" ? "desligado" : "simulado";
}

/** URL da API: o sandbox, a menos que ASAAS_AMBIENTE=producao. ASAAS_API_URL troca as duas (raro). */
export function urlDaApi(env: NodeJS.ProcessEnv = process.env): string {
  if (env.ASAAS_API_URL?.trim()) return env.ASAAS_API_URL.trim().replace(/\/+$/, "");
  return ambienteDaApi(env) === "producao" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3";
}

export type AmbienteAsaas = "producao" | "teste";

/** O ambiente que ASAAS_AMBIENTE pede: "producao" (com ou sem cedilha, em qualquer caixa); qualquer outro valor, teste. */
export const ambienteDaApi = (env: NodeJS.ProcessEnv = process.env): AmbienteAsaas =>
  /^produ[cç][aã]o$/i.test((env.ASAAS_AMBIENTE ?? "").trim().normalize("NFC")) ? "producao" : "teste";

/** O ambiente da chave, pelo começo dela ($aact_prod_ ou $aact_hmlg_); null = não dá para saber. */
export function ambienteDaChave(env: NodeJS.ProcessEnv = process.env): AmbienteAsaas | null {
  const chave = env.ASAAS_API_KEY?.trim() ?? "";
  return chave.startsWith("$aact_prod_") ? "producao" : chave.startsWith("$aact_hmlg_") ? "teste" : null;
}

/** O cabeçalho em que o Asaas manda o token definido no cadastro do webhook. */
export const CABECALHO_TOKEN_ASAAS = "asaas-access-token";

/**
 * O token do aviso confere com o cadastrado (ASAAS_WEBHOOK_TOKEN)? Comparação em tempo constante, sobre o hash (os
 * tamanhos sempre batem). Sem token configurado, nada confere: todo aviso é recusado.
 */
export function tokenDoAvisoConfere(recebido: string | null | undefined, esperado: string | null | undefined = process.env.ASAAS_WEBHOOK_TOKEN): boolean {
  if (!esperado?.trim() || !recebido) return false;
  const a = createHash("sha256").update(recebido).digest();
  const b = createHash("sha256").update(esperado.trim()).digest();
  return timingSafeEqual(a, b);
}

export class ErroAsaas extends Error {
  /** `chaveRecusada`: a chave está errada ou é de outro ambiente. Quem resolve é o dono do Frivo, não a empresa. */
  constructor(message: string, public status = 502, public chaveRecusada = false) { super(message); }
}
const MSG_INDISPONIVEL = "A cobrança está indisponível agora. Tente de novo mais tarde.";

export interface DadosCliente {
  nome: string; cpfCnpj: string; email: string; empresaId: string;
  cep?: string | null; endereco?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null;
}
/** A nota fiscal de uma fatura, emitida pelo Asaas. */
export interface NotaAsaas { cobrancaId: string; url: string; numero: string | null }
export interface DadosAssinatura {
  clienteId: string;
  valorCentavos: number;
  billingType: "CREDIT_CARD" | "PIX" | "BOLETO";
  /** "AAAA-MM-DD" */
  primeiroVencimento: string;
  descricao: string;
  empresaId: string;
}

export interface GatewayAsaas {
  modo: Exclude<ModoAsaas, "desligado">;
  /** O Asaas aceita a chave? Só lê; falha com ErroAsaas. */
  conferirChave(): Promise<void>;
  criarCliente(d: DadosCliente): Promise<{ id: string }>;
  /** Os dados de faturamento mudaram: razão social, CNPJ, endereço e o e-mail que recebe a cobrança. */
  atualizarCliente(id: string, d: DadosCliente): Promise<void>;
  /** As notas fiscais já autorizadas das faturas do cliente. */
  notasDoCliente(clienteId: string): Promise<NotaAsaas[]>;
  /** Cria a assinatura recorrente (mensal) e devolve as cobranças que o Asaas já gerou para ela. */
  criarAssinatura(d: DadosAssinatura): Promise<{ id: string; cobrancas: CobrancaAsaas[] }>;
  /** Troca valor e forma; as cobranças em aberto passam a usar os novos. Devolve as cobranças da assinatura. */
  atualizarAssinatura(id: string, d: Pick<DadosAssinatura, "valorCentavos" | "billingType" | "descricao">): Promise<{ cobrancas: CobrancaAsaas[] }>;
  /**
   * O fim do desconto do cupom: a assinatura volta ao preço cheio SEM mexer nas cobranças em aberto (a última com desconto
   * continua com desconto); só as já geradas que vencem a partir do fim (`cobrancas`) passam ao preço cheio, uma a uma.
   */
  encerrarDesconto(
    id: string,
    d: Pick<DadosAssinatura, "valorCentavos" | "billingType" | "descricao">,
    cobrancas: { id: string; vencimento: string; billingType: DadosAssinatura["billingType"] }[],
  ): Promise<void>;
  /** Muda o valor de UMA fatura a vencer, sem mexer na assinatura (a gerada com antecedência, com o preço da data dela). */
  mudarValorDaCobranca(id: string, d: { valorCentavos: number; vencimento: string; billingType: DadosAssinatura["billingType"] }): Promise<void>;
  cobrancasDaAssinatura(id: string): Promise<CobrancaAsaas[]>;
  /** A cobrança como está no Asaas agora (null = não existe mais). Confirma o aviso antes de aplicar. */
  cobranca(id: string): Promise<CobrancaAsaas | null>;
  /**
   * Contra cobrança em dobro: o cliente e a assinatura ATIVA que o Asaas já tem para a empresa (externalReference). Uma
   * resposta perdida (o Asaas criou, a resposta não chegou) faz o próximo clique achar e usar o que já existe.
   */
  clienteDaEmpresa(empresaId: string): Promise<{ id: string } | null>;
  assinaturaAtivaDaEmpresa(empresaId: string): Promise<{ id: string } | null>;
  /** A assinatura como está no Asaas agora (null = não existe mais). Confirma o aviso de cancelamento. */
  assinatura(id: string): Promise<{ id: string; deleted: boolean; status: string } | null>;
  /** Remove a assinatura no Asaas: para de gerar cobranças e remove as que estão em aberto (as pagas ficam). */
  cancelarAssinatura(id: string): Promise<void>;
  /** Liga (ou atualiza) a emissão automática da nota nas cobranças da assinatura: /subscriptions/{id}/invoiceSettings. */
  configurarNotas(assinaturaId: string, corpo: Record<string, unknown>): Promise<void>;
  /** Desliga a emissão automática: o Asaas cancela as notas agendadas; as emitidas não mudam. */
  removerNotas(assinaturaId: string): Promise<void>;
  /** As notas das cobranças da assinatura, em qualquer situação. */
  notasDaAssinatura(assinaturaId: string): Promise<NotaLida[]>;
  /** A nota como está no Asaas agora (null = não existe). Confirma o aviso e o Tentar de novo. */
  nota(id: string): Promise<NotaLida | null>;
  /** As notas de uma cobrança: antes de pedir outra, para não emitir duas. */
  notasDaCobranca(cobrancaId: string): Promise<NotaLida[]>;
  /** Corrige a nota recusada (ou ainda agendada) com a configuração atual e pede a emissão agora. */
  reemitirNota(id: string, corpo: Record<string, unknown>): Promise<void>;
  /** Agenda e pede a emissão da nota de uma cobrança paga que ficou sem nota. */
  criarNota(corpo: Record<string, unknown>): Promise<NotaLida | null>;
  /** Os serviços que a prefeitura do Frivo aceita, na lista do Asaas (vazia quando a prefeitura não tem lista). */
  servicosMunicipais(busca: string): Promise<{ id: string; descricao: string }[]>;
}

/* ───────────────────────── Real (API do Asaas) ───────────────────────── */

function gatewayReal(env: NodeJS.ProcessEnv): GatewayAsaas {
  const base = urlDaApi(env);
  const chave = env.ASAAS_API_KEY!.trim();

  async function pedir<T>(metodo: "GET" | "POST" | "PUT" | "DELETE", caminho: string, corpo?: unknown): Promise<T> {
    let r: Response;
    try {
      r = await fetch(`${base}${caminho}`, {
        method: metodo,
        headers: { "Content-Type": "application/json", "User-Agent": "Frivo", access_token: chave },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new ErroAsaas("Não foi possível falar com o Asaas agora. Tente de novo em instantes.");
    }
    const texto = await r.text();
    let dados: unknown = null;
    try { dados = texto ? JSON.parse(texto) : null; } catch { /* resposta sem JSON */ }
    if (!r.ok) {
      // Só a descrição do Asaas (nunca a chave nem o pedido) vai para a mensagem
      const erros = (dados as { errors?: { description?: string }[] } | null)?.errors;
      const descricao = erros?.map((e) => e.description).filter(Boolean).join(" ") || `Resposta ${r.status} do Asaas.`;
      if (r.status === 401) {
        console.error("[assinatura] o Asaas não aceitou a chave", descricao);
        throw new ErroAsaas(MSG_INDISPONIVEL, 502, true);
      }
      throw new ErroAsaas(descricao, r.status >= 500 ? 502 : r.status === 404 ? 404 : 422);
    }
    return dados as T;
  }

  const lista = async (id: string) => {
    // Sem `limit`, o Asaas devolve só 10: depois de um ano, a fatura de agora ficaria fora da conferência
    const r = await pedir<{ data?: CobrancaAsaas[] }>("GET", `/subscriptions/${encodeURIComponent(id)}/payments?limit=100`);
    return r?.data ?? [];
  };

  /** Muda uma cobrança em aberto. PUT, como o Asaas documenta (o POST neste endereço não está na documentação). */
  const mudarCobranca = (id: string, corpo: { billingType: string; value: number; dueDate: string }) => pedir<CobrancaAsaas>("PUT", `/payments/${encodeURIComponent(id)}`, corpo);

  const listarNotas = async (caminho: string): Promise<NotaLida[]> => {
    const r = await pedir<{ data?: unknown[] }>("GET", caminho);
    return (r?.data ?? []).flatMap((n) => { const l = lerNota(n); return l ? [l] : []; });
  };
  /** Pede a emissão agora. O Asaas que já está emitindo recusa o pedido: só é erro se a nota continuar recusada. */
  const autorizarNota = async (id: string) => {
    const caminho = `/invoices/${encodeURIComponent(id)}`;
    try {
      await pedir("POST", `${caminho}/authorize`);
    } catch (e) {
      const agora = lerNota(await pedir("GET", caminho).catch(() => null));
      if (!agora || agora.status === "ERROR") throw e;
    }
  };

  const corpoDoCliente = (d: DadosCliente) => ({
    name: d.nome, cpfCnpj: d.cpfCnpj, email: d.email, externalReference: d.empresaId, notificationDisabled: false,
    postalCode: (d.cep ?? "").replace(/\D/g, "") || undefined, address: d.endereco || undefined, addressNumber: d.numero || undefined,
    complement: d.complemento || undefined, province: d.bairro || undefined,
  });

  return {
    modo: "real",
    async conferirChave() { await pedir("GET", "/customers?limit=1"); },
    async criarCliente(d) {
      const r = await pedir<{ id: string }>("POST", "/customers", corpoDoCliente(d));
      return { id: r.id };
    },
    async atualizarCliente(id, d) {
      // No cadastro que já existe, o campo apagado vai vazio (sem ele, o Asaas manteria o antigo)
      const c = corpoDoCliente(d);
      await pedir("PUT", `/customers/${encodeURIComponent(id)}`, { ...c, complement: c.complement ?? "" });
    },
    async notasDoCliente(clienteId) {
      const r = await pedir<{ data?: { payment?: string | null; status?: string; pdfUrl?: string | null; number?: string | number | null }[] }>(
        "GET", `/invoices?customer=${encodeURIComponent(clienteId)}&status=AUTHORIZED&limit=100`);
      return (r?.data ?? []).flatMap((n) => (n.payment && n.status === "AUTHORIZED" && /^https:\/\//i.test(n.pdfUrl ?? "")
        ? [{ cobrancaId: n.payment, url: n.pdfUrl!, numero: n.number ? String(n.number) : null }] : []));
    },
    async criarAssinatura(d) {
      const r = await pedir<{ id: string }>("POST", "/subscriptions", {
        customer: d.clienteId, billingType: d.billingType, value: d.valorCentavos / 100, nextDueDate: d.primeiroVencimento,
        cycle: "MONTHLY", description: d.descricao, externalReference: d.empresaId,
      });
      // A assinatura já existe no Asaas: a listagem que falhar não pode virar erro (o clique seguinte criaria outra). As
      // cobranças que faltarem chegam pelo aviso de criação e pela conferência diária
      return { id: r.id, cobrancas: await lista(r.id).catch(() => []) };
    },
    async atualizarAssinatura(id, d) {
      await pedir("PUT", `/subscriptions/${encodeURIComponent(id)}`, {
        billingType: d.billingType, value: d.valorCentavos / 100, description: d.descricao, updatePendingPayments: true,
      });
      // O Asaas só muda as que ainda vão vencer. A vencida fica com o valor dela e passa à forma nova: sem isso, quem teve
      // o cartão recusado e escolheu o Pix abriria a fatura e só poderia pagar com cartão
      const cobrancas = await lista(id);
      for (const c of cobrancas) {
        if (c.status !== "OVERDUE" || c.deleted || c.billingType === d.billingType) continue;
        try {
          await mudarCobranca(c.id, { billingType: d.billingType, value: c.value, dueDate: c.dueDate });
          c.billingType = d.billingType;
        } catch (e) { // a assinatura já mudou: a recusa desta fatura não desfaz a troca
          console.error("[assinatura] forma da fatura vencida não mudou no Asaas", c.id, e instanceof Error ? e.message : e);
        }
      }
      return { cobrancas };
    },
    async encerrarDesconto(id, d, cobrancas) {
      await pedir("PUT", `/subscriptions/${encodeURIComponent(id)}`, {
        billingType: d.billingType, value: d.valorCentavos / 100, description: d.descricao, updatePendingPayments: false,
      });
      for (const c of cobrancas) {
        await mudarCobranca(c.id, { billingType: c.billingType, value: d.valorCentavos / 100, dueDate: c.vencimento });
      }
    },
    async mudarValorDaCobranca(id, d) {
      await mudarCobranca(id, { billingType: d.billingType, value: d.valorCentavos / 100, dueDate: d.vencimento });
    },
    cobrancasDaAssinatura: lista,
    async clienteDaEmpresa(empresaId) {
      const r = await pedir<{ data?: { id: string; deleted?: boolean }[] }>("GET", `/customers?externalReference=${encodeURIComponent(empresaId)}`);
      const c = (r?.data ?? []).find((x) => !x.deleted);
      return c ? { id: c.id } : null;
    },
    async assinaturaAtivaDaEmpresa(empresaId) {
      const r = await pedir<{ data?: { id: string; deleted?: boolean; status?: string }[] }>("GET", `/subscriptions?externalReference=${encodeURIComponent(empresaId)}&status=ACTIVE`);
      const s = (r?.data ?? []).find((x) => !x.deleted && (!x.status || x.status === "ACTIVE"));
      return s ? { id: s.id } : null;
    },
    async assinatura(id) {
      try {
        const r = await pedir<{ id: string; deleted?: boolean; status?: string }>("GET", `/subscriptions/${encodeURIComponent(id)}`);
        return { id: r.id, deleted: r.deleted === true, status: r.status ?? "" };
      } catch (e) {
        if (e instanceof ErroAsaas && e.status === 404) return null;
        throw e;
      }
    },
    async cancelarAssinatura(id) {
      try {
        await pedir("DELETE", `/subscriptions/${encodeURIComponent(id)}`);
      } catch (e) {
        if (!(e instanceof ErroAsaas && e.status === 404)) throw e; // já removida: o que se queria
      }
    },
    async cobranca(id) {
      try {
        return await pedir<CobrancaAsaas>("GET", `/payments/${encodeURIComponent(id)}`);
      } catch (e) {
        if (e instanceof ErroAsaas && e.status === 404) return null; // não existe mais no Asaas: removida
        throw e;
      }
    },
    async configurarNotas(assinaturaId, corpo) {
      const caminho = `/subscriptions/${encodeURIComponent(assinaturaId)}/invoiceSettings`;
      let existe = true;
      try {
        existe = !!(await pedir("GET", caminho));
      } catch (e) {
        if (!(e instanceof ErroAsaas && e.status === 404)) throw e;
        existe = false;
      }
      await pedir(existe ? "PUT" : "POST", caminho, corpo);
    },
    async removerNotas(assinaturaId) {
      try {
        await pedir("DELETE", `/subscriptions/${encodeURIComponent(assinaturaId)}/invoiceSettings`);
      } catch (e) {
        if (!(e instanceof ErroAsaas && e.status === 404)) throw e; // sem configuração: o que se queria
      }
    },
    notasDaAssinatura: (id) => listarNotas(`/subscriptions/${encodeURIComponent(id)}/invoices?limit=100`),
    notasDaCobranca: (id) => listarNotas(`/invoices?payment=${encodeURIComponent(id)}`),
    async nota(id) {
      try {
        return lerNota(await pedir("GET", `/invoices/${encodeURIComponent(id)}`));
      } catch (e) {
        if (e instanceof ErroAsaas && e.status === 404) return null;
        throw e;
      }
    },
    async reemitirNota(id, corpo) {
      await pedir("PUT", `/invoices/${encodeURIComponent(id)}`, corpo);
      await autorizarNota(id);
    },
    async criarNota(corpo) {
      const criada = lerNota(await pedir("POST", "/invoices", corpo));
      // Agendada: o Asaas emite na data (hoje). O pedido de emissão imediata que falhar não desfaz o agendamento
      if (criada) await autorizarNota(criada.id).catch(() => undefined);
      return criada;
    },
    async servicosMunicipais(busca) {
      const r = await pedir<{ data?: { id?: unknown; description?: unknown; municipalServiceName?: unknown }[] }>(
        "GET", `/fiscalInfo/services?limit=50&description=${encodeURIComponent(busca)}`);
      return (r?.data ?? []).flatMap((x) => (x.id == null || x.id === "" ? [] : [{ id: String(x.id), descricao: String(x.description ?? x.municipalServiceName ?? x.id) }]));
    },
  };
}

/* ───────────────────────── Simulado (sem rede) ───────────────────────── */

/** A página de pagamento da simulação (no lugar da página do Asaas). */
export const linkDaSimulacao = (cobrancaAsaasId: string) => `/assinatura/simulacao/${encodeURIComponent(cobrancaAsaasId)}`;

const idSimulado = (prefixo: string) => `sim_${prefixo}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;

function cobrancaSimulada(assinatura: string, cliente: string, d: Pick<DadosAssinatura, "valorCentavos" | "billingType" | "primeiroVencimento">): CobrancaAsaas {
  const id = idSimulado("pay");
  return {
    id, subscription: assinatura, customer: cliente, value: d.valorCentavos / 100, dueDate: d.primeiroVencimento,
    status: "PENDING", billingType: d.billingType, invoiceUrl: linkDaSimulacao(id), paymentDate: null, confirmedDate: null, deleted: false,
  };
}

function gatewaySimulado(): GatewayAsaas {
  return {
    modo: "simulado",
    async conferirChave() { /* nada sai para a rede */ },
    async criarCliente() { return { id: idSimulado("cus") }; },
    async atualizarCliente() { /* nada sai para a rede */ },
    async notasDoCliente() { return []; },
    async criarAssinatura(d) {
      const id = idSimulado("sub");
      return { id, cobrancas: [cobrancaSimulada(id, d.clienteId, d)] };
    },
    // Na simulação, trocar valor ou forma não gera cobrança nova: o servidor atualiza as que estão em aberto
    async atualizarAssinatura() { return { cobrancas: [] }; },
    async encerrarDesconto() { /* o servidor atualiza as faturas simuladas */ },
    async mudarValorDaCobranca() { /* o servidor atualiza a fatura simulada */ },
    async cobrancasDaAssinatura() { return []; },
    // Na simulação não há o que confirmar fora daqui: vale o que o aviso simulado traz
    async cobranca() { return null; },
    async clienteDaEmpresa() { return null; },
    async assinaturaAtivaDaEmpresa() { return null; },
    async assinatura() { return null; },
    async cancelarAssinatura() { /* nada sai para a rede */ },
    async configurarNotas() { /* nada sai para a rede */ },
    async removerNotas() { /* nada sai para a rede */ },
    async notasDaAssinatura() { return []; },
    async nota() { return null; },
    async notasDaCobranca() { return []; },
    async reemitirNota() { /* o servidor simula a emissão */ },
    async criarNota() { return null; },
    async servicosMunicipais() { return []; },
  };
}

/** O gateway do modo atual (null = desligado). */
export function gatewayAsaas(env: NodeJS.ProcessEnv = process.env): GatewayAsaas | null {
  const modo = modoAsaas(env);
  if (modo === "real") return gatewayReal(env);
  if (modo === "simulado") return gatewaySimulado();
  return null;
}
