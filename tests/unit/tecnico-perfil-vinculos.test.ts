/**
 * Perfil do app (direção A, 21/12): a equipe e o veículo do PRÓPRIO colaborador (lib/tecnico/perfil-server). Só
 * leitura e sempre dentro da empresa da sessão; o veículo é o padrão do cadastro e, sem ele, o que o colaborador é
 * responsável; sem o módulo Veículos, a linha nem vem.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  equipe: { findMany: vi.fn() },
  tecnico: { findFirst: vi.fn() },
  veiculo: { findFirst: vi.fn() },
  modulos: { veiculos: true },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/modulos/servidor", () => ({ temModulo: vi.fn(async (_e: string, m: string) => (m === "veiculos" ? db.modulos.veiculos : true)) }));

import { vinculosDoPerfil } from "@/lib/tecnico/perfil-server";
import { textoEquipes } from "@/lib/tecnico/perfil";

beforeEach(() => {
  db.modulos.veiculos = true;
  db.equipe.findMany.mockReset().mockResolvedValue([{ nome: "Equipe Norte" }]);
  db.tecnico.findFirst.mockReset().mockResolvedValue({ veiculoPadrao: { placa: "RVE4B21", modelo: "Strada", marca: "Fiat", empresaId: "e1", status: "ATIVO" } });
  db.veiculo.findFirst.mockReset().mockResolvedValue({ placa: "QWE1A23", modelo: "Saveiro", marca: null });
});

describe("vinculosDoPerfil", () => {
  it("equipes ativas em que é líder ou membro e o veículo padrão (marca e modelo), tudo filtrado pela empresa", async () => {
    expect(await vinculosDoPerfil("e1", "t1")).toEqual({ equipes: ["Equipe Norte"], veiculo: { placa: "RVE4B21", modelo: "Fiat Strada" } });
    expect(db.equipe.findMany.mock.calls[0][0].where).toEqual({ empresaId: "e1", status: "ATIVA", OR: [{ liderId: "t1" }, { membros: { some: { id: "t1" } } }] });
    expect(db.tecnico.findFirst.mock.calls[0][0].where).toEqual({ id: "t1", empresaId: "e1" });
    expect(db.veiculo.findFirst.mock.calls[0][0].where).toEqual({ empresaId: "e1", responsavelId: "t1", status: { not: "INATIVO" } });
  });

  it("sem veículo padrão (ou padrão inativo, ou de outra empresa): o veículo de que é responsável", async () => {
    db.tecnico.findFirst.mockResolvedValueOnce({ veiculoPadrao: null });
    expect((await vinculosDoPerfil("e1", "t1")).veiculo).toEqual({ placa: "QWE1A23", modelo: "Saveiro" });
    db.tecnico.findFirst.mockResolvedValueOnce({ veiculoPadrao: { placa: "X", modelo: "Y", marca: null, empresaId: "e1", status: "INATIVO" } });
    expect((await vinculosDoPerfil("e1", "t1")).veiculo).toEqual({ placa: "QWE1A23", modelo: "Saveiro" });
    db.tecnico.findFirst.mockResolvedValueOnce({ veiculoPadrao: { placa: "X", modelo: "Y", marca: null, empresaId: "outra", status: "ATIVO" } });
    expect((await vinculosDoPerfil("e1", "t1")).veiculo).toEqual({ placa: "QWE1A23", modelo: "Saveiro" });
    db.tecnico.findFirst.mockResolvedValueOnce({ veiculoPadrao: null });
    db.veiculo.findFirst.mockResolvedValueOnce(null);
    expect((await vinculosDoPerfil("e1", "t1")).veiculo).toBeNull();
  });

  it("sem o módulo Veículos: nem consulta veículo e a linha não vem; sem técnico ligado: nada", async () => {
    db.modulos.veiculos = false;
    const r = await vinculosDoPerfil("e1", "t1");
    expect(r).toEqual({ equipes: ["Equipe Norte"] });
    expect("veiculo" in r).toBe(false);
    expect(db.tecnico.findFirst).not.toHaveBeenCalled();
    expect(db.veiculo.findFirst).not.toHaveBeenCalled();
    db.modulos.veiculos = true;
    expect(await vinculosDoPerfil("e1", null)).toEqual({ equipes: [], veiculo: null });
    expect(db.equipe.findMany).toHaveBeenCalledTimes(1);
  });

  it("textoEquipes: as equipes separadas por vírgula; sem equipe, null", () => {
    expect(textoEquipes(["Equipe Norte", "Equipe Sul"])).toBe("Equipe Norte, Equipe Sul");
    expect(textoEquipes([])).toBeNull();
  });
});

describe("rota GET /api/tecnico/perfil", () => {
  it("exige a permissão de ver OS e o módulo do app; usa a empresa e o técnico da sessão", async () => {
    const fs = await import("node:fs");
    const rota = fs.readFileSync("app/api/tecnico/perfil/route.ts", "utf8");
    expect(rota).toContain('exigirPermissao("ordens", "visualizar")');
    expect(rota).toContain('exigirModuloNaApi(empresaId, "app-tecnico")');
    expect(rota).toContain("vinculosDoPerfil(empresaId, t?.id ?? null)");
    expect(rota).toContain('"Cache-Control": "private, no-store"');
    expect(rota).not.toMatch(/searchParams|req\.json/);
  });
});
