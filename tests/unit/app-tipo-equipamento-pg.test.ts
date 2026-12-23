/**
 * A16 (segunda rodada, item 8): o tipo do equipamento no cadastro em campo, com confirmação só na dúvida — rotas
 * reais com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`):
 *  - o retrato leva o que a empresa sabe (regras, uso de cada tipo, modelos conhecidos) lido NA HORA dos
 *    equipamentos dela — nada da outra empresa;
 *  - a correção que vem pela fila do app ensina o modelo NA EMPRESA (uma linha por modelo, a última vale) e fica no
 *    histórico da OS; o próximo retrato já traz o corrigido; a outra empresa não vê;
 *  - desligado na empresa: o retrato não traz nada, a correção não grava e a foto não é lida;
 *  - as regras por empresa: rota própria (Configurações › visualizar/gerenciar), a geral não sobrescreve;
 *  - a foto do aparelho: só quem executa a atividade, com o cadastro em campo e a foto ligados.
 * Dados fictícios.
 *   PG_TESTE_URL=postgresql://postgres@localhost:5433/postgres npx vitest run tests/unit/app-tipo-equipamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { REGRAS_TIPO_PADRAO, decidirTipo, lerRegrasTipo } from "@/lib/tecnico/tipo-sugestao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_tipo_equip_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const ocr = vi.hoisted(() => ({ lerTipoPelaFoto: vi.fn(async () => ({ tipo: "PISO_TETO", duvidoso: false })) }));
vi.mock("@/lib/equipamento-ocr", () => ({ lerEtiqueta: vi.fn(), lerPlaca: vi.fn(), lerTipoPelaFoto: ocr.lerTipoPelaFoto }));

const comoEscritorio = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.test`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const comoTecnico = (tecnicoId = "t1", id = "uT") => {
  sessao.atual = { user: { id, name: "Técnico", email: `${id}@x.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const cadastro = (dados: Record<string, unknown>) => ({ id: randomUUID(), tipo: "cadastrarEquipamento", atividadeId: "a1", em: new Date().toISOString(), dados: { id: randomUUID(), ...dados } });
const retrato = async () => (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" })).json;
const IMAGEM = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";

describe.skipIf(!URL_PG)("A16: tipo do equipamento com confirmação só na dúvida (PostgreSQL real)", () => {
  let prisma: any;
  let servidor: typeof import("@/lib/execucao/tipo-sugestao-server");
  const regrasDe = async (empresaId: string) => (await prisma.configuracao.findUnique({ where: { empresaId }, select: { appTipoEquipamentoRegras: true } }))?.appTipoEquipamentoRegras ?? null;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    servidor = await import("@/lib/execucao/tipo-sugestao-server");
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "tecnico/atividades/[atividadeId]/tipo-pela-foto", "configuracoes/tipo-equipamento", "configuracoes"]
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
      { id: "teCam", empresaId: "e1", nome: "Câmara fria" },
    ] });
    const eq = (empresaId: string, unidadeId: string, tipo: string, tipoEquipamentoId: string | null, marca: string, modelo: string, extra: Record<string, unknown> = {}) =>
      ({ id: randomUUID(), empresaId, unidadeId, tipo, tipoEquipamentoId, marca, modelo, ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("e1", "un1", "AR_CONDICIONADO_SPLIT", "te1", "LG", "S4-W12JA3AA"),
      eq("e1", "un1", "AR_CONDICIONADO_SPLIT", "te1", "lg", "s4w12ja3aa"),
      eq("e1", "un1", "AR_CONDICIONADO_SPLIT", null, "LG ", "S4-W12JA3AA"), // tipo só no enum (cadastro antigo)
      eq("e1", "un1", "CASSETE", "teCas", "Daikin", "FCQ36"),
      eq("e1", "un1", "AR_CONDICIONADO_SPLIT", "te1", "Daikin", "FCQ36"),
      eq("e1", "un1", "OUTRO", "teCam", "Frigo", "CF-200", { ativo: false }), // inativo: não conta no uso, conta no modelo
      eq("e1", "un1", "AR_CONDICIONADO_SPLIT", "te1", "Gree", "12"),           // modelo curto demais: não identifica
      // outra EMPRESA, o MESMO modelo como cassete: nunca vale para a e1
      ...Array.from({ length: 5 }, () => eq("e2", "unE2", "CASSETE", null, "LG", "S4-W12JA3AA")),
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "t1", status: "EM_ANDAMENTO" },
    ] });
    comoTecnico();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("retrato: regras de fábrica, uso dos ativos e os modelos da empresa, lidos na hora; nada da outra empresa", async () => {
    comoTecnico();
    const s = (await retrato()).cadastro.sugestaoTipo;
    expect(s.regras).toEqual(REGRAS_TIPO_PADRAO);
    expect(s.uso).toEqual({ AR_CONDICIONADO_SPLIT: 5, CASSETE: 1 });
    const lg = s.modelos.find((m: any) => m.modelo === "s4w12ja3aa");
    expect(lg).toEqual({ marca: "lg", modelo: "s4w12ja3aa", tipos: { AR_CONDICIONADO_SPLIT: 3 } }); // os 5 cassetes da e2 não entram
    expect(s.modelos.find((m: any) => m.modelo === "fcq36").tipos).toEqual({ CASSETE: 1, AR_CONDICIONADO_SPLIT: 1 });
    expect(s.modelos.find((m: any) => m.modelo === "cf200").tipos).toEqual({ "custom:teCam": 1 });
    expect(s.modelos.some((m: any) => m.modelo === "12")).toBe(false);
    // o aparelho decide com isso: modelo conhecido, sem pergunta
    expect(decidirTipo((await retrato()).cadastro.tipos, s, { marca: "LG", modelo: "S4W12JA3AA" })).toMatchObject({ tipo: "AR_CONDICIONADO_SPLIT", fonte: "modelo" });
    // nenhuma linha foi gravada para ler isso (nada de cópia do histórico)
    expect(await prisma.tipoEquipamentoModelo.count()).toBe(0);
  });

  it("a correção pela fila ensina o modelo NA EMPRESA: uma linha, o histórico da OS diz, o próximo retrato já vem com o corrigido", async () => {
    comoTecnico();
    const c = cadastro({ tipo: "CASSETE", tipoCorrigidoDe: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4-W12JA3AA" });
    const [r] = await sync([c]);
    expect(r).toMatchObject({ ok: true, status: 201 });
    expect(await prisma.equipamento.findUnique({ where: { id: (c as any).dados.id }, select: { tipo: true, tipoEquipamentoId: true } })).toEqual({ tipo: "CASSETE", tipoEquipamentoId: "teCas" });
    const linhas = await prisma.tipoEquipamentoModelo.findMany();
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ empresaId: "e1", marcaChave: "lg", modeloChave: "s4w12ja3aa", tipo: "CASSETE", tipoAnterior: "AR_CONDICIONADO_SPLIT", origem: "APP_CADASTRO", usuarioId: "uT", equipamentoId: (c as any).dados.id });
    const hist = await prisma.osHistorico.findFirst({ where: { ordemServicoId: "osA" }, orderBy: { criadoEm: "desc" } });
    expect(hist.detalhes).toContain("Tipo corrigido no app: Split Hi-Wall para Cassete, vale para o modelo S4-W12JA3AA.");
    const s = (await retrato()).cadastro.sugestaoTipo;
    expect(s.modelos.find((m: any) => m.modelo === "s4w12ja3aa")).toEqual({ marca: "lg", modelo: "s4w12ja3aa", tipos: { AR_CONDICIONADO_SPLIT: 3, CASSETE: 1 }, corrigido: "CASSETE" });
    expect(decidirTipo((await retrato()).cadastro.tipos, s, { marca: "LG", modelo: "S4W12JA3AA" })).toMatchObject({ tipo: "CASSETE", fonte: "corrigido" });
    // a outra empresa não aprende nada
    const daOutra = await servidor.conhecimentoParaRetrato("e2");
    expect(daOutra!.modelos).toEqual([{ marca: "lg", modelo: "s4w12ja3aa", tipos: { CASSETE: 5 } }]);
  });

  it("nova correção do mesmo modelo troca a linha (a última vale); sem correção, ou sem modelo que identifique, nada é gravado", async () => {
    comoTecnico();
    await sync([cadastro({ tipo: "AR_CONDICIONADO_SPLIT", tipoCorrigidoDe: "CASSETE", marca: "lg", modelo: "s4w12ja3aa" })]);
    expect(await prisma.tipoEquipamentoModelo.findMany({ select: { tipo: true, tipoAnterior: true } })).toEqual([{ tipo: "AR_CONDICIONADO_SPLIT", tipoAnterior: "CASSETE" }]);
    await sync([
      cadastro({ tipo: "CASSETE", marca: "Midea", modelo: "MCA-18" }),                              // sem correção
      cadastro({ tipo: "CASSETE", tipoCorrigidoDe: "AR_CONDICIONADO_SPLIT", marca: "Gree", modelo: "12" }), // modelo curto
      cadastro({ tipo: "CASSETE", tipoCorrigidoDe: "AR_CONDICIONADO_SPLIT", marca: "Gree" }),        // sem modelo
    ]);
    expect(await prisma.tipoEquipamentoModelo.count()).toBe(1);
  });

  it("desligado na empresa: o retrato não traz nada (o app escolhe como sempre), a correção não grava e a foto não é lida", async () => {
    comoEscritorio();
    expect((await chamar("configuracoes/tipo-equipamento", "PUT", {}, { ligado: false })).status).toBe(200);
    comoTecnico();
    const r = await retrato();
    expect(r.cadastro).not.toBeNull(); // o cadastro em campo continua
    expect(r.cadastro.sugestaoTipo).toBeNull();
    await sync([cadastro({ tipo: "CASSETE", tipoCorrigidoDe: "AR_CONDICIONADO_SPLIT", marca: "Fujitsu", modelo: "ASBG12" })]);
    expect(await prisma.tipoEquipamentoModelo.count({ where: { modeloChave: "asbg12" } })).toBe(0);
    ocr.lerTipoPelaFoto.mockClear();
    expect(await chamar("tecnico/atividades/[atividadeId]/tipo-pela-foto", "POST", { atividadeId: "a1" }, { imagem: IMAGEM })).toMatchObject({ status: 403, json: { fallback: true } });
    expect(ocr.lerTipoPelaFoto).not.toHaveBeenCalled();
    comoEscritorio();
    await chamar("configuracoes/tipo-equipamento", "PUT", {}, { padrao: true });
    expect(await regrasDe("e1")).toBeNull();
  });

  it("regras por empresa: rota própria com RBAC; o que não vem fica como está; inválido recusado; a outra empresa não muda", async () => {
    comoTecnico();
    expect((await chamar("configuracoes/tipo-equipamento", "GET", {})).status).toBe(403);
    expect((await chamar("configuracoes/tipo-equipamento", "PUT", {}, { ligado: false })).status).toBe(403);
    comoEscritorio({ ...permissoesTotais(), configuracoes: { visualizar: true, gerenciar: false } });
    expect((await chamar("configuracoes/tipo-equipamento", "GET", {})).json).toEqual({ regras: REGRAS_TIPO_PADRAO, padrao: REGRAS_TIPO_PADRAO });
    expect((await chamar("configuracoes/tipo-equipamento", "PUT", {}, { ligado: false })).status).toBe(403);
    comoEscritorio();
    expect((await chamar("configuracoes/tipo-equipamento", "PUT", {}, { concordanciaMinimaPct: 30 })).status).toBe(400);
    expect((await chamar("configuracoes/tipo-equipamento", "PUT", {}, { inventado: 1 })).status).toBe(400);
    const faixas = [{ tipo: "custom:teCam", minBtu: null, maxBtu: 0 }];
    const r = await chamar("configuracoes/tipo-equipamento", "PUT", {}, { concordanciaMinimaPct: 60, faixasCapacidade: faixas });
    expect(r.status).toBe(200);
    expect(r.json.regras).toEqual({ ...REGRAS_TIPO_PADRAO, concordanciaMinimaPct: 60, faixasCapacidade: faixas });
    const r2 = await chamar("configuracoes/tipo-equipamento", "PUT", {}, { fotoDoAparelho: false });
    expect(r2.json.regras).toMatchObject({ concordanciaMinimaPct: 60, fotoDoAparelho: false, faixasCapacidade: faixas });
    expect(lerRegrasTipo(await regrasDe("e1"))).toEqual(r2.json.regras);
    expect(await regrasDe("e2")).toBeNull();
    // a tela geral de configurações manda a configuração inteira de volta: não sobrescreve as regras
    const geral = (await chamar("configuracoes", "GET", {})).json;
    expect((await chamar("configuracoes", "PUT", {}, { ...geral, appTipoEquipamentoRegras: null })).status).toBe(200);
    expect(lerRegrasTipo(await regrasDe("e1"))).toEqual(r2.json.regras);
    // a outra empresa vê só as dela
    comoEscritorio(permissoesTotais(), "e2", "uB");
    expect((await chamar("configuracoes/tipo-equipamento", "GET", {})).json.regras).toEqual(REGRAS_TIPO_PADRAO);
    comoEscritorio();
    await chamar("configuracoes/tipo-equipamento", "PUT", {}, { padrao: true });
  });

  it("foto do aparelho: quem executa a atividade lê o tipo; outro técnico não; foto desligada ou cadastro em campo desligado: 403", async () => {
    comoTecnico();
    ocr.lerTipoPelaFoto.mockClear();
    const ok = await chamar("tecnico/atividades/[atividadeId]/tipo-pela-foto", "POST", { atividadeId: "a1" }, { imagem: IMAGEM });
    expect(ok).toMatchObject({ status: 200, json: { tipo: "PISO_TETO", duvidoso: false } });
    expect(ocr.lerTipoPelaFoto).toHaveBeenCalledWith(IMAGEM, "e1");
    comoTecnico("t2", "uT2");
    expect((await chamar("tecnico/atividades/[atividadeId]/tipo-pela-foto", "POST", { atividadeId: "a1" }, { imagem: IMAGEM })).status).toBe(403);
    comoEscritorio();
    await chamar("configuracoes/tipo-equipamento", "PUT", {}, { fotoDoAparelho: false });
    comoTecnico();
    expect((await chamar("tecnico/atividades/[atividadeId]/tipo-pela-foto", "POST", { atividadeId: "a1" }, { imagem: IMAGEM })).status).toBe(403);
    comoEscritorio();
    await chamar("configuracoes/tipo-equipamento", "PUT", {}, { padrao: true });
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCadastrarEquipamento: false } });
    comoTecnico();
    expect((await chamar("tecnico/atividades/[atividadeId]/tipo-pela-foto", "POST", { atividadeId: "a1" }, { imagem: IMAGEM })).status).toBe(403);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCadastrarEquipamento: true } });
    expect(ocr.lerTipoPelaFoto).toHaveBeenCalledTimes(1);
  });

  it("apagar a empresa apaga o que ela ensinou (CASCADE)", async () => {
    await prisma.tipoEquipamentoModelo.create({ data: { empresaId: "e2", marcaChave: "lg", modeloChave: "abc123", tipo: "CASSETE" } });
    await prisma.equipamento.deleteMany({ where: { empresaId: "e2" } });
    await prisma.unidade.deleteMany({ where: { empresaId: "e2" } });
    await prisma.cliente.deleteMany({ where: { empresaId: "e2" } });
    await prisma.usuario.deleteMany({ where: { empresaId: "e2" } });
    await prisma.empresa.delete({ where: { id: "e2" } });
    expect(await prisma.tipoEquipamentoModelo.count({ where: { empresaId: "e2" } })).toBe(0);
    expect(await prisma.tipoEquipamentoModelo.count({ where: { empresaId: "e1" } })).toBe(1);
  });
});
