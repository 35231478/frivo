/**
 * Velocidade: a OS com muitas visitas lê o atendimento de todas com as MESMAS consultas de uma só (lib/execucao/dados ›
 * carregarExecucoes). Antes, cada visita repetia tudo: 20 visitas, 845 consultas na aba Formulários. PostgreSQL real:
 *  - o lote devolve o mesmo que visita por visita, com as tabelas de antes e com o modelo novo de formulários;
 *  - o que é de uma visita não passa para outra: modelo de checklist, pergunta removida, formulário escolhido, lado da
 *    unidade, fotos gerais; visita de outra OS ou de outra empresa não aparece;
 *  - dobrar as visitas não muda o número de consultas.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/visitas-em-lote-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { URL_PG } from "../util/modulos-pg";

const SCHEMA = `teste_visitas_lote_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const json = (v: unknown) => JSON.parse(JSON.stringify(v));
const dia = (n: number) => new Date(Date.UTC(2026, 9, n, 12));
/** As visitas da OS: um caso de cada */
const VISITAS = [
  { id: "v1", tipoOsId: "tPrev", status: "CONCLUIDA", iniciadaEm: dia(1), concluidaEm: dia(2), resumo: "Feito" },
  { id: "v2", tipoOsId: "tCorr", status: "EM_ANDAMENTO", iniciadaEm: dia(5) },
  { id: "v3", tipoOsId: "tVist", status: "AGENDADA" },
  { id: "v4", tipoOsId: null, status: "EM_ANDAMENTO", iniciadaEm: dia(6) },
  { id: "v5", tipoOsId: "tPrev", status: "EM_ANDAMENTO", iniciadaEm: dia(7), resumo: "Texto de antes" },
  { id: "v6", tipoOsId: "tCorr", status: "CANCELADA" },
];
const IDS = VISITAS.map((v) => v.id);

