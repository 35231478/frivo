/**
 * Item 12 (2ª rodada, A30+A31) — a unidade externa depois do cadastro, com as rotas reais e o Prisma real num
 * PostgreSQL real (schema descartável, dados FICTÍCIOS):
 *  - ligar/desligar a evaporadora à condensadora cadastrada (a condensadora fora da OS também), reenvio não regrava;
 *    "Ligar evaporadoras" pela condensadora da OS; fica no histórico da OS;
 *  - RBAC: sem "Equipamentos › Editar", ligar e foto recusam (403) e nada muda; módulo Equipamentos desligado e
 *    "Permitir cadastrar equipamento em campo" desligado também recusam;
 *  - multiempresa e cliente: evaporadora de outra empresa, condensadora de outro cliente, ciclo — recusa, nada muda; a
 *    regra da ligação do escritório (a condensadora é unidade externa, as evaporadoras não) vale também;
 *  - os dados do split 1 para 1 (capacidade, fluido, tensão, local) vão pela correção do cadastro da master (A24/A30):
 *    só o enviado muda, vazio apaga; na própria condensadora, recusa; o modo da empresa vale (só sugere guarda a
 *    sugestão e o retrato a leva; "Não" recusa); sem "Equipamentos › Editar", só sugere (P-05, a regra da correção);
 *  - até 5 fotos da unidade externa (a 6ª recusa); a rota do app serve as fotos a quem atende uma evaporadora ligada;
 *    o retrato leva os endereços;
 *  - a configuração das opções do Local (PUT /api/configuracoes): a lista da empresa, o padrão fica nulo, inválida recusa.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run --maxWorkers=1 tests/unit/app-unidade-externa-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { MSG_EXTERNA_SEM_PERMISSAO, MSG_JA_E_EXTERNA, MSG_LIMITE_FOTOS_EXTERNA, correcaoDaExterna } from "@/lib/tecnico/unidade-externa";
import { MSG_CORRECAO_DESLIGADA } from "@/lib/equipamento/alteracoes-campo";
import { MSG_CADASTRO_DESLIGADO } from "@/lib/tecnico/cadastro-equipamento";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_unidade_externa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const comoTecnico = (permissoes = PRESETS.TECNICO) => {
  sessao.atual = { user: { id: "uT", name: "Técnico", email: "tecnico@exemplo.test", empresaId: "e1", role: "TECNICO", permissoes, tecnicoId: "t1" } };
};
const comoEscritorio = () => {
  sessao.atual = { user: { id: "uA", name: "Escritório", email: "adm@exemplo.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};
/** O perfil Técnico de fábrica SEM "Equipamentos › Editar" (o resto igual) */
const SEM_EDITAR = montarPermissoes({ dashboard: ["visualizar"], ordens: ["visualizar", "criar", "editar", "concluir"], equipamentos: ["visualizar", "criar"], calendario: ["visualizar"] });

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, tipo: res.headers.get("content-type") ?? "", json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const op = (tipo: string, resto: Record<string, unknown>) => ({ id: randomUUID(), tipo, atividadeId: "a1", em: new Date().toISOString(), ...resto });
const ligar = (condensadoraId: string | null, equipamentoIds: string[]) => op("ligarExterna", { dados: { condensadoraId, equipamentoIds } });
/** Os dados da externa: a correção do cadastro da master (A24/A30), com os campos externa* */
const dadosExterna = (equipamentoId: string, dados: Record<string, string>) => op("corrigirEquipamento", { equipamentoId, dados: { campos: correcaoDaExterna(dados) } });
const foto = (equipamentoId: string) => op("fotoExterna", { dados: { equipamentoId, clientId: randomUUID().replace(/-/g, ""), dataUrl: PNG } });

