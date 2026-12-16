/**
 * Boleto do Inter — segunda via, PostgreSQL real e rotas reais (o Inter e o Resend são simulados):
 *  - portal: o PDF do banco só para a conta da empresa E do cliente da sessão, com "ver boletos", e só boleto que vale;
 *  - e-mail: o boleto vai com o PDF do banco em anexo e a linha digitável no corpo;
 *  - o envio pela tela (manual) não depende do aviso automático ligado; o cadastro do cliente vale sempre;
 *  - sem PDF nem linha (banco ainda emitindo): não envia.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/inter-segunda-via-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_2via_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PDF = Buffer.from("%PDF-1.4 boleto");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const portal = vi.hoisted(() => ({ sessao: null as any }));
const inter = vi.hoisted(() => ({ n: 0, pdfs: [] as [string, string][], falhar: false }));
const resend = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => portal.sessao) }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: async (m: any) => { resend.enviados.push(m); return { data: { id: "x" } }; } };
  },
}));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async () => ({ codigoSolicitacao: `cs-${++inter.n}`, nossoNumero: `nn-${inter.n}`, codigoBarras: "0779 BARRAS", linhaDigitavel: "07790.00116 LINHA" })),
  baixarPdfBoletoInter: vi.fn(async (empresaId: string, cs: string) => {
    if (inter.falhar) throw new Error("fora do ar");
    inter.pdfs.push([empresaId, cs]);
    return `data:application/pdf;base64,${Buffer.from("%PDF-1.4 boleto").toString("base64")}`;
  }),
  consultarBoletoInter: vi.fn(async () => ({ cobranca: { situacao: "A_RECEBER" }, boleto: {} })),
  cancelarBoletoInter: vi.fn(async () => {}),
}));

const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
const noPortal = (clienteId = "c1", empresaId = "e1", verBoletos = true) => {
  portal.sessao = { user: { id: `p-${clienteId}`, empresaId, clienteId, trocarSenha: false, permissoes: { verFinanceiro: true, verBoletos } } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("Content-Type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json() : null, bytes: tipo.includes("pdf") ? Buffer.from(await res.arrayBuffer()) : null };
}

const AGORA = new Date("2026-11-15T15:00:00.000Z");
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Boleto do Inter — segunda via (PostgreSQL real)", () => {
  let prisma: any;
  const pdfPortal = (id: string) => chamar("portal/boletos/[id]/pdf", "GET", { id });
  const enviar = (id: string) => chamar("contas-receber/[id]/boleto/enviar", "POST", { id });
  const comBoleto = async (clienteId = "c1", empresaId = "e1") => {
    logar(empresaId);
    const r = await chamar("contas-receber", "POST", {}, { clienteId, descricao: "Manutenção", valor: 700, dataVencimento: "2026-11-20" });
    expect(r.status).toBe(201);
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id: r.json.id }, { vencimento: "2026-11-20" })).status).toBe(201);
    logar();
    return prisma.contaReceber.findUnique({ where: { id: r.json.id } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["contas-receber", "contas-receber/[id]/boleto", "contas-receber/[id]/boleto/enviar", "portal/boletos/[id]/pdf"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", email: "fin@hospital.com", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" },
      { id: "c3", empresaId: "e1", nome: "Escola", cpfCnpj: "11444777000161", email: "fin@escola.com", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" },
      { id: "c2", empresaId: "e2", nome: "Hospital", cpfCnpj: "11222333000181", email: "fin@hospital.com", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" },
    ] });
    await prisma.integracaoInter.createMany({ data: [{ empresaId: "e1", ativo: true }, { empresaId: "e2", ativo: true }] });
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    const { criptografar } = await import("@/lib/crypto");
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "avisos@ct.com.br", notifBoletoEmitido: false } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  beforeEach(() => { inter.pdfs = []; inter.falhar = false; resend.enviados.length = 0; logar(); noPortal(); });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("portal: o cliente baixa o PDF do banco do próprio boleto", async () => {
    const c = await comBoleto();
    const r = await pdfPortal(c.id);
    expect(r.status).toBe(200);
    expect(r.tipo).toBe("application/pdf");
    expect(r.bytes!.equals(PDF)).toBe(true);
    expect(inter.pdfs).toEqual([["e1", c.boletoId]]);
  });

  it("portal: outro cliente, outra empresa ou sem ver boletos não baixa", async () => {
    const c = await comBoleto();
    noPortal("c3");
    expect((await pdfPortal(c.id)).status).toBe(404);
    noPortal("c1", "e2");
    expect((await pdfPortal(c.id)).status).toBe(404);
    noPortal("c1", "e1", false);
    expect((await pdfPortal(c.id)).status).toBe(403);
    portal.sessao = null;
    expect((await pdfPortal(c.id)).status).toBe(401);
    expect(inter.pdfs).toEqual([]);
  });

  it("portal: boleto cancelado ou pago não é oferecido", async () => {
    const c = await comBoleto();
    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoStatus: "CANCELADO" } });
    expect((await pdfPortal(c.id)).status).toBe(404);
    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoStatus: "PAGO" } });
    expect((await pdfPortal(c.id)).status).toBe(404);
  });

  it("portal: banco fora do ar responde 502", async () => {
    const c = await comBoleto();
    inter.falhar = true;
    expect((await pdfPortal(c.id)).status).toBe(502);
  });

  it("e-mail pela tela: vai com o PDF em anexo e a linha no corpo, mesmo com o aviso automático desligado", async () => {
    const c = await comBoleto();
    const r = await enviar(c.id);
    expect(r.status).toBe(200);
    expect(resend.enviados).toHaveLength(1);
    const [m] = resend.enviados;
    expect(m.to).toBe("fin@hospital.com");
    expect(m.html).toContain("07790.00116 LINHA");
    const anexo = m.attachments.find((a: any) => a.filename.endsWith(".pdf"));
    expect(anexo.filename).toBe(`boleto-${c.numero.replace(/[^\w.-]/g, "")}.pdf`);
    expect(Buffer.from(anexo.content).equals(PDF)).toBe(true);
    const ev = await prisma.contaReceberEvento.findMany({ where: { contaReceberId: c.id, tipo: "COBRANCA_ENVIADA" } });
    expect(ev).toHaveLength(1);
  });

  it("e-mail automático respeita o aviso desligado; o cadastro do cliente vale sempre", async () => {
    const c = await comBoleto();
    const { enviarBoleto } = await import("@/lib/email");
    expect((await enviarBoleto(c.id)).ok).toBe(false);
    expect(resend.enviados).toHaveLength(0);
    await prisma.cliente.update({ where: { id: "c1" }, data: { emailReceberBoletos: false } });
    const r = await enviar(c.id);
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe("O cliente não recebe boletos por e-mail (cadastro do cliente).");
    expect(resend.enviados).toHaveLength(0);
    await prisma.cliente.update({ where: { id: "c1" }, data: { emailReceberBoletos: true } });
  });

  it("e-mail: sem PDF e sem linha não envia; sem PDF com linha envia sem anexo", async () => {
    const c = await comBoleto();
    inter.falhar = true;
    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoLinhaDigitavel: null, boletoCodigoBarras: null } });
    const r = await enviar(c.id);
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe("O banco ainda não entregou o boleto. Tente de novo em instantes.");
    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoLinhaDigitavel: "07790.00116 LINHA" } });
    expect((await enviar(c.id)).status).toBe(200);
    expect(resend.enviados[0].attachments?.some((a: any) => a.filename.endsWith(".pdf")) ?? false).toBe(false);
  });

  it("e-mail: sem e-mail configurado avisa a tela para abrir o e-mail do usuário; boleto cancelado ou de outra empresa não vai", async () => {
    const e2 = await comBoleto("c2", "e2");
    logar("e2");
    const r = await enviar(e2.id);
    expect(r.status).toBe(400);
    expect(r.json.semConfiguracao).toBe(true);
    logar();
    expect((await enviar(e2.id)).status).toBe(404);
    const c = await comBoleto();
    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoStatus: "CANCELADO" } });
    expect((await enviar(c.id)).status).toBe(400);
    expect(resend.enviados).toHaveLength(0);
  });
});
