/**
 * P-05 (varredura do app, g4-03 a g4-05) — o equipamento em campo segue a permissão do perfil, com as rotas reais e o
 * Prisma real num PostgreSQL real (schema descartável, dados FICTÍCIOS):
 *  - sem "Equipamentos › Criar": cadastrar, gravar a série, a foto do cadastro e a etiqueta lida recusam (403, com a
 *    mensagem que diz o que falta) e nada muda; a resposta no equipamento recusado fica adiada; com a permissão, a
 *    MESMA operação sobe;
 *  - "Criar" sem "Editar" cadastra normalmente;
 *  - sem "Equipamentos › Editar", a correção "com conferência" vira "só sugere": fica pendente para o escritório,
 *    nada é gravado no cadastro; com "Editar", grava; "Não" na empresa recusa para todos;
 *  - o retrato da atividade: sem "Criar", sem o cadastro; sem "Editar", a correção em "só sugere";
 *  - as rotas com sinal do cadastro (série, etiqueta, tipo pela foto) recusam sem "Criar" e a leitura nem é feita.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run --maxWorkers=1 tests/unit/app-p05-permissao-equipamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { MSG_CORRECAO_DESLIGADA } from "@/lib/equipamento/alteracoes-campo";
import { MSG_CADASTRO_SEM_PERMISSAO } from "@/lib/tecnico/permissao-equipamento";
import { PNG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_p05_perm_equip_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const FOTO = dataUrl("image/png", PNG);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const ocr = vi.hoisted(() => ({ lerEtiqueta: vi.fn(async () => ({ legivel: true, campos: {} })) }));
vi.mock("@/lib/equipamento-ocr", () => ({ lerEtiqueta: ocr.lerEtiqueta, lerPlaca: vi.fn() }));

const ORDENS = { dashboard: ["visualizar"], ordens: ["visualizar", "criar", "editar", "concluir"], calendario: ["visualizar"] };
const perfil = (equipamentos: string[]) => montarPermissoes({ ...ORDENS, equipamentos } as any);
/** O Técnico de fábrica sem "Criar" / sem "Editar" / só vendo (o resto igual) */
const SEM_CRIAR = perfil(["visualizar", "editar"]);
const SEM_EDITAR = perfil(["visualizar", "criar"]);
const SO_VER = perfil(["visualizar"]);
const comoTecnico = (permissoes: Permissoes = PRESETS.TECNICO) => {
  sessao.atual = { user: { id: "uT", name: "Técnico", email: "tecnico@exemplo.test", empresaId: "e1", role: "TECNICO", permissoes, tecnicoId: "t1" } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const op = (tipo: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId: "a1", em: new Date().toISOString(), ...extra });
const cadastro = (dados: Record<string, unknown> = {}) => op("cadastrarEquipamento", { dados: { id: randomUUID(), tipo: "AR_CONDICIONADO_SPLIT", ...dados } });
const corrigir = (campos: Record<string, string>) => op("corrigirEquipamento", { equipamentoId: "eqA", dados: { campos } });
const retrato = async () => (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" })).json;

describe.skipIf(!URL_PG)("P-05: o equipamento em campo segue a permissão do perfil (PostgreSQL real)", () => {
  let prisma: any;
  const cadastroDeA = () => prisma.equipamento.findUnique({ where: { id: "eqA" }, select: { marca: true, modelo: true, numeroSerie: true, fotos: true } });
  const ORIGINAL = { marca: "Marca Fria", modelo: "MF-12", numeroSerie: "SERIE-1", fotos: [] };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "tecnico/atividades/[atividadeId]/serie", "tecnico/atividades/[atividadeId]/etiqueta", "tecnico/atividades/[atividadeId]/tipo-pela-foto"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Escritório Exemplo", email: "adm@exemplo.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "Técnico Exemplo", email: "tecnico@exemplo.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Técnico Exemplo", cpf: "1", telefone: "1", email: "tecnico@exemplo.test" } });
    // De fábrica: a correção "com conferência"; o cadastro em campo ligado
    await prisma.configuracao.create({ data: { empresaId: "e1", appCadastrarEquipamento: true } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Exemplo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.create({ data: { id: "i1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Limpeza dos filtros", ordem: 1 } });
    await prisma.equipamento.create({ data: { id: "eqA", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", ...ORIGINAL, localizacao: "Sala 1" } });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva mensal", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: "eqA" } });
    comoTecnico();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("sem 'Criar': série, foto do cadastro e etiqueta lida recusam com a mensagem clara e o cadastro não muda", async () => {
    comoTecnico(SEM_CRIAR);
    const rs = await sync([
      op("gravarSerie", { equipamentoId: "eqA", dados: { numeroSerie: "SERIE-NOVA" } }),
      op("fotoCadastroEquipamento", { equipamentoId: "eqA", dados: { dataUrl: FOTO } }),
      op("etiquetaLida", { equipamentoId: "eqA", dados: { campos: { marca: "Outra Marca" }, unidade: null, onde: "equipamento" } }),
    ]);
    for (const r of rs) expect(r).toMatchObject({ ok: false, status: 403, erro: MSG_CADASTRO_SEM_PERMISSAO });
    expect(await cadastroDeA()).toEqual(ORIGINAL);
    comoTecnico();
  });

  it("sem 'Criar': cadastrar recusa, nada é criado e a resposta no equipamento recusado fica adiada; com a permissão, a MESMA operação sobe", async () => {
    comoTecnico(SEM_CRIAR);
    const c = cadastro({ marca: "Sem Permissão" });
    const id = (c as any).dados.id;
    const rs = await sync([c, op("resposta", { equipamentoId: id, itemId: "i1", dados: { status: "OK" } })]);
    expect(rs[0]).toMatchObject({ ok: false, status: 403, erro: MSG_CADASTRO_SEM_PERMISSAO });
    expect(rs[1]).toMatchObject({ ok: false, adiada: true });
    expect(await prisma.equipamento.findUnique({ where: { id } })).toBeNull();
    // o técnico que só vê equipamento também não cadastra
    comoTecnico(SO_VER);
    expect((await sync([c]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_CADASTRO_SEM_PERMISSAO });
    // o escritório deu a permissão: a mesma operação (reenviada pela fila) sobe
    comoTecnico();
    expect((await sync([c]))[0]).toMatchObject({ ok: true, status: 201 });
    expect(await prisma.equipamento.findUnique({ where: { id }, select: { marca: true, unidadeId: true } })).toEqual({ marca: "Sem Permissão", unidadeId: "un1" });
  });

  it("'Criar' sem 'Editar' cadastra normalmente", async () => {
    comoTecnico(SEM_EDITAR);
    const c = cadastro({ marca: "Só Criar" });
    expect((await sync([c]))[0]).toMatchObject({ ok: true, status: 201 });
    expect(await prisma.equipamento.count({ where: { id: (c as any).dados.id } })).toBe(1);
    comoTecnico();
  });

  it("sem 'Editar', a correção 'com conferência' vira 'só sugere': pendente para o escritório, nada gravado; com 'Editar', grava", async () => {
    try {
      comoTecnico(SEM_EDITAR);
      const [s] = await sync([corrigir({ modelo: "MF-12-B" })]);
      expect(s).toMatchObject({ ok: true, dados: { modo: "SUGERE", aplicada: false, mudancas: [{ campo: "modelo", antes: "MF-12", depois: "MF-12-B" }] } });
      expect((await cadastroDeA()).modelo).toBe("MF-12");
      expect(await prisma.equipamentoAlteracaoCampo.findMany({ where: { equipamentoId: "eqA" }, select: { campo: true, valorDepois: true, aplicada: true, situacao: true } }))
        .toEqual([{ campo: "modelo", valorDepois: "MF-12-B", aplicada: false, situacao: "PENDENTE" }]);
      await prisma.equipamentoAlteracaoCampo.deleteMany({ where: { equipamentoId: "eqA" } });

      comoTecnico();
      const [g] = await sync([corrigir({ modelo: "MF-12-C" })]);
      expect(g).toMatchObject({ ok: true, dados: { modo: "CONFERENCIA", aplicada: true } });
      expect((await cadastroDeA()).modelo).toBe("MF-12-C");
    } finally {
      await prisma.equipamento.update({ where: { id: "eqA" }, data: { modelo: "MF-12" } });
      await prisma.equipamentoAlteracaoCampo.deleteMany({ where: { equipamentoId: "eqA" } });
      comoTecnico();
    }
  });

  it("'Não' na empresa recusa a correção para todos (a permissão nunca liga o que a empresa desligou)", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCorrigirEquipamento: "NAO" } });
    try {
      for (const p of [PRESETS.TECNICO, SEM_EDITAR]) {
        comoTecnico(p);
        expect((await sync([corrigir({ modelo: "X" })]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_CORRECAO_DESLIGADA });
      }
      expect((await cadastroDeA()).modelo).toBe("MF-12");
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCorrigirEquipamento: "CONFERENCIA" } });
      comoTecnico();
    }
  });

  it("o retrato: sem 'Criar', sem o cadastro; sem 'Editar', a correção em 'só sugere'; o Técnico de fábrica, os dois", async () => {
    comoTecnico();
    const tudo = await retrato();
    expect(tudo.cadastro).not.toBeNull();
    expect(tudo.correcao).toMatchObject({ modo: "CONFERENCIA" });

    comoTecnico(SEM_CRIAR);
    const semCriar = await retrato();
    expect(semCriar.cadastro).toBeNull();
    expect(semCriar.correcao).toMatchObject({ modo: "CONFERENCIA" });

    comoTecnico(SEM_EDITAR);
    const semEditar = await retrato();
    expect(semEditar.cadastro).not.toBeNull();
    expect(semEditar.correcao).toMatchObject({ modo: "SUGERE" });

    comoTecnico(SO_VER);
    const soVer = await retrato();
    expect(soVer.cadastro).toBeNull();
    expect(soVer.correcao).toMatchObject({ modo: "SUGERE" });
    comoTecnico();
  });

  it("as rotas com sinal do cadastro (série, etiqueta, tipo pela foto) recusam sem 'Criar' e a leitura nem é feita", async () => {
    comoTecnico(SEM_CRIAR);
    ocr.lerEtiqueta.mockClear();
    const serie = await chamar("tecnico/atividades/[atividadeId]/serie", "GET", { atividadeId: "a1" }, undefined, "?numero=SERIE-1&ignorar=");
    const etiqueta = await chamar("tecnico/atividades/[atividadeId]/etiqueta", "POST", { atividadeId: "a1" }, { imagem: FOTO });
    const tipo = await chamar("tecnico/atividades/[atividadeId]/tipo-pela-foto", "POST", { atividadeId: "a1" }, { imagem: FOTO });
    for (const r of [serie, etiqueta, tipo]) expect(r).toMatchObject({ status: 403, json: { erro: MSG_CADASTRO_SEM_PERMISSAO } });
    expect(ocr.lerEtiqueta).not.toHaveBeenCalled();

    comoTecnico();
    expect((await chamar("tecnico/atividades/[atividadeId]/serie", "GET", { atividadeId: "a1" }, undefined, "?numero=SERIE-1&ignorar=")).status).toBe(200);
  });
});
