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

export interface NotaFalsa {
  id?: string; payment: string; customer: string; status: string; pdfUrl: string | null; number: string | null; xmlUrl?: string | null;
  statusDescription?: string | null; municipalServiceId?: string | null; municipalServiceCode?: string | null; [campo: string]: unknown;
}

const mesSeguinte = (d: string) => {
  const [a, m, dia] = d.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  return `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
};

/** Toda lista do Asaas vem em páginas: 10 itens sem `limit`, no máximo 100. */
const pagina = <T,>(itens: T[], u: URL) => {
  const limit = Math.min(100, Number(u.searchParams.get("limit") ?? 10)); const offset = Number(u.searchParams.get("offset") ?? 0);
  return { object: "list", hasMore: offset + limit < itens.length, totalCount: itens.length, limit, offset, data: itens.slice(offset, offset + limit) };
};

export class AsaasFalso {
  /** Com quantos dias de antecedência o Asaas gera cada fatura da assinatura (40 no Asaas de verdade; 0 = só a 1ª). */
  antecedencia = 0;
  /** O dia de hoje no Asaas ("AAAA-MM-DD"), que passarODia muda. */
  hoje = "";
  clientes = new Map<string, { id: string; name: string; cpfCnpj: string; externalReference: string | null; [campo: string]: unknown }>();
  /** As notas fiscais: { payment, status, pdfUrl, number }. */
  notas: NotaFalsa[] = [];
  /** A emissão automática de cada assinatura (invoiceSettings). */
  configNotas = new Map<string, Record<string, any>>();
  /** O que a prefeitura responde ao pedido de emissão: null = autoriza; texto = recusa com este motivo. */
  recusaDaPrefeitura: string | null = null;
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
  /** Quando o pedido `gatilho` chegar, a próxima resposta que começa com `chave` falha. */
  falharDepoisDe(gatilho: string, chave: string) { this.aoReceber = { gatilho, chave }; }
  private aoReceber: { gatilho: string; chave: string } | null = null;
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
  private gerarAdiantadas(s: AssinaturaFalsa): CobrancaFalsa[] {
    const ate = new Date(new Date(`${this.hoje}T00:00:00Z`).getTime() + this.antecedencia * 86_400_000).toISOString().slice(0, 10);
    const novas: CobrancaFalsa[] = [];
    while (!s.deleted && s.status === "ACTIVE" && s.nextDueDate <= ate) novas.push(this.gerarProxima(s.id));
    return novas;
  }
  /** O dia vira no Asaas: gera as faturas do prazo e vence as que passaram. Devolve os avisos do dia. */
  passarODia(hoje: string) {
    this.hoje = hoje;
    const avisos: ReturnType<AsaasFalso["aviso"]>[] = [];
    for (const s of this.assinaturas.values()) for (const c of this.gerarAdiantadas(s)) avisos.push(this.aviso("PAYMENT_CREATED", c.id));
    for (const c of this.cobrancas.values()) if (!c.deleted && c.status === "PENDING" && c.dueDate < hoje) { c.status = "OVERDUE"; avisos.push(this.aviso("PAYMENT_OVERDUE", c.id)); }
    return avisos;
  }
  pagar(id: string, dia: string, status: "RECEIVED" | "CONFIRMED" = "RECEIVED") {
    const c = this.cobrancas.get(id)!; c.status = status; c.paymentDate = dia; c.confirmedDate = dia;
    // Com a emissão automática na assinatura, o pagamento confirmado agenda a nota (effectiveDatePeriod ON_PAYMENT_CONFIRMATION)
    const cfg = c.subscription ? this.configNotas.get(c.subscription) : null;
    if (cfg?.effectiveDatePeriod === "ON_PAYMENT_CONFIRMATION" && !this.notas.some((n) => n.payment === id)) this.agendarNota(c, cfg);
    return c;
  }
  private agendarNota(c: CobrancaFalsa, corpo: Record<string, any>): NotaFalsa {
    const n: NotaFalsa = {
      ...corpo, id: this.novoId("inv"), payment: c.id, customer: c.customer, status: "SCHEDULED", pdfUrl: null, xmlUrl: null, number: null, statusDescription: null,
      municipalServiceId: corpo.municipalServiceId ?? null, municipalServiceCode: corpo.municipalServiceCode ?? null,
    };
    this.notas.push(n);
    return n;
  }
  notasDe(cobrancaId: string) { return this.notas.filter((n) => n.payment === cobrancaId); }
  /** A prefeitura responde: autoriza (número e PDF) ou recusa (recusaDaPrefeitura). */
  emitir(n: NotaFalsa) {
    if (this.recusaDaPrefeitura) { n.status = "ERROR"; n.statusDescription = this.recusaDaPrefeitura; return n; }
    n.status = "AUTHORIZED"; n.number = String(++this.seq); n.statusDescription = null;
    n.pdfUrl = `https://sandbox.asaas.exemplo/nota/${n.id}.pdf`; n.xmlUrl = `https://sandbox.asaas.exemplo/nota/${n.id}.xml`;
    return n;
  }
  avisoDaNota(evento: string, n: NotaFalsa, eventoId?: string, forjada?: Partial<NotaFalsa>) {
    return { id: eventoId ?? this.novoId("evt"), event: evento, dateCreated: "2027-01-01 10:00:00", invoice: { object: "invoice", ...n, ...forjada } };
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

    if (this.aoReceber && `${metodo} ${caminho}`.startsWith(this.aoReceber.gatilho)) { const { chave } = this.aoReceber; this.aoReceber = null; res.on("finish", () => this.falhar(chave)); }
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
      const pay = u.searchParams.get("payment");
      r = [200, { data: this.notas.filter((n) => (!cus || n.customer === cus) && (!st || n.status === st) && (!pay || n.payment === pay)) }];
    } else if (recurso === "invoices" && metodo === "POST" && !id) {
      const c = this.cobrancas.get(corpo.payment);
      r = c ? [200, this.agendarNota(c, corpo)] : [400, { errors: [{ description: "Cobrança não encontrada." }] }];
    } else if (recurso === "invoices" && id) {
      const n = this.notas.find((x) => x.id === id);
      if (!n) r = [404, { errors: [{ description: "Nota fiscal não encontrada." }] }];
      else if (metodo === "PUT" && !["SCHEDULED", "ERROR"].includes(n.status)) r = [400, { errors: [{ description: "Só nota agendada ou com erro pode ser alterada." }] }];
      else if (metodo === "PUT") { Object.assign(n, corpo, { status: "SCHEDULED", statusDescription: null }); r = [200, n]; }
      else if (metodo === "POST" && sub === "authorize") { this.emitir(n); r = [200, n]; }
      else r = [200, n];
    } else if (recurso === "fiscalInfo" && id === "services" && metodo === "GET") {
      const t = (u.searchParams.get("description") ?? "").toLowerCase();
      r = [200, { data: [{ id: "77", description: "1.05 | Licenciamento de software (fictício)" }].filter((x) => x.description.toLowerCase().includes(t)) }];
    } else if (recurso === "subscriptions" && id && sub === "invoices" && metodo === "GET") {
      const minhas = new Set(this.cobrancasDa(id).map((c) => c.id));
      r = [200, { data: this.notas.filter((n) => minhas.has(n.payment)) }];
    } else if (recurso === "subscriptions" && id && sub === "invoiceSettings") {
      const cfg = this.configNotas.get(id);
      const s = this.assinaturas.get(id);
      if (!s || s.deleted || (!cfg && metodo !== "POST")) r = [404, { errors: [{ description: "Configuração não encontrada." }] }];
      else if (metodo === "GET") r = [200, cfg];
      else if (metodo === "POST" && cfg) r = [400, { errors: [{ description: "A assinatura já tem configuração de nota fiscal." }] }];
      else if (metodo === "DELETE") {
        this.configNotas.delete(id);
        const minhas = new Set(this.cobrancasDa(id).map((c) => c.id));
        for (const n of this.notas) if (minhas.has(n.payment) && n.status === "SCHEDULED") n.status = "CANCELED";
        r = [200, { deleted: true }];
      } else { this.configNotas.set(id, corpo); r = [200, corpo]; }
    } else if (recurso === "subscriptions" && metodo === "POST" && !id) {
      const s: AssinaturaFalsa = {
        id: this.novoId("sub"), customer: corpo.customer, value: corpo.value, billingType: corpo.billingType, nextDueDate: corpo.nextDueDate,
        cycle: corpo.cycle, description: corpo.description, externalReference: corpo.externalReference ?? null, status: "ACTIVE", deleted: false,
      };
      this.assinaturas.set(s.id, s);
      this.gerarProxima(s.id); // o Asaas já gera a 1ª cobrança
      if (this.antecedencia) this.gerarAdiantadas(s);
      r = [200, s];
    } else if (recurso === "subscriptions" && metodo === "GET" && !id) {
      const ref = u.searchParams.get("externalReference"); const cus = u.searchParams.get("customer"); const st = u.searchParams.get("status");
      r = [200, { data: [...this.assinaturas.values()].filter((s) => !s.deleted && (!ref || s.externalReference === ref) && (!cus || s.customer === cus) && (!st || s.status === st)) }];
    } else if (recurso === "subscriptions" && id && sub === "payments" && metodo === "GET") {
      const s = this.assinaturas.get(id);
      r = s ? [200, pagina(this.cobrancasDa(id).filter((c) => !c.deleted), u)] : [404, { errors: [{ description: "Assinatura não encontrada." }] }];
    } else if (recurso === "subscriptions" && id && !sub && metodo === "GET") {
      const s = this.assinaturas.get(id);
      r = s ? [200, s] : [404, { errors: [{ description: "Assinatura não encontrada." }] }];
    } else if (recurso === "subscriptions" && id && !sub && metodo === "PUT") {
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
    } else if (recurso === "payments" && id && metodo === "PUT") {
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
