/**
 * Boleto do Inter — o Pix do boleto, PostgreSQL real e rotas reais (o Inter e o Resend são simulados):
 *  - a emissão guarda o "copia e cola" que o banco devolve e a tela recebe na resposta;
 *  - o e-mail do boleto leva o Pix (escapado), além da linha digitável;
 *  - a conferência preenche o Pix que faltava (só de boleto em aberto) e nunca troca o que já existe;
 *  - mudar o vencimento lê o Pix de novo.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/inter-pix-boleto-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_pix_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const inter = vi.hoisted(() => ({ n: 0, consulta: {} as any }));
const resend = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: async (m: any) => { resend.enviados.push(m); return { data: { id: "x" } }; } };
  },
}));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async () => ({
    codigoSolicitacao: `cs-${++inter.n}`, nossoNumero: `nn-${inter.n}`, codigoBarras: "0779 BARRAS", linhaDigitavel: "07790.00116 LINHA",
    pixCopiaECola: `00020101PIX-${inter.n}<&>`,
  })),
  baixarPdfBoletoInter: vi.fn(async () => `data:application/pdf;base64,${Buffer.from("%PDF-1.4").toString("base64")}`),
  consultarBoletoInter: vi.fn(async () => inter.consulta),
  alterarVencimentoBoletoInter: vi.fn(async () => {}),
  cancelarBoletoInter: vi.fn(async () => {}),
}));

const logar = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const AGORA = new Date("2026-11-15T15:00:00.000Z");
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Boleto do Inter — Pix do boleto (PostgreSQL real)", () => {
  let prisma: any;
  const comBoleto = async () => {
    const r = await chamar("contas-receber", "POST", {}, { clienteId: "c1", descricao: "Manutenção", valor: 700, dataVencimento: "2026-11-20" });
    expect(r.status).toBe(201);
    const b = await chamar("contas-receber/[id]/boleto", "POST", { id: r.json.id }, { vencimento: "2026-11-20" });
    expect(b.status).toBe(201);
    return { id: r.json.id as string, resposta: b.json };
  };
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql", "2027-05-09_recebimento_juros_desconto.sql", "2027-05-11_boleto_pix_copia_e_cola.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["contas-receber", "contas-receber/[id]/boleto", "contas-receber/[id]/boleto/enviar", "contas-receber/[id]/boleto/situacao"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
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

  beforeEach(() => { resend.enviados.length = 0; inter.consulta = { cobranca: { situacao: "A_RECEBER" }, boleto: {} }; logar(); });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a emissão guarda o Pix do boleto e a tela recebe na resposta", async () => {
    const { id, resposta } = await comBoleto();
    const c = await conta(id);
    expect(c.boletoPixCopiaECola).toBe(`00020101PIX-${inter.n}<&>`);
    expect(resposta.boletoPixCopiaECola).toBe(c.boletoPixCopiaECola);
  });

  it("o e-mail do boleto leva o Pix escapado, depois da linha digitável", async () => {
    const { id } = await comBoleto();
    resend.enviados.length = 0;
    expect((await chamar("contas-receber/[id]/boleto/enviar", "POST", { id })).status).toBe(200);
    const html: string = resend.enviados[0].html;
    expect(html).toContain("Ou pague por Pix");
    expect(html).toContain(`00020101PIX-${inter.n}&lt;&amp;&gt;`);
    expect(html.indexOf("07790.00116 LINHA")).toBeLessThan(html.indexOf("Ou pague por Pix"));
  });

  it("boleto sem Pix: o e-mail sai sem o bloco", async () => {
    const { id } = await comBoleto();
    await prisma.contaReceber.update({ where: { id }, data: { boletoPixCopiaECola: null } });
    resend.enviados.length = 0;
    expect((await chamar("contas-receber/[id]/boleto/enviar", "POST", { id })).status).toBe(200);
    expect(resend.enviados[0].html).not.toContain("Ou pague por Pix");
  });

  it("a conferência preenche o Pix que faltava e não troca o que já existe", async () => {
    const { id } = await comBoleto();
    const original = (await conta(id)).boletoPixCopiaECola;
    inter.consulta = { cobranca: { situacao: "A_RECEBER" }, boleto: {}, pix: { txid: "T", pixCopiaECola: "PIX-DO-BANCO" } };
    expect((await chamar("contas-receber/[id]/boleto/situacao", "POST", { id })).status).toBe(200);
    expect((await conta(id)).boletoPixCopiaECola).toBe(original);

    await prisma.contaReceber.update({ where: { id }, data: { boletoPixCopiaECola: null } });
    expect((await chamar("contas-receber/[id]/boleto/situacao", "POST", { id })).status).toBe(200);
    expect((await conta(id)).boletoPixCopiaECola).toBe("PIX-DO-BANCO");
  });

  it("a conferência de boleto cancelado no banco não traz o Pix", async () => {
    const { id } = await comBoleto();
    await prisma.contaReceber.update({ where: { id }, data: { boletoPixCopiaECola: null } });
    inter.consulta = { cobranca: { situacao: "CANCELADO" }, boleto: {}, pix: { txid: "T", pixCopiaECola: "PIX-CANCELADO" } };
    expect((await chamar("contas-receber/[id]/boleto/situacao", "POST", { id })).status).toBe(200);
    expect((await conta(id)).boletoPixCopiaECola).toBeNull();
  });

  it("mudar o vencimento lê o Pix de novo", async () => {
    const { id } = await comBoleto();
    inter.consulta = { cobranca: { situacao: "A_RECEBER" }, boleto: { linhaDigitavel: "07790 NOVA" }, pix: { txid: "T", pixCopiaECola: "PIX-NOVO" } };
    expect((await chamar("contas-receber/[id]/boleto", "PATCH", { id }, { vencimento: "2026-11-30" })).status).toBe(200);
    const c = await conta(id);
    expect(c.boletoLinhaDigitavel).toBe("07790 NOVA");
    expect(c.boletoPixCopiaECola).toBe("PIX-NOVO");
  });
});
