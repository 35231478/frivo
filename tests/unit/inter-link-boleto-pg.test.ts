/**
 * Boleto do Inter — o link no e-mail, PostgreSQL real e rotas reais (o Inter e o Resend são simulados):
 *  - o e-mail do boleto e o lembrete levam o botão com um link assinado do Frivo (o Inter não entrega URL);
 *  - o link abre o PDF do banco sem login;
 *  - link adulterado, de outra conta, de boleto trocado, cancelado ou pago: 404, sem chamar o banco.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/inter-link-boleto-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_link_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PDF = Buffer.from("%PDF-1.4 boleto");
const BASE = "https://app.frivo.exemplo";

const sessao = vi.hoisted(() => ({ atual: null as any }));
const inter = vi.hoisted(() => ({ n: 0, pdfs: [] as [string, string][] }));
const resend = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: async (m: any) => { resend.enviados.push(m); return { data: { id: "x" } }; } };
  },
}));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async () => ({ codigoSolicitacao: `cs-${++inter.n}`, nossoNumero: `nn-${inter.n}`, codigoBarras: "0779 BARRAS", linhaDigitavel: "07790.00116 LINHA" })),
  baixarPdfBoletoInter: vi.fn(async (empresaId: string, cs: string) => {
    inter.pdfs.push([empresaId, cs]);
    return `data:application/pdf;base64,${Buffer.from("%PDF-1.4 boleto").toString("base64")}`;
  }),
  consultarBoletoInter: vi.fn(async () => ({ cobranca: { situacao: "A_RECEBER" }, boleto: {} })),
  cancelarBoletoInter: vi.fn(async () => {}),
}));

const logar = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("Content-Type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json() : null, bytes: tipo.includes("pdf") ? Buffer.from(await res.arrayBuffer()) : null };
}
const pdfPeloLink = (token: string) => chamar("publico/boleto/[token]", "GET", { token });
const tokenDoLink = (url: string) => url.slice(`${BASE}/api/publico/boleto/`.length);

const AGORA = new Date("2026-11-15T15:00:00.000Z");
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Boleto do Inter — link no e-mail (PostgreSQL real)", () => {
  let prisma: any;
  const comBoleto = async () => {
    logar();
    const r = await chamar("contas-receber", "POST", {}, { clienteId: "c1", descricao: "Manutenção", valor: 700, dataVencimento: "2026-11-20" });
    expect(r.status).toBe(201);
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id: r.json.id }, { vencimento: "2026-11-20" })).status).toBe(201);
    return prisma.contaReceber.findUnique({ where: { id: r.json.id } });
  };
  const linkDoEmail = async (id: string) => {
    resend.enviados.length = 0;
    expect((await chamar("contas-receber/[id]/boleto/enviar", "POST", { id })).status).toBe(200);
    const href = /href="([^"]*\/api\/publico\/boleto\/[^"]+)"/.exec(resend.enviados[0].html)?.[1];
    expect(href).toBeTruthy();
    inter.pdfs = []; // o anexo do e-mail já baixou o PDF; daqui em diante conta só o link
    return href!;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql", "2027-05-09_recebimento_juros_desconto.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_URL = BASE;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["contas-receber", "contas-receber/[id]/boleto", "contas-receber/[id]/boleto/enviar", "publico/boleto/[token]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", email: "fin@hospital.com", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" } });
    await prisma.integracaoInter.create({ data: { empresaId: "e1", ativo: true } });
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    const { criptografar } = await import("@/lib/crypto");
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "avisos@ct.com.br" } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  beforeEach(() => { inter.pdfs = []; resend.enviados.length = 0; logar(); });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("o e-mail do boleto leva o botão com o link, e o link abre o PDF do banco sem login", async () => {
    const c = await comBoleto();
    const link = await linkDoEmail(c.id);
    expect(link.startsWith(`${BASE}/api/publico/boleto/${c.id}.`)).toBe(true);
    expect(resend.enviados[0].html).toContain("Baixar boleto");
    sessao.atual = null;
    const r = await pdfPeloLink(tokenDoLink(link));
    expect(r.status).toBe(200);
    expect(r.tipo).toBe("application/pdf");
    expect(r.bytes!.equals(PDF)).toBe(true);
    expect(inter.pdfs).toEqual([["e1", c.boletoId]]);
  });

  it("o lembrete de vencimento leva o mesmo link", async () => {
    const c = await comBoleto();
    const link = await linkDoEmail(c.id);
    resend.enviados.length = 0;
    const { enviarLembreteVencimento } = await import("@/lib/email");
    expect((await enviarLembreteVencimento(c.id)).ok).toBe(true);
    expect(resend.enviados[0].html).toContain(link);
  });

  it("link adulterado ou com o id de outra conta: 404, sem chamar o banco", async () => {
    const a = await comBoleto();
    const b = await comBoleto();
    const token = tokenDoLink(await linkDoEmail(a.id));
    const [, sig] = token.split(".");
    expect((await pdfPeloLink(`${b.id}.${sig}`)).status).toBe(404);
    expect((await pdfPeloLink(`${a.id}.${sig.slice(0, -2)}xx`)).status).toBe(404);
    expect((await pdfPeloLink(a.id)).status).toBe(404);
    expect((await pdfPeloLink("lixo")).status).toBe(404);
    expect(inter.pdfs).toEqual([]);
  });

  it("boleto trocado, cancelado ou pago: o link antigo morre", async () => {
    const c = await comBoleto();
    const token = tokenDoLink(await linkDoEmail(c.id));
    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoId: "cs-outro" } });
    expect((await pdfPeloLink(token)).status).toBe(404);
    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoId: c.boletoId, boletoStatus: "CANCELADO" } });
    expect((await pdfPeloLink(token)).status).toBe(404);
    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoStatus: "EMITIDO", status: "RECEBIDO" } });
    expect((await pdfPeloLink(token)).status).toBe(404);
    await prisma.contaReceber.update({ where: { id: c.id }, data: { status: "A_RECEBER" } });
    expect((await pdfPeloLink(token)).status).toBe(200);
  });
});
