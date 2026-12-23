/**
 * VARREDURA DE PERMISSÃO — assinatura do Frivo: ver, assinar, cancelar, voltar e dados de faturamento são só do
 * administrador, e nada que uma empresa faz toca a assinatura da outra. Rotas de verdade com PostgreSQL, Asaas simulado.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir, PERFIS, type Perfil } from "../util/varredura-pg";
import { decisaoAssinatura } from "@/lib/assinatura/bloqueio";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const banco = bancoComDuasEmpresas("teste_varr_assin");
const A = daEmpresa("a", "Empresa"), B = daEmpresa("b", "Empresa");
const DADOS = { acao: "dados-faturamento", nome: "Nome trocado", cnpj: "11.222.333/0001-81", emailCobranca: "cobranca@ficticio.test", cep: "", endereco: "", numero: "", complemento: "", bairro: "", cidade: "", estado: "" };
const retrato = async (empresaId: string) => JSON.stringify([
  await banco.prisma.assinaturaFrivo.findUnique({ where: { empresaId } }), await banco.prisma.empresa.findUnique({ where: { id: empresaId } }),
  await banco.prisma.cobrancaFrivo.findMany({ where: { assinatura: { empresaId } }, orderBy: { id: "asc" } }),
]);
const agir = (corpo: unknown) => pedir("assinatura", "POST", { corpo });

describe.skipIf(!URL_PG)("varredura: assinatura e cancelamento", () => {
  beforeAll(async () => {
    delete process.env.ASAAS_API_KEY;
    await banco.subir();
    for (const id of [A, B]) await banco.prisma.assinaturaFrivo.updateMany({ where: { empresaId: id }, data: { situacao: "TESTE", testeAte: new Date("2099-01-01T12:00:00Z"), canceladaEm: null, asaasAssinaturaId: null } });
  }, 180_000);
  afterAll(() => banco.descer());

  it("só o administrador: os outros perfis recebem 403 em ver, assinar, cancelar, voltar e faturamento", async () => {
    const antes = await retrato(A);
    sessao.atual = null;
    expect((await pedir("assinatura", "GET")).status).toBe(401);
    for (const perfil of (Object.keys(PERFIS) as Perfil[]).filter((p) => p !== "administrador")) {
      entrar(sessao, "a", perfil);
      const r = [await pedir("assinatura", "GET"), await pedir("assinatura/notas", "GET"), await agir({ acao: "cancelar" }), await agir({ acao: "reativar" }), await agir({ acao: "assinar", planoId: "x", forma: "PIX" }), await agir(DADOS)];
      expect([perfil, r.map((x) => x.status)]).toEqual([perfil, [403, 403, 403, 403, 403, 403]]);
    }
    expect(await retrato(A)).toBe(antes);
  });

  it("a empresa B vê, muda e cancela só a dela, mesmo mandando o id da A", async () => {
    const cnpjA = "45.723.174/0001-10";
    await banco.prisma.empresa.update({ where: { id: A }, data: { cnpj: cnpjA } });
    const antes = await retrato(A);
    entrar(sessao, "b", "administrador");
    const tela = await pedir("assinatura", "GET", { busca: `?empresaId=${A}` });
    expect(tela.status, tela.texto).toBe(200);
    const { planos, ...resto } = tela.json; // o catálogo de planos do Frivo é o mesmo para todas
    void planos;
    expect(JSON.stringify(resto)).not.toMatch(/CANARIO_A|cana0(Empresa|Assinatura|Cobranca)/);
    expect((await pedir("assinatura/notas", "GET", { busca: `?empresaId=${A}` })).texto).not.toMatch(/CANARIO_A|cana0/);
    await agir({ ...DADOS, empresaId: A });
    expect((await banco.prisma.empresa.findUnique({ where: { id: B } })).nome).toBe("Nome trocado");
    expect((await agir({ ...DADOS, cnpj: cnpjA, empresaId: A })).status).toBe(409);
    const c = await agir({ acao: "cancelar", motivo: "varredura", empresaId: A });
    expect(c.status, c.texto).toBe(200);
    expect((await banco.prisma.assinaturaFrivo.findUnique({ where: { empresaId: B } })).canceladaEm).not.toBeNull();
    expect(await retrato(A)).toBe(antes);
  });

  it("cancelada e vencida: gravar é recusado, ler e voltar a assinar seguem", () => {
    const u = { assinaturaBloqueada: true, assinaturaCancelada: true };
    for (const [rota, metodo] of [["/api/ordens", "POST"], ["/api/contas-pagar/x", "DELETE"], ["/api/clientes/x", "PUT"], ["/api/configuracoes", "PATCH"], ["/clientes", "POST"]]) expect(decisaoAssinatura(rota, metodo, u)?.tipo, rota).toBe("grava");
    expect(decisaoAssinatura("/api/ordens", "GET", u)).toBeNull();
    expect(decisaoAssinatura("/api/assinatura", "POST", u)).toBeNull();
    expect(decisaoAssinatura("/api/assinaturas-de-outra-coisa", "POST", u)?.tipo).toBe("grava");
  });
});
