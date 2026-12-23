/**
 * Um Asaas falso para os testes: um servidor HTTP local com as rotas da API v3 que o Frivo usa (clientes, assinaturas e
 * cobranças), guardando tudo em memória. O Frivo fala com ele pelo cliente REAL (lib/assinatura/asaas › gatewayReal),
 * como se houvesse chave: ASAAS_API_KEY fictícia e ASAAS_API_URL apontando para cá. Nada sai para a rede.
 *
 * O teste manda no "lado do Asaas": paga, recusa o cartão, vence, estorna, contesta, gera a fatura do mês seguinte e
 * derruba uma resposta (falhar). `pedidos` guarda o que o Frivo pediu (para provar que nada foi cobrado em dobro).
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface CobrancaFalsa {
  id: string; subscription: string | null; customer: string; value: number; dueDate: string; status: string;
  billingType: string; invoiceUrl: string; paymentDate: string | null; confirmedDate: string | null; deleted: boolean;
  creditCard?: { creditCardNumber: string; creditCardBrand: string; creditCardToken: string };
}
export interface AssinaturaFalsa {
  id: string; customer: string; value: number; billingType: string; nextDueDate: string; cycle: string;
  description: string; externalReference: string | null; status: "ACTIVE" | "INACTIVE" | "EXPIRED"; deleted: boolean;
}

const mesSeguinte = (d: string) => {
  const [a, m, dia] = d.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  return `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
};

export class AsaasFalso {
  clientes = new Map<string, { id: string; name: string; cpfCnpj: string; externalReference: string | null; [campo: string]: unknown }>();
  /** As notas fiscais emitidas: { payment, status, pdfUrl, number }. */
  notas: { payment: string; customer: string; status: string; pdfUrl: string | null; number: string | null }[] = [];
  assinaturas = new Map<string, AssinaturaFalsa>();
  cobrancas = new Map<string, CobrancaFalsa>();
  pedidos: { metodo: string; caminho: string; corpo: any }[] = [];
  /** Próximas respostas a derrubar: "METODO /caminho" (prefixo) -> quantas vezes; `depois` = falha DEPOIS de aplicar. */
  private falhas: { chave: string; vezes: number; depois: boolean }[] = [];
  private seq = 0;
  private server?: Server;
  url = "";

  private novoId(p: string) { return `${p}_falso_${String(++this.seq).padStart(5, "0")}`; }

  async iniciar() {
    this.server = createServer((req, res) => { this.atender(req, res).catch((e) => { res.statusCode = 500; res.end(String(e)); }); });
    await new Promise<void>((ok) => this.server!.listen(0, "127.0.0.1", () => ok()));
    this.url = `http://127.0.0.1:${(this.server!.address() as AddressInfo).port}/v3`;
    return this;
  }
  async parar() { await new Promise<void>((ok) => this.server?.close(() => ok())); }

  /** A próxima resposta que começa com `chave` ("POST /subscriptions") falha com 500; `depois`: o Asaas aplica e a resposta se perde. */
  falhar(chave: string, vezes = 1, depois = false) { this.falhas.push({ chave, vezes, depois }); }
  contar(metodo: string, prefixo: string) { return this.pedidos.filter((p) => p.metodo === metodo && p.caminho.startsWith(prefixo)).length; }
  /** Assinaturas que estão ativas no Asaas (não removidas): mais de uma por empresa = cobrança em dobro. */
  ativasDa(externalReference: string) { return [...this.assinaturas.values()].filter((s) => s.externalReference === externalReference && !s.deleted && s.status === "ACTIVE"); }
  cobrancasDa(sub: string) { return [...this.cobrancas.values()].filter((c) => c.subscription === sub).sort((a, b) => a.dueDate.localeCompare(b.dueDate)); }

  /* ── O lado do Asaas ── */
  private criarCobranca(s: AssinaturaFalsa, dueDate: string): CobrancaFalsa {
    const id = this.novoId("pay");
    const c: CobrancaFalsa = {
      id, subscription: s.id, customer: s.customer, value: s.value, dueDate, status: "PENDING", billingType: s.billingType,
      invoiceUrl: `https://sandbox.asaas.exemplo/i/${id}`, paymentDate: null, confirmedDate: null, deleted: false,
    };
    this.cobrancas.set(id, c);
    return c;
  }
  /** O Asaas gera a fatura do mês seguinte da assinatura (como faz perto do vencimento). */
  gerarProxima(sub: string) {
    const s = this.assinaturas.get(sub)!;
    const c = this.criarCobranca(s, s.nextDueDate);
    s.nextDueDate = mesSeguinte(s.nextDueDate);
    return c;
  }
  pagar(id: string, dia: string, status: "RECEIVED" | "CONFIRMED" = "RECEIVED") {
    const c = this.cobrancas.get(id)!; c.status = status; c.paymentDate = dia; c.confirmedDate = dia; return c;
  }
  /** Pago com cartão: o Asaas devolve a bandeira, os 4 últimos dígitos e um token (que o Frivo não pode gravar). */
  pagarComCartao(id: string, dia: string, final = "8829", bandeira = "MASTERCARD") {
    const c = this.pagar(id, dia, "CONFIRMED"); c.creditCard = { creditCardNumber: final, creditCardBrand: bandeira, creditCardToken: "token-ficticio-do-cartao" }; return c;
  }
  mudar(id: string, status: string) { const c = this.cobrancas.get(id)!; c.status = status; if (status === "PENDING" || status === "OVERDUE") { c.paymentDate = null; } return c; }

  /** O corpo do aviso (webhook) como o Asaas manda: o evento e a cobrança como está agora (ou `forjada`). */
  aviso(evento: string, cobrancaId: string, eventoId?: string, forjada?: Partial<CobrancaFalsa>) {
    return { id: eventoId ?? this.novoId("evt"), event: evento, dateCreated: "2027-01-01 10:00:00", payment: { object: "payment", ...this.cobrancas.get(cobrancaId)!, ...forjada } };
  }
  avisoDaAssinatura(evento: string, sub: string, eventoId?: string) {
    return { id: eventoId ?? this.novoId("evt"), event: evento, subscription: { object: "subscription", ...this.assinaturas.get(sub)! } };
  }

  /* ── A API ── */
  private async atender(req: IncomingMessage, res: ServerResponse) {
    const u = new URL(req.url ?? "/", "http://x");
    const caminho = u.pathname.replace(/^\/v3/, "");
    const metodo = req.method ?? "GET";
    let corpo: any = null;
    const bruto = await new Promise<string>((ok) => { let s = ""; req.on("data", (d) => (s += d)); req.on("end", () => ok(s)); });
    if (bruto) corpo = JSON.parse(bruto);
    this.pedidos.push({ metodo, caminho: caminho + u.search, corpo });
    const responder = (status: number, dados: unknown) => { res.statusCode = status; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(dados)); };
    if (req.headers["access_token"] !== "chave-ficticia-de-teste") return responder(401, { errors: [{ description: "Chave inválida." }] });

    const falha = this.falhas.find((f) => f.vezes > 0 && `${metodo} ${caminho}`.startsWith(f.chave));
    if (falha && !falha.depois) { falha.vezes--; return responder(500, { errors: [{ description: "Erro interno do Asaas (simulado)." }] }); }
    const [, recurso, id, sub] = caminho.split("/");
    let r: [number, unknown];

    if (recurso === "customers" && metodo === "POST") {
      const c = { ...corpo, id: this.novoId("cus"), externalReference: corpo.externalReference ?? null };
      this.clientes.set(c.id, c);
      r = [200, c];
    } else if (recurso === "customers" && metodo === "GET" && !id) {
      const ref = u.searchParams.get("externalReference");
      r = [200, { data: [...this.clientes.values()].filter((c) => !ref || c.externalReference === ref) }];
    } else if (recurso === "customers" && metodo === "PUT" && id) {
      const c = this.clientes.get(id);
      if (c) Object.assign(c, corpo);
      r = c ? [200, c] : [404, { errors: [{ description: "Cliente não encontrado." }] }];
    } else if (recurso === "invoices" && metodo === "GET" && !id) {
      const cus = u.searchParams.get("customer"); const st = u.searchParams.get("status");
      r = [200, { data: this.notas.filter((n) => (!cus || n.customer === cus) && (!st || n.status === st)) }];
    } else if (recurso === "subscriptions" && metodo === "POST" && !id) {
      const s: AssinaturaFalsa = {
        id: this.novoId("sub"), customer: corpo.customer, value: corpo.value, billingType: corpo.billingType, nextDueDate: corpo.nextDueDate,
        cycle: corpo.cycle, description: corpo.description, externalReference: corpo.externalReference ?? null, status: "ACTIVE", deleted: false,
      };
      this.assinaturas.set(s.id, s);
      this.gerarProxima(s.id); // o Asaas já gera a 1ª cobrança
      r = [200, s];
    } else if (recurso === "subscriptions" && metodo === "GET" && !id) {
      const ref = u.searchParams.get("externalReference"); const cus = u.searchParams.get("customer"); const st = u.searchParams.get("status");
      r = [200, { data: [...this.assinaturas.values()].filter((s) => !s.deleted && (!ref || s.externalReference === ref) && (!cus || s.customer === cus) && (!st || s.status === st)) }];
    } else if (recurso === "subscriptions" && id && sub === "payments" && metodo === "GET") {
      const s = this.assinaturas.get(id);
      r = s ? [200, { data: this.cobrancasDa(id).filter((c) => !c.deleted) }] : [404, { errors: [{ description: "Assinatura não encontrada." }] }];
    } else if (recurso === "subscriptions" && id && !sub && metodo === "GET") {
      const s = this.assinaturas.get(id);
      r = s ? [200, s] : [404, { errors: [{ description: "Assinatura não encontrada." }] }];
    } else if (recurso === "subscriptions" && id && !sub && metodo === "POST") {
      const s = this.assinaturas.get(id);
      if (!s || s.deleted) r = [404, { errors: [{ description: "Assinatura não encontrada." }] }];
      else {
        if (corpo.value !== undefined) s.value = corpo.value;
        if (corpo.billingType) s.billingType = corpo.billingType;
        if (corpo.description) s.description = corpo.description;
        if (corpo.updatePendingPayments) {
          for (const c of this.cobrancasDa(id)) if (c.status === "PENDING" && !c.deleted) { c.value = s.value; c.billingType = s.billingType; }
        }
        r = [200, s];
      }
    } else if (recurso === "subscriptions" && id && !sub && metodo === "DELETE") {
      const s = this.assinaturas.get(id);
      if (!s || s.deleted) r = [404, { errors: [{ description: "Assinatura não encontrada." }] }];
      else {
        s.deleted = true;
        // O Asaas remove as cobranças em aberto da assinatura; as pagas ficam
        for (const c of this.cobrancasDa(id)) if (c.status === "PENDING" || c.status === "OVERDUE") c.deleted = true;
        r = [200, { deleted: true, id }];
      }
    } else if (recurso === "payments" && id && metodo === "GET") {
      const c = this.cobrancas.get(id);
      r = c ? [200, c] : [404, { errors: [{ description: "Cobrança não encontrada." }] }];
    } else if (recurso === "payments" && id && metodo === "POST") {
      const c = this.cobrancas.get(id);
      if (!c) r = [404, { errors: [{ description: "Cobrança não encontrada." }] }];
      else { if (corpo.value !== undefined) c.value = corpo.value; if (corpo.dueDate) c.dueDate = corpo.dueDate; if (corpo.billingType) c.billingType = corpo.billingType; r = [200, c]; }
    } else {
      r = [404, { errors: [{ description: `Rota falsa não existe: ${metodo} ${caminho}` }] }];
    }
    if (falha?.depois) { falha.vezes--; return responder(500, { errors: [{ description: "Erro interno do Asaas (simulado)." }] }); }
    responder(r[0], r[1]);
  }
}
