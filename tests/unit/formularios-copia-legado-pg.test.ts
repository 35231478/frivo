/**
 * Formulários, modelo único: a cópia dos dados (prisma/sql/2027-07-01_formularios_copia/) e a troca do código, num
 * PostgreSQL real (schema descartável, dados fictícios). O SQL é só para aprovação; aqui ele roda num banco de teste.
 *  - 1-antes: quantos e quais registros; bate com o que o 2-copia grava;
 *  - 2-copia: checklist de equipamento, formulário configurável e veículo; rodar duas vezes não duplica;
 *  - 3-depois: nada falta, tabelas antigas iguais, nada entre empresas;
 *  - troca: sem a cópia, o código lê as tabelas de hoje; com ela, o modelo novo, com o mesmo resultado; cada
 *    gravação é espelhada;
 *  - 4-desfazer: limpa só o copiado e o código volta às tabelas de hoje.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/formularios-copia-legado-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_form_copia_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PASTA = path.join(RAIZ, "prisma/sql/2027-07-01_formularios_copia");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` }, encoding: "utf8", stdio: "pipe",
});
const aplicar = () => psql(["-f", path.join(PASTA, "2-copia.sql")]);
const desfazer = () => psql(["-f", path.join(PASTA, "4-desfazer.sql")]);
/** As consultas numeradas ("-- 1.", "-- 2." ...) de um arquivo, cada uma com as suas linhas de resultado */
const consultas = (arquivo: string) => readFileSync(path.join(PASTA, arquivo), "utf8").split(/\n-- \d\. /).slice(1)
  .map((bloco) => psql(["-c", bloco.slice(bloco.indexOf("\n") + 1)]).split("\n").filter(Boolean));
const somaPorDestino = (linhas: string[], coluna: 2 | 3) => linhas.reduce<Record<string, number>>((acc, l) => {
  const c = l.split("|"); acc[c[1]] = (acc[c[1]] ?? 0) + Number(c[coluna]); return acc;
}, {});

