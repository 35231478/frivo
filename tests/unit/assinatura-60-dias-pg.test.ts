/**
 * 60 dias de empresas novas na assinatura do Frivo, dia a dia, contra o Asaas falso (tests/unit/helpers/asaas-falso) e o
 * PostgreSQL de verdade, pelas rotas. Todas nascem em Admin › Empresas em 04/01/2027, com 30 dias grátis (até 02/02).
 *
 * O Asaas falso segue o que a documentação diz: só PUT muda assinatura e cobrança, as listas vêm de 10 em 10 e cada fatura
 * nasce 40 dias antes do vencimento. Todo aviso chega duas vezes, parte chega dias depois e a ordem do dia vem trocada.
 * Em cada dia, de cada empresa: o acesso esperado, uma assinatura ativa no máximo e nenhuma fatura repetida.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { AsaasFalso } from "./helpers/asaas-falso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_60_dias_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const TOKEN = "token-ficticio-do-webhook-de-teste";
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const emails = vi.hoisted(() => [] as { para: string; assunto: string; dia: string }[]);
vi.mock("@/lib/email-provedor", async (original) => ({
  ...(await original<object>()),
  mandarPeloProvedor: vi.fn(async (_chave: string, e: { to: string; subject: string }) => { emails.push({ para: e.to, assunto: e.subject, dia: new Date().toISOString().slice(0, 10) }); return { ok: true }; }),
}));

const somar = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
/** CNPJ fictício com os dígitos certos. */
function cnpj(n: number) {
  const base = `9${String(n).padStart(7, "0")}0001`;
  const dv = (s: string) => { let p = s.length - 7, t = 0; for (const c of s) { t += Number(c) * p--; if (p < 2) p = 9; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
  const a = dv(base);
  return `${base}${a}${dv(`${base}${a}`)}`;
}

const INICIO = "2027-01-04";
const FIM_DO_TESTE = "2027-02-02";
const NOVAS = ["ePix", "eBoleto", "eCartao", "eTrocaForma", "eTrocaPlano", "eCancela", "eSemPlano"] as const;
type Nova = (typeof NOVAS)[number];

describe.skipIf(!URL_PG)("60 dias de empresa nova com o Asaas falso (PostgreSQL real)", () => {
  let prisma: any;
  let asaas: AsaasFalso;
  let rota: typeof import("@/app/api/assinatura/route");
  let rotaAviso: typeof import("@/app/api/webhooks/asaas/route");
  let rotaDono: typeof import("@/app/api/admin/assinaturas/[empresaId]/route");
  let rotaEmpresas: typeof import("@/app/api/admin/empresas/route");
  let rotaCron: typeof import("@/app/api/cron/assinaturas/route");
  let sessaoAss: typeof import("@/lib/assinatura/acesso-sessao");
  let bloqueio: typeof import("@/lib/assinatura/bloqueio");
  let PE = "", PC = "";
  const id = {} as Record<Nova, string>;

  beforeAll(async () => {
    asaas = await new AsaasFalso().iniciar();
    asaas.antecedencia = 40;
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    Object.assign(process.env, {
      DATABASE_URL: url, ASAAS_WEBHOOK_TOKEN: TOKEN, CRON_SECRET: "segredo-ficticio-do-cron", ASAAS_API_KEY: "chave-ficticia-de-teste", ASAAS_API_URL: asaas.url,
      FRIVO_EMAIL_API_KEY: "chave-ficticia-de-email", FRIVO_EMAIL_REMETENTE: "avisos@frivo.exemplo",
    });
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/assinatura/route");
    rotaAviso = await import("@/app/api/webhooks/asaas/route");
    rotaDono = await import("@/app/api/admin/assinaturas/[empresaId]/route");
    rotaEmpresas = await import("@/app/api/admin/empresas/route");
    rotaCron = await import("@/app/api/cron/assinaturas/route");
    sessaoAss = await import("@/lib/assinatura/acesso-sessao");
    bloqueio = await import("@/lib/assinatura/bloqueio");
    await prisma.empresa.create({ data: { id: "eCasa", nome: "Frivo (fictícia)", cnpj: "11.111.111/0001-11", email: "casa@frivo.exemplo" } });
    await prisma.usuario.create({ data: { id: "uDono", empresaId: "eCasa", nome: "Dono", email: "dono@frivo.exemplo", senha: "x", role: "SUPER_ADMIN" } });
    // As que já usam: uma sem linha de assinatura (uso livre) e uma isenta
    for (const [e, n] of [["eLivre", "22"], ["eIsenta", "33"]]) {
      await prisma.empresa.create({ data: { id: e, nome: `${e} (fictícia)`, cnpj: `${n}.222.222/0001-${n}`, email: `${e.toLowerCase()}@ficticia.exemplo` } });
      await prisma.usuario.create({ data: { id: `u_${e}`, empresaId: e, nome: `Adm ${e}`, email: `adm.${e.toLowerCase()}@ficticia.exemplo`, senha: "x", role: "ADMIN" } });
    }
    PE = (await prisma.planoFrivo.create({ data: { ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0 } })).id;
    PC = (await prisma.planoFrivo.create({ data: { ordem: 2, nome: "Completo", valorCentavos: 69700, diasTeste: 30, frivoIa: true, licitacoes: true } })).id;
  });

  afterAll(async () => {
    vi.useRealTimers();
    await asaas?.parar();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  /* ── Ajudantes ── */
  const relogio = (d: string, hora = "15:00") => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${d}T${hora}:00.000Z`)); };
  const json = async (res: Response) => ({ status: res.status, d: await res.json() });
  const comoDono = () => { sessao.atual = { user: { id: "uDono", name: "Dono", email: "dono@frivo.exemplo", empresaId: "eCasa", role: "SUPER_ADMIN", permissoes: {} } }; };
  const comoEmpresa = (empresaId: string) => { sessao.atual = { user: { id: `u_${empresaId}`, name: "Adm", email: "adm@ficticia.exemplo", empresaId, role: "ADMIN", permissoes: {} } }; };
  async function dono(empresaId: string, corpo: object) {
    comoDono();
    return json(await rotaDono.PATCH(new NextRequest(`http://localhost/api/admin/assinaturas/${empresaId}`, { method: "PATCH", body: JSON.stringify(corpo) }), { params: Promise.resolve({ empresaId }) }));
  }
  async function cliente(empresaId: string, corpo: object) {
    comoEmpresa(empresaId);
    const r = await json(await rota.POST(new NextRequest("http://localhost/api/assinatura", { method: "POST", body: JSON.stringify(corpo) })));
    expect(r.status, JSON.stringify(r.d)).toBe(200);
    return r.d;
  }
  const tela = async (empresaId: string) => { comoEmpresa(empresaId); return json(await rota.GET()); };
  const aviso = async (corpo: object) => {
    const r = await json(await rotaAviso.POST(new NextRequest("http://localhost/api/webhooks/asaas", { method: "POST", body: JSON.stringify(corpo), headers: { "asaas-access-token": TOKEN } })));
    expect(r.status).toBe(200);
    return r.d.resultado as string;
  };
  const faturas = (empresaId: string) => prisma.cobrancaFrivo.findMany({ where: { empresaId }, orderBy: [{ vencimento: "asc" }, { asaasCobrancaId: "asc" }] });
  /** O acesso de agora, pela sessão, e o que o middleware faz: gravar, consultar e abrir a assinatura para pagar. */
  async function acesso(empresaId: string) {
    const s = await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, ...sessaoAss.ASSINATURA_DA_SESSAO });
    const user = { assinaturaBloqueada: sessaoAss.assinaturaBloqueadaDe(s) };
    const pode = (rotaApi: string, metodo: string) => bloqueio.decisaoAssinatura(rotaApi, metodo, user) === null;
    expect(pode("/api/ordens", "GET")).toBe(true);
    expect(pode("/api/assinatura", "POST")).toBe(true);
    expect(pode("/api/configuracoes/exportar-dados", "POST")).toBe(true);
    return pode("/api/ordens", "POST") ? "grava" : "leitura";
  }

  /** Os avisos a entregar: duas vezes cada um, parte com 1 ou 2 dias de atraso, na ordem inversa dentro do dia. */
  const fila: { dia: string; corpo: any }[] = [];
  let nAviso = 0;
  const mandar = (hoje: string, corpo: object) => {
    const atraso = nAviso++ % 3;
    fila.push({ dia: somar(hoje, atraso), corpo }, { dia: somar(hoje, atraso + 1), corpo });
  };
  async function entregar(hoje: string) {
    const doDia = fila.filter((f) => f.dia <= hoje).reverse();
    fila.splice(0, fila.length, ...fila.filter((f) => f.dia > hoje));
    for (const f of doDia) resultados[await aviso(f.corpo)]++;
  }
  const resultados: Record<string, number> = { aplicado: 0, repetido: 0, ignorado: 0, desconhecido: 0 };
  const cobranca = (e: string, vencimento: string) => {
    const l = [...asaas.cobrancas.values()].filter((c) => !c.deleted && c.dueDate === vencimento && asaas.assinaturas.get(c.subscription!)?.externalReference === e);
    expect(l, `${e} ${vencimento}`).toHaveLength(1);
    return l[0];
  };
  /** Paga no Asaas e o aviso chega na hora: libera na hora. */
  async function pagar(e: string, vencimento: string, hoje: string, evento = "PAYMENT_RECEIVED") {
    const c = cobranca(e, vencimento);
    if (evento === "PAYMENT_CONFIRMED") asaas.pagarComCartao(c.id, hoje); else asaas.pagar(c.id, hoje);
    const corpo = asaas.aviso(evento, c.id);
    expect(await aviso(corpo)).toBe("aplicado");
    expect(await acesso(e)).toBe("grava");
    mandar(hoje, corpo); // e o mesmo aviso volta depois
  }

  /** O que cada empresa faz em cada dia. */
  const roteiro: Record<string, () => Promise<void>> = {
    "2027-01-23": async () => { await cliente(id.ePix, { acao: "assinar", planoId: PC, forma: "PIX" }); },
    "2027-01-28": async () => {
      await cliente(id.eBoleto, { acao: "assinar", planoId: PE, forma: "BOLETO" });
      await cliente(id.eCartao, { acao: "assinar", planoId: PC, forma: "CARTAO" });
      await cliente(id.eTrocaForma, { acao: "assinar", planoId: PC, forma: "CARTAO" });
      await cliente(id.eTrocaPlano, { acao: "assinar", planoId: PE, forma: "PIX" });
      await cliente(id.eCancela, { acao: "assinar", planoId: PC, forma: "PIX" });
    },
    "2027-02-02": async () => {
      for (const e of [id.ePix, id.eTrocaPlano, id.eCancela]) await pagar(e, FIM_DO_TESTE, "2027-02-02");
      // O cartão recusado: a fatura continua em aberto
      for (const e of [id.eCartao, id.eTrocaForma]) mandar("2027-02-02", asaas.aviso("PAYMENT_CREDIT_CARD_CAPTURE_REFUSED", cobranca(e, FIM_DO_TESTE).id));
    },
    "2027-02-05": async () => {
      await pagar(id.eCartao, FIM_DO_TESTE, "2027-02-05", "PAYMENT_CONFIRMED");
      // Com o cartão recusado, passa para o Pix: a fatura vencida também tem de aceitar Pix
      await cliente(id.eTrocaForma, { acao: "assinar", planoId: PC, forma: "PIX" });
      expect(cobranca(id.eTrocaForma, FIM_DO_TESTE)).toMatchObject({ status: "OVERDUE", billingType: "PIX", value: 697 });
      await pagar(id.eTrocaForma, FIM_DO_TESTE, "2027-02-05");
    },
    // Bloqueada, troca de plano: a fatura vencida continua com o plano e o valor dela; a próxima vem no plano novo
    "2027-02-11": async () => {
      await cliente(id.eBoleto, { acao: "assinar", planoId: PC, forma: "BOLETO" });
      expect((await faturas(id.eBoleto)).map((f: any) => [f.situacao, f.valorCentavos, f.planoNome])).toEqual([["VENCIDA", 39700, "Essencial"], ["PENDENTE", 69700, "Completo"]]);
      expect(await acesso(id.eBoleto)).toBe("leitura");
    },
    "2027-02-12": async () => { await pagar(id.eBoleto, FIM_DO_TESTE, "2027-02-12"); },
    "2027-02-14": async () => { await cliente(id.eCancela, { acao: "cancelar", motivo: "Teste de cancelamento" }); },
    "2027-02-16": async () => {
      const t = await cliente(id.eTrocaPlano, { acao: "assinar", planoId: PC, forma: "PIX" });
      expect(t.resumo).toMatchObject({ valorPagoCentavos: 39700, planoDoPeriodo: "Essencial", proxima: { data: "2027-03-02", valorCentavos: 69700 } });
    },
    "2027-02-20": async () => {
      await cliente(id.eSemPlano, { acao: "assinar", planoId: PE, forma: "PIX" });
      expect(await acesso(id.eSemPlano)).toBe("leitura"); // assinar sem pagar não libera
      await pagar(id.eSemPlano, "2027-02-20", "2027-02-20");
    },
    "2027-03-02": async () => {
      for (const e of [id.ePix, id.eTrocaPlano, id.eTrocaForma]) await pagar(e, "2027-03-02", "2027-03-02");
      await pagar(id.eCartao, "2027-03-02", "2027-03-02", "PAYMENT_CONFIRMED");
    },
    "2027-03-04": async () => {
      await cliente(id.eCancela, { acao: "assinar", planoId: PC, forma: "PIX" });
      await pagar(id.eCancela, "2027-03-04", "2027-03-04");
    },
  };
  /** Os dias em somente leitura de cada uma (de, até antes de pagar). */
  const leitura: Partial<Record<Nova, [string, string]>> = {
    eBoleto: ["2027-02-10", "2027-02-11"], eSemPlano: ["2027-02-03", "2027-02-19"], eCancela: ["2027-03-02", "2027-03-03"],
  };

  it("cadastro, 30 dias grátis, avisos, plano, Pix, boleto e cartão, recusa, atraso, bloqueio, trocas, cancelamento e volta", async () => {
    relogio(INICIO);
    expect((await dono("eIsenta", { acao: "isentar" })).status).toBe(200);
    for (const [i, e] of NOVAS.entries()) {
      comoDono();
      const r = await json(await rotaEmpresas.POST(new NextRequest("http://localhost/api/admin/empresas", { method: "POST", body: JSON.stringify({
        razaoSocial: `${e} Climatização Ltda (fictícia)`, cnpj: cnpj(i + 1), email: `${e.toLowerCase()}@ficticia.exemplo`,
        admin: { nome: `Adm ${e}`, email: `adm.${e.toLowerCase()}@ficticia.exemplo`, senha: "Ficticia#2027a" },
      }) })));
      expect(r.status, JSON.stringify(r.d)).toBe(201);
      id[e] = r.d.empresaId;
      expect((await dono(id[e], { acao: "iniciar-teste", planoId: PC })).status).toBe(200);
      expect((await tela(id[e])).d.assinatura).toMatchObject({ situacao: "TESTE", testeAte: FIM_DO_TESTE });
    }

    for (let n = 0; n < 60; n++) {
      const hoje = somar(INICIO, n);
      relogio(hoje, "10:43"); // o horário do cron (07h43 em Brasília)
      for (const a of asaas.passarODia(hoje)) mandar(hoje, a);
      const c = await json(await rotaCron.GET(new NextRequest("http://localhost/api/cron/assinaturas", { headers: { authorization: "Bearer segredo-ficticio-do-cron" } })));
      expect(c.status, JSON.stringify(c.d)).toBe(200);
      relogio(hoje);
      await entregar(hoje);
      for (const e of NOVAS) {
        const l = leitura[e];
        const esperado = l && hoje >= l[0] && hoje <= l[1] ? "leitura" : "grava";
        // No dia em que a empresa paga (ou volta), o acesso muda no roteiro
        const pagaHoje = l && hoje === somar(l[1], 1);
        if (!pagaHoje) expect(await acesso(id[e]), `${e} em ${hoje}`).toBe(esperado);
        if (!pagaHoje) { relogio(somar(hoje, 1), "02:30"); expect(await acesso(id[e]), `${e} em ${hoje}, 23h30`).toBe(esperado); relogio(hoje); }
      }
      await roteiro[hoje]?.();
      for (const e of NOVAS) {
        expect(asaas.ativasDa(id[e]).length, `${e} em ${hoje}`).toBeLessThanOrEqual(1);
        const venc = [...asaas.cobrancas.values()].filter((x) => !x.deleted && asaas.assinaturas.get(x.subscription!)!.externalReference === id[e]).map((x) => x.dueDate);
        expect(new Set(venc).size, `${e}: fatura repetida em ${hoje}`).toBe(venc.length);
      }
    }

    // O fim: o que a empresa pagou é o combinado, e o Frivo mostra o mesmo que o Asaas
    const pagas = async (e: Nova) => (await faturas(id[e])).filter((f: any) => f.situacao === "PAGA").map((f: any) => [f.vencimento.toISOString().slice(0, 10), f.valorCentavos, f.forma, f.planoNome]);
    expect(await pagas("ePix")).toEqual([["2027-02-02", 69700, "PIX", "Completo"], ["2027-03-02", 69700, "PIX", "Completo"]]);
    expect(await pagas("eBoleto")).toEqual([["2027-02-02", 39700, "BOLETO", "Essencial"]]);
    expect(await pagas("eCartao")).toEqual([["2027-02-02", 69700, "CARTAO", "Completo"], ["2027-03-02", 69700, "CARTAO", "Completo"]]);
    expect(await pagas("eTrocaForma")).toEqual([["2027-02-02", 69700, "PIX", "Completo"], ["2027-03-02", 69700, "PIX", "Completo"]]);
    expect(await pagas("eTrocaPlano")).toEqual([["2027-02-02", 39700, "PIX", "Essencial"], ["2027-03-02", 69700, "PIX", "Completo"]]);
    expect(await pagas("eCancela")).toEqual([["2027-02-02", 69700, "PIX", "Completo"], ["2027-03-04", 69700, "PIX", "Completo"]]);
    expect(await pagas("eSemPlano")).toEqual([["2027-02-20", 39700, "PIX", "Essencial"]]);
    for (const c of asaas.cobrancas.values()) {
      const f = await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: c.id } });
      const esperada = c.deleted ? "CANCELADA" : ({ PENDING: "PENDENTE", OVERDUE: "VENCIDA" } as Record<string, string>)[c.status] ?? "PAGA";
      // A removida antes de o Frivo saber dela não precisa existir aqui
      if (!f && c.deleted) continue;
      expect(f, `${c.id} ${c.dueDate}`).toMatchObject({ situacao: esperada, valorCentavos: Math.round(c.value * 100) });
    }
    expect(resultados.repetido).toBeGreaterThan(20);
    expect(fila.filter((f) => f.dia <= "2027-03-04")).toHaveLength(0);
  });

  it("avisos antes do fim do teste: 7, 3 e 1 dia, um de cada, só para quem ainda não escolheu o plano", () => {
    const de = (e: string) => emails.filter((m) => m.para === `adm.${e.toLowerCase()}@ficticia.exemplo`).map((m) => [m.dia, m.assunto]);
    const sete = ["2027-01-27", "Frivo: o teste grátis termina em 7 dias"];
    expect(de("eSemPlano")).toEqual([sete, ["2027-01-31", "Frivo: o teste grátis termina em 3 dias"], ["2027-02-02", "Frivo: o teste grátis termina hoje"]]);
    expect(de("ePix")).toEqual([]);
    for (const e of ["eBoleto", "eCartao", "eTrocaForma", "eTrocaPlano", "eCancela"]) expect(de(e), e).toEqual([sete]);
  });

  it("as que já usam sem cobrança continuam sem cobrança: nenhum aviso, fatura, trava nem pedido ao Asaas", async () => {
    for (const e of ["eLivre", "eIsenta"]) {
      expect((await tela(e)).status).toBe(404);
      expect(await acesso(e)).toBe("grava");
      expect(await faturas(e)).toEqual([]);
      expect(emails.filter((m) => m.para.includes(e.toLowerCase()))).toEqual([]);
      expect(asaas.pedidos.filter((p) => JSON.stringify(p).includes(e))).toEqual([]);
    }
    expect(await prisma.assinaturaFrivo.count({ where: { empresaId: "eLivre" } })).toBe(0);
    expect((await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "eIsenta" } })).situacao).toBe("ISENTA");
  });
});
