/**
 * Frente F, item 2: NFS-e em lote, com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`), as
 * rotas de verdade, o PlugNotas e o Resend trocados. Prova:
 *  - o zip do período traz o PDF e o XML das notas de PRODUÇÃO autorizadas e canceladas, e o resumo.csv; ficam de fora
 *    a homologação, a rejeitada, a de outro mês e a de OUTRA EMPRESA (multiempresa);
 *  - o arquivo que o PlugNotas não devolve vira uma linha no resumo, sem derrubar o lote;
 *  - período sem nota → 404 com o motivo;
 *  - o envio manda o zip anexo, com o modelo "Notas fiscais ao contador", e fica no registro com o período; a prévia
 *    mostra esse último envio e sugere os contadores DA EMPRESA;
 *  - e-mail inválido → 400; sem Financeiro › Fiscal → 403. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/nfse-lote-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { inflateRawSync } from "node:zlib";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_LOTE_VAZIO } from "@/lib/nfse/lote";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_lote_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@clima.com", empresaId, role, permissoes, tecnicoId: null } };
};

const plug = vi.hoisted(() => ({ pedidos: [] as string[] }));
vi.mock("@/lib/nfse/plugnotas", async (original) => {
  const real = await original<typeof import("@/lib/nfse/plugnotas")>();
  return {
    ...real,
    baixarNfse: async (_amb: string, tipo: "pdf" | "xml", id: string) => {
      plug.pedidos.push(`${tipo}:${id}`);
      if (id === "pn-sem-xml" && tipo === "xml") throw new real.ErroPlugNotas("Arquivo indisponível no PlugNotas.", 404);
      return { bytes: new TextEncoder().encode(`${tipo} de ${id}`), contentType: tipo === "pdf" ? "application/pdf" : "application/xml" };
    },
  };
});
const resend = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("resend", () => ({
  Resend: class { emails = { send: async (m: any) => { resend.enviados.push(m); return { data: { id: "x" } }; } }; },
}));
vi.setConfig({ testTimeout: 60_000 });

/** Os arquivos de um zip (lê o diretório central; DEFLATE ou guardado) */
function lerZip(buf: Buffer): Record<string, string> {
  const fim = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const total = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  const saida: Record<string, string> = {};
  for (let i = 0; i < total; i++) {
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20);
    const nLen = buf.readUInt16LE(p + 28), xLen = buf.readUInt16LE(p + 30), cLen = buf.readUInt16LE(p + 32);
    const nome = buf.subarray(p + 46, p + 46 + nLen).toString("utf8");
    const local = buf.readUInt32LE(p + 42);
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dados = buf.subarray(ini, ini + tam);
    saida[nome] = (metodo === 8 ? inflateRawSync(dados) : dados).toString("utf8");
    p += 46 + nLen + xLen + cLen;
  }
  return saida;
}

async function rota(modulo: () => Promise<any>, metodo: "GET" | "POST", url: string, corpo?: unknown) {
  const mod = await modulo();
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  return (await mod[metodo](req)) as Response;
}
const baixar = (qs: string) => rota(() => import("@/app/api/fiscal/notas/lote/route"), "GET", `http://localhost/api/fiscal/notas/lote?${qs}`);
const previa = (qs: string) => rota(() => import("@/app/api/fiscal/notas/lote/previa/route"), "GET", `http://localhost/api/fiscal/notas/lote/previa?${qs}`);
const enviar = (corpo: unknown) => rota(() => import("@/app/api/fiscal/notas/lote/enviar/route"), "POST", "http://localhost/api/fiscal/notas/lote/enviar", corpo);