describe.skipIf(!URL_PG)("Formulários: SQL de cópia do legado (PostgreSQL real)", () => {
  let prisma: any;
  const contar = async () => ({
    formularios: await prisma.formularioTemplate.count({ where: { origemLegado: { not: null } } }),
    perguntas: await prisma.formularioCampo.count({ where: { origemLegado: { not: null } } }),
    vinculos: await prisma.formularioVinculo.count(),
    preenchimentos: await prisma.formularioPreenchimento.count(),
    respostas: await prisma.formularioResposta.count(),
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", nomeFantasia: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", nomeFantasia: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "u1@ficticio.test", senha: "x" } });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "te1", empresaId: "e1", nome: "Split" }, { id: "te2", empresaId: "e2", nome: "VRF" }] });
    await prisma.tipoOs.createMany({ data: [
      { id: "toPrev", empresaId: "e1", nome: "Preventiva", checklistGeral: true },
      { id: "toCorr", empresaId: "e1", nome: "Corretiva", checklistGeral: true },
      { id: "toVist", empresaId: "e1", nome: "Vistoria", checklistGeral: false },
      { id: "toOutra", empresaId: "e2", nome: "Preventiva", checklistGeral: true },
    ] });
    // modelo próprio do Split para a Corretiva (e um id de tipo de OS de outra empresa, que não pode virar vínculo)
    await prisma.checklistModelo.create({ data: { id: "m1", empresaId: "e1", tipoEquipamentoId: "te1", nome: "Corretiva", tiposOsIds: ["toCorr", "toOutra"] } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "g1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Filtro limpo", ordem: 1, pedirFoto: true },
      { id: "g2", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Pressão de sucção", ordem: 2, tipoResposta: "MEDICAO", unidade: "psi", valorMin: 100, valorMax: 140 },
      { id: "g3", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Relato", ordem: 3, formatoResposta: "TEXTO_LONGO" },
      { id: "c1", empresaId: "e1", tipoEquipamentoId: "te1", modeloId: "m1", texto: "Causa", ordem: 1, formatoResposta: "TEXTO_LONGO" },
      { id: "o1", empresaId: "e2", tipoEquipamentoId: "te2", texto: "Item da outra", ordem: 1 },
    ] });
    const cli = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Cliente", cpfCnpj: "11222333000181" } });
    const un = await prisma.unidade.create({ data: { empresaId: "e1", clienteId: cli.id, nome: "Sede" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: un.id, tipo: "AR_CONDICIONADO_SPLIT", marca: "M", modelo: "X", tipoEquipamentoId: "te1" } });
    const os = await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: cli.id, criadoPorId: "u1", descricao: "Visita", tipoOsId: "toPrev" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: os.id, titulo: "Visita" } });
    const quando = new Date("2026-11-10T14:00:00Z");
    await prisma.checklistResposta.createMany({ data: [
      { id: "r1", empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", itemId: "g1", status: "ATENCAO", observacao: "Sujo", textoItem: "Filtro limpo?", respondidoPorId: "u1", respondidoEm: quando },
      { id: "r2", empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", itemId: "g2", valor: 150, unidade: "psi", faixaMin: 100, faixaMax: 140, foraDaFaixa: true, textoItem: "Pressão de sucção", respondidoEm: quando },
      { id: "r3", empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", itemId: "g3", observacao: "Sem ruído", textoItem: "Relato", respondidoEm: quando },
    ] });
    await prisma.fotoAtendimento.create({ data: { id: "foto1", empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", itemId: "g1", url: "/x.jpg" } });
    // formulário configurável: OS-level e por tipo de equipamento
    await prisma.formularioTemplate.create({ data: { id: "f1", empresaId: "e1", nome: "Laudo", tipoOsId: "toPrev", campos: { create: [{ id: "fc1", label: "Corrente", tipo: "TEXTO_CURTO" }] } } });
    await prisma.formTypeMapping.create({ data: { id: "map1", empresaId: "e1", tipoEquipamentoId: "te1", tipoOsId: "toPrev", formularioTemplateId: "f1", obrigatorioConcluir: true } });
    await prisma.atividadeResposta.create({ data: { id: "ar1", atividadeId: "a1", campoId: "fc1", formularioId: "f1", resposta: "12 A" } });
    await prisma.respostaFormularioEquipamento.create({ data: { id: "rfe1", empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", formularioId: "f1", campoId: "fc1", resposta: "10 A", respondidoEm: quando } });
    // veículo
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Strada" } });
    await prisma.checklistTemplate.create({ data: { id: "ct1", empresaId: "e1", nome: "Saída do veículo", itens: { create: [
      { id: "ci1", categoria: "Motor", descricao: "Óleo", tipo: "NIVEL", opcoes: ["Bom", "Baixo"], ordem: 1 },
      { id: "ci2", categoria: "Pneus", descricao: "Pneus", tipo: "OK_NOK", opcoes: [], ordem: 2 },
      { id: "ci3", categoria: "Geral", descricao: "Foto do painel", tipo: "FOTO", ordem: 3 },
    ] } } });
    await prisma.checklistPreenchido.create({ data: { id: "cp1", empresaId: "e1", veiculoId: "v1", templateId: "ct1", status: "COM_ALERTAS", itens: { create: [
      { id: "cip1", itemTemplateId: "ci1", valor: "Baixo", alerta: true },
      { id: "cip2", itemTemplateId: "ci2", valor: "OK" },
      { id: "cip3", itemTemplateId: "ci3", foto: "/painel.jpg" },
    ] } } });
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  let antigasAntes: string[] = [];
  const TOTAL = { formularios: 4, perguntas: 8, vinculos: 5, preenchimentos: 4, respostas: 8 };

  it("sem a cópia, o código lê as tabelas de hoje", async () => {
    const m = await import("@/lib/formularios/modelo-novo");
    expect(await m.modeloNovoAtivo("e1")).toBe(false);
    expect(await m.vinculosDosTipos("e1", ["toPrev"], ["te1"])).toEqual([
      { tipoOsId: "toPrev", tipoEquipamentoId: "te1", formularioId: "f1", obrigatorioConcluir: true, obrigatorioImpedir: false },
    ]);
    expect(await m.respostasEquipamentoDaAtividade("e1", "a1")).toEqual([{ equipamentoId: "eq1", formularioId: "f1", campoId: "fc1", resposta: "10 A", arquivoUrl: null }]);
    const { formulariosLidosDaOs } = await import("@/lib/formularios/relatorio");
    const lidos = await formulariosLidosDaOs("os1", "e1");
    expect(lidos.map((f) => [f.nome, f.equipamentoId, f.campos.map((c) => [c.rotulo, c.valor, c.ref])])).toEqual([
      ["Laudo", null, [["Corrente", "12 A", "ra:ar1"]]], ["Laudo", "eq1", [["Corrente", "10 A", "re:rfe1"]]],
    ]);
  });

  it("1-antes.sql: quantos e quais, por empresa; e a contagem das tabelas antigas", async () => {
    const [resumo, quais, antigas] = consultas("1-antes.sql");
    expect(somaPorDestino(resumo, 2)).toEqual({ formulários: 4, perguntas: 8, vínculos: 5, preenchimentos: 4, respostas: 8 });
    expect(Object.values(somaPorDestino(resumo, 3)).every((n) => n === 0)).toBe(true);
    expect(resumo).toContain("Outra Fictícia|formulários|1|0");
    expect(quais).toContain("Clima Fictícia|formulários|Checklist geral (Split)|3");
    expect(quais).toContain("Clima Fictícia|preenchimentos|Checklist do veículo ABC1D23|3");
    expect(quais).toContain("Clima Fictícia|vínculos|Formulário Laudo no tipo de equipamento Split e tipo de OS Preventiva|0");
    expect(quais.filter((l) => l.startsWith("Outra Fictícia"))).toEqual(["Outra Fictícia|formulários|Checklist geral (VRF)|1", "Outra Fictícia|vínculos|Checklist geral (VRF) no tipo de OS Preventiva|0"]);
    antigasAntes = antigas;
    expect(antigas).toContain("Clima Fictícia|1|4|3|1|1|1|1|1|1|3");
  });

  it("2-copia.sql: grava o que o 1-antes mostrou; rodar de novo não duplica; as tabelas antigas não mudam", async () => {
    const antes = await prisma.checklistResposta.findMany({ orderBy: { id: "asc" } });
    aplicar();
    const primeira = await contar();
    expect(primeira).toEqual(TOTAL);
    aplicar();
    expect(await contar()).toEqual(primeira);
    expect(await prisma.checklistResposta.findMany({ orderBy: { id: "asc" } })).toEqual(antes);
  });

  it("3-depois.sql: nada falta, tabelas antigas iguais, nada entre empresas", async () => {
    const [resumo, faltando, antigas, entreEmpresas] = consultas("3-depois.sql");
    expect(Object.values(somaPorDestino(resumo, 2)).every((n) => n === 0)).toBe(true);
    expect(somaPorDestino(resumo, 3)).toEqual({ formulários: 4, perguntas: 8, vínculos: 5, preenchimentos: 4, respostas: 8 });
    expect(faltando).toEqual([]);
    expect(antigas).toEqual(antigasAntes);
    expect(entreEmpresas).toEqual(["0|0|0|0"]);
  });

  it("checklist de equipamento: perguntas Obrigatórias, config, vínculos e respostas", async () => {
    const geral = await prisma.formularioTemplate.findFirst({ where: { origemLegado: "checklist_geral:te1" }, include: { campos: { orderBy: { ordem: "asc" } } } });
    expect(geral).toMatchObject({ empresaId: "e1", nome: "Checklist geral (Split)", visibilidade: "PUBLICO" });
    expect(geral.campos.map((c: any) => [c.label, c.tipo, c.obrigatorio])).toEqual([
      ["Filtro limpo", "OK_ATENCAO_NA", true], ["Pressão de sucção", "MEDICAO", true], ["Relato", "TEXTO_LONGO", true],
    ]);
    expect(geral.campos[1].config).toMatchObject({ unidade: "psi", valorMin: 100, valorMax: 140, pedirFoto: false });
    expect(geral.campos[0].config).toMatchObject({ pedirFoto: true });
    // modelo próprio na Corretiva; o geral na Preventiva; Vistoria não usa o geral; o tipo de OS da outra empresa fica fora
    const vinc = await prisma.formularioVinculo.findMany({ where: { alvo: "TIPO_EQUIPAMENTO", empresaId: "e1" }, include: { formulario: { select: { origemLegado: true } } } });
    expect(vinc.map((v: any) => [v.formulario.origemLegado ?? v.formularioId, v.tipoOsId, v.obrigatorioConcluir]).sort()).toEqual([
      ["checklist_geral:te1", "toPrev", true], ["checklist_modelo:m1", "toCorr", true], ["f1", "toPrev", true],
    ]);
    const p = await prisma.formularioPreenchimento.findFirst({ where: { atividadeId: "a1", equipamentoId: "eq1" }, include: { respostas: { include: { campo: true } } } });
    const por = Object.fromEntries(p.respostas.map((r: any) => [r.campo.label, r]));
    expect(por["Filtro limpo"]).toMatchObject({ valor: "ATENCAO", observacao: "Sujo", textoPergunta: "Filtro limpo?", respondidoPorId: "u1", arquivos: [{ fotoAtendimentoId: "foto1" }] });
    expect(por["Pressão de sucção"]).toMatchObject({ valor: "150", foraDaFaixa: true, textoPergunta: "Pressão de sucção [faixa 100 a 140 psi]" });
    expect(Number(por["Pressão de sucção"].valorNumero)).toBe(150);
    expect(por["Relato"]).toMatchObject({ valor: "Sem ruído", observacao: null });
    expect(p.preenchidoPorId).toBe("u1");
  });

  it("formulário configurável e veículo", async () => {
    expect(await prisma.formularioVinculo.findFirst({ where: { alvo: "TIPO_OS" } })).toMatchObject({ formularioId: "f1", tipoOsId: "toPrev", empresaId: "e1" });
    const ativ = await prisma.formularioPreenchimento.findFirst({ where: { formularioId: "f1", equipamentoId: null }, include: { respostas: true } });
    expect(ativ.respostas.map((r: any) => [r.campoId, r.valor, r.textoPergunta])).toEqual([["fc1", "12 A", "Corrente"]]);
    const veic = await prisma.formularioTemplate.findFirst({ where: { origemLegado: "checklist_veiculo:ct1" }, include: { campos: { orderBy: { ordem: "asc" } } } });
    expect(veic.visibilidade).toBe("INTERNO");
    expect(veic.campos.map((c: any) => [c.label, c.tipo, c.opcoes])).toEqual([
      ["Óleo", "SELECAO_UNICA", ["Bom", "Baixo"]], ["Pneus", "SELECAO_UNICA", ["OK", "NOK"]], ["Foto do painel", "FOTO", null],
    ]);
    const pv = await prisma.formularioPreenchimento.findFirst({ where: { veiculoId: "v1" }, include: { respostas: { include: { campo: true } } } });
    expect(pv.concluidoEm).not.toBeNull();
    const r = Object.fromEntries(pv.respostas.map((x: any) => [x.campo.label, x]));
    expect(r["Óleo"]).toMatchObject({ valor: "Baixo", observacao: "Alerta" });
    expect(r["Foto do painel"].arquivos).toEqual([{ url: "/painel.jpg" }]);
  });

  it("a outra empresa só recebe o que é dela", async () => {
    const e2 = await prisma.formularioTemplate.findMany({ where: { empresaId: "e2" }, select: { origemLegado: true } });
    expect(e2).toEqual([{ origemLegado: "checklist_geral:te2" }]);
    expect(await prisma.formularioVinculo.findMany({ where: { empresaId: "e2" }, select: { tipoOsId: true } })).toEqual([{ tipoOsId: "toOutra" }]);
  });

  it("aplicado antes da troca das telas, a lista de Formulários não muda (as cópias ficam fora)", async () => {
    sessao.atual = { user: { id: "u1", name: "Ana", email: "u1@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
    const { GET } = await import("@/app/api/formularios/route");
    const lista = await (await GET(new NextRequest("http://localhost/api/formularios"))).json();
    expect(lista.map((f: any) => f.id)).toEqual(["f1"]);
    const arquivados = await (await GET(new NextRequest("http://localhost/api/formularios?inativos=1"))).json();
    expect(arquivados).toEqual([]);
  });

  it("com a cópia, o código lê o modelo novo e chega ao mesmo resultado (o checklist fica no caminho dele)", async () => {
    const m = await import("@/lib/formularios/modelo-novo");
    expect(await m.modeloNovoAtivo("e1")).toBe(true);
    expect(await m.vinculosDosTipos("e1", ["toPrev"], ["te1"])).toEqual([
      { tipoOsId: "toPrev", tipoEquipamentoId: "te1", formularioId: "f1", obrigatorioConcluir: true, obrigatorioImpedir: false },
    ]);
    expect(await m.vinculosDosTipos("e1", ["toCorr"], ["te1"])).toEqual([]);
    expect(await m.respostasEquipamentoDaAtividade("e1", "a1")).toEqual([{ equipamentoId: "eq1", formularioId: "f1", campoId: "fc1", resposta: "10 A", arquivoUrl: null }]);
    expect(await m.respostasEquipamentoDaAtividade("e2", "a1")).toEqual([]);
    const { formulariosLidosDaOs } = await import("@/lib/formularios/relatorio");
    const lidos = await formulariosLidosDaOs("os1", "e1");
    expect(lidos.map((f) => [f.nome, f.equipamentoId, f.campos.map((c) => [c.rotulo, c.valor])])).toEqual([
      ["Laudo", null, [["Corrente", "12 A"]]], ["Laudo", "eq1", [["Corrente", "10 A"]]],
    ]);
    expect(lidos[1].campos[0].ref).toMatch(/^fr:/);
    expect(await formulariosLidosDaOs("os1", "e2")).toEqual([]);
  });

  it("com a cópia, cada gravação é espelhada no modelo novo com os ids da cópia (3-depois continua sem falta)", async () => {
    const m = await import("@/lib/formularios/modelo-novo");
    // resposta alterada no app
    const r = await prisma.respostaFormularioEquipamento.update({ where: { id: "rfe1" }, data: { resposta: "11 A" } });
    await m.espelharResposta(prisma, "e1", r);
    expect((await m.respostasEquipamentoDaAtividade("e1", "a1"))[0].resposta).toBe("11 A");
    // vínculo novo na tela e depois apagado
    const novo = await prisma.formTypeMapping.create({ data: { id: "map2", empresaId: "e1", tipoEquipamentoId: "te1", tipoOsId: "toCorr", formularioTemplateId: "f1", obrigatorioConcluir: false, obrigatorioImpedimento: true } });
    await m.espelharVinculo(prisma, novo);
    expect(await m.vinculosDosTipos("e1", ["toCorr"], ["te1"])).toEqual([
      { tipoOsId: "toCorr", tipoEquipamentoId: "te1", formularioId: "f1", obrigatorioConcluir: false, obrigatorioImpedir: true },
    ]);
    const [, faltando] = consultas("3-depois.sql");
    expect(faltando).toEqual([]);
    await prisma.formTypeMapping.delete({ where: { id: "map2" } });
    await m.apagarEspelhoVinculo(prisma, "e1", "map2");
    expect(await m.vinculosDosTipos("e1", ["toCorr"], ["te1"])).toEqual([]);
    // equipamento desvinculado: as respostas saem das duas tabelas
    await prisma.respostaFormularioEquipamento.delete({ where: { id: "rfe1" } });
    await m.espelharRespostasDaAtividade(prisma, "e1", "a1");
    expect(await m.respostasEquipamentoDaAtividade("e1", "a1")).toEqual([]);
    // e recuperado
    await prisma.respostaFormularioEquipamento.create({ data: r });
    await m.espelharRespostasDaAtividade(prisma, "e1", "a1");
    expect(await m.respostasEquipamentoDaAtividade("e1", "a1")).toEqual([{ equipamentoId: "eq1", formularioId: "f1", campoId: "fc1", resposta: "11 A", arquivoUrl: null }]);
    expect(await prisma.formularioResposta.count({ where: { origemLegado: "formulario_atividade_resposta:ar1" } })).toBe(1);
  });

  it("relatório: Privado e Interno ficam fora", async () => {
    const { formulariosLidosDaOs } = await import("@/lib/formularios/relatorio");
    await prisma.osFormularioEstado.create({ data: { empresaId: "e1", ordemServicoId: "os1", chave: "fat:a1:f1", privado: true } });
    expect((await formulariosLidosDaOs("os1", "e1")).map((f) => [f.nome, f.equipamentoId])).toEqual([["Laudo", "eq1"]]);
    await prisma.formularioTemplate.update({ where: { id: "f1" }, data: { visibilidade: "INTERNO" } });
    expect(await formulariosLidosDaOs("os1", "e1")).toEqual([]);
    await prisma.formularioTemplate.update({ where: { id: "f1" }, data: { visibilidade: "PUBLICO" } });
  });

  it("4-desfazer.sql apaga só o copiado; o código volta às tabelas de hoje", async () => {
    const conferencia = desfazer().split("\n").filter(Boolean);
    expect(conferencia).toEqual(["0|0|0|0|0"]);
    expect(await contar()).toEqual({ formularios: 0, perguntas: 0, vinculos: 0, preenchimentos: 0, respostas: 0 });
    expect(await prisma.formularioTemplate.count({ where: { id: "f1" } })).toBe(1);
    expect(await prisma.checklistResposta.count()).toBe(3);
    const m = await import("@/lib/formularios/modelo-novo");
    expect(await m.modeloNovoAtivo("e1")).toBe(false);
    expect(await m.respostasEquipamentoDaAtividade("e1", "a1")).toEqual([{ equipamentoId: "eq1", formularioId: "f1", campoId: "fc1", resposta: "11 A", arquivoUrl: null }]);
  });
});
