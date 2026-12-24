/**
 * Um local sai e outro entra no meio da vigência: o Histórico diz qual, e a aba dos planos recebe os locais de hoje para
 * avisar do plano que ficou de um local que saiu. PostgreSQL real, pelas rotas:
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/contrato-troca-de-local-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { bancoDeTeste, chamarRota, URL_PG } from "../util/modulos-pg";

const sessaoAtual = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessaoAtual.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });
const sessao = { id: "uAdmin", name: "Admin", email: "a1@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null };

describe.skipIf(!URL_PG)("contrato: um local sai e outro entra (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_local");
  let prisma: any;
  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste", cnpj: "11111111000111", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "a1@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Rede Fictícia", cpfCnpj: "11222333000181" } });
    for (const n of ["05", "06", "13"]) await prisma.unidade.create({ data: { id: `u${n}`, empresaId: "e1", clienteId: "c1", nome: `Loja ${n}` } });
    sessaoAtual.atual = { user: sessao };
  }, 240_000);
  afterAll(() => banco.descer());

  it("o Histórico diz o local que saiu e o que entrou; salvar sem trocar local não escreve nada disso", async () => {
    const dados = { numero: "CT-0001", clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 900, dataInicio: "2027-01-01", dataFim: "2027-12-31" };
    const r = await chamarRota("contratos", "POST", { ...dados, unidadeIds: ["u05", "u06"] });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const id = r.json.id as string;
    const motivos = async () => (await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: id } })).map((h: any) => h.motivo).filter((m: string | null) => m?.includes("Locais"));
    expect((await chamarRota("contratos/[id]", "PUT", { ...dados, unidadeIds: ["u05", "u06"], observacoes: "Portaria até 18h" }, { id })).status).toBe(200);
    expect(await motivos()).toEqual([]);
    expect((await chamarRota("contratos/[id]", "PUT", { ...dados, unidadeIds: ["u06", "u13"] }, { id })).status).toBe(200);
    expect(await motivos()).toEqual(["Locais: saiu Loja 05; entrou Loja 13"]);

    const { planosDoContrato, INCLUIR_CONTRATO } = await import("@/lib/contratos/ficha-server");
    const c = await prisma.contrato.findUniqueOrThrow({ where: { id }, include: INCLUIR_CONTRATO });
    expect([...((await planosDoContrato(sessao, c))?.locaisIds ?? [])].sort()).toEqual(["u06", "u13"]);
  });
});
