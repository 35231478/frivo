/**
 * G3 (teste de campo de 18/12, OS-4479): o resumo da OS no relatório do cliente. PostgreSQL real, IA falsa.
 *  - a IA lê o resumo que o técnico escreveu ao concluir (atividades_os.resumo) e não recebe modelo, marca, série nem
 *    BTU dos aparelhos (só a quantidade e o local);
 *  - a conclusão e o link do cliente refazem o resumo quando a OS mudou e ninguém escreveu à mão;
 *  - o relatório nunca mostra o resumo da IA de antes da conclusão: sem refazer a tempo, sai o resumo do técnico;
 *  - o escrito à mão no escritório fica.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_teste npx vitest run tests/unit/resumo-final-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { resumoDoTecnico, resumoParaRelatorio } from "@/lib/os/resumo-final";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_resumo_final_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.setConfig({ testTimeout: 60_000 });

const ANTES = new Date("2026-12-18T09:49:00Z");
const CONCLUSAO = new Date("2026-12-18T18:47:00Z");
const VELHO = "Até o momento, nenhuma atividade foi executada. A higienização permanece pendente de realização.";
const DO_TECNICO = "Higienização química dos 18 aparelhos do Bloco A. Dois drenos estavam entupidos e foram desobstruídos.";

describe("a regra do resumo no relatório", () => {
  const os = (extra: Record<string, unknown>) => ({ status: "CONCLUIDA", dataConclusao: CONCLUSAO, resumo: VELHO, resumoEm: ANTES, resumoEditado: false, ...extra });
  it("o da IA feito antes da conclusão não sai: entra o do técnico", () => {
    expect(resumoParaRelatorio(os({}), DO_TECNICO)).toBe(DO_TECNICO);
    expect(resumoParaRelatorio(os({ resumoEm: null }), DO_TECNICO)).toBe(DO_TECNICO);
    expect(resumoParaRelatorio(os({}), null)).toBeNull();
  });
  it("o da IA feito depois da conclusão sai; o escrito à mão sai sempre; OS em andamento, como está", () => {
    expect(resumoParaRelatorio(os({ resumo: "Novo", resumoEm: new Date("2026-12-18T18:50:00Z") }), DO_TECNICO)).toBe("Novo");
    expect(resumoParaRelatorio(os({ resumo: "À mão", resumoEditado: true }), DO_TECNICO)).toBe("À mão");
    expect(resumoParaRelatorio(os({ status: "EM_ANDAMENTO", dataConclusao: null }), DO_TECNICO)).toBe(VELHO);
  });
  it("o resumo do técnico: só das atividades concluídas, na ordem", () => {
    expect(resumoDoTecnico([{ status: "CONCLUIDA", resumo: " A " }, { status: "CANCELADA", resumo: "X" }, { status: "CONCLUIDA", resumo: "B" }])).toBe("A\n\nB");
    expect(resumoDoTecnico([{ status: "CONCLUIDA", resumo: "  " }])).toBeNull();
  });
});

describe.skipIf(!URL_PG)("o resumo da OS na conclusão e no link do cliente (PostgreSQL real)", () => {
  let prisma: any;
  const uso = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const iaFalsa = (texto: string, demoraMs = 0) => ({
    beta: { messages: { create: vi.fn(async () => {
      if (demoraMs) await new Promise((r) => setTimeout(r, demoraMs));
      return { model: "m", usage: uso, stop_reason: "end_turn", content: [{ type: "text", text: texto }] };
    }) } },
  }) as any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    delete process.env.ANTHROPIC_API_KEY;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/lib/ia/resumo-os"), import("@/lib/relatorio-os/dados")]);

    await prisma.empresa.create({ data: { id: "e1", nome: "Termofrio Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Bloco A" } });
    await prisma.equipamento.createMany({ data: [1, 2, 3].map((n) => ({
      id: `eq${n}`, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", nome: `Split ${n}`, marca: "MarcaXYZ", modelo: "MODELO-9000", numeroSerie: `SERIE-${n}`, capacidade: "12000 BTU", setor: "Térreo", localizacao: `Sala ${n}`,
    })) });
    const os = (id: string, numero: string, extra: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", clienteId: "c1", unidadeId: "un1", numero, criadoPorId: "u1", descricao: "Higienização química dos aparelhos", status: "CONCLUIDA",
      dataConclusao: CONCLUSAO, resumo: VELHO, resumoEm: ANTES, resumoBase: "marca-da-manha", resumoEditado: false, ...extra,
    });
    await prisma.ordemServico.createMany({ data: [
      os("osA", "OS-4479"), os("osB", "OS-4480"), os("osMao", "OS-4481", { resumo: "Escrito à mão pelo escritório.", resumoEditado: true }), os("osC", "OS-4482"),
    ] });
    for (const o of ["osA", "osB", "osMao", "osC"]) {
      await prisma.atividadeOs.create({ data: { id: `at-${o}`, empresaId: "e1", ordemServicoId: o, titulo: "Higienização química", status: "CONCLUIDA", concluidaEm: CONCLUSAO, resumo: DO_TECNICO } });
      await prisma.atividadeEquipamento.createMany({ data: ["eq1", "eq2", "eq3"].map((e) => ({ atividadeId: `at-${o}`, equipamentoId: e, feito: true })) });
    }
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const resumoGravado = async (id: string) => (await prisma.ordemServico.findUnique({ where: { id }, select: { resumo: true } })).resumo;

  it("a IA lê o resumo do técnico, a situação e o local; não recebe modelo, marca, série nem BTU", async () => {
    const { dadosDoResumo } = await import("@/lib/ia/resumo-os");
    const d = (await dadosDoResumo("osA", "e1"))!;
    expect(d).toContain(`resumo do técnico na conclusão: ${DO_TECNICO}`);
    expect(d).toContain("Situação da OS: Concluída");
    expect(d).toContain("Local: Bloco A");
    expect(d).toContain("equipamentos atendidos: 3 (locais: Térreo / Sala 1; Térreo / Sala 2; Térreo / Sala 3)");
    for (const proibido of ["MarcaXYZ", "MODELO-9000", "SERIE-", "BTU"]) expect(d).not.toContain(proibido);
    const { INSTRUCOES_RESUMO } = await import("@/lib/ia/resumo-os");
    expect(INSTRUCOES_RESUMO).toMatch(/NUNCA cite modelo, marca, número de série nem capacidade \(BTU\)/);
    expect(INSTRUCOES_RESUMO).toMatch(/o que foi feito e onde; o resultado; os problemas encontrados, em linguagem simples; e a recomendação/);
  });

  it("sem a IA, o relatório do cliente não mostra o resumo da manhã: mostra o do técnico", async () => {
    const { relatorioInterno } = await import("@/lib/relatorio-os/dados");
    const r = (await relatorioInterno("osC", "e1", { cliente: true, atualizarResumo: true }))!;
    expect(r.dados.resumoOs).toBe(DO_TECNICO);
    expect(await resumoGravado("osC")).toBe(VELHO); // nada gravado sem a IA
  });

  it("na conclusão (ou no link), com a IA, o resumo é refeito com os dados finais; de novo, já está em dia", async () => {
    const { atualizarResumoDaOs } = await import("@/lib/ia/resumo-os");
    const ia = iaFalsa("Fizemos a higienização química dos 3 aparelhos do Bloco A. Dois drenos entupidos foram desobstruídos.");
    expect(await atualizarResumoDaOs("osA", "e1", { usuarioId: "u1", origem: "conclusão da OS", cliente: ia })).toBe("refeito");
    expect(ia.beta.messages.create.mock.calls[0][0].messages[0].content).toContain(DO_TECNICO);
    expect(await resumoGravado("osA")).toMatch(/^Fizemos a higienização/);
    const { relatorioInterno } = await import("@/lib/relatorio-os/dados");
    expect((await relatorioInterno("osA", "e1", { cliente: true }))!.dados.resumoOs).toMatch(/^Fizemos a higienização/);
    // o uso fica no registro da IA
    expect(await prisma.iaUso.count({ where: { empresaId: "e1", pergunta: { contains: "conclusão da OS" } } })).toBe(1);
    expect(await atualizarResumoDaOs("osA", "e1", { origem: "link do cliente", cliente: ia })).toBe("em-dia");
    expect(ia.beta.messages.create).toHaveBeenCalledTimes(1);
  });

  it("o escrito à mão no escritório não é trocado e sai no relatório", async () => {
    const { atualizarResumoDaOs } = await import("@/lib/ia/resumo-os");
    const ia = iaFalsa("Outro texto");
    expect(await atualizarResumoDaOs("osMao", "e1", { origem: "link do cliente", cliente: ia })).toBe("em-dia");
    expect(ia.beta.messages.create).not.toHaveBeenCalled();
    const { relatorioInterno } = await import("@/lib/relatorio-os/dados");
    expect((await relatorioInterno("osMao", "e1", { cliente: true }))!.dados.resumoOs).toBe("Escrito à mão pelo escritório.");
  });

  it("a IA demorou mais que o limite: o link não espera, sai o do técnico; a resposta grava quando chega", async () => {
    const { atualizarResumoDaOs } = await import("@/lib/ia/resumo-os");
    const ia = iaFalsa("Resumo que chegou atrasado.", 400);
    expect(await atualizarResumoDaOs("osB", "e1", { origem: "link do cliente", cliente: ia, limiteMs: 50 })).toBe("demorou");
    const { relatorioInterno } = await import("@/lib/relatorio-os/dados");
    expect((await relatorioInterno("osB", "e1", { cliente: true }))!.dados.resumoOs).toBe(DO_TECNICO);
    await new Promise((r) => setTimeout(r, 700));
    expect(await resumoGravado("osB")).toBe("Resumo que chegou atrasado.");
  });
});
