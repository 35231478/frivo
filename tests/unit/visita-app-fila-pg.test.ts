/**
 * Velocidade do app do técnico: o retrato da visita (GET /api/tecnico/atividades/[id]) não espera uma leitura para
 * começar outra que não depende dela. O app baixa a agenda inteira, visita por visita, e cada uma ia em fila.
 * PostgreSQL real, com 50 ms a mais em cada leitura: o tempo total diz quantas foram em fila.
 *  - a fila é curta (antes, 43 leituras uma atrás da outra; agora, 25), e o retrato continua completo;
 *  - uma leitura que falha no meio devolve o erro dela, sem derrubar o processo.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/visita-app-fila-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PRESETS } from "@/lib/permissoes";
import { bancoDeTeste, chamarRota, logarComo, URL_PG } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const ESPERA = 50;
const gancho = { ligado: false, leituras: 0, falhar: null as string | null };

describe.skipIf(!URL_PG)("o retrato da visita no app: as leituras saem juntas (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_visita_fila");
  const retrato = (id = "v1") => chamarRota("tecnico/atividades/[atividadeId]", "GET", undefined, { atividadeId: id });

  beforeAll(async () => {
    const p = await banco.subir();
    // O mesmo cliente, com a demora (e a falha pedida) em cada leitura; os módulos da rota carregam depois dele
    (globalThis as any).prisma = p.$extends({ query: { async $allOperations({ model, operation, args, query }: any) {
      if (gancho.ligado) {
        gancho.leituras++;
        if (gancho.falhar === `${model}.${operation}`) throw new Error("falha de teste");
        await new Promise((r) => setTimeout(r, ESPERA));
      }
      return query(args);
    } } });
    vi.resetModules();
    await p.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "1", email: "e1@fila.exemplo" } });
    await p.configuracao.create({ data: { empresaId: "e1", appOsSimultaneas: "LIVRE" } });
    await p.usuario.createMany({ data: [{ id: "uT", empresaId: "e1", nome: "João", email: "joao@fila.exemplo", senha: "x", role: "TECNICO" }, { id: "uG", empresaId: "e1", nome: "Ana", email: "ana@fila.exemplo", senha: "x" }] });
    await p.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "joao@fila.exemplo" } });
    await p.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "1" } });
    await p.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await p.tipoEquipamentoCustom.createMany({ data: [{ id: "te1", empresaId: "e1", nome: "Split" }, { id: "te2", empresaId: "e1", nome: "VRF" }] });
    await p.tipoOs.create({ data: { id: "tP", empresaId: "e1", nome: "Preventiva" } });
    await p.checklistModelo.create({ data: { id: "m1", empresaId: "e1", tipoEquipamentoId: "te2", nome: "Preventiva", tiposOsIds: ["tP"], criadoEm: new Date("2026-01-01") } });
    await p.checklistTipoItem.createMany({ data: [
      { id: "g1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Filtro limpo", ordem: 1, pedirFoto: true },
      { id: "g2", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Corrente", ordem: 2, tipoResposta: "MEDICAO", unidade: "A", valorMin: 1.5, valorMax: 9 },
      { id: "x0", empresaId: "e1", tipoEquipamentoId: "te2", texto: "Do geral", ordem: 1 }, { id: "x1", empresaId: "e1", tipoEquipamentoId: "te2", modeloId: "m1", texto: "Do modelo", ordem: 1 },
    ] });
    const eq = (id: string, tipoEquipamentoId: string, extra: object = {}) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "M", modelo: id, nome: id, tipoEquipamentoId, ...extra });
    await p.equipamento.createMany({ data: [eq("s1", "te1"), eq("ext", "te2")] });
    await p.equipamento.create({ data: eq("int1", "te2", { ligadaAId: "ext" }) });
    await p.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uG", descricao: "x", tipoOsId: "tP" } });
    await p.atividadeOs.createMany({ data: ["v1", "v2"].map((id) => ({ id, empresaId: "e1", ordemServicoId: "os1", titulo: id, tipoOsId: "tP", tecnicoId: "t1", dataAgendada: new Date() })) });
    await p.atividadeEquipamento.create({ data: { atividadeId: "v1", equipamentoId: "s1" } });
    await p.osComentario.create({ data: { empresaId: "e1", ordemServicoId: "os1", usuarioId: "uG", autorNome: "Ana", origem: "ESCRITORIO", texto: "Levar escada" } });
    logarComo(sessao, { id: "uT", role: "TECNICO", permissoes: PRESETS.TECNICO as any, tecnicoId: "t1" });
    await retrato(); // carrega os módulos e as leituras que ficam guardadas
  }, 180_000);
  afterAll(() => banco.descer());

  it("a fila é curta e o retrato vem completo", async () => {
    gancho.ligado = true; gancho.leituras = 0;
    const t0 = performance.now();
    const r = await retrato();
    const emFila = (performance.now() - t0) / ESPERA;
    gancho.ligado = false;
    expect(r.status).toBe(200);
    expect(gancho.leituras).toBeGreaterThan(80); // a demora pegou as leituras de verdade
    expect(emFila).toBeLessThan(33);
    const j = r.json;
    expect(j.execucao.equipamentos[0].itens.map((i: any) => i.texto)).toEqual(["Filtro limpo", "Corrente"]);
    // O checklist de cada tipo do local: o modelo do tipo da OS vence o geral, e a faixa vai como número
    expect(j.checklistsPorTipo.te2.map((i: any) => i.texto)).toEqual(["Do modelo"]);
    expect(j.checklistsPorTipo.te1).toEqual([
      { id: "g1", texto: "Filtro limpo", pedirFoto: true, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA", unidade: null, grandeza: null, valorMin: null, valorMax: null },
      { id: "g2", texto: "Corrente", pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 2, tipoResposta: "MEDICAO", unidade: "A", grandeza: null, valorMin: 1.5, valorMax: 9 },
    ]);
    expect(j.equipamentosUnidade.map((e: any) => e.id).sort()).toEqual(["ext", "int1", "s1"]);
    expect(JSON.stringify(j)).toContain("Levar escada");
  });

  it("uma leitura que falha no meio devolve o erro dela, e as outras não ficam soltas", async () => {
    const soltas: unknown[] = [], ouvir = (e: unknown) => soltas.push(e);
    process.on("unhandledRejection", ouvir);
    gancho.ligado = true;
    try {
      for (const falhar of ["AtividadeMaterial.findMany", "Equipamento.findMany", "ChecklistTipoItem.findMany"]) {
        gancho.falhar = falhar;
        await expect(retrato(), falhar).rejects.toThrow("falha de teste");
      }
      await new Promise((r) => setTimeout(r, 600));
    } finally { gancho.ligado = false; gancho.falhar = null; process.off("unhandledRejection", ouvir); }
    expect(soltas).toEqual([]);
    expect((await retrato()).status).toBe(200);
  });
});
