/**
 * O e-mail de cobrança que volta, em PostgreSQL real e com a biblioteca de verdade do Resend contra um servidor local.
 * Nada sai para fora.
 *  - o que voltou: o envio fica marcado, cada conta dele ganha "E-mail devolvido" no histórico e o aviso em Inadimplentes,
 *    uma vez só, mesmo com a rotina rodando de novo;
 *  - o entregue sai da fila; o que está a caminho é perguntado de novo; o antigo e o que não é cobrança ficam de fora;
 *  - a chave só de envio não é falha; a empresa com o serviço fora do ar não segura a outra; nada é enviado;
 *  - o e-mail seguinte, que chega, tira o aviso.
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/email-devolvido-pg
 */
import http from "node:http";
import { execFileSync } from "node:child_process";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { destinoDoEnvio, detalheDevolvida } from "@/lib/email-devolvido";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_email_devolvido_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000 });

const AGORA = new Date("2026-12-11T15:00:00.000Z");
const horas = (n: number) => new Date(AGORA.getTime() - n * 3_600_000);

describe("o que o provedor disse", () => {
  it("cada resposta tem um destino; a desconhecida espera", () => {
    expect(["bounced", "failed", "suppressed"].map(destinoDoEnvio)).toEqual(Array(3).fill("DEVOLVIDO"));
    expect(["delivered", "opened", "clicked", "complained"].map(destinoDoEnvio)).toEqual(Array(4).fill("ENTREGUE"));
    expect(["sent", "queued", "scheduled", "delivery_delayed", "canceled", "outro", null, undefined].map(destinoDoEnvio)).toEqual(Array(8).fill("ESPERAR"));
  });
  it("com mais de um endereço, não afirma qual voltou", () => {
    expect(detalheDevolvida("a@x.test")).toBe("E-mail para a@x.test. O endereço não existe ou recusou a mensagem. Conferir o e-mail de cobrança no cadastro do cliente.");
    expect(detalheDevolvida("a@x.test, b@x.test")).toContain("Pelo menos um dos endereços não existe");
  });
});

