/**
 * O registro de quem aprovou a fatura e o relatório da OS pelo link: data do servidor, endereço de rede e navegador, como
 * o orçamento, o aceite e o PMOC já guardavam. O que o cliente manda no corpo não muda nada disso, e uma segunda
 * aprovação não troca o registro da primeira.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-registro-de-quem-aprova-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const banco = bancoDeTeste("teste_seg_registro_aprova");
const ROTAS = {
  medicao: () => import("@/app/api/publico/medicoes/[token]/aprovar/route"),
  relatorioOs: () => import("@/app/api/publico/relatorios/[token]/aprovar/route"),
};
async function aprovar(doc: keyof typeof ROTAS, token: string, nome: string, ip: string, extra: object = {}) {
  const { POST } = await ROTAS[doc]();
  const req = new NextRequest("http://localhost/api/x", { method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1`, "user-agent": `Navegador Fictício ${"x".repeat(400)}` },
    body: JSON.stringify({ nome, cpf: "529.982.247-25", assinaturaUrl: PNG, ...extra }) });
  return (await POST(req, { params: Promise.resolve({ token }) })).status;
}

describe.skipIf(!URL_PG)("registro de quem aprova pelo link (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11.222.333/0001-81" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "u1", descricao: "Preventiva", status: "CONCLUIDA" } });
    await prisma.relatorioOs.create({ data: { id: "d-relatorioOs", empresaId: "e1", ordemServicoId: "os1", numero: "REL-1", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tok-relatorioOs", escopo: "GERAL", status: "ENVIADO" } });
    await prisma.medicao.create({ data: { id: "d-medicao", empresaId: "e1", clienteId: "c1", numero: "FAT-1", avulsa: true, tokenPublico: "tok-medicao", status: "AGUARDANDO_APROVACAO", valorTotal: 10, valorLiquido: 10, dataEnvio: new Date() } });
  }, 240_000);
  afterAll(() => banco.descer());

  it.each(["medicao", "relatorioOs"] as const)("%s: guarda de onde veio a aprovação, sem aceitar o que vem no corpo nem trocar depois", async (doc) => {
    const ler = () => prisma[doc].findUnique({ where: { id: `d-${doc}` } });
    const antes = Date.now();
    const forjado = { aprovadoIp: "1.1.1.1", ip: "1.1.1.1", userAgent: "outro", assinadoEm: "2020-01-01T00:00:00Z", dataAprovacao: "2020-01-01T00:00:00Z", empresaId: "e2", status: "RASCUNHO" };
    expect(await aprovar(doc, `tok-${doc}`, "Maria Souza", "203.0.113.7", forjado)).toBe(200);
    const d = await ler();
    expect(d).toMatchObject({ empresaId: "e1", assinadoPor: "Maria Souza", assinadoCpf: "52998224725", aprovadoIp: "203.0.113.7" });
    expect(d.aprovadoUserAgent).toMatch(/^Navegador Fictício/);
    expect(d.aprovadoUserAgent).toHaveLength(300);
    expect((d.assinadoEm ?? d.dataAprovacao).getTime()).toBeGreaterThanOrEqual(antes - 1000);

    expect(await aprovar(doc, `tok-${doc}`, "Outra Pessoa", "203.0.113.8")).toBe(409);
    expect(await ler()).toMatchObject({ assinadoPor: "Maria Souza", aprovadoIp: "203.0.113.7", assinadoCpf: "52998224725" });
  });

  it("o SQL roda duas vezes e dá as mesmas colunas do schema", async () => {
    const sql = readFileSync("prisma/sql/2027-07-30_aprovacao_ip_navegador.sql", "utf8");
    const comandos = sql.split("\n").filter((l) => !l.startsWith("--")).join("\n").split(";").map((c) => c.trim()).filter(Boolean);
    const colunas = () => prisma.$queryRaw`SELECT table_name t, column_name c, data_type tipo, is_nullable n FROM information_schema.columns WHERE table_schema = current_schema() AND table_name IN ('medicoes', 'relatorios_os') AND column_name IN ('aprovado_ip', 'aprovado_user_agent') ORDER BY 1, 2`;
    const doSchema = await colunas();
    expect(doSchema).toHaveLength(4);
    for (const t of ["medicoes", "relatorios_os"]) for (const c of ["aprovado_ip", "aprovado_user_agent"]) await prisma.$executeRawUnsafe(`ALTER TABLE "${t}" DROP COLUMN "${c}"`);
    for (const c of [...comandos, ...comandos]) await prisma.$executeRawUnsafe(c);
    expect(await colunas()).toEqual(doSchema);
  });
});