describe.skipIf(!URL_PG)("NFS-e em lote: zip do período e envio ao contador (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    await Promise.all([
      import("@/app/api/fiscal/notas/lote/route"), import("@/app/api/fiscal/notas/lote/previa/route"), import("@/app/api/fiscal/notas/lote/enviar/route"),
    ]);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício LTDA", nomeFantasia: "Clima Fictício", cnpj: "12345678000190", email: "contato@clima.com" },
      { id: "e2", nome: "Frio Fictício", cnpj: "98765432000110", email: "e2@x.com" },
    ] });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "avisos@frivo.app", nomeRemetente: "Clima Fictício" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra empresa", cpfCnpj: "33333333000133" },
    ] });
    // Contador da e1 (perfil do tipo Contador) e um da e2, que não pode aparecer na prévia da e1
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pc1", empresaId: "e1", nome: "Contador", tipo: "CONTADOR", permissoes: {} },
      { id: "pc2", empresaId: "e2", nome: "Contador", tipo: "CONTADOR", permissoes: {} },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@clima.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" },
      { id: "uc1", empresaId: "e1", nome: "Carla Contábil", email: "carla@contabil.com", senha: "x", perfilAcessoId: "pc1" },
      { id: "uc2", empresaId: "e2", nome: "Outro Contador", email: "outro@contabil.com", senha: "x", perfilAcessoId: "pc2" },
    ] });
    const nota = (id: string, d: Partial<Record<string, unknown>>) => ({
      id, empresaId: "e1", clienteId: "c1", origem: "OS", ambiente: "PRODUCAO", status: "CONCLUIDO", grupo: "SERVICO",
      valorServicos: 100, discriminacao: "Manutenção", tomadorCpfCnpj: "11222333000181", tomadorNome: "Colégio Fictício",
      plugnotasId: `pn-${id}`, numero: `2026${id}`, autorizadaEm: new Date("2026-11-10T15:00:00Z"), ...d,
    });
    await prisma.notaFiscal.createMany({ data: [
      nota("001", { valorServicos: 680 }),
      nota("002", { status: "CANCELADO", valorServicos: 420, autorizadaEm: new Date("2026-11-05T15:00:00Z") }),
      nota("003", { plugnotasId: "pn-sem-xml", valorServicos: 50, autorizadaEm: new Date("2026-11-20T15:00:00Z") }),
      nota("004", { ambiente: "HOMOLOGACAO" }),
      nota("005", { status: "REJEITADO", plugnotasId: null, numero: null, autorizadaEm: null }),
      nota("006", { autorizadaEm: new Date("2026-12-02T15:00:00Z") }),
      nota("007", { empresaId: "e2", clienteId: "c2" }),
    ] });
    logar();
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { resend.enviados.length = 0; plug.pedidos.length = 0; logar(); });

  it("o zip de novembro: PDF e XML das autorizadas e da cancelada de produção, e o resumo; o que não veio fica no resumo", async () => {
    const r = await baixar("mes=2026-11");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/zip");
    expect(r.headers.get("Content-Disposition")).toBe('attachment; filename="notas-fiscais-2026-11.zip"');
    expect(r.headers.get("X-Notas")).toBe("3");
    expect(r.headers.get("X-Arquivos-Faltando")).toBe("1");
    const zip = lerZip(Buffer.from(await r.arrayBuffer()));
    expect(Object.keys(zip).sort()).toEqual([
      "PDF/nfse-2026001.pdf", "PDF/nfse-2026002.pdf", "PDF/nfse-2026003.pdf", "XML/nfse-2026001.xml", "XML/nfse-2026002.xml", "resumo.csv",
    ]);
    expect(zip["XML/nfse-2026001.xml"]).toBe("xml de pn-001");
    const csv = zip["resumo.csv"].replace(/^\uFEFF/, "").trim().split("\r\n");
    expect(csv[0]).toBe("Número;Data;Situação;Tomador;CPF/CNPJ;Valor dos serviços;ISS retido;Código de verificação;Observação");
    // Pela data da nota: a cancelada (05/11) primeiro
    expect(csv.slice(1).map((l) => l.split(";").slice(0, 3).join(" "))).toEqual(["2026002 05/11/2026 Cancelada", "2026001 10/11/2026 Autorizada", "2026003 20/11/2026 Autorizada"]);
    expect(csv[3]).toContain("XML não baixou: Arquivo indisponível no PlugNotas.");
    // Nem homologação, nem rejeitada, nem dezembro, nem a outra empresa foram pedidas ao PlugNotas
    expect(plug.pedidos.some((p) => /pn-00[4-7]/.test(p))).toBe(false);
  });

  it("período sem nota: 404 com o motivo; a outra empresa não vê as notas da e1", async () => {
    const vazio = await baixar("mes=2026-10");
    expect(vazio.status).toBe(404);
    expect((await vazio.json()).erro).toBe(MSG_LOTE_VAZIO);
    logar(permissoesTotais(), "e2");
    const p = await (await previa("mes=2026-11")).json();
    expect(p.totais.notas).toBe(1);
    expect(p.contadores.map((c: any) => c.email)).not.toContain("carla@contabil.com");
  });

  it("enviar: o zip vai anexo com o modelo do contador; o registro guarda o período; a prévia mostra o último envio", async () => {
    const antes = await (await previa("mes=2026-11")).json();
    expect(antes.legenda).toBe("3 notas (2 autorizadas, 1 cancelada)");
    expect(antes.totais.valorAutorizado).toBe(730);
    expect(antes.ultimoEnvio).toBeNull();
    expect(antes.contadores).toEqual([{ nome: "Carla Contábil", email: "carla@contabil.com" }]);
    const r = await enviar({ periodo: { mes: "2026-11", lixo: "x" }, para: "Carla@Contabil.com; carla@contabil.com", mensagem: "Segue <novembro>" });
    expect(r.status).toBe(200);
    expect(resend.enviados).toHaveLength(1);
    const m = resend.enviados[0];
    expect(m.to).toBe("carla@contabil.com");
    expect(m.subject).toBe("Notas fiscais de serviço de novembro de 2026 — Clima Fictício");
    expect(m.html).toContain("3 notas (2 autorizadas, 1 cancelada)");
    expect(m.html).toContain("Segue &lt;novembro&gt;");
    // A resposta do contador volta a quem enviou (a empresa sem "Responder para" configurado)
    expect(m.replyTo).toBe("ana@clima.com");
    const anexo = m.attachments.find((a: any) => a.filename === "notas-fiscais-2026-11.zip");
    expect(Object.keys(lerZip(anexo.content))).toContain("resumo.csv");
    const log = await prisma.emailLog.findFirst({ where: { empresaId: "e1", referenciaTipo: "NFSE_LOTE" } });
    expect([log.referenciaId, log.status]).toEqual(["2026-11", "ENVIADO"]);
    const depois = await (await previa("mes=2026-11")).json();
    expect(depois.ultimoEnvio.para).toBe("carla@contabil.com");
    expect((await (await previa("mes=2026-12")).json()).ultimoEnvio, "o último envio é do período").toBeNull();
  });

  it("e-mail inválido → 400 sem enviar; sem Financeiro › Fiscal → 403 no zip, na prévia e no envio", async () => {
    const r = await enviar({ periodo: { mes: "2026-11" }, para: "isto-nao-e-email" });
    expect(r.status).toBe(400);
    expect((await r.json()).erro).toBe("E-mail inválido: isto-nao-e-email");
    expect(resend.enviados).toEqual([]);
    logar({} as Permissoes, "e1", "OPERADOR");
    expect((await baixar("mes=2026-11")).status).toBe(403);
    expect((await previa("mes=2026-11")).status).toBe(403);
    expect((await enviar({ periodo: { mes: "2026-11" }, para: "carla@contabil.com" })).status).toBe(403);
  });
});
