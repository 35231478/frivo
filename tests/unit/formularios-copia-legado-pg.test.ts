/**
 * Formulários, modelo único: a cópia dos dados (prisma/sql/2027-07-01_formularios_copia/) e a troca do código, num
 * PostgreSQL real (schema descartável, dados fictícios). O SQL é só para aprovação; aqui ele roda num banco de teste.
 *  - 1-antes: quantos e quais registros; bate com o que o 2-copia grava;
 *  - 2-copia: checklist de equipamento, formulário configurável e veículo; rodar duas vezes não duplica;
 *  - 3-depois: nada falta, tabelas antigas iguais, nada entre empresas;
 *  - troca: sem a cópia, o código lê as tabelas de hoje; com ela, o modelo novo, com o mesmo resultado (formulário
 *    configurável, checklist de equipamento e de veículo); cada gravação é espelhada, e o espelho é igual a uma
 *    cópia nova (desfazer e copiar de novo dá as mesmas linhas);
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
  const json = (v: unknown) => JSON.parse(JSON.stringify(v));
  const MAPA = () => new Map<string, string | null>([["te1", null]]);
  const lerChecklists = async () => {
    const c = await import("@/lib/formularios/checklist-novo");
    const v = await import("@/lib/formularios/veiculo-novo");
    return json({
      itens: await c.itensDoChecklist("e1", MAPA()),
      medicoes: await c.itensDoChecklist("e1", MAPA(), { tipoResposta: "MEDICAO" }),
      doModelo: await c.itensDoChecklist("e1", new Map([["te1", "m1"]])),
      item: await c.itemDoChecklist("e1", "g2"),
      respostas: await c.respostasDoChecklist("e1", { atividadeId: "a1", comAudio: true }),
      umEquipamento: await c.respostasDoChecklist("e1", { atividadeId: ["a1"], equipamentoId: "eq1", itemIds: ["g2"] }),
      audio: await c.respostasComAudio("e1", ["a1"]),
      outraEmpresa: [await c.respostasDoChecklist("e2", { atividadeId: "a1" }), await c.itemDoChecklist("e2", "g1")],
      veiculoModelo: await v.itensDoModeloVeiculo("e1", "ct1"),
      veiculoTodos: await v.itensDoModeloVeiculo("e1", "ct1", { inativos: true }),
      veiculoRespostas: [...(await v.itensDosChecklistsVeiculo("e1", ["cp1"])).entries()],
      veiculoOutra: [...(await v.itensDosChecklistsVeiculo("e2", ["cp1"])).entries()],
    });
  };
  let leituraAntes: any = null;
  /** As linhas dos checklists copiados no modelo novo (sem as datas que o banco põe sozinho) */
  const linhasCopiadas = async () => json({
    templates: await prisma.$queryRawUnsafe(`SELECT "id", "empresa_id", "nome", "descricao", "ativo", "visibilidade", "arquivado_em", "origem_legado" FROM "formulario_templates" WHERE "origem_legado" LIKE 'checklist%' ORDER BY "id"`),
    campos: await prisma.$queryRawUnsafe(`SELECT c."id", c."formulario_id", c."label", c."tipo", c."obrigatorio", c."ordem", c."ativo", c."opcoes", c."config", c."origem_legado" FROM "formulario_campos" c WHERE c."origem_legado" LIKE 'checklist%' ORDER BY c."id"`),
    vinculos: await prisma.$queryRawUnsafe(`SELECT v."id", v."empresa_id", v."formulario_id", v."alvo", v."tipo_os_id", v."tipo_equipamento_id", v."obrigatorio_concluir", v."obrigatorio_impedir" FROM "formulario_vinculos" v JOIN "formulario_templates" f ON f."id" = v."formulario_id" WHERE f."origem_legado" LIKE 'checklist%' ORDER BY v."id"`),
    preenchimentos: await prisma.$queryRawUnsafe(`SELECT "id", "empresa_id", "formulario_id", "atividade_id", "equipamento_id", "veiculo_id", "preenchido_por_id", "concluido_em", "origem_legado" FROM "formulario_preenchimentos" WHERE "origem_legado" LIKE 'checklist%' ORDER BY "id"`),
    respostas: await prisma.$queryRawUnsafe(`SELECT "id", "preenchimento_id", "campo_id", "valor", "valor_numero"::text, "arquivos", "observacao", "fora_da_faixa", "unidade", "faixa_min"::text, "faixa_max"::text, "texto_pergunta", "respondido_por_id", "respondido_em", "origem_legado" FROM "formulario_respostas" WHERE "origem_legado" LIKE 'checklist%' ORDER BY "id"`),
  });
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
    leituraAntes = await lerChecklists();
    expect(leituraAntes.itens.map((i: any) => i.id)).toEqual(["g1", "g2", "g3"]);
    expect(leituraAntes.respostas.map((r: any) => [r.id, r.status, r.valor, r.observacao])).toEqual([
      ["r1", "ATENCAO", null, "Sujo"], ["r2", null, "150", null], ["r3", null, null, "Sem ruído"],
    ]);
    expect(leituraAntes.veiculoRespostas[0][1].map((i: any) => [i.id, i.valor, i.alerta, i.foto])).toEqual([
      ["cip1", "Baixo", true, null], ["cip2", "OK", false, null], ["cip3", null, false, "/painel.jpg"],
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
    expect(por["Pressão de sucção"]).toMatchObject({ valor: "150", foraDaFaixa: true, textoPergunta: "Pressão de sucção", unidade: "psi" });
    expect([por["Pressão de sucção"].valorNumero, por["Pressão de sucção"].faixaMin, por["Pressão de sucção"].faixaMax].map(Number)).toEqual([150, 100, 140]);
    expect(por["Relato"]).toMatchObject({ valor: null, observacao: "Sem ruído" });
    expect(geral.campos[2].config).toMatchObject({ formatoResposta: "TEXTO_LONGO", tipoResposta: "OK_ATENCAO_NA", tipoEquipamentoId: "te1" });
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
    expect(r["Óleo"]).toMatchObject({ valor: "Baixo", foraDaFaixa: true, observacao: null });
    expect(veic.campos[0].config).toEqual({ categoria: "Motor", tipoItem: "NIVEL", opcoesOriginais: ["Bom", "Baixo"] });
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

  it("com a cópia, os checklists de equipamento e de veículo são lidos do modelo novo, iguais aos de hoje", async () => {
    const m = await import("@/lib/formularios/modelo-novo");
    expect(await m.modeloNovoAtivo("e1")).toBe(true);
    const depois = await lerChecklists();
    expect(depois).toEqual(leituraAntes);
    // de onde veio: o modelo novo (mudar a linha de hoje sem espelhar não muda a leitura)
    await prisma.checklistResposta.update({ where: { id: "r3" }, data: { observacao: "mudou só na tabela de hoje" } });
    const lida = (await (await import("@/lib/formularios/checklist-novo")).respostasDoChecklist("e1", { atividadeId: "a1" })).find((r) => r.id === "r3");
    expect(lida?.observacao).toBe("Sem ruído");
    await prisma.checklistResposta.update({ where: { id: "r3" }, data: { observacao: "Sem ruído" } });
  });

  it("com a cópia, cada gravação de checklist é espelhada; o espelho é igual a uma cópia nova", async () => {
    const c = await import("@/lib/formularios/checklist-novo");
    const v = await import("@/lib/formularios/veiculo-novo");
    // resposta alterada, áudio gravado e foto nova (como o app faz: grava na tabela de hoje e espelha)
    await prisma.checklistResposta.update({ where: { id: "r1" }, data: { status: "OK", observacao: null, audioUrl: "/a.webm" } });
    await prisma.fotoAtendimento.create({ data: { id: "foto2", empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", itemId: "g1", url: "/y.jpg" } });
    await c.espelharChecklistDaAtividade(prisma, "e1", "a1");
    const r1 = (await c.respostasDoChecklist("e1", { atividadeId: "a1", comAudio: true })).find((r) => r.id === "r1")!;
    expect([r1.status, r1.observacao, r1.audioUrl]).toEqual(["OK", null, "/a.webm"]);
    expect(await c.respostasComAudio("e1", ["a1"])).toEqual(["r1"]);
    // item novo, item editado e item retirado do checklist (a resposta antiga continua com o texto de quando respondeu)
    await prisma.checklistTipoItem.create({ data: { id: "g4", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Dreno", ordem: 4 } });
    await prisma.checklistTipoItem.update({ where: { id: "g1" }, data: { texto: "Filtro limpo e seco" } });
    await prisma.checklistTipoItem.update({ where: { id: "g3" }, data: { ativo: false } });
    await c.espelharChecklistDoTipo(prisma, "e1", "te1");
    expect((await c.itensDoChecklist("e1", MAPA())).map((i) => [i.id, i.texto])).toEqual([["g1", "Filtro limpo e seco"], ["g2", "Pressão de sucção"], ["g4", "Dreno"]]);
    expect((await c.respostasDoChecklist("e1", { atividadeId: "a1" })).find((r) => r.id === "r1")!.textoItem).toBe("Filtro limpo?");
    // o tipo de OS deixa de usar o checklist geral: o vínculo sai
    await prisma.tipoOs.update({ where: { id: "toPrev" }, data: { checklistGeral: false } });
    await c.espelharChecklistDaEmpresa(prisma, "e1");
    expect(await prisma.formularioVinculo.count({ where: { formulario: { origemLegado: "checklist_geral:te1" } } })).toBe(0);
    await prisma.tipoOs.update({ where: { id: "toPrev" }, data: { checklistGeral: true } });
    await c.espelharChecklistDaEmpresa(prisma, "e1");
    // veículo: resposta corrigida; item novo no modelo; checklist inativado sai do modelo novo e é lido da tabela de hoje
    await prisma.checklistItemPreenchido.update({ where: { id: "cip1" }, data: { valor: "Bom", alerta: false } });
    await c.espelharVeiculoPreenchido(prisma, "e1", "cp1");
    expect((await v.itensDosChecklistsVeiculo("e1", ["cp1"])).get("cp1")!.map((i) => [i.valor, i.alerta])[0]).toEqual(["Bom", false]);
    await prisma.checklistItemTemplate.create({ data: { id: "ci4", templateId: "ct1", categoria: "Geral", descricao: "Extintor", tipo: "OK_NOK", ordem: 4 } });
    await c.espelharVeiculoModelo(prisma, "e1", "ct1");
    expect((await v.itensDoModeloVeiculo("e1", "ct1")).map((i) => i.id)).toEqual(["ci1", "ci2", "ci3", "ci4"]);
    await prisma.checklistPreenchido.update({ where: { id: "cp1" }, data: { inativadoEm: new Date() } });
    await c.espelharVeiculoPreenchido(prisma, "e1", "cp1");
    expect(await prisma.formularioPreenchimento.count({ where: { veiculoId: "v1" } })).toBe(0);
    expect((await v.itensDosChecklistsVeiculo("e1", ["cp1"])).get("cp1")!.map((i) => i.id)).toEqual(["cip1", "cip2", "cip3"]);
    await prisma.checklistPreenchido.update({ where: { id: "cp1" }, data: { inativadoEm: null } });
    await c.espelharVeiculoPreenchido(prisma, "e1", "cp1");
    // a outra empresa não é tocada por nenhum espelho da e1
    expect(await prisma.formularioTemplate.findMany({ where: { empresaId: "e2" }, select: { origemLegado: true } })).toEqual([{ origemLegado: "checklist_geral:te2" }]);
    // invariante: o que os espelhos deixaram é exatamente o que uma cópia nova grava
    const espelhado = await linhasCopiadas();
    const vinculosForm = await prisma.formularioVinculo.findMany({ where: { formulario: { origemLegado: null } } });
    desfazer();
    aplicar();
    expect(await linhasCopiadas()).toEqual(espelhado);
    expect((await prisma.formularioVinculo.findMany({ where: { formulario: { origemLegado: null } } })).map((x: any) => x.id).sort()).toEqual(vinculosForm.map((x: any) => x.id).sort());
    // e a leitura dos dois caminhos continua igual (sem a cópia de novo, pelas tabelas de hoje)
    const comCopia = await lerChecklists();
    desfazer();
    expect(await lerChecklists()).toEqual(comCopia);
    aplicar();
    const [, faltando, , entreEmpresas] = consultas("3-depois.sql");
    expect(faltando).toEqual([]);
    expect(entreEmpresas).toEqual(["0|0|0|0"]);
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
