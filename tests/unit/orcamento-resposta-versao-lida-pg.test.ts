/**
 * A resposta do cliente vale para a versão do orçamento que ele leu. Reaberto e enviado de novo enquanto a resposta era
 * gravada, a recusa e o pedido de ajuste caíam na versão nova (o aprovar já conferia a data do envio). Agora os três
 * conferem na própria gravação e respondem com o aviso de versão nova.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/orcamento-resposta-versao-lida-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

/** O que o escritório faz entre a leitura e a gravação: roda na conferência da validade do link, logo depois da leitura */
const noMeio = vi.hoisted(() => ({ fazer: null as null | (() => Promise<unknown>) }));
vi.mock("@/lib/publico/validade-server", async (orig) => {
  const real = await orig<typeof import("@/lib/publico/validade-server")>();
  return { ...real, orcamentoVencidoNoLink: async (o: never) => { await noMeio.fazer?.(); return real.orcamentoVencidoNoLink(o); } };
});
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const ANTES = new Date("2026-12-10T15:00:00Z"), DEPOIS = new Date("2026-12-11T15:00:00Z");
const banco = bancoDeTeste("teste_orc_versao_lida");
const CORPOS = {
  recusar: { nome: "Maria Souza", motivo: "Ficou acima do previsto" },
  ajuste: { nome: "Maria Souza", comentario: "Trocar o modelo do aparelho" },
  aprovar: { nome: "Maria Souza", cpf: "529.982.247-25", assinaturaUrl: PNG },
};
type Acao = keyof typeof CORPOS;
const rotas: Record<Acao, () => Promise<any>> = {
  recusar: () => import("@/app/api/publico/orcamentos/[token]/recusar/route"),
  ajuste: () => import("@/app/api/publico/orcamentos/[token]/ajuste/route"),
  aprovar: () => import("@/app/api/publico/orcamentos/[token]/aprovar/route"),
};
async function responder(acao: Acao) {
  const { POST } = await rotas[acao]();
  const req = new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(CORPOS[acao]) });
  const r: Response = await POST(req, { params: Promise.resolve({ token: "t-1" }) });
  return { status: r.status, json: await r.json() };
}

describe.skipIf(!URL_PG)("a resposta do cliente e a versão que ele leu (PostgreSQL real)", () => {
  let prisma: any;
  const mudar = (data: object) => prisma.orcamento.update({ where: { id: "o1" }, data });
  const ler = () => prisma.orcamento.findUnique({ where: { id: "o1" }, select: { status: true, recusadoPor: true, assinadoPor: true, enviadoEm: true } });

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11.222.333/0001-81" } });
  }, 240_000);
  afterAll(() => banco.descer());
  beforeEach(async () => {
    noMeio.fazer = null;
    await prisma.orcamento.deleteMany({});
    await prisma.orcamento.create({ data: { id: "o1", empresaId: "e1", codigo: "ORC-1", nome: "Instalação", clienteId: "c1", criadoPorId: "u1", tokenPublico: "t-1", status: "ENVIADO", enviadoEm: ANTES, totalGeral: 100 } });
  });

  it.each(["recusar", "ajuste", "aprovar"] as Acao[])("%s: enviado de novo no meio da gravação, a versão nova fica como estava e o cliente é avisado", async (acao) => {
    noMeio.fazer = () => mudar({ enviadoEm: DEPOIS, totalGeral: 900 });
    const r = await responder(acao);
    expect([r.status, r.json.versaoNova]).toEqual([409, true]);
    expect(await ler()).toEqual({ status: "ENVIADO", recusadoPor: null, assinadoPor: null, enviadoEm: DEPOIS });
    expect(await prisma.orcamentoVersao.count({ where: { orcamentoId: "o1" } })).toBe(0);
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: "o1" } })).toBe(0);
  });

  it.each([["recusar", "REPROVADO"], ["ajuste", "RASCUNHO"]] as [Acao, string][])("%s: sem mudança no meio, responde como sempre", async (acao, status) => {
    expect((await responder(acao)).status).toBe(200);
    expect((await ler()).status).toBe(status);
  });
});
