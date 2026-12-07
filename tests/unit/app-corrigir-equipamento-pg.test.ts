/**
 * A24 (segunda rodada, item 11): corrigir os dados do equipamento pela ficha do app — rotas reais com o Prisma real
 * num PostgreSQL real (schema descartável via `prisma db push`):
 *  - o retrato leva o modo da empresa (padrão de fábrica: só sugere) e as fotos do cadastro da ficha;
 *  - com conferência: vale na hora no cadastro, com o histórico antes/depois (quem, quando, OS e atividade), marcado
 *    para o escritório conferir; trocar o tipo ensina o modelo (A16);
 *  - só sugere: o cadastro não muda; o escritório aceita (vale campo a campo) ou recusa;
 *  - desligado: 403; o servidor não confia no aparelho (vale o mais restrito);
 *  - multiempresa e escopo: outra empresa, equipamento fora da atividade e atividade de outro técnico são recusados;
 *  - a API do escritório (a tela é de outra sessão): Equipamentos › Visualizar para listar, › Editar para decidir.
 * Dados fictícios.
 *   PG_TESTE_URL=postgresql://postgres@localhost:5433/postgres npx vitest run tests/unit/app-corrigir-equipamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_corrigir_equip_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const comoEscritorio = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.test`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const comoTecnico = (tecnicoId = "t1", id = "uT") => {
  sessao.atual = { user: { id, name: "Técnico", email: `${id}@x.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const corrigir = (dados: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({ id: randomUUID(), tipo: "corrigirEquipamento", atividadeId: "a1", equipamentoId: "eqA", em: new Date().toISOString(), dados, ...extra });
const retrato = async (atividadeId = "a1") => (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId })).json;
const IMAGEM = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
const NOVA = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAgAAAQ==";
const md5 = (v: string) => `md5:${createHash("md5").update(v).digest("hex")}`;

describe.skipIf(!URL_PG)("A24: corrigir o equipamento pela ficha (PostgreSQL real)", () => {
  let prisma: any;
  const modo = (m: string, empresaId = "e1") => prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, appCorrigirEquipamento: m }, update: { appCorrigirEquipamento: m } });
  const equip = (id: string) => prisma.equipamento.findUnique({ where: { id }, select: { tipo: true, tipoEquipamentoId: true, localizacao: true, setor: true, marca: true, modelo: true, capacidade: true, numeroSerie: true, fotos: true, unidadeId: true } });
  const restaurar = () => prisma.equipamento.update({ where: { id: "eqA" }, data: { tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", localizacao: "Sala 1", setor: null, marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", numeroSerie: "SER-A", fotos: [IMAGEM] } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "configuracoes", "equipamentos/correcoes", "equipamentos/correcoes/[id]"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Fictícia", cnpj: "11.111.111/0001-11", email: "e1@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "22.222.222/0001-22", email: "e2@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "ana@x.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "Técnico Um", email: "t1@x.test", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Técnico Dois", email: "t2@x.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Bia Outra", email: "bia@x.test", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Técnico Um", cpf: "1", telefone: "1", email: "t1@x.test" },
      { id: "t2", empresaId: "e1", nome: "Técnico Dois", cpf: "2", telefone: "2", email: "t2@x.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "1" },
      { id: "cE2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "9" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "te1", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" },
      { id: "teCas", empresaId: "e1", nome: "Cassete", chaveEnum: "CASSETE" },
    ] });
    await prisma.equipamento.createMany({ data: [
      { id: "eqA", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", numeroSerie: "SER-A", localizacao: "Sala 1", fotos: [IMAGEM] },
      // o MESMO modelo cadastrado como Cassete na empresa (o aviso)
      { id: "eqM1", empresaId: "e1", unidadeId: "un1", tipo: "CASSETE", tipoEquipamentoId: "teCas", marca: "Marca Fria", modelo: "MF 12", localizacao: "Sala dos fundos", setor: "Térreo" },
      { id: "eqM2", empresaId: "e1", unidadeId: "un1", tipo: "CASSETE", tipoEquipamentoId: "teCas", marca: "Marca Fria", modelo: "mf-12" },
      // da empresa, mas fora da atividade do técnico
      { id: "eqFora", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "X", modelo: "Y-100" },
      // da OUTRA empresa (vinculado à força à atividade: nunca vale)
      { id: "eqE2", empresaId: "e2", unidadeId: "unE2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Fria", modelo: "MF-12" },
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "t1", status: "EM_ANDAMENTO" },
      { id: "a2", empresaId: "e1", ordemServicoId: "osA", titulo: "Outra visita", tecnicoId: "t2", status: "EM_ANDAMENTO" },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "a1", equipamentoId: "eqA" }, { atividadeId: "a1", equipamentoId: "eqE2" }, { atividadeId: "a2", equipamentoId: "eqA" },
    ] });
    comoTecnico();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("padrão de fábrica (empresa nova, sem configuração): só sugere — o retrato diz, e a ficha leva as fotos com a identificação", async () => {
    comoTecnico();
    const r = await retrato();
    expect(r.correcao).toEqual({ modo: "SUGERIR" }); // com o cadastro em campo, os tipos já vão nele (não duas vezes)
    expect(r.fichas.eqA.fotos).toEqual([{ ref: md5(IMAGEM), url: expect.stringMatching(/^\/api\/tecnico\/equipamentos\/eqA\/foto\?i=0&v=[0-9a-f]{12}$/) }]);
    expect(r.fichas.eqA.sugestoesPendentes).toBe(0);
    // sem o cadastro em campo, os tipos e o que a empresa sabe vêm na correção
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", appCadastrarEquipamento: false }, update: { appCadastrarEquipamento: false } });
    const sem = await retrato();
    expect(sem.cadastro).toBeNull();
    expect(sem.correcao.modo).toBe("SUGERIR");
    expect(sem.correcao.tipos.map((t: any) => t.valor)).toEqual(expect.arrayContaining(["AR_CONDICIONADO_SPLIT", "CASSETE"]));
    expect(sem.correcao.sugestaoTipo.modelos.length).toBeGreaterThan(0);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCadastrarEquipamento: true } });
  });

  it("só sugere: o cadastro não muda; a sugestão fica PENDENTE (mesmo o aparelho dizendo 'conferência': vale o mais restrito)", async () => {
    comoTecnico();
    const [res] = await sync([corrigir({ modo: "CONFERENCIA", campos: { ambiente: { antes: "Sala 1", depois: "Sala 2" } } })]);
    expect(res).toMatchObject({ ok: true, dados: { modo: "SUGESTAO", situacao: "PENDENTE", campos: ["Sala"] } });
    expect((await equip("eqA")).localizacao).toBe("Sala 1");
    const linha = await prisma.equipamentoCorrecao.findUnique({ where: { id: res.dados.correcaoId } });
    expect(linha).toMatchObject({ empresaId: "e1", equipamentoId: "eqA", modo: "SUGESTAO", situacao: "PENDENTE", usuarioId: "uT", ordemServicoId: "osA", atividadeId: "a1" });
    expect(linha.campos).toEqual([expect.objectContaining({ campo: "ambiente", antes: "Sala 1", depois: "Sala 2" })]);
    const hist = await prisma.osHistorico.findFirst({ where: { ordemServicoId: "osA", acao: "Correção do cadastro sugerida em campo" } });
    expect(hist.detalhes).toContain("Sala: Sala 1 → Sala 2");
    expect((await retrato()).fichas.eqA.sugestoesPendentes).toBe(1);
  });

  it("o modo vem do escritório pela rota geral de configurações (Configurações › Gerenciar); valor inválido: 400", async () => {
    comoEscritorio();
    expect((await chamar("configuracoes", "PUT", {}, { appCorrigirEquipamento: "TALVEZ" })).status).toBe(400);
    expect((await chamar("configuracoes", "PUT", {}, { appCorrigirEquipamento: "CONFERENCIA" })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).appCorrigirEquipamento).toBe("CONFERENCIA");
    comoTecnico();
    expect((await retrato()).correcao.modo).toBe("CONFERENCIA");
  });

  it("com conferência: vale na hora, com o histórico antes/depois; trocar o tipo ensina o modelo e avisa o mesmo modelo como outro tipo", async () => {
    await modo("CONFERENCIA");
    comoTecnico();
    const op = corrigir({ modo: "CONFERENCIA", campos: {
      tipo: { antes: "AR_CONDICIONADO_SPLIT", depois: "PISO_TETO" }, ambiente: { antes: "Sala 1", depois: "sala dos FUNDOS" }, numeroSerie: { antes: "SER-A", depois: "SER-B" },
    } });
    const [res] = await sync([op]);
    expect(res).toMatchObject({ ok: true, dados: { modo: "CONFERENCIA", situacao: "A_CONFERIR", campos: ["Tipo", "Sala", "Nº de série"], ignorados: [] } });
    expect(res.dados.aviso).toMatch(/^Mesmo modelo já cadastrado como Cassete \(2\)/);
    const e = await equip("eqA");
    // a sala igual a uma que a unidade já tem: a grafia que já existe
    expect(e).toMatchObject({ tipo: "PISO_TETO", localizacao: "Sala dos fundos", numeroSerie: "SER-B", unidadeId: "un1" });
    const linha = await prisma.equipamentoCorrecao.findUnique({ where: { id: res.dados.correcaoId } });
    expect(linha).toMatchObject({ modo: "CONFERENCIA", situacao: "A_CONFERIR", usuarioId: "uT", ordemServicoId: "osA", atividadeId: "a1", aviso: res.dados.aviso });
    expect(linha.feitoEm).toBeInstanceOf(Date);
    expect(linha.campos.map((c: any) => [c.campo, c.antes, c.depois])).toEqual([["tipo", "AR_CONDICIONADO_SPLIT", "PISO_TETO"], ["ambiente", "Sala 1", "Sala dos fundos"], ["numeroSerie", "SER-A", "SER-B"]]);
    expect(linha.campos[0]).toMatchObject({ antesTexto: "Split Hi-Wall" });
    // A16: o modelo aprendeu o tipo novo NESTA empresa, com a origem da correção
    const aprendido = await prisma.tipoEquipamentoModelo.findFirst({ where: { empresaId: "e1", modeloChave: "mf12" } });
    expect(aprendido).toMatchObject({ tipo: "PISO_TETO", tipoAnterior: "AR_CONDICIONADO_SPLIT", origem: "APP_CORRECAO", equipamentoId: "eqA" });
    const hist = await prisma.osHistorico.findFirst({ where: { ordemServicoId: "osA", acao: "Cadastro do equipamento corrigido em campo" } });
    expect(hist.detalhes).toContain("Tipo: Split Hi-Wall →");
    expect(hist.detalhes).toContain("A conferir no escritório.");
    // reenviar (o aparelho perdeu a resposta): a mesma, sem duplicar
    const [de_novo] = await sync([op]);
    expect(de_novo.ok).toBe(true);
    expect(await prisma.equipamentoCorrecao.count({ where: { clientId: op.id } })).toBe(1);
    await restaurar();
  });

  it("o que o escritório mudou depois do que o técnico via não é trocado (só isso: 409, nada gravado)", async () => {
    await modo("CONFERENCIA");
    await prisma.equipamento.update({ where: { id: "eqA" }, data: { marca: "Marca do Escritório" } });
    comoTecnico();
    const [so] = await sync([corrigir({ modo: "CONFERENCIA", campos: { marca: { antes: "Marca Fria", depois: "Outra" } } })]);
    expect(so).toMatchObject({ ok: false, status: 409 });
    const [parte] = await sync([corrigir({ modo: "CONFERENCIA", campos: { marca: { antes: "Marca Fria", depois: "Outra" }, setor: { antes: null, depois: "térreo" } } })]);
    expect(parte).toMatchObject({ ok: true, dados: { campos: ["Setor"], ignorados: ["Marca"] } });
    expect(await equip("eqA")).toMatchObject({ marca: "Marca do Escritório", setor: "Térreo" });
    await restaurar();
  });

  it("fotos: tira a do cadastro pela identificação e põe a nova (a primeira vira a capa); o teto de 5", async () => {
    await modo("CONFERENCIA");
    comoTecnico();
    const [res] = await sync([corrigir({ modo: "CONFERENCIA", campos: {}, fotos: { novas: [NOVA], remover: [md5(IMAGEM)] } })]);
    expect(res).toMatchObject({ ok: true, dados: { campos: ["Fotos"] } });
    const e = await equip("eqA");
    expect(e.fotos).toHaveLength(1);
    expect(e.fotos[0]).not.toBe(IMAGEM);
    // a foto tirada fica guardada no histórico (o arquivo nunca some enquanto a linha existir)
    const linha = await prisma.equipamentoCorrecao.findUnique({ where: { id: res.dados.correcaoId } });
    expect(linha.fotos).toContain(IMAGEM);
    await prisma.equipamento.update({ where: { id: "eqA" }, data: { fotos: [IMAGEM, IMAGEM, IMAGEM, IMAGEM] } });
    const [muitas] = await sync([corrigir({ modo: "CONFERENCIA", campos: {}, fotos: { novas: [NOVA, NOVA], remover: [] } })]);
    expect(muitas).toMatchObject({ ok: false, status: 400 });
    await restaurar();
  });

  it("desligado: 403 (o aparelho não decide); o retrato diz null", async () => {
    await modo("NAO");
    comoTecnico();
    expect((await retrato()).correcao).toBeNull();
    const [res] = await sync([corrigir({ modo: "CONFERENCIA", campos: { ambiente: { antes: "Sala 1", depois: "Sala 2" } } })]);
    expect(res).toMatchObject({ ok: false, status: 403 });
    expect((await equip("eqA")).localizacao).toBe("Sala 1");
    await modo("CONFERENCIA");
  });

  it("multiempresa e escopo: outra empresa, equipamento fora da atividade e atividade de outro técnico são recusados", async () => {
    await modo("CONFERENCIA");
    comoTecnico();
    const campos = { ambiente: { antes: null, depois: "Sala X" } };
    const [daOutra] = await sync([corrigir({ modo: "CONFERENCIA", campos }, { equipamentoId: "eqE2" })]);
    expect(daOutra.ok).toBe(false);
    const [fora] = await sync([corrigir({ modo: "CONFERENCIA", campos }, { equipamentoId: "eqFora" })]);
    expect(fora.ok).toBe(false);
    const [deOutroTecnico] = await sync([corrigir({ modo: "CONFERENCIA", campos: { ambiente: { antes: "Sala 1", depois: "Sala X" } } }, { atividadeId: "a2" })]);
    expect(deOutroTecnico.ok).toBe(false);
    expect((await equip("eqE2")).localizacao).toBeNull();
    expect((await equip("eqFora")).localizacao).toBeNull();
    expect((await equip("eqA")).localizacao).toBe("Sala 1");
    // campo que não se corrige pelo app (unidade): a fila recusa
    const [unidade] = await sync([corrigir({ modo: "CONFERENCIA", campos: { unidade: { antes: null, depois: "unE2" } } })]);
    expect(unidade.ok).toBe(false);
    expect((await equip("eqA")).unidadeId).toBe("un1");
  });

  it("o escritório: lista (Visualizar), confere a que valeu, aceita a sugestão (vale e ensina) ou recusa (Editar); outra empresa não vê", async () => {
    await restaurar();
    await modo("SUGERIR");
    comoTecnico();
    const [sug] = await sync([corrigir({ modo: "SUGERIR", campos: { tipo: { antes: "AR_CONDICIONADO_SPLIT", depois: "CASSETE" }, capacidade: { antes: "12000 BTU/h", depois: "18000 BTU/h" } } })]);
    const [recusar] = await sync([corrigir({ modo: "SUGERIR", campos: { modelo: { antes: "MF-12", depois: "MF-18" } } })]);
    expect((await equip("eqA")).tipo).toBe("AR_CONDICIONADO_SPLIT");

    comoEscritorio({ ...permissoesTotais(), equipamentos: { visualizar: false, criar: false, editar: false, excluir: false } } as Permissoes);
    expect((await chamar("equipamentos/correcoes", "GET", {})).status).toBe(403);
    comoEscritorio({ ...permissoesTotais(), equipamentos: { visualizar: true, criar: false, editar: false, excluir: false } } as Permissoes);
    const lista = (await chamar("equipamentos/correcoes", "GET", {}, undefined, "?situacao=PENDENTE")).json.correcoes;
    expect(lista.map((c: any) => c.id)).toEqual(expect.arrayContaining([sug.dados.correcaoId, recusar.dados.correcaoId]));
    expect(lista.every((c: any) => c.situacao === "PENDENTE")).toBe(true);
    expect(lista[0]).toMatchObject({ equipamentoId: "eqA", usuario: "Técnico Um", ordemServico: "OS-0001", atividadeId: "a1" });
    expect((await chamar("equipamentos/correcoes/[id]", "PATCH", { id: sug.dados.correcaoId }, { acao: "aceitar" })).status).toBe(403);

    comoEscritorio({ ...permissoesTotais() }, "e2", "uB");
    expect((await chamar("equipamentos/correcoes", "GET", {})).json.correcoes).toEqual([]);
    expect((await chamar("equipamentos/correcoes/[id]", "PATCH", { id: sug.dados.correcaoId }, { acao: "aceitar" })).status).toBe(404);

    comoEscritorio();
    expect((await chamar("equipamentos/correcoes/[id]", "PATCH", { id: sug.dados.correcaoId }, { acao: "conferir" })).status).toBe(409); // sugestão não se "confere"
    const aceita = await chamar("equipamentos/correcoes/[id]", "PATCH", { id: sug.dados.correcaoId }, { acao: "aceitar" });
    expect(aceita).toMatchObject({ status: 200, json: { situacao: "ACEITA", campos: ["Tipo", "Capacidade"] } });
    expect(await equip("eqA")).toMatchObject({ tipo: "CASSETE", tipoEquipamentoId: "teCas", capacidade: "18000 BTU/h" });
    expect(await prisma.tipoEquipamentoModelo.findFirst({ where: { empresaId: "e1", modeloChave: "mf12" } })).toMatchObject({ tipo: "CASSETE", origem: "APP_CORRECAO" });
    expect((await chamar("equipamentos/correcoes/[id]", "PATCH", { id: sug.dados.correcaoId }, { acao: "aceitar" })).status).toBe(409); // já decidida
    const recusada = await chamar("equipamentos/correcoes/[id]", "PATCH", { id: recusar.dados.correcaoId }, { acao: "recusar", motivo: "O modelo está certo." });
    expect(recusada.json.situacao).toBe("RECUSADA");
    expect((await equip("eqA")).modelo).toBe("MF-12");
    expect(await prisma.equipamentoCorrecao.findUnique({ where: { id: recusar.dados.correcaoId } })).toMatchObject({ decididoPorId: "uA", decisaoMotivo: "O modelo está certo." });

    // com conferência: a que já valeu é conferida
    await restaurar();
    await modo("CONFERENCIA");
    comoTecnico();
    const [valeu] = await sync([corrigir({ modo: "CONFERENCIA", campos: { setor: { antes: null, depois: "Térreo" } } })]);
    comoEscritorio();
    const conferida = await chamar("equipamentos/correcoes/[id]", "PATCH", { id: valeu.dados.correcaoId }, { acao: "conferir" });
    expect(conferida.json.situacao).toBe("CONFERIDA");
    expect((await chamar("equipamentos/correcoes/[id]", "PATCH", { id: valeu.dados.correcaoId }, { acao: "inventada" })).status).toBe(400);
    const historico = (await chamar("equipamentos/correcoes", "GET", {}, undefined, "?equipamentoId=eqA")).json.correcoes;
    expect(historico.length).toBeGreaterThanOrEqual(4);
    expect(historico.every((c: any) => c.equipamentoId === "eqA")).toBe(true);
  });
});
