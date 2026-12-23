/**
 * VARREDURA DE PERMISSÃO — exportar obedece à mesma regra da tela: o Supervisor não vê o CPF do colaborador, então a
 * planilha dos colaboradores é recusada a ele e a lista exportada sai sem CPF; o administrador recebe; quem não gerencia a
 * equipe não baixa; e nada da outra empresa sai.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { lerXlsxAbas } from "@/lib/folha/planilha";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir, type Perfil } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const CPF = "52998224725";
const banco = bancoComDuasEmpresas("teste_varr_cpf");
async function planilha(): Promise<string> {
  const { GET } = await import("@/app/api/importacao/[entidade]/exportar/route");
  const r: Response = await (GET as any)(new Request("http://localhost/x"), { params: Promise.resolve({ entidade: "colaboradores" }) });
  return r.status === 200 ? JSON.stringify(lerXlsxAbas(Buffer.from(await r.arrayBuffer()))) : String(r.status);
}
const lote = () => pedir("acoes-massa", "POST", { corpo: { entidade: "colaboradores", acao: "exportar", ids: [daEmpresa("a", "Tecnico")] } });

describe.skipIf(!URL_PG)("varredura: CPF do colaborador nas exportações", () => {
  beforeAll(async () => {
    await banco.subir();
    await banco.prisma.tecnico.update({ where: { id: daEmpresa("a", "Tecnico") }, data: { cpf: CPF } });
  }, 180_000);
  afterAll(() => banco.descer());
  const temCpf = (t: string) => t.replace(/[.\-]/g, "").includes(CPF);

  it("planilha dos colaboradores", async () => {
    entrar(sessao, "a", "administrador");
    const tudo = await planilha();
    expect(tudo).toContain("CANARIO_A");
    expect(temCpf(tudo)).toBe(true);
    for (const p of ["semNada", "soVe", "tecnico", "financeiro", "supervisor"] as Perfil[]) { entrar(sessao, "a", p); expect([p, await planilha()]).toEqual([p, "403"]); }
    entrar(sessao, "b", "administrador");
    expect(await planilha()).not.toMatch(/CANARIO_A|cana0/);
  }, 60_000);
  it("exportar os marcados da lista", async () => {
    entrar(sessao, "a", "supervisor");
    const r = await lote();
    expect(r.status, r.texto).toBe(200);
    expect(r.texto).toContain("CANARIO_A");
    expect(temCpf(r.texto)).toBe(false);
    entrar(sessao, "b", "administrador");
    expect((await lote()).texto).not.toMatch(/CANARIO_A/);
  }, 60_000);
});
