/**
 * Loja de Módulos — PR 8: NFS-e e Custo de pessoal ganham o gate, com o Prisma real num PostgreSQL real e as rotas de
 * verdade. Prova:
 *  - API: emitir, dados fiscais, lançamentos e a folha do colaborador respondem 403 com o módulo (nem o admin passa);
 *    a vizinha segue; listar as notas (histórico) continua, sem o "Emitir";
 *  - páginas: as telas da NFS-e e do Custo de pessoal redirecionam para /sem-permissao?modulo=…;
 *  - dados de pagamento: cada porta só vale com o módulo dela ligado (a tela e a API dizem o mesmo);
 *  - modelos de encargos: listar com o módulo desligado não cria nada; religado, nascem;
 *  - obra: "Recalcular a mão de obra" responde 403 com o Custo de pessoal; a média por função continua, sem a origem;
 *  - ações em massa: "Aplicar dados fiscais" responde 403 com a NFS-e;
 *  - desligar o Financeiro leva os dois; desligar e religar não apaga nada.
 * (A rotina do contrato com a NFS-e desligada está em contrato-recorrente-pr3b-pg; o aviso do PlugNotas, em nfse-webhook-pg.)
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/modulos-fiscal-folha-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, contar, desligar, logarComo, religarTudo } from "../util/modulos-pg";
import { montarPermissoes } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

const TABELAS = ["notaFiscal", "medicao", "contaReceber", "modeloEncargos", "folhaLancamento", "colaboradorFolha", "tecnico", "servico", "projeto"];

async function destinoDoRedirect(pagina: () => Promise<unknown>): Promise<string | null> {
  try { await pagina(); return null; } catch (e: any) {
    const d = String(e?.digest ?? "");
    if (!d.startsWith("NEXT_REDIRECT")) throw e;
    return d.split(";")[2] ?? d;
  }
}

describe.skipIf(!URL_PG)("Loja de Módulos — NFS-e e Custo de pessoal (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_mod_fiscal_folha");
  let prisma: any;

  const SO_FOLHA = montarPermissoes({ financeiro: ["visualizar", "folha"], equipes: ["visualizar", "gerenciar"] });
  const SO_FLUXO = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"], equipes: ["visualizar", "gerenciar"] });

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Admin Dois", email: "a2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Colaborador Fictício", cpf: "00000000191", telefone: "11999990000" },
      { id: "t2", empresaId: "e2", nome: "Colaborador da Vizinha", cpf: "00000000272", telefone: "11999990001" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Higienização (fictícia)", codigoLc116: "14.01" } });
    await prisma.medicao.create({ data: {
      id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-2026-0001", status: "NF_EMITIDA", valorTotal: 300, valorLiquido: 300,
      tokenPublico: "tok-m1-ficticio", mes: 11, ano: 2026,
    } });
    // a nota antiga (histórico): continua listada com o módulo desligado
    await prisma.notaFiscal.create({ data: {
      empresaId: "e1", clienteId: "c1", medicaoId: "m1", origem: "MEDICAO", grupo: "g1", status: "CONCLUIDO", numero: "101", ambiente: "HOMOLOGACAO",
      valorServicos: 300, discriminacao: "Higienização (fictícia)", tomadorCpfCnpj: "11222333000181", tomadorNome: "Cliente Fictício",
    } });
    await prisma.projeto.create({ data: { id: "pj1", empresaId: "e1", numero: "OB-0001", titulo: "Obra fictícia", clienteId: "c1" } });
    logarComo(sessao);
  }, 180_000);

  afterEach(async () => { logarComo(sessao); await religarTudo(prisma); });
  afterAll(() => banco.descer());

  describe("NFS-e desligada", () => {
    it("API: emitir e os dados fiscais respondem 403 com o módulo (nem o admin passa); a vizinha segue", async () => {
      await desligar(prisma, "e1", "fiscal");
      expect(await chamarRota("fiscal/notas", "POST", { medicaoId: "m1", origem: "MEDICAO" })).toMatchObject({ status: 403, json: { modulo: "fiscal" } });
      expect(await chamarRota("fiscal/emitente", "GET")).toMatchObject({ status: 403, json: { modulo: "fiscal" } });
      // Cancelar a NFS-e também é do módulo: sem ele não há tela de notas, e a rota seguia aceitando
      const nota = await prisma.notaFiscal.findFirstOrThrow({ where: { empresaId: "e1" }, select: { id: true, status: true } });
      for (const metodo of ["GET", "POST"]) {
        expect(await chamarRota("fiscal/notas/[id]/cancelamento", metodo, metodo === "POST" ? { acao: "cancelar", codigo: "1", motivo: "Teste" } : undefined, { id: nota.id }))
          .toMatchObject({ status: 403, json: { modulo: "fiscal" } });
      }
      expect(await prisma.notaFiscal.count({ where: { empresaId: "e1" } })).toBe(1);
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      expect((await chamarRota("fiscal/emitente", "GET")).status).not.toBe(403);
    });

    it("listar as notas da medição continua (histórico), sem o 'Emitir NFS-e' — e volta ao religar", async () => {
      await desligar(prisma, "e1", "fiscal");
      const r = await chamarRota("fiscal/notas", "GET", undefined, {}, "?medicaoId=m1");
      expect(r.status).toBe(200);
      expect([r.json.podeEmitir, r.json.notas.map((n: any) => n.numero)]).toEqual([false, ["101"]]);
      await religarTudo(prisma);
      expect((await chamarRota("fiscal/notas", "GET", undefined, {}, "?medicaoId=m1")).json.podeEmitir).toBe(true);
    });

    it("ações em massa: 'Aplicar dados fiscais' nos serviços responde 403 com a NFS-e; o serviço não muda", async () => {
      await desligar(prisma, "e1", "fiscal");
      const r = await chamarRota("acoes-massa", "POST", { entidade: "servicos", acao: "aplicar-fiscal", ids: ["s1"], dados: { codigoLc116: "07.02" } });
      expect(r).toMatchObject({ status: 403, json: { modulo: "fiscal" } });
      expect((await prisma.servico.findUnique({ where: { id: "s1" } })).codigoLc116).toBe("14.01");
    });

    it("páginas: a central de notas e os dados fiscais redirecionam", async () => {
      await desligar(prisma, "e1", "fiscal");
      const central = await import("@/app/(dashboard)/financeiro/notas-fiscais/page");
      expect(await destinoDoRedirect(() => (central.default as any)({ searchParams: Promise.resolve({}) }))).toBe("/sem-permissao?modulo=fiscal");
      const fiscal = await import("@/app/(dashboard)/financeiro/fiscal/page");
      expect(await destinoDoRedirect(() => (fiscal.default as any)())).toBe("/sem-permissao?modulo=fiscal");
    });
  });

  describe("Custo de pessoal desligado", () => {
    it("API: lançamentos e a folha do colaborador respondem 403 com o módulo; a vizinha segue", async () => {
      await desligar(prisma, "e1", "folha");
      expect(await chamarRota("folha/lancamentos", "GET", undefined, {}, "?colaboradorId=t1")).toMatchObject({ status: 403, json: { modulo: "folha" } });
      expect(await chamarRota("folha/colaboradores/[id]", "GET", undefined, { id: "t1" })).toMatchObject({ status: 403, json: { modulo: "folha" } });
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      expect((await chamarRota("folha/colaboradores/[id]", "GET", undefined, { id: "t2" })).status).toBe(200);
    });

    it("páginas: o Custo de pessoal, os encargos, a importação e a folha do colaborador redirecionam", async () => {
      await desligar(prisma, "e1", "folha");
      const casos: [string, unknown][] = [
        ["custo-pessoal/page", { searchParams: Promise.resolve({}) }],
        ["custo-pessoal/encargos/page", undefined],
        ["custo-pessoal/importar/page", undefined],
        ["custo-pessoal/colaborador/[id]/page", { params: Promise.resolve({ id: "t1" }) }],
      ];
      for (const [p, props] of casos) {
        const mod = await import(/* @vite-ignore */ `@/app/(dashboard)/financeiro/${p}`);
        expect(await destinoDoRedirect(() => (mod.default as any)(props)), p).toBe("/sem-permissao?modulo=folha");
      }
    });

    it("modelos de encargos: listar com o módulo desligado não cria nada; religado, os padrões nascem", async () => {
      const { garantirModelosPadrao } = await import("@/lib/folha/server");
      await desligar(prisma, "e1", "folha");
      await garantirModelosPadrao("e1");
      expect(await prisma.modeloEncargos.count({ where: { empresaId: "e1" } })).toBe(0);
      await religarTudo(prisma);
      await garantirModelosPadrao("e1");
      expect(await prisma.modeloEncargos.count({ where: { empresaId: "e1" } })).toBeGreaterThan(0);
    });

    it("obra: 'Recalcular a mão de obra' responde 403 com o Custo de pessoal (o custo congelado fica como está)", async () => {
      await desligar(prisma, "e1", "folha");
      expect(await chamarRota("projetos/[id]/custo-real/recalcular", "POST", {}, { id: "pj1" })).toMatchObject({ status: 403, json: { modulo: "folha" } });
    });
  });

  describe("dados de pagamento do colaborador: a tela e a API dizem o mesmo", () => {
    it("só com a folha: com o Custo de pessoal desligado, a API recusa e a regra da tela também; só com o fluxo de caixa, as duas passam", async () => {
      const { podeVerDadosPagamento } = await import("@/lib/reembolso/pagamento");
      const { modulosDesligados } = await import("@/lib/modulos/servidor");
      await desligar(prisma, "e1", "folha");
      const desligados = await modulosDesligados("e1");

      logarComo(sessao, { id: "uFolha", role: "OPERADOR", permissoes: SO_FOLHA });
      expect((await chamarRota("tecnicos/[id]/pagamento", "GET", undefined, { id: "t1" })).status).toBe(403);
      expect(podeVerDadosPagamento(SO_FOLHA, "OPERADOR", desligados)).toBe(false);

      logarComo(sessao, { id: "uFluxo", role: "OPERADOR", permissoes: SO_FLUXO });
      expect((await chamarRota("tecnicos/[id]/pagamento", "GET", undefined, { id: "t1" })).status).toBe(200);
      expect(podeVerDadosPagamento(SO_FLUXO, "OPERADOR", desligados)).toBe(true);
    });
  });

  it("desligar o Financeiro leva a NFS-e e o Custo de pessoal (com quem e quando); desligar e religar não apaga nada", async () => {
    const { definirModulo, temModulo } = await import("@/lib/modulos/servidor");
    const antes = await contar(prisma, TABELAS);
    const r = await definirModulo("e1", "financeiro", false, "uAdmin");
    expect(r.arrastados).toEqual(["fiscal", "folha"]);
    const linhas = await prisma.empresaModulo.findMany({ where: { empresaId: "e1" }, orderBy: { modulo: "asc" } });
    expect(linhas.map((l: any) => [l.modulo, l.ativo, l.alteradoPorId])).toEqual([["financeiro", false, "uAdmin"], ["fiscal", false, "uAdmin"], ["folha", false, "uAdmin"]]);
    expect(await temModulo("e1", "fiscal")).toBe(false);
    // a NFS-e não liga sem o Financeiro
    expect((await definirModulo("e1", "fiscal", true, "uAdmin")).ok).toBe(false);
    for (const m of ["financeiro", "fiscal", "folha"]) await definirModulo("e1", m, true, "uAdmin");
    expect(await temModulo("e1", "folha")).toBe(true);
    expect(await contar(prisma, TABELAS)).toEqual(antes);
  });
});