describe.skipIf(!URL_PG)("visitas em lote: o mesmo de uma por uma, com as consultas de uma (PostgreSQL real)", () => {
  let prisma: any, dados: typeof import("@/lib/execucao/dados"), daOs: typeof import("@/lib/os/formularios-server");
  let consultas = 0;
  const contar = async (f: () => Promise<unknown>) => {
    await new Promise((r) => setTimeout(r, 30)); consultas = 0; await f(); await new Promise((r) => setTimeout(r, 30));
    return consultas;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    prisma = new PrismaClient({ datasources: { db: { url } }, log: [{ emit: "event", level: "query" }] });
    prisma.$on("query", (e: { query: string }) => { if (/^\s*(SELECT|INSERT|WITH)/i.test(e.query)) consultas++; });
    (globalThis as any).prisma = prisma;
    dados = await import("@/lib/execucao/dados");
    daOs = await import("@/lib/os/formularios-server");

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Lote", cnpj: "1", email: "e1@lote.exemplo" }, { id: "e2", nome: "Outra", cnpj: "2", email: "e2@lote.exemplo" }] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "ana@lote.exemplo", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Bia", email: "bia@lote.exemplo", senha: "x" }] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Cliente", cpfCnpj: "1" }, { id: "c2", empresaId: "e2", nome: "Cliente", cpfCnpj: "1" }] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "te1", empresaId: "e1", nome: "Split" }, { id: "te2", empresaId: "e1", nome: "VRF" }] });
    await prisma.tipoOs.createMany({ data: [
      { id: "tPrev", empresaId: "e1", nome: "Preventiva" }, { id: "tCorr", empresaId: "e1", nome: "Corretiva" }, { id: "tVist", empresaId: "e1", nome: "Vistoria", checklistGeral: false },
    ] });
    await prisma.checklistModelo.createMany({ data: [
      { id: "mCorr", empresaId: "e1", tipoEquipamentoId: "te1", nome: "Corretiva", tiposOsIds: ["tCorr"], criadoEm: dia(3) },
      // Criado depois de a v1 e a v5 começarem: elas ficam no geral
      { id: "mTarde", empresaId: "e1", tipoEquipamentoId: "te2", nome: "Preventiva nova", tiposOsIds: ["tPrev"], criadoEm: dia(20) },
    ] });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "g1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Filtro limpo", ordem: 1, pedirFoto: true, criadoEm: dia(1) },
      { id: "g2", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Ruído", ordem: 2, criadoEm: dia(10) },
      { id: "c1", empresaId: "e1", tipoEquipamentoId: "te1", modeloId: "mCorr", texto: "Causa", ordem: 1, criadoEm: dia(3) },
      { id: "x1", empresaId: "e1", tipoEquipamentoId: "te2", texto: "Compressor", ordem: 1, criadoEm: dia(1) },
      { id: "x2", empresaId: "e1", tipoEquipamentoId: "te2", texto: "Bandeja", ordem: 2, criadoEm: dia(1) },
      { id: "n1", empresaId: "e1", tipoEquipamentoId: "te2", modeloId: "mTarde", texto: "Item novo", ordem: 1, criadoEm: dia(20) },
    ] });
    const eq = (id: string, tipoEquipamentoId: string, extra: object = {}) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "M", modelo: id, nome: id, tipoEquipamentoId, ...extra });
    await prisma.equipamento.createMany({ data: [eq("s1", "te1"), eq("s2", "te1"), eq("ext", "te2")] });
    await prisma.equipamento.createMany({ data: [eq("int1", "te2", { ligadaAId: "ext" }), eq("int2", "te2", { ligadaAId: "ext" })] });
    const os = (id: string, empresaId: string, extra: object = {}) => ({ id, empresaId, numero: id, clienteId: empresaId === "e1" ? "c1" : "c2", criadoPorId: empresaId === "e1" ? "u1" : "u2", descricao: "x", ...extra });
    await prisma.ordemServico.createMany({ data: [os("os1", "e1", { unidadeId: "un1", origem: "RECORRENTE" }), os("os2", "e1"), os("osE2", "e2")] });
    await prisma.atividadeOs.createMany({ data: [
      ...VISITAS.map((v, i) => ({ empresaId: "e1", ordemServicoId: "os1", titulo: `Visita ${v.id}`, tecnicoId: "t1", criadoEm: new Date(dia(1).getTime() + i * 1000), ...v })),
      { id: "outraOs", empresaId: "e1", ordemServicoId: "os2", titulo: "Outra OS" }, { id: "outraEmpresa", empresaId: "e2", ordemServicoId: "osE2", titulo: "Outra empresa" },
    ] });
    const vinc = (atividadeId: string, equipamentoId: string, n: number, extra: object = {}) => ({ id: `${atividadeId}-${equipamentoId}`, atividadeId, equipamentoId, criadoEm: new Date(dia(1).getTime() + n), ...extra });
    await prisma.atividadeEquipamento.createMany({ data: [
      vinc("v1", "s2", 2, { feito: true }), vinc("v1", "s1", 1, { feito: true, situacao: "ATENCAO", situacaoAudioUrl: "data:audio/webm;base64,AAAA" }), vinc("v1", "int1", 3),
      vinc("v2", "s1", 1, { feito: true }), vinc("v2", "ext", 2), vinc("v3", "s1", 1), vinc("v4", "s2", 1, { feito: true }), vinc("v5", "ext", 1, { feito: true }), vinc("v5", "int2", 2), vinc("v5", "s1", 3), vinc("v6", "s1", 1),
    ] });
    await prisma.checklistResposta.createMany({ data: [
      { id: "r1", empresaId: "e1", atividadeId: "v1", equipamentoId: "s1", itemId: "g1", status: "ATENCAO", observacao: "Sujo", textoItem: "Filtro limpo?", respondidoPorId: "u1", respondidoEm: dia(2), audioUrl: "data:audio/webm;base64,AAAA" },
      { id: "r2", empresaId: "e1", atividadeId: "v2", equipamentoId: "s1", itemId: "c1", observacao: "Gás", textoItem: "Causa", respondidoPorId: "u1", respondidoEm: dia(5) },
      { id: "r3", empresaId: "e1", atividadeId: "v5", equipamentoId: "ext", itemId: "x1", status: "OK", textoItem: "Compressor", respondidoPorId: "u1", respondidoEm: dia(7) },
    ] });
    await prisma.fotoAtendimento.createMany({ data: [
      { id: "ft1", empresaId: "e1", atividadeId: "v1", equipamentoId: "s1", itemId: "g1", url: "/1.jpg", criadoEm: dia(1) }, { id: "ft2", empresaId: "e1", atividadeId: "v2", equipamentoId: "s1", momento: "ANTES", url: "/2.jpg", criadoEm: dia(5) },
    ] });
    await prisma.servicoAdicional.createMany({ data: [{ id: "ad1", empresaId: "e1", ordemServicoId: "os1", atividadeId: "v2", descricao: "Trocar dreno", equipamentoId: "s1", criadoPorId: "u1" }] });
    const anexo = (id: string, atividadeId: string | null, extra: object = {}) => ({ id, ordemServicoId: "os1", nome: `${id}.jpg`, tipo: "image/jpeg", tamanho: 1, conteudo: "x", atividadeId, criadoEm: dia(2), ...extra });
    // Fotos gerais: 2 na v1, 1 na v2; a do equipamento, a do escritório e o PDF não contam
    await prisma.osAnexo.createMany({ data: [anexo("an1", "v1"), anexo("an2", "v1"), anexo("an3", "v2"), anexo("an4", "v2", { equipamentoId: "s1" }), anexo("an5", null), anexo("an6", "v5", { tipo: "application/pdf" })] });
    // f1: do tipo de equipamento na preventiva, com uma pergunta removida que só a v1 respondeu; f2: escolhido para a v5;
    // f3: do tipo de OS, com uma pergunta removida que só a v5 respondeu; f4: respondido na v2 e sem vínculo
    await prisma.formularioTemplate.createMany({ data: ["f1", "f2", "f3", "f4"].map((id) => ({ id, empresaId: "e1", nome: `Formulário ${id}` })) });
    const campo = (id: string, formularioId: string, ordem: number, ativo = true) => ({ id, formularioId, label: id, tipo: "TEXTO_CURTO", ordem, ativo, obrigatorio: true });
    await prisma.formularioCampo.createMany({ data: [campo("f1a", "f1", 1), campo("f1x", "f1", 2, false), campo("f2a", "f2", 1), campo("f3a", "f3", 1), campo("f3x", "f3", 2, false), campo("f4a", "f4", 1)] });
    await prisma.formTypeMapping.create({ data: { id: "map1", empresaId: "e1", tipoEquipamentoId: "te1", tipoOsId: "tPrev", formularioTemplateId: "f1", obrigatorioConcluir: true } });
    await prisma.formularioVinculo.create({ data: { id: "vf3", empresaId: "e1", formularioId: "f3", alvo: "TIPO_OS", tipoOsId: "tPrev", obrigatorioConcluir: true, criadoEm: dia(1) } });
    await prisma.atividadeFormulario.create({ data: { empresaId: "e1", atividadeId: "v5", tipoEquipamentoId: "te2", formularioId: "f2", finalidade: "STARTUP" } });
    const doEquip = (id: string, atividadeId: string, equipamentoId: string, formularioId: string, campoId: string) => ({ id, empresaId: "e1", atividadeId, equipamentoId, formularioId, campoId, resposta: `resposta ${id}`, respondidoPorId: "t1", respondidoEm: dia(7) });
    await prisma.respostaFormularioEquipamento.createMany({ data: [doEquip("q1", "v1", "s1", "f1", "f1a"), doEquip("q2", "v1", "s1", "f1", "f1x"), doEquip("q3", "v5", "ext", "f2", "f2a"), doEquip("q4", "v2", "s1", "f4", "f4a")] });
    await prisma.atividadeResposta.createMany({ data: [{ id: "w1", atividadeId: "v5", campoId: "f3a", formularioId: "f3", resposta: "A" }, { id: "w2", atividadeId: "v5", campoId: "f3x", formularioId: "f3", resposta: "B" }] });
  }, 240_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-w", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const congelados = () => prisma.atividadeChecklistModelo.findMany({ orderBy: [{ atividadeId: "asc" }, { tipoEquipamentoId: "asc" }], select: { atividadeId: true, tipoEquipamentoId: true, modeloId: true, semChecklist: true } });

  describe.each(["tabelas de antes", "modelo novo"])("com %s", (caso) => {
    beforeAll(async () => {
      if (caso === "modelo novo") execFileSync("psql", [URL_PG!, "-w", "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql/2027-07-01_formularios_copia/2-copia.sql")], { env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` }, stdio: "pipe" });
      expect(await (await import("@/lib/formularios/modelo-novo")).modeloNovoAtivo("e1")).toBe(caso === "modelo novo");
      await prisma.atividadeChecklistModelo.deleteMany({});
    });

    it("o lote é igual a visita por visita, também no checklist que ele congela", async () => {
      const lote = await dados.carregarExecucoes("e1", "os1", IDS);
      const doLote = await congelados();
      await prisma.atividadeChecklistModelo.deleteMany({});
      for (const id of IDS) expect(json(lote.get(id)), id).toEqual(json(await dados.carregarExecucao("e1", "os1", id)));
      expect([...lote.keys()]).toEqual(IDS);
      expect(await congelados()).toEqual(doLote);
      // Só as que começaram congelam; cada uma com o modelo que valia no início dela
      expect(doLote.map((c: any) => `${c.atividadeId} ${c.tipoEquipamentoId} ${c.semChecklist ? "nenhum" : c.modeloId ?? "geral"}`)).toEqual([
        "v1 te1 geral", "v1 te2 geral", "v2 te1 mCorr", "v2 te2 geral", "v4 te1 geral", "v5 te1 geral", "v5 te2 geral", "v6 te1 geral",
      ]);
    });

    it("o que é de uma visita não passa para outra", async () => {
      const lote = await dados.carregarExecucoes("e1", "os1", IDS);
      const eq = (v: string, e: string) => lote.get(v)!.equipamentos.find((x) => x.equipamento.id === e)!;
      const itens = (v: string, e: string) => eq(v, e).itens.map((i) => i.texto);
      expect(lote.get("v1")!.equipamentos.map((e) => e.equipamento.id)).toEqual(["s1", "s2", "int1"]);
      // Concluída: sem o item criado depois. Corretiva: o modelo próprio. Vistoria: sem checklist
      expect([itens("v1", "s1"), itens("v2", "s1"), itens("v3", "s1"), itens("v5", "s1")]).toEqual([["Filtro limpo?"], ["Causa"], [], ["Filtro limpo", "Ruído"]]);
      // A interna não responde o compressor e a externa não responde a bandeja
      expect([itens("v1", "int1"), itens("v2", "ext"), itens("v5", "int2")]).toEqual([["Bandeja"], ["Compressor"], ["Bandeja"]]);
      // A pergunta removida só aparece onde foi respondida
      const campos = (v: string, e: string) => eq(v, e).formulario?.campos.map((c) => c.id) ?? null;
      expect([campos("v1", "s1"), campos("v5", "s1"), campos("v5", "ext"), campos("v2", "s1")]).toEqual([["f1a", "f1x"], ["f1a"], ["f2a"], null]);
      expect(lote.get("v5")!.formulariosAtividade!.map((f) => [f.id, f.campos.map((c) => c.id), Object.keys(f.respostas).sort()])).toEqual([["f3", ["f3a", "f3x"], ["f3a", "f3x"]]]);
      expect(lote.get("v1")!.formulariosAtividade!.map((f) => [f.id, f.campos.map((c) => c.id), f.respostas])).toEqual([["f3", ["f3a"], {}]]);
      expect(lote.get("v2")!.formulariosAtividade).toBeUndefined();
      // Fotos gerais das OUTRAS visitas, áudio, adicional e o resumo
      expect(IDS.map((v) => lote.get(v)!.fotosGeraisOutras)).toEqual([1, 2, 3, 3, 3, 3]);
      expect([eq("v1", "s1").respostas.g1.audioId, eq("v1", "s1").situacaoAudio, eq("v2", "s1").situacaoAudio]).toEqual(["r1", true, undefined]);
      expect(IDS.map((v) => lote.get(v)!.adicionais.length)).toEqual([0, 1, 0, 0, 0, 0]);
      expect(lote.get("v2")!.adicionais[0]).toMatchObject({ id: "ad1", criadoPor: "Ana" });
      expect(Object.keys(lote.get("v2")!.fotosServico[0])).not.toContain("atividadeId");
      expect([lote.get("v1")!.atividade.resumo, lote.get("v5")!.atividade.resumoAnterior]).toEqual(["Feito", "Texto de antes"]);
    });

    it("visita de outra OS, de outra empresa ou que não existe não aparece", async () => {
      expect([...(await dados.carregarExecucoes("e1", "os1", ["outraOs", "v1", "outraEmpresa", "nada", "v1"])).keys()]).toEqual(["v1"]);
      expect((await dados.carregarExecucoes("e2", "os1", IDS)).size).toBe(0);
      expect(await dados.carregarExecucao("e2", "os1", "v1")).toBeNull();
      expect((await dados.carregarExecucoes("e1", "os1", [])).size).toBe(0);
    });

    it("a aba Formulários: o respondido sem vínculo continua, e o selo conta os mesmos cartões", async () => {
      const lista = await daOs.formulariosDaOs("e1", "os1");
      expect(lista.map((c) => c.chave).filter((c) => c.includes("f4"))).toHaveLength(1);
      expect(lista.find((c) => c.chave.includes("f4"))!.perguntas.map((p) => JSON.stringify(p))[0]).toContain("resposta q4");
      expect(await daOs.contarFormulariosDaOs("e1", "os1")).toBe(lista.length);
    });
  });

  it("dobrar as visitas não muda o número de consultas", async () => {
    const medir = async () => {
      const ids = (await prisma.atividadeOs.findMany({ where: { ordemServicoId: "os1" }, select: { id: true } })).map((a: any) => a.id);
      return {
        visitas: ids.length,
        execucoes: await contar(() => dados.carregarExecucoes("e1", "os1", ids)), formularios: await contar(() => daOs.formulariosDaOs("e1", "os1")),
        selo: await contar(() => daOs.contarFormulariosDaOs("e1", "os1")), conclusao: await contar(() => dados.verificarConclusaoOs("e1", "os1")),
      };
    };
    await medir(); // as leituras que ficam guardadas (módulos da empresa)
    const antes = await medir();
    for (const v of VISITAS) {
      await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "os1", titulo: `Outra ${v.id}`, tecnicoId: "t1", ...v, id: `${v.id}b` } });
      const de = await prisma.atividadeEquipamento.findMany({ where: { atividadeId: v.id } });
      await prisma.atividadeEquipamento.createMany({ data: de.map(({ id, ...x }: any) => ({ ...x, id: `${id}b`, atividadeId: `${v.id}b` })) });
      const rs = await prisma.respostaFormularioEquipamento.findMany({ where: { atividadeId: v.id } });
      await prisma.respostaFormularioEquipamento.createMany({ data: rs.map(({ id, ...x }: any) => ({ ...x, id: `${id}b`, atividadeId: `${v.id}b` })) });
    }
    await dados.carregarExecucoes("e1", "os1", VISITAS.map((v) => `${v.id}b`)); // congela os checklists das novas
    const depois = await medir();
    expect(depois.visitas).toBe(antes.visitas * 2);
    expect({ ...depois, visitas: 0 }).toEqual({ ...antes, visitas: 0 });
    expect(depois.execucoes).toBeLessThan(50);
  });
});
