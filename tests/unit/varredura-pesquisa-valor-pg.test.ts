/**
 * VARREDURA DE PERMISSÃO — a pesquisa pelo valor (contas a pagar, contas a receber e extrato): não serve para descobrir o
 * salário de ninguém nem para achar conta de outra empresa, na lista e na planilha. PostgreSQL de verdade.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PG } from "../util/modulos-pg";
import { lerXlsxAbas } from "@/lib/folha/planilha";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir, type Perfil } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const banco = bancoComDuasEmpresas("teste_varr_valor");
const A = daEmpresa("a", "Empresa"), B = daEmpresa("b", "Empresa"), DIA = new Date("2026-12-10T12:00:00Z"), FAIXA = { de: "2026-12-01", ate: "2026-12-31" };
/** O texto do arquivo exportado (planilha ou CSV) */
async function exportado(rota: string, busca: Record<string, string>) {
  const mod: any = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod.GET(new NextRequest(`http://localhost/api/x?${new URLSearchParams(busca)}`));
  const b = Buffer.from(await res.arrayBuffer());
  if (res.status !== 200) return { status: res.status, texto: b.toString("utf8") };
  return { status: 200, texto: b.subarray(0, 2).toString() === "PK" ? JSON.stringify(lerXlsxAbas(b)) : b.toString("utf8") };
}

/** Vale a partir da entrada do #1486: antes dele, a parte nova não existe nesta branch */
const chegou = existsSync(path.resolve(__dirname, "../../lib/financeiro/valor-pesquisado.ts"));
describe.skipIf(!URL_PG || !chegou)("varredura: pesquisa pelo valor", () => {
  beforeAll(async () => {
    await banco.subir();
    const p = banco.prisma;
    await p.categoriaFinanceira.create({ data: { id: "catFolha", empresaId: A, nome: "Salários", tipo: "DESPESA" } });
    const cp = { empresaId: A, saldoRestante: 0, dataVencimento: DIA, contaBancariaId: daEmpresa("a", "ContaBancaria") };
    await p.contaPagar.createMany({ data: [
      { ...cp, id: "sal1", numero: "S1", fornecedor: "Pessoa Um", descricao: "Salário Um", valorTotal: 3217.45, saldoRestante: 3217.45, categoriaId: "catFolha" },
      { ...cp, id: "sal2", numero: "S2", fornecedor: "Pessoa Dois", descricao: "Salário Dois", valorTotal: 2100, saldoRestante: 2100, categoriaId: "catFolha" },
      { ...cp, id: "luz", numero: "L1", fornecedor: "Energia", descricao: "Conta de luz", valorTotal: 3217.45, saldoRestante: 3217.45 },
    ] });
    await p.contaReceber.create({ data: { id: "crA", empresaId: A, numero: "R1", clienteId: daEmpresa("a", "Cliente"), descricao: "Serviço da A", valor: 777.77, dataVencimento: DIA } });
  }, 180_000);
  afterAll(() => banco.descer());

  it("contas a pagar: sem a permissão Folha, o valor do salário não acha a conta nem a linha somada", async () => {
    const { filtroListaPagar, resumoDaFolha } = await import("@/lib/financeiro/lista-pagar-server");
    const acha = async (semFolha: boolean, valor: string) => {
      const f = await filtroListaPagar(A, { fornecedor: valor, ...FAIXA }, DIA, semFolha);
      return { ids: (await banco.prisma.contaPagar.findMany({ where: f.where, select: { id: true } })).map((x: any) => x.id).sort(), folha: await resumoDaFolha(f) };
    };
    expect((await acha(false, "3.217,45")).ids).toEqual(["luz", "sal1"]);
    for (const texto of ["3.217,45", "3217,45", "R$ 3.217,45"]) expect(await acha(true, texto)).toEqual({ ids: ["luz"], folha: null });
    expect(await acha(true, "2100")).toEqual({ ids: [], folha: null });
    entrar(sessao, "a", "financeiro", { financeiro: { folha: false } });
    const r = await exportado("contas-pagar/exportar", { ...FAIXA, fornecedor: "3.217,45" });
    expect(r.status).toBe(200);
    expect(r.texto).toContain("Conta de luz");
    expect(r.texto).not.toMatch(/Salário|Pessoa Um|Pessoa Dois/);
  });

  it("extrato: o valor de um salário não acha a linha somada da folha", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const linhas = async (semFolha: boolean, busca: string) => JSON.stringify((await extratoDaEmpresa(A, { ...FAIXA, q: busca }, DIA, undefined, { semFolha })).visiveis);
    expect(await linhas(false, "2100")).toContain("Salário Dois");
    expect(await linhas(true, "2100")).toBe("[]");
    expect(await linhas(true, "3.217,45")).not.toMatch(/Salário|Pessoa Um/);
    entrar(sessao, "a", "financeiro", { financeiro: { folha: false } });
    const r = await exportado("financeiro/extrato/exportar", { ...FAIXA, q: "2100" });
    expect(r.status).toBe(200);
    expect(r.texto).not.toMatch(/Salário|Pessoa/);
  });

  it("a empresa B não acha pelo valor a conta da A, em nenhuma das listas nem na planilha", async () => {
    const { filtroListaPagar } = await import("@/lib/financeiro/lista-pagar-server");
    const { whereContasReceber } = await import("@/lib/listas/filtros");
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    expect(await banco.prisma.contaReceber.count({ where: whereContasReceber(A, { q: "777,77" }) })).toBe(1);
    expect(await banco.prisma.contaReceber.count({ where: whereContasReceber(B, { q: "777,77" }) })).toBe(0);
    expect(await banco.prisma.contaPagar.count({ where: (await filtroListaPagar(B, { fornecedor: "3.217,45" }, DIA)).where })).toBe(0);
    expect((await extratoDaEmpresa(B, { ...FAIXA, q: "777,77" }, DIA)).visiveis).toEqual([]);
    entrar(sessao, "b", "administrador");
    for (const [rota, busca] of [["contas-pagar/exportar", { ...FAIXA, fornecedor: "3.217,45" }], ["contas-receber/exportar", { ...FAIXA, q: "777,77" }], ["financeiro/extrato/exportar", { ...FAIXA, q: "777,77" }]] as const) {
      const r = await exportado(rota, busca as Record<string, string>);
      expect([rota, /CANARIO_A|Conta de luz|Serviço da A|Salário/.test(r.texto)]).toEqual([rota, false]);
    }
  });

  it("perfis: sem o financeiro não pesquisa nem exporta", async () => {
    for (const perfil of ["semNada", "tecnico", "supervisor"] as Perfil[]) {
      entrar(sessao, "a", perfil);
      for (const rota of ["contas-pagar/exportar", "contas-receber/exportar", "financeiro/extrato/exportar"]) expect([perfil, rota, (await pedir(rota, "GET", { busca: "?q=2100" })).status]).toEqual([perfil, rota, 403]);
    }
  });
});