describe.skipIf(!URL_PG)("rotina dos e-mails devolvidos (PostgreSQL real)", () => {
  let prisma: any;
  let rodar: typeof import("@/lib/email-devolvido-server").conferirEmailsDevolvidos;
  /** O que o provedor responde a cada envio: o evento, ou o erro */
  const evento: Record<string, string | { status: number; name: string }> = {};
  const pedidos: { metodo: string; id: string; chave: string }[] = [];
  const servidor = http.createServer((req, res) => {
    const id = req.url!.split("/").pop()!, chave = String(req.headers.authorization);
    pedidos.push({ metodo: req.method!, id, chave });
    const r = chave.includes("so_envio") ? { status: 401, name: "restricted_api_key" } : evento[id] ?? { status: 404, name: "not_found" };
    if (typeof r === "string") res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ id, last_event: r, html: "<p>conteúdo do e-mail</p>" }));
    else res.writeHead(r.status, { "Content-Type": "application/json" }).end(JSON.stringify({ statusCode: r.status, name: r.name, message: "english text" }));
  });
  const log = (id: string, provedorId: string | null, referenciaId: string, extra: Record<string, unknown> = {}) => prisma.emailLog.create({
    data: { id, empresaId: "e1", para: "financeiro@salao.test", assunto: "Lembrete", referenciaId, referenciaTipo: "ContaReceber", status: "ENVIADO", provedorId, enviadoEm: horas(5), ...extra },
  });
  const situacao = async (id: string) => { const l = await prisma.emailLog.findUnique({ where: { id } }); return [l.status, l.devolvidoEm?.toISOString() ?? null]; };
  const historico = async (contaReceberId: string) => (await prisma.contaReceberEvento.findMany({ where: { contaReceberId } })).map((e: any) => e.tipo);

  beforeAll(async () => {
    await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", () => r()));
    vi.stubEnv("RESEND_BASE_URL", `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`);
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.ENCRYPTION_KEY ||= "chave-ficticia-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    ({ conferirEmailsDevolvidos: rodar } = await import("@/lib/email-devolvido-server"));
    for (const [i, e] of ["e1", "e2", "e3", "e4"].entries()) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e} (fictícia)`, cnpj: `11.222.333/000${i}-44`, email: `${e}@ficticio.test`, ativo: e !== "e4" } });
      await prisma.emailConfig.create({ data: { empresaId: e, ativo: true, remetente: `cobranca@${e}.test`, apiKey: criptografar(e === "e2" ? "re_so_envio" : `re_${e}`) } });
      await prisma.cliente.create({ data: { id: `cli-${e}`, empresaId: e, nome: "Salão Fictício", cpfCnpj: `22.333.444/000${i}-55` } });
    }
    const conta = (id: string, empresaId = "e1") => prisma.contaReceber.create({ data: { id, empresaId, clienteId: `cli-${empresaId}`, numero: id.toUpperCase(), descricao: "Serviço", valor: 100, status: "A_RECEBER", dataVencimento: new Date("2026-12-01T00:00:00Z") } });
    for (const c of ["cr1", "cr2", "cr3", "cr4", "cr5"]) await conta(c);
    for (const e of ["e2", "e3", "e4"]) await conta(`cr-${e}`, e);
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
    vi.unstubAllEnvs(); servidor.closeAllConnections(); await new Promise((r) => servidor.close(r));
  });

  it("marca o que voltou em cada conta do envio, uma vez só, e não manda nada", async () => {
    evento["em-volta"] = "bounced"; evento["em-chega"] = "delivered"; evento["em-caminho"] = "delivery_delayed"; evento["em-antigo"] = "bounced"; evento["em-os"] = "bounced";
    await log("l1", "em-volta", "cr1"); await log("l2", "em-volta", "cr2");
    await log("l3", "em-chega", "cr3"); await log("l4", "em-caminho", "cr4");
    await log("l5", "em-antigo", "cr5", { enviadoEm: horas(24 * 6) });
    await log("l6", "em-os", "os1", { referenciaTipo: "OrdemServico" });
    await log("l7", null, "cr5", { status: "ERRO", erro: "Endereço inválido" });
    await log("l8", "em-sumiu", "cr5", { enviadoEm: horas(6) });

    expect(await rodar({ agora: AGORA, empresaId: "e1" })).toEqual({ conferidos: 3, devolvidos: 1, semAcesso: 0 });
    expect(await situacao("l1")).toEqual(["ERRO", AGORA.toISOString()]);
    expect(await situacao("l2")).toEqual(["ERRO", AGORA.toISOString()]);
    expect([await situacao("l3"), await situacao("l4"), await situacao("l5"), await situacao("l6")]).toEqual([["ENTREGUE", null], ["ENVIADO", null], ["ENVIADO", null], ["ENVIADO", null]]);
    expect([await historico("cr1"), await historico("cr2"), await historico("cr3"), await historico("cr5")]).toEqual([["COBRANCA_DEVOLVIDA"], ["COBRANCA_DEVOLVIDA"], [], []]);
    expect(pedidos.every((p) => p.metodo === "GET")).toBe(true);
    expect(pedidos.map((p) => p.id).sort()).toEqual(["em-caminho", "em-chega", "em-sumiu", "em-volta"]);

    // De novo: só pergunta pelo que ainda está a caminho (e pelo desconhecido), e não repete o histórico
    pedidos.length = 0;
    expect(await rodar({ agora: AGORA, empresaId: "e1" })).toEqual({ conferidos: 1, devolvidos: 0, semAcesso: 0 });
    expect(await historico("cr1")).toEqual(["COBRANCA_DEVOLVIDA"]);
  });

  it("aparece no histórico de cobranças e em Inadimplentes; o envio seguinte que chega tira o aviso", async () => {
    const { inadimplentesDaEmpresa, historicoCobrancaCliente } = await import("@/lib/financeiro/inadimplentes-server");
    const marcadas = async () => (await inadimplentesDaEmpresa("e1", AGORA)).clientes.flatMap((c) => c.parcelas).filter((p) => p.emailDevolvido).map((p) => p.id).sort();
    expect((await historicoCobrancaCliente("e1", "cli-e1")).map((e) => [e.rotulo, e.quem])).toEqual([["E-mail devolvido", "Frivo"], ["E-mail devolvido", "Frivo"]]);
    expect(await marcadas()).toEqual(["cr1", "cr2"]);
    await log("l9", "em-novo", "cr1", { enviadoEm: horas(1) });
    expect(await marcadas()).toEqual(["cr2"]);
  });

  it("o devolvido conta como e-mail que já saiu: a rotina não manda outro igual no mesmo dia", async () => {
    const { JA_SAIU } = await import("@/lib/email-devolvido");
    expect((await prisma.emailLog.findMany({ where: { empresaId: "e1", ...JA_SAIU }, orderBy: { id: "asc" } })).map((l: any) => l.id)).toEqual(["l1", "l2", "l3", "l4", "l5", "l6", "l8", "l9"]);
  });

  it("a fatura que volta escreve nas parcelas dela", async () => {
    await prisma.medicao.create({ data: { id: "m1", empresaId: "e1", clienteId: "cli-e1", numero: "MED-1", tokenPublico: "tok-ficticio-1", valorTotal: 100 } as any });
    await prisma.contaReceber.update({ where: { id: "cr4" }, data: { medicaoId: "m1" } });
    evento["em-fatura"] = "bounced";
    await log("l10", "em-fatura", "m1", { referenciaTipo: "Medicao" });
    await rodar({ agora: AGORA, empresaId: "e1" });
    expect(await historico("cr4")).toEqual(["COBRANCA_DEVOLVIDA"]);
  });

  it("chave só de envio não é falha; a empresa fora do ar não segura a outra; a inativa fica de fora", async () => {
    pedidos.length = 0;
    evento["em-e3"] = { status: 500, name: "internal_server_error" }; evento["em-e4"] = "bounced";
    await log("l11", "em-e2", "cr-e2", { empresaId: "e2" }); await log("l12", "em-e2b", "cr-e2", { empresaId: "e2" });
    await log("l13", "em-e3", "cr-e3", { empresaId: "e3" }); await log("l14", "em-e4", "cr-e4", { empresaId: "e4" });
    const r = await rodar({ agora: AGORA });
    expect([r.devolvidos, r.semAcesso]).toEqual([0, 1]);
    expect(pedidos.filter((p) => p.chave.includes("so_envio"))).toHaveLength(1);
    expect(pedidos.some((p) => p.id === "em-e4")).toBe(false);
    expect([await situacao("l11"), await situacao("l13"), await situacao("l14")]).toEqual(Array(3).fill(["ENVIADO", null]));
    // A chave de cada empresa só pergunta pelos envios dela
    expect(pedidos.filter((p) => p.id === "em-e3").every((p) => p.chave === "Bearer re_e3")).toBe(true);
  });

  it("cada envio guarda o código do provedor", async () => {
    const { enviarEmail } = await import("@/lib/email");
    evento.emails = "sent"; // POST /emails devolve o id "emails" no servidor de teste
    await enviarEmail("e1", { tipo: "COBRANCA", para: "a@x.test", variaveis: {}, referenciaId: "cr3", referenciaTipo: "ContaReceber" } as any);
    expect((await prisma.emailLog.findFirst({ where: { para: "a@x.test" } }))).toMatchObject({ status: "ENVIADO", provedorId: "emails", devolvidoEm: null });
  });
});
