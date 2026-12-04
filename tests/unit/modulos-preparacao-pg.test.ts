/**
 * Loja de Módulos — PR 2 (preparação), com o Prisma real num PostgreSQL real:
 *  - `exigirModuloNaApi` pelo ID DO CATÁLOGO: barra o módulo com gate desligado (nem o administrador master
 *    passa), deixa a empresa vizinha em paz, e NUNCA barra núcleo, módulo sem gate ou id desconhecido —
 *    nem com uma linha "desligado" gravada na tabela;
 *  - a regressão do "trancado do lado de fora": com App e Mapa desligados na tabela, Configurações › Módulos
 *    (a tela que religa) e as permissões do núcleo que eles reivindicavam continuam respondendo;
 *  - o ajudante dos testes (tests/util/modulos-pg.ts) que as próximas levas usam.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/modulos-preparacao-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MODULOS_CATALOGO } from "@/lib/modulos/catalogo";
import { URL_PG, bancoDeTeste, chamarRota, contar, desligar, logarComo, religarTudo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Loja de Módulos — preparação (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_mod_prep");
  let prisma: any;
  let ps: typeof import("@/lib/permissoes-server");

  beforeAll(async () => {
    prisma = await banco.subir();
    ps = await import("@/lib/permissoes-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Admin Dois", email: "a2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    logarComo(sessao);
  }, 180_000);

  afterEach(async () => { logarComo(sessao); await religarTudo(prisma); });
  afterAll(() => banco.descer());

  it("o ajudante sobe o banco no schema descartável", async () => {
    const [{ s }] = await prisma.$queryRawUnsafe("select current_schema() as s");
    expect(s).toBe(banco.schema);
  });

  describe("exigirModuloNaApi pelo id do catálogo", () => {
    it("módulo com gate desligado: 403 com o id e a mensagem — nem o administrador master passa", async () => {
      await desligar(prisma, "e1", "projetos");
      const r = await ps.exigirModuloNaApi("e1", "projetos");
      expect(r?.status).toBe(403);
      const corpo = await r!.json();
      expect(corpo.modulo).toBe("projetos");
      expect(corpo.erro).toContain("Projetos");
    });

    it("a empresa vizinha segue normal (multiempresa)", async () => {
      await desligar(prisma, "e1", "projetos");
      expect(await ps.exigirModuloNaApi("e2", "projetos")).toBeNull();
    });

    it("ligado (ausência de linha) não barra", async () => {
      expect(await ps.exigirModuloNaApi("e1", "projetos")).toBeNull();
    });

    it("módulo SEM gate não barra, nem com linha desligada gravada na tabela", async () => {
      // os que ainda não ganharam gate (a lista encolhe a cada leva da migração)
      const semGate = MODULOS_CATALOGO.filter((m) => !m.nucleo && !m.gateAtivo).map((m) => m.id);
      await desligar(prisma, "e1", ...semGate);
      for (const id of semGate) expect(await ps.exigirModuloNaApi("e1", id), id).toBeNull();
    });

    it("núcleo e id desconhecido nunca barram", async () => {
      await desligar(prisma, "e1", "ordens", "modulo-que-nao-existe");
      expect(await ps.exigirModuloNaApi("e1", "ordens")).toBeNull();
      expect(await ps.exigirModuloNaApi("e1", "modulo-que-nao-existe")).toBeNull();
      expect(await ps.exigirModuloNaApi(undefined, "projetos")).toBeNull();
    });
  });

  describe("ninguém fica trancado do lado de fora", () => {
    it("com App e Mapa desligados na tabela, a tela de Módulos (a que religa) continua abrindo e gravando", async () => {
      await desligar(prisma, "e1", "app-tecnico", "mapa");
      const lista = await chamarRota("configuracoes/modulos", "GET");
      expect(lista.status).toBe(200);
      const liga = await chamarRota("configuracoes/modulos", "PUT", { modulo: "veiculos", ativo: false });
      expect(liga.status, JSON.stringify(liga.json)).toBe(200);
      const volta = await chamarRota("configuracoes/modulos", "PUT", { modulo: "veiculos", ativo: true });
      expect(volta.status).toBe(200);
    });

    it("as permissões do núcleo que eles reivindicavam continuam passando", async () => {
      await desligar(prisma, "e1", "app-tecnico", "mapa");
      for (const [m, a] of [["configuracoes", "gerenciar"], ["equipes", "gerenciar"], ["ordens", "visualizar"]] as const) {
        const g = await ps.exigirPermissao(m, a);
        expect(g.erro, `${m}.${a}`).toBe(false);
      }
    });

    it("desligar não apaga: a linha de módulo é a única coisa que muda", async () => {
      const antes = await contar(prisma, ["empresa", "usuario"]);
      await desligar(prisma, "e1", "projetos");
      expect(await contar(prisma, ["empresa", "usuario"])).toEqual(antes);
      expect(await prisma.empresaModulo.count({ where: { empresaId: "e1" } })).toBe(1);
    });
  });
});
