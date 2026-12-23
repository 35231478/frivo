/**
 * VARREDURA DE PERMISSÃO — Notas fiscais › Em aberto, com Emitir NFS-e na linha: a tela abre só para quem tem o Fiscal, a
 * emissão é recusada no servidor para os outros, e nenhuma fatura de outra empresa aparece nem é emitida.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir, type Perfil } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); } }));

const banco = bancoComDuasEmpresas("teste_varr_aberto");
const A = daEmpresa("a", "Empresa"), B = daEmpresa("b", "Empresa");
const mA = daEmpresa("a", "Medicao"), mB = daEmpresa("b", "Medicao");
const abrir = async (sp: Record<string, string>) => {
  const { default: Pagina } = await import("@/app/(dashboard)/financeiro/notas-fiscais/page");
  return Pagina({ searchParams: Promise.resolve(sp) }).then((x: any) => JSON.stringify(x, (k, v) => (k === "_owner" || k === "_store" ? undefined : v)), (e: Error) => e.message);
};
const PERIODO = { situacao: "aberto", periodo: "tudo" };

/** Módulo que só existe depois do #1488: o caminho é montado na hora para a checagem de tipos passar sem ele */
const naBranch = (nome: string): Promise<any> => import(/* @vite-ignore */ `@/lib/nfse/${nome}`);
/** Vale a partir da entrada do #1488: antes dele, a parte nova não existe nesta branch */
const chegou = existsSync(path.resolve(__dirname, "../../lib/nfse/em-aberto-server.ts"));
describe.skipIf(!URL_PG || !chegou)("varredura: faturas em aberto e Emitir NFS-e", () => {
  beforeAll(async () => {
    await banco.subir();
    const p = banco.prisma;
    await p.notaFiscal.updateMany({ where: { empresaId: { in: [A, B] } }, data: { status: "CANCELADA" } });
    await p.medicao.updateMany({ where: { id: { in: [mA, mB] } }, data: { status: "PC_RECEBIDO", nfNumero: null, nfUrl: null, criadoEm: new Date() } });
    for (const id of [mA, mB]) await p.medicao.update({ where: { id }, data: { nfs: { deleteMany: {} } } });
  }, 180_000);
  afterAll(() => banco.descer());

  it("a lista traz só as faturas da empresa da sessão, também na busca", async () => {
    const { listarEmAberto, whereEmAberto } = await naBranch("em-aberto-server");
    expect(await banco.prisma.medicao.count({ where: whereEmAberto(A, {}) })).toBeGreaterThan(0);
    for (const busca of ["", "CANARIO", "CANARIO_A"]) {
      const r = await listarEmAberto(B, {}, 1, busca);
      expect(r.linhas.map((l: { id: string }) => l.id)).not.toContain(mA);
      expect(JSON.stringify(r)).not.toContain("CANARIO_A");
    }
    expect((await listarEmAberto(B, {}, 1)).linhas.map((l: { id: string }) => l.id)).toContain(mB);
  });

  it("a tela: sem o Fiscal não abre; com ele, só a própria empresa", async () => {
    for (const perfil of ["semNada", "soVe", "tecnico", "supervisor"] as Perfil[]) { entrar(sessao, "a", perfil); expect([perfil, await abrir(PERIODO)]).toEqual([perfil, "redirect /sem-permissao"]); }
    entrar(sessao, "a", "financeiro", { financeiro: { fiscal: false } });
    expect(await abrir(PERIODO)).toBe("redirect /sem-permissao");
    entrar(sessao, "b", "administrador");
    const tela = await abrir(PERIODO);
    expect(tela).toContain(mB);
    expect(tela).not.toMatch(/CANARIO_A|cana0/);
  });

  it("a emissão: 403 sem o Fiscal, não encontrada para a outra empresa, e nenhuma nota nasce", async () => {
    const quantas = () => banco.prisma.notaFiscal.count();
    const antes = await quantas(), corpo = { medicaoId: mA, origem: "MEDICAO" };
    for (const perfil of ["semNada", "soVe", "tecnico", "supervisor"] as Perfil[]) { entrar(sessao, "a", perfil); expect([perfil, (await pedir("fiscal/notas", "POST", { corpo })).status]).toEqual([perfil, 403]); }
    entrar(sessao, "a", "financeiro", { financeiro: { fiscal: false } });
    expect((await pedir("fiscal/notas", "POST", { corpo })).status).toBe(403);
    entrar(sessao, "b", "administrador");
    for (const r of [await pedir("fiscal/notas", "POST", { corpo }), await pedir("fiscal/notas", "GET", { busca: `?medicaoId=${mA}&previa=1` })]) {
      expect(r.status, r.texto).toBe(404);
      expect(r.texto).not.toContain("CANARIO_A");
    }
    expect(await quantas()).toBe(antes);
  });
});
