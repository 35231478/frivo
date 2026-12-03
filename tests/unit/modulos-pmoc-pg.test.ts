/**
 * Loja de Módulos — PR 5: PMOC, com o Prisma real num PostgreSQL real e as rotas de verdade (a OS do escritório,
 * o app do técnico pela fila de sincronização, as rotas do plano). Dados fictícios.
 *  - RISCO Nº 1: com o PMOC desligado, ABRIR, INICIAR e CONCLUIR a OS (e responder "Atenção" no checklist) nunca
 *    falham — o gancho das ocorrências automáticas é `if`, não 403 — e nenhuma ocorrência nasce;
 *  - ligado, o gancho funciona como sempre (controle); religando, nada retroativo;
 *  - gate: rotas do plano e o typeahead da lista = 403 com o módulo; páginas redirecionam; a vizinha segue normal;
 *  - cascata: desligar Equipamentos desliga o PMOC (e o QR); religar Equipamentos não religa o PMOC;
 *  - o documento público do plano (o link que já foi ao cliente) continua abrindo;
 *  - sino: os avisos do PMOC somem e voltam ao religar;
 *  - desligar não apaga.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/modulos-pmoc-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { URL_PG, bancoDeTeste, chamarRota, contar, desligar, logarComo, religarTudo } from "../util/modulos-pg";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

const DIA = 86_400_000;
const dia = (d: Date) => new Date(`${d.toISOString().slice(0, 10)}T00:00:00Z`);
const TOKEN_DOC = "pmoc-doc-token-ficticio-0123456789abcdef";
const TABELAS = ["pmoc", "pmocEquipamento", "pmocOcorrencia", "pmocHistorico", "ordemServico", "equipamento"];

async function destinoDoRedirect(pagina: () => Promise<unknown>): Promise<string | null> {
  try { await pagina(); return null; } catch (e: any) {
    const d = String(e?.digest ?? "");
    if (!d.startsWith("NEXT_REDIRECT")) throw e;
    return d.split(";")[2] ?? d;
  }
}

describe.skipIf(!URL_PG)("Loja de Módulos — PMOC (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_mod_pmoc");
  let prisma: any;

  const tecnico = () => logarComo(sessao, { id: "uT", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" });
  const sync = (op: Record<string, unknown>) => {
    tecnico();
    return chamarRota("tecnico/sync", "POST", { operacoes: [{ id: randomUUID(), em: new Date().toISOString(), ...op }] });
  };
  /** A OS corretiva pelo escritório (rota real), com o técnico e os equipamentos cobertos pelo plano */
  async function novaOs(descricao: string) {
    logarComo(sessao);
    const r = await chamarRota("ordens", "POST", {
      clienteId: "c1", unidadeId: "un1", descricao, equipamentoIds: ["eqA", "eqB"], prioridade: "ALTA",
      execucao: { tipoOsId: "tpCorr", tecnicoIds: ["t1"], responsavelId: "t1" },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const atividadeId = (await prisma.atividadeOs.findFirst({ where: { ordemServicoId: r.json.id } })).id as string;
    return { osId: r.json.id as string, atividadeId };
  }
  /** A fila do app responde 200 com o resultado de cada operação: o que importa é o `ok` dela */
  const opOk = async (r: Promise<{ status: number; json: any }>) => {
    const x = await r;
    expect(x.status).toBe(200);
    return x.json?.resultados?.[0]?.ok === true ? true : JSON.stringify(x.json?.resultados?.[0]);
  };
  const ocorrenciasDa = (osId: string) => prisma.pmocOcorrencia.count({ where: { ordemServicoId: osId } });

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "Técnico Teste", email: "tec@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Admin Dois", email: "a2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.tipoOs.create({ data: { id: "tpCorr", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Técnico Teste", cpf: "00000000191", telefone: "11999990000", competencias: { connect: { id: "tpCorr" } } } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.create({ data: { id: "i1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Limpeza dos filtros", ordem: 0 } });
    const eq = (id: string, nome: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca", modelo: "M1", nome });
    await prisma.equipamento.createMany({ data: [eq("eqA", "Split recepção"), eq("eqB", "Split consultório")] });
    const hoje = dia(new Date(Date.now() - 3 * 3_600_000));
    await prisma.pmoc.create({ data: {
      id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PMOC Sede (fictício)", status: "PUBLICADO", tokenPublico: TOKEN_DOC,
      dataInicio: new Date(hoje.getTime() - 150 * DIA), dataExpiracao: new Date(hoje.getTime() + 180 * DIA),
      equipamentos: { create: [{ equipamentoId: "eqA" }, { equipamentoId: "eqB" }] },
    } });
    logarComo(sessao);
  }, 180_000);

  afterEach(async () => { logarComo(sessao); await religarTudo(prisma); });
  afterAll(() => banco.descer());

  describe("RISCO Nº 1: a OS nunca falha por causa do PMOC desligado", () => {
    it("ligado (controle): a OS corretiva em equipamento coberto gera as ocorrências, como sempre", async () => {
      const { osId } = await novaOs("Split pingando água (controle).");
      expect(await ocorrenciasDa(osId)).toBe(2);
    });

    it("desligado: abrir, iniciar e concluir a OS pelo app = sucesso, e nenhuma ocorrência nasce", async () => {
      await desligar(prisma, "e1", "pmoc");
      const { osId, atividadeId } = await novaOs("Split pingando água (PMOC desligado).");
      expect(await opOk(sync({ tipo: "iniciar", atividadeId }))).toBe(true);
      expect(await opOk(sync({ tipo: "concluir", atividadeId, dados: { resumo: "Dreno desobstruído." } }))).toBe(true);
      expect((await prisma.ordemServico.findUnique({ where: { id: osId } })).status).toBe("CONCLUIDA");
      expect(await ocorrenciasDa(osId)).toBe(0);
    });

    it("desligado: \"Atenção\" no checklist em equipamento coberto grava a resposta e não cria ocorrência", async () => {
      await desligar(prisma, "e1", "pmoc");
      const { atividadeId } = await novaOs("Preventiva com o PMOC desligado.");
      expect(await opOk(sync({ tipo: "iniciar", atividadeId }))).toBe(true);
      expect(await opOk(sync({ tipo: "resposta", atividadeId, equipamentoId: "eqA", itemId: "i1", dados: { status: "ATENCAO" } }))).toBe(true);
      expect(await prisma.checklistResposta.count({ where: { atividadeId } })).toBe(1);
      expect(await prisma.pmocOcorrencia.count({ where: { atividadeId } })).toBe(0);
    });

    it("desligado: mudar a situação da OS pelo escritório também passa", async () => {
      await desligar(prisma, "e1", "pmoc");
      const { osId } = await novaOs("Outra OS com o PMOC desligado.");
      logarComo(sessao);
      const r = await chamarRota("ordens/[id]", "PUT", { status: "EM_ANDAMENTO" }, { id: osId });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(await ocorrenciasDa(osId)).toBe(0);
    });

    it("religando, nada retroativo: as OS do intervalo continuam sem ocorrência", async () => {
      await desligar(prisma, "e1", "pmoc");
      const { osId } = await novaOs("OS do intervalo.");
      await religarTudo(prisma);
      expect(await ocorrenciasDa(osId)).toBe(0);
      // e a próxima OS já volta a gerar
      const nova = await novaOs("OS depois de religar.");
      expect(await ocorrenciasDa(nova.osId)).toBe(2);
    });
  });

  describe("gate: pedido direto ao módulo desligado", () => {
    it("rotas do plano: 403 com o módulo — nem o administrador master passa; a vizinha segue normal", async () => {
      await desligar(prisma, "e1", "pmoc");
      for (const [rota, params] of [["pmocs/configuracao", {}], ["pmocs/[id]", { id: "p1" }]] as const) {
        const r = await chamarRota(rota, "GET", undefined, params);
        expect(r.status, rota).toBe(403);
        expect(r.json?.modulo, rota).toBe("pmoc");
      }
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      expect((await chamarRota("pmocs/configuracao", "GET")).status).toBe(200);
    });

    it("o typeahead da lista (/api/listas/sugestoes) respeita o módulo — ligado responde", async () => {
      expect((await chamarRota("listas/sugestoes", "GET", undefined, {}, "?lista=pmoc&q=PMOC")).status).toBe(200);
      await desligar(prisma, "e1", "pmoc");
      const r = await chamarRota("listas/sugestoes", "GET", undefined, {}, "?lista=pmoc&q=PMOC");
      expect(r.status).toBe(403);
      expect(r.json?.modulo).toBe("pmoc");
    });

    it("as páginas mandam para /sem-permissao com o módulo", async () => {
      await desligar(prisma, "e1", "pmoc");
      const lista = await import("@/app/(dashboard)/pmoc/page");
      expect(await destinoDoRedirect(() => (lista.default as any)({ searchParams: Promise.resolve({}) }))).toContain("modulo=pmoc");
      const ficha = await import("@/app/(dashboard)/pmoc/[id]/page");
      expect(await destinoDoRedirect(() => (ficha.default as any)({ params: Promise.resolve({ id: "p1" }), searchParams: Promise.resolve({}) }))).toContain("modulo=pmoc");
      const novo = await import("@/app/(dashboard)/pmoc/novo/page");
      expect(await destinoDoRedirect(() => (novo.default as any)({ searchParams: Promise.resolve({}) }))).toContain("modulo=pmoc");
    });
  });

  describe("cascata de dependências", () => {
    it("desligar Equipamentos desliga o PMOC (e o QR); religar Equipamentos não religa o PMOC", async () => {
      const { definirModulo, temModulo } = await import("@/lib/modulos/servidor");
      expect((await definirModulo("e1", "equipamentos", false, "uAdmin")).ok).toBe(true);
      expect(await temModulo("e1", "pmoc")).toBe(false);
      expect(await temModulo("e1", "qrcodes")).toBe(false);
      await definirModulo("e1", "equipamentos", true, "uAdmin");
      expect(await temModulo("e1", "pmoc")).toBe(false);
      expect((await definirModulo("e1", "pmoc", true, "uAdmin")).ok).toBe(true);
    });

    it("ligar o PMOC com Equipamentos desligado é recusado", async () => {
      const { definirModulo } = await import("@/lib/modulos/servidor");
      await definirModulo("e1", "equipamentos", false, "uAdmin");
      expect((await definirModulo("e1", "pmoc", true, "uAdmin")).ok).toBe(false);
    });
  });

  describe("o que continua", () => {
    it("o documento público do plano (o link que já foi ao cliente) continua abrindo", async () => {
      await desligar(prisma, "e1", "pmoc");
      const mod = await import("@/app/(publico)/relatorio/pmoc/[token]/route");
      const { NextRequest } = await import("next/server");
      const res: Response = await (mod as any).GET(new NextRequest(`http://localhost/relatorio/pmoc/${TOKEN_DOC}`), { params: Promise.resolve({ token: TOKEN_DOC }) });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("pdf");
    });

    it("sino: as ocorrências novas do PMOC somem com o módulo desligado e voltam ao religar", async () => {
      const { contarSino } = await import("@/lib/alertas/sino-server");
      const quem = { id: "uAdmin", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() };
      const entrada = { empresaId: "e1", usuarioId: "uAdmin", escopo: { pmoc: true } as any, filtroTecnico: {} as any, quem: quem as any };
      const antes = ((await contarSino(entrada)) as any).ocorrenciasNovas;
      expect(antes).toBeGreaterThan(0); // as OS ALTA dos testes acima
      await desligar(prisma, "e1", "pmoc");
      expect(((await contarSino(entrada)) as any).ocorrenciasNovas).toBe(0);
      await religarTudo(prisma);
      expect(((await contarSino(entrada)) as any).ocorrenciasNovas).toBe(antes);
    });
  });

  it("desligar não apaga: plano, equipamentos, ocorrências, histórico e OS ficam; religar devolve tudo", async () => {
    const antes = await contar(prisma, TABELAS);
    const { definirModulo } = await import("@/lib/modulos/servidor");
    await definirModulo("e1", "pmoc", false, "uAdmin");
    expect(await contar(prisma, TABELAS)).toEqual(antes);
    await definirModulo("e1", "pmoc", true, "uAdmin");
    expect(await contar(prisma, TABELAS)).toEqual(antes);
    expect((await chamarRota("pmocs/[id]", "GET", undefined, { id: "p1" })).status).toBe(200);
  });
});