describe.skipIf(!URL_PG)("item 12: a unidade externa depois do cadastro (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;
  let A: typeof import("@/lib/execucao/unidade-externa-campo");
  let MSG_LIGACAO_INVALIDA = "";
  let MSG_SO_NA_CONDENSADORA = "";
  let ACAO_CORRECAO_CAMPO = "";
  const ligadaA = async (id: string) => (await prisma.equipamento.findUnique({ where: { id }, select: { ligadaAId: true } })).ligadaAId;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "tecnico/equipamentos/[id]/foto", "configuracoes"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    A = await import("@/lib/execucao/unidade-externa-campo");
    ({ MSG_LIGACAO_INVALIDA, MSG_SO_NA_CONDENSADORA } = await import("@/lib/equipamento-externa-server"));
    ({ ACAO_CORRECAO_CAMPO } = await import("@/lib/equipamento/alteracoes-campo-server"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Escritório Exemplo", email: "adm@exemplo.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "Técnico Exemplo", email: "tecnico@exemplo.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Técnico Exemplo", cpf: "1", telefone: "1", email: "tecnico@exemplo.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", appCadastrarEquipamento: true } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Exemplo", cpfCnpj: "1" },
      { id: "c2", empresaId: "e1", nome: "Outro Cliente Exemplo", cpfCnpj: "2" },
      { id: "cE2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "9" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Filial" },
      { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "te1", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" },
      { id: "teCond", empresaId: "e1", nome: "Condensadora", chaveEnum: "CONDENSADORA" },
    ] });
    const eq = (id: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Fria", modelo: "MF-12", ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("cond1", { tipo: "CONDENSADORA", nome: "Condensadora Telhado", localizacao: "Telhado", modelo: "CD-36", numeroSerie: "CS-1" }), // fora da OS
      eq("condOs", { tipo: "CONDENSADORA", nome: "Condensadora da OS", localizacao: "Casa de máquinas" }),                    // na OS
      eq("eqA", { localizacao: "Sala 1", externaMarca: "Marca Fria", externaLocal: "Fachada" }),                               // na OS
      eq("eqB", { localizacao: "Sala 2" }),                                                                                    // só na unidade
      eq("condOutro", { unidadeId: "un2", tipo: "CONDENSADORA", nome: "Condensadora do outro cliente" }),
      { id: "eqE2", empresaId: "e2", unidadeId: "unE2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Outra", modelo: "X" },
    ] });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva mensal", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
    await prisma.atividadeEquipamento.createMany({ data: [{ atividadeId: "a1", equipamentoId: "eqA" }, { atividadeId: "a1", equipamentoId: "condOs" }] });
    comoTecnico();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("liga a evaporadora a uma condensadora fora da OS; reenvio não regrava; desliga; tudo no histórico", async () => {
    comoTecnico();
    const [r] = await sync([ligar("cond1", ["eqA"])]);
    expect(r).toMatchObject({ ok: true, dados: { condensadoraId: "cond1", equipamentoIds: ["eqA"], gravada: true, antes: { eqA: null } } });
    expect(await ligadaA("eqA")).toBe("cond1");
    // a ligação não apaga os dados da externa que já estavam no cadastro (split 1 para 1)
    expect(await prisma.equipamento.findUnique({ where: { id: "eqA" }, select: { externaMarca: true, externaLocal: true } })).toEqual({ externaMarca: "Marca Fria", externaLocal: "Fachada" });
    const [de_novo] = await sync([ligar("cond1", ["eqA"])]);
    expect(de_novo).toMatchObject({ ok: true, dados: { gravada: false } });
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osA", acao: A.ACAO_EXTERNA_LIGADA, usuarioId: "uT" } })).toBe(1);
    const [des] = await sync([ligar(null, ["eqA"])]);
    expect(des).toMatchObject({ ok: true, dados: { condensadoraId: null, gravada: true, antes: { eqA: "cond1" } } });
    expect(await ligadaA("eqA")).toBeNull();
    const h = await prisma.osHistorico.findFirst({ where: { ordemServicoId: "osA", acao: A.ACAO_EXTERNA_DESLIGADA } });
    expect(h.detalhes).toContain("Condensadora Telhado");
  });

  it("'Ligar evaporadoras' pela condensadora da OS: várias de uma vez, inclusive a que não está na OS", async () => {
    comoTecnico();
    const [r] = await sync([ligar("condOs", ["eqA", "eqB"])]);
    expect(r).toMatchObject({ ok: true, dados: { gravada: true } });
    expect([await ligadaA("eqA"), await ligadaA("eqB")]).toEqual(["condOs", "condOs"]);
    await sync([ligar(null, ["eqA", "eqB"])]);
    expect([await ligadaA("eqA"), await ligadaA("eqB")]).toEqual([null, null]);
  });

  it("RBAC: sem 'Equipamentos › Editar', ligar e foto recusam e nada muda; os dados seguem a regra da correção da master", async () => {
    comoTecnico(SEM_EDITAR);
    const [l, d, f] = await sync([ligar("cond1", ["eqA"]), dadosExterna("eqA", { fluido: "R32" }), foto("eqA")]);
    for (const r of [l, f]) expect(r).toMatchObject({ ok: false, status: 403, erro: MSG_EXTERNA_SEM_PERMISSAO });
    // A24/A30 + P-05: a correção do cadastro segue o modo da empresa (de fábrica: com conferência), mas sem
    // "Equipamentos › Editar" vira "só sugere": a sugestão vai para o escritório conferir, nada é gravado direto
    expect(d).toMatchObject({ ok: true, dados: { modo: "SUGERE", aplicada: false, mudancas: [{ campo: "externaFluido", antes: null, depois: "R32" }] } });
    expect(await ligadaA("eqA")).toBeNull();
    expect(await prisma.equipamento.findUnique({ where: { id: "eqA" }, select: { externaFluido: true, externaFotos: true } })).toEqual({ externaFluido: null, externaFotos: [] });
    expect(await prisma.equipamentoAlteracaoCampo.findMany({ where: { equipamentoId: "eqA" }, select: { campo: true, valorDepois: true, aplicada: true, situacao: true } }))
      .toEqual([{ campo: "externaFluido", valorDepois: "R32", aplicada: false, situacao: "PENDENTE" }]);
    // volta ao cadastro do começo (os outros testes partem dele)
    await prisma.equipamentoAlteracaoCampo.deleteMany({ where: { equipamentoId: "eqA" } });
    comoTecnico();
  });

  it("os dados seguem o modo da correção da empresa: só sugere guarda a sugestão (o retrato a leva); 'Não' recusa", async () => {
    comoTecnico();
    const sel = { externaLocal: true, externaTensao: true };
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCorrigirEquipamento: "SUGERE" } });
    try {
      const [s] = await sync([dadosExterna("eqA", { local: "Laje", tensao: "220 V" })]);
      expect(s).toMatchObject({ ok: true, dados: { modo: "SUGERE", aplicada: false } });
      expect(await prisma.equipamento.findUnique({ where: { id: "eqA" }, select: sel })).toEqual({ externaLocal: "Fachada", externaTensao: null });
      expect(await prisma.equipamentoAlteracaoCampo.findMany({ where: { equipamentoId: "eqA" }, select: { campo: true, valorAntes: true, valorDepois: true, aplicada: true, situacao: true }, orderBy: { campo: "asc" } }))
        .toEqual([
          { campo: "externaLocal", valorAntes: "Fachada", valorDepois: "Laje", aplicada: false, situacao: "PENDENTE" },
          { campo: "externaTensao", valorAntes: null, valorDepois: "220 V", aplicada: false, situacao: "PENDENTE" },
        ]);
      const r = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" });
      expect(r.json.execucao.equipamentos.find((q: any) => q.equipamento.id === "eqA").equipamento).toMatchObject({ externa: { local: "Fachada" }, externaSugerida: { local: "Laje", tensao: "220 V" } });

      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCorrigirEquipamento: "NAO" } });
      const [n] = await sync([dadosExterna("eqA", { local: "Telhado" })]);
      expect(n).toMatchObject({ ok: false, status: 403, erro: MSG_CORRECAO_DESLIGADA });
      expect(await prisma.equipamento.findUnique({ where: { id: "eqA" }, select: sel })).toEqual({ externaLocal: "Fachada", externaTensao: null });
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCorrigirEquipamento: "CONFERENCIA" } });
      await prisma.equipamentoAlteracaoCampo.deleteMany({ where: { equipamentoId: "eqA" } });
    }
  });

  it("o módulo Equipamentos desligado e 'Permitir cadastrar equipamento em campo' desligado também recusam", async () => {
    comoTecnico();
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "equipamentos", ativo: false } }); esquecerModulos();
    try {
      expect((await sync([ligar("cond1", ["eqA"])]))[0]).toMatchObject({ ok: false, status: 403 });
    } finally {
      await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "equipamentos" } }); esquecerModulos();
    }
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCadastrarEquipamento: false } });
    try {
      expect((await sync([ligar("cond1", ["eqA"])]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_CADASTRO_DESLIGADO });
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCadastrarEquipamento: true } });
    }
    expect(await ligadaA("eqA")).toBeNull();
  });

  it("multiempresa e cliente: outra empresa, outro cliente e o ciclo recusam; nada muda", async () => {
    comoTecnico();
    const [outraEmpresa] = await sync([ligar("cond1", ["eqE2"])]);
    expect(outraEmpresa).toMatchObject({ ok: false, status: 404, erro: A.MSG_EVAPORADORA_FORA });
    expect(await ligadaA("eqE2")).toBeNull();
    const [outroCliente] = await sync([ligar("condOutro", ["eqA"])]);
    expect(outroCliente).toMatchObject({ ok: false, status: 409, erro: MSG_LIGACAO_INVALIDA });
    const [daOutraEmpresa] = await sync([ligar("eqE2", ["eqA"])]);
    expect(daOutraEmpresa).toMatchObject({ ok: false, status: 409 });
    expect(await ligadaA("eqA")).toBeNull();
    // ciclo: a condensadora está ligada à evaporadora escolhida
    await prisma.equipamento.update({ where: { id: "cond1" }, data: { ligadaAId: "eqB" } });
    try {
      expect((await sync([ligar("cond1", ["eqB"])]))[0]).toMatchObject({ ok: false, status: 409, erro: A.MSG_CICLO });
      expect(await ligadaA("eqB")).toBeNull();
    } finally {
      await prisma.equipamento.update({ where: { id: "cond1" }, data: { ligadaAId: null } });
    }
    // a regra da ligação é a do escritório (ligarEvaporadoras): a condensadora é uma unidade externa, as evaporadoras não
    expect((await sync([ligar("eqB", ["eqA"])]))[0]).toMatchObject({ ok: false, status: 400, erro: MSG_SO_NA_CONDENSADORA });
    expect((await sync([ligar("cond1", ["condOs"])]))[0]).toMatchObject({ ok: false, status: 400 });
    expect([await ligadaA("eqA"), await ligadaA("condOs")]).toEqual([null, null]);
    // a foto em equipamento de outro cliente / empresa
    expect((await sync([foto("condOutro")]))[0]).toMatchObject({ ok: false, status: 404 });
    expect((await sync([foto("eqE2")]))[0]).toMatchObject({ ok: false, status: 404 });
  });

  it("os dados do split 1 para 1: só o enviado muda, vazio apaga; na própria condensadora, recusa", async () => {
    comoTecnico();
    const historicoAntes = await prisma.osHistorico.count({ where: { ordemServicoId: "osA", acao: ACAO_CORRECAO_CAMPO } });
    const [r] = await sync([dadosExterna("eqA", { capacidade: "36000 BTU/h", fluido: " R410A ", tensao: "220 V", local: "Telhado" })]);
    expect(r).toMatchObject({ ok: true, dados: { equipamentoId: "eqA", aplicada: true } });
    const sel = { externaMarca: true, externaLocal: true, externaCapacidade: true, externaFluido: true, externaTensao: true };
    expect(await prisma.equipamento.findUnique({ where: { id: "eqA" }, select: sel }))
      .toEqual({ externaMarca: "Marca Fria", externaLocal: "Telhado", externaCapacidade: "36000 BTU/h", externaFluido: "R410A", externaTensao: "220 V" });
    await sync([dadosExterna("eqA", { tensao: "" })]);
    expect((await prisma.equipamento.findUnique({ where: { id: "eqA" }, select: sel })).externaTensao).toBeNull();
    // o histórico e a conferência no escritório são os da correção (A24/A30): uma linha por campo, a conferir
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osA", acao: ACAO_CORRECAO_CAMPO } })).toBe(historicoAntes + 2);
    expect((await prisma.equipamentoAlteracaoCampo.findMany({ where: { equipamentoId: "eqA" }, select: { campo: true } })).map((a: any) => a.campo).sort())
      .toEqual(["externaCapacidade", "externaFluido", "externaLocal", "externaTensao", "externaTensao"]);
    const [naCond] = await sync([dadosExterna("condOs", { fluido: "R32" })]);
    expect(naCond).toMatchObject({ ok: false, status: 409, erro: MSG_JA_E_EXTERNA });
    // equipamento fora desta OS: o contexto recusa (os dados do split vão no equipamento da OS)
    expect((await sync([dadosExterna("eqB", { fluido: "R32" })]))[0].ok).toBe(false);
    expect((await prisma.equipamento.findUnique({ where: { id: "eqB" }, select: { externaFluido: true } })).externaFluido).toBeNull();
  });

  it("até 5 fotos (a 6ª recusa); a rota do app serve a quem atende uma evaporadora ligada; o retrato leva os endereços", async () => {
    comoTecnico();
    // antes de ligar: a condensadora fora da OS não abre para o técnico
    const res = await sync([1, 2, 3, 4, 5, 6].map(() => foto("cond1")));
    expect(res.slice(0, 5).every((r) => r.ok)).toBe(true);
    expect(res[5]).toMatchObject({ ok: false, status: 409, erro: MSG_LIMITE_FOTOS_EXTERNA });
    expect((await prisma.equipamento.findUnique({ where: { id: "cond1" }, select: { externaFotos: true } })).externaFotos).toHaveLength(5);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osA", acao: A.ACAO_EXTERNA_FOTO } })).toBe(5);
    expect((await chamar("tecnico/equipamentos/[id]/foto", "GET", { id: "cond1" }, undefined, "?x=1&i=0")).status).toBe(404);

    await sync([ligar("cond1", ["eqA"])]);
    const ok = await chamar("tecnico/equipamentos/[id]/foto", "GET", { id: "cond1" }, undefined, "?x=1&i=4");
    expect(ok.status).toBe(200);
    expect(ok.tipo).toBe("image/jpeg"); // o mesmo caminho de toda foto de equipamento: reduzida, sai JPEG
    expect((await chamar("tecnico/equipamentos/[id]/foto", "GET", { id: "eqE2" }, undefined, "?x=1&i=0")).status).toBe(404);
    // sem ?x=1: a foto do CADASTRO de sempre (a condensadora não tem; e não está na OS)
    expect((await chamar("tecnico/equipamentos/[id]/foto", "GET", { id: "cond1" }, undefined, "?i=0")).status).toBe(404);

    const r = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" });
    expect(r.status).toBe(200);
    const cond = r.json.equipamentosUnidade.find((e: any) => e.id === "cond1");
    expect(cond.fotosExterna).toHaveLength(5);
    expect(cond.fotosExterna[0].src).toMatch(/^\/api\/tecnico\/equipamentos\/cond1\/foto\?x=1&i=0&v=[0-9a-f]{12}$/);
    const eqA = r.json.equipamentosUnidade.find((e: any) => e.id === "eqA");
    expect(eqA).toMatchObject({ ligadaAId: "cond1", externa: { capacidade: "36000 BTU/h", fluido: "R410A", local: "Telhado" } });
    await sync([ligar(null, ["eqA"])]);
  });

  it("o cadastro em campo grava a capacidade, o fluido e a tensão da externa e, na condensadora, fluido e tensão", async () => {
    comoTecnico();
    const idEvap = randomUUID(), idCond = randomUUID();
    const [a, b] = await sync([
      op("cadastrarEquipamento", { dados: { id: idEvap, tipo: "AR_CONDICIONADO_SPLIT", externa: { marca: "Marca Fria", capacidade: "24000 BTU/h", fluido: "R32", tensao: "220 V", local: "Sacada" } } }),
      op("cadastrarEquipamento", { dados: { id: idCond, tipo: "CONDENSADORA", fluido: "R410A", tensao: "380 V" } }),
    ]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect(await prisma.equipamento.findUnique({ where: { id: idEvap }, select: { externaMarca: true, externaCapacidade: true, externaFluido: true, externaTensao: true, externaLocal: true, fluido: true } }))
      .toEqual({ externaMarca: "Marca Fria", externaCapacidade: "24000 BTU/h", externaFluido: "R32", externaTensao: "220 V", externaLocal: "Sacada", fluido: null });
    expect(await prisma.equipamento.findUnique({ where: { id: idCond }, select: { fluido: true, tensao: true } })).toEqual({ fluido: "R410A", tensao: "380 V" });
  });

  it("as opções do Local por empresa (PUT /api/configuracoes): a lista da empresa; igual à de fábrica fica nula; inválida recusa", async () => {
    comoEscritorio();
    const lista = async () => (await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { appLocaisExterna: true } })).appLocaisExterna;
    expect((await chamar("configuracoes", "PUT", {}, { appLocaisExterna: ["Laje", " Cobertura ", "laje"] })).status).toBe(200);
    expect(await lista()).toEqual(["Laje", "Cobertura"]);
    expect((await chamar("configuracoes", "PUT", {}, { appLocaisExterna: [] })).status).toBe(200);
    expect(await lista()).toEqual([]); // sem opções rápidas
    expect((await chamar("configuracoes", "PUT", {}, { appLocaisExterna: ["Telhado", "Fachada", "Sacada", "Casa de máquinas", "Área técnica"] })).status).toBe(200);
    expect(await lista()).toBeNull();
    expect((await chamar("configuracoes", "PUT", {}, { appLocaisExterna: Array.from({ length: 13 }, (_, i) => `Local ${i}`) })).status).toBe(400);
    expect((await chamar("configuracoes", "PUT", {}, { appLocaisExterna: ["x".repeat(41)] })).status).toBe(400);
    expect(await lista()).toBeNull();
    // o app recebe o padrão de fábrica
    const { carregarConfigApp } = await import("@/lib/tecnico/config-app-server");
    expect((await carregarConfigApp("e1")).locaisExterna).toEqual(["Telhado", "Fachada", "Sacada", "Casa de máquinas", "Área técnica"]);
    comoTecnico();
  });
});
