/**
 * Legenda editável das fotos da OS (aba Relatórios e app do técnico) — rotas reais, Prisma real, PostgreSQL real:
 *  - o escritório (OS › Editar) muda a legenda das três origens (execução, serviço adicional, anexo), também com a
 *    OS concluída; a galeria, o relatório (PDF) e a cópia para o orçamento passam a usar a nova;
 *  - fica no histórico: quem mudou, a de antes e a nova; repetir a mesma legenda não grava nada;
 *  - sem "OS › Editar", legenda curta/longa, origem errada, foto de outra OS ou de outra empresa: recusado;
 *  - o técnico (app, fila offline) muda a legenda das fotos do serviço DELE enquanto a OS não estiver encerrada
 *    (também com a atividade concluída); com a OS concluída, só o escritório; a de outro técnico, não.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/os-legenda-foto-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { MSG_LEGENDA, MSG_LEGENDA_OS_ENCERRADA, MSG_LEGENDA_SEM_PERMISSAO, MSG_SEM_LEGENDA_SISTEMA } from "@/lib/os/galeria";
import { MSG_PAINEL_BLOQUEADO } from "@/lib/tecnico/painel";
import { PNG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_legenda_foto_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const comoEscritorio = (permissoes: Permissoes = permissoesTotais(), id = "uA", empresaId = "e1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const comoTecnico = (tecnicoId = "t1", id = "uT") => {
  sessao.atual = { user: { id, name: "João", email: `${id}@x.com`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};
const soVer = () => {
  const p = permissoesVazias() as any;
  p.ordens = { ...p.ordens, visualizar: true };
  return p as Permissoes;
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const legenda = (fotoId: string, origem: string, texto: unknown, osId = "osA") =>
  chamar("ordens/[id]/fotos/[fotoId]", "PATCH", { id: osId, fotoId }, { legenda: texto }, `?origem=${origem}`);
const sync = async (operacoes: unknown[]) => chamar("tecnico/sync", "POST", {}, { operacoes });
const opLegenda = (atividadeId: string, dados: Record<string, unknown>) => ({ id: randomUUID(), tipo: "fotoOsLegenda", atividadeId, em: new Date().toISOString(), dados });

describe.skipIf(!URL_PG)("legenda editável das fotos da OS (PostgreSQL real)", () => {
  let prisma: any;
  const historico = async () =>
    (await prisma.osHistorico.findMany({ where: { acao: "Legenda da foto alterada" }, orderBy: { criadoEm: "asc" } })).map((h: any) => [h.ordemServicoId, h.usuarioId, h.detalhes]);
  const legendasDaGaleria = async (osId = "osA") => {
    comoEscritorio();
    const g = (await chamar("ordens/[id]/fotos", "GET", { id: osId })).json;
    return Object.fromEntries(g.fotos.map((f: any) => [f.id, f.legenda]));
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["ordens/[id]/fotos", "ordens/[id]/fotos/[fotoId]", "tecnico/sync"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uP", empresaId: "e1", nome: "Pedro Lima", email: "pedro@x.com", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.com" },
      { id: "t2", empresaId: "e1", nome: "Pedro Lima", cpf: "2", telefone: "2", email: "pedro@x.com" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Mercado Bom Preço", cpfCnpj: "1" }, { id: "c2", empresaId: "e2", nome: "Padaria", cpfCnpj: "2" }] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Loja" }] });
    await prisma.equipamento.create({ data: { id: "eqA", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", nome: "Split Recepção" } });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva", status: "EM_ANDAMENTO" },
      { id: "osB", empresaId: "e1", numero: "OS-0002", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Corretiva", status: "CONCLUIDA" },
      { id: "osX", empresaId: "e2", numero: "OS-9999", clienteId: "c2", unidadeId: "un2", criadoPorId: "uB", descricao: "Outra" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva mensal", tecnicoId: "t1", status: "CONCLUIDA" },
      { id: "a3", empresaId: "e1", ordemServicoId: "osA", titulo: "Visita do Pedro", tecnicoId: "t2", status: "EM_ANDAMENTO" },
      { id: "b1", empresaId: "e1", ordemServicoId: "osB", titulo: "Corretiva", tecnicoId: "t1", status: "CONCLUIDA" },
    ] });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: "eqA", feito: true } });
    const img = dataUrl("image/png", PNG);
    await prisma.fotoAtendimento.create({ data: { id: "fAntes", empresaId: "e1", atividadeId: "a1", equipamentoId: "eqA", momento: "ANTES", url: img, criadoPorId: "uT" } });
    await prisma.servicoAdicional.create({ data: { id: "s1", empresaId: "e1", ordemServicoId: "osA", atividadeId: "a1", descricao: "Troca do controle remoto", equipamentoId: "eqA", criadoPorId: "uT" } });
    await prisma.servicoAdicionalFoto.create({ data: { id: "fAd", empresaId: "e1", servicoId: "s1", url: img, criadoPorId: "uT" } });
    const anexo = (id: string, ordemServicoId: string, atividadeId: string | null, legendaAtual: string | null, extra: Record<string, unknown> = {}) =>
      ({ id, ordemServicoId, atividadeId, nome: `${id}.png`, tipo: "image/png", tamanho: 10, conteudo: img, legenda: legendaAtual, equipamentoId: "eqA", ...extra });
    await prisma.osAnexo.createMany({ data: [
      anexo("anApp", "osA", "a1", "Dreno sujo", { clientId: "cli-anApp", criadoPorId: "uT" }), // do app, do João, atividade concluída
      anexo("anPedro", "osA", "a3", "Placa da condensadora", { criadoPorId: "uP" }),          // do app, do Pedro
      anexo("anEscr", "osA", null, "Fachada", { criadoPorId: "uA" }),                         // do escritório
      anexo("anOsB", "osB", "b1", "Quadro elétrico", { criadoPorId: "uT" }),                  // OS concluída
      anexo("anOutra", "osX", null, "Da outra empresa"),
      anexo("anPdf", "osA", null, "Laudo", { nome: "laudo.pdf", tipo: "application/pdf", equipamentoId: null }), // documento, não foto
    ] });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("escritório: muda a legenda das três origens; a galeria mostra a nova; o histórico guarda a de antes e a nova", async () => {
    expect(await legendasDaGaleria()).toMatchObject({ fAntes: "Antes do serviço", fAd: "Serviço adicional: Troca do controle remoto", anApp: "Dreno sujo" });
    comoEscritorio();
    expect(await legenda("fAntes", "EXECUCAO", "  Evaporadora   antes da limpeza ")).toEqual({ status: 200, json: { legenda: "Evaporadora antes da limpeza" } });
    expect((await legenda("fAd", "ADICIONAL", "Controle remoto novo instalado")).status).toBe(200);
    expect((await legenda("anApp", "ANEXO", "Dreno desobstruído")).status).toBe(200);
    expect(await legendasDaGaleria()).toMatchObject({ fAntes: "Evaporadora antes da limpeza", fAd: "Controle remoto novo instalado", anApp: "Dreno desobstruído" });
    expect(await historico()).toEqual([
      ["osA", "uA", "“Antes do serviço” → “Evaporadora antes da limpeza”"],
      ["osA", "uA", "“Serviço adicional: Troca do controle remoto” → “Controle remoto novo instalado”"],
      ["osA", "uA", "“Dreno sujo” → “Dreno desobstruído”"],
    ]);
    // a mesma legenda de novo: nada muda e nada vai para o histórico
    expect((await legenda("anApp", "ANEXO", "Dreno desobstruído")).status).toBe(200);
    expect(await historico()).toHaveLength(3);
  });

  it("o relatório (PDF) e a cópia para o orçamento usam a legenda escrita", async () => {
    const { relatorioInterno } = await import("@/lib/relatorio-os/dados");
    const rel = JSON.stringify(await relatorioInterno("osA", "e1"));
    expect(rel).toContain("Evaporadora antes da limpeza");
    expect(rel).toContain("Controle remoto novo instalado");
    expect(rel).not.toContain("Adicional — foto 1");
    const { fotoDaOsParaCopiar } = await import("@/lib/orcamentos/anexos-server");
    expect((await fotoDaOsParaCopiar("e1", ["osA"], "EXECUCAO", "fAntes"))?.legenda).toBe("Evaporadora antes da limpeza");
    expect((await fotoDaOsParaCopiar("e1", ["osA"], "ADICIONAL", "fAd"))?.legenda).toBe("Controle remoto novo instalado");
  });

  it("escritório com a OS concluída: pode (a legenda é o texto do relatório)", async () => {
    comoEscritorio();
    expect((await legenda("anOsB", "ANEXO", "Quadro elétrico revisado", "osB")).status).toBe(200);
  });

  it("recusas: sem OS › Editar, legenda inválida, origem errada, foto de outra OS ou de outra empresa", async () => {
    comoEscritorio(soVer());
    expect((await legenda("anEscr", "ANEXO", "Fachada da loja")).status).toBe(403);
    comoEscritorio();
    for (const t of ["a", "x".repeat(201), "   ", null, 3]) expect(await legenda("anEscr", "ANEXO", t), String(t)).toEqual({ status: 400, json: { erro: MSG_LEGENDA } });
    expect((await legenda("anEscr", "OUTRA", "Fachada da loja")).status).toBe(400);
    expect((await legenda("anEscr", "EXECUCAO", "Fachada da loja")).status).toBe(404); // a origem não é a da foto
    expect((await legenda("anOsB", "ANEXO", "Fachada da loja")).status).toBe(404);     // a foto é de outra OS
    expect((await legenda("anOutra", "ANEXO", "Fachada da loja", "osX")).status).toBe(404);
    expect((await legenda("anPdf", "ANEXO", "Laudo da ART")).status).toBe(404); // documento não tem legenda de foto
    comoEscritorio(permissoesTotais(), "uB", "e2");
    expect((await legenda("anEscr", "ANEXO", "Fachada da loja")).status).toBe(404);
    expect(await prisma.osAnexo.findUnique({ where: { id: "anEscr" } })).toMatchObject({ legenda: "Fachada" });
  });

  it("técnico pelo app: muda a legenda da foto DELE (pelo id ou pelo id do aparelho), também com a atividade concluída", async () => {
    comoTecnico();
    let r = await sync([opLegenda("a1", { clientId: "cli-anApp", legenda: "Dreno limpo e testado" })]);
    expect(r.json.resultados[0]).toMatchObject({ ok: true, dados: { legenda: "Dreno limpo e testado", mudou: true } });
    r = await sync([opLegenda("a1", { id: "anApp", legenda: "Dreno limpo, testado com água" })]);
    expect(r.json.resultados[0]).toMatchObject({ ok: true });
    expect((await prisma.osAnexo.findUnique({ where: { id: "anApp" } })).legenda).toBe("Dreno limpo, testado com água");
    expect((await historico()).slice(-2)).toEqual([
      ["osA", "uT", "“Dreno desobstruído” → “Dreno limpo e testado” (app do colaborador)"],
      ["osA", "uT", "“Dreno limpo e testado” → “Dreno limpo, testado com água” (app do colaborador)"],
    ]);
  });

  it("técnico pelo app: não muda a do outro técnico, a do escritório, nem com a OS concluída", async () => {
    comoTecnico();
    let r = await sync([opLegenda("a3", { id: "anPedro", legenda: "Outra legenda" })]);
    expect(r.json.resultados[0]).toMatchObject({ ok: false, status: 403 });
    r = await sync([opLegenda("a1", { id: "anEscr", legenda: "Outra legenda" })]);
    expect(r.json.resultados[0]).toMatchObject({ ok: false, status: 404 }); // a do escritório não é da atividade
    r = await sync([opLegenda("b1", { id: "anOsB", legenda: "Outra legenda" })]);
    expect(r.json.resultados[0]).toMatchObject({ ok: false, status: 403, erro: MSG_LEGENDA_OS_ENCERRADA });
    expect((await prisma.osAnexo.findMany({ where: { id: { in: ["anPedro", "anEscr", "anOsB"] } }, orderBy: { id: "asc" } })).map((a: any) => a.legenda))
      .toEqual(["Fachada", "Quadro elétrico revisado", "Placa da condensadora"]);
    // a operação malformada (legenda grande demais) nem entra
    r = await sync([opLegenda("a1", { id: "anApp", legenda: "x".repeat(201) })]);
    expect(r.json.resultados[0]).toMatchObject({ ok: false, status: 400 });
  });

  it("técnico com OS › Editar (modo técnico): a rota do escritório é do painel (SEG-17); a legenda da foto dele, pelo app", async () => {
    sessao.atual = { user: { id: "uT", name: "João", email: "uT@x.com", empresaId: "e1", role: "TECNICO", permissoes: permissoesTotais(), tecnicoId: "t1" } };
    for (const [foto, origem, os] of [["anPedro", "ANEXO", "osA"], ["anEscr", "ANEXO", "osA"], ["anOsB", "ANEXO", "osB"], ["fAntes", "EXECUCAO", "osA"]]) {
      expect(await legenda(foto, origem, "Outra legenda", os), foto).toEqual({ status: 403, json: { erro: MSG_PAINEL_BLOQUEADO } });
    }
    // Pelo app (a fila), a mesma troca na foto do atendimento dele passa
    const r = await sync([{ id: randomUUID(), tipo: "fotoLegenda", atividadeId: "a1", em: new Date().toISOString(), dados: { id: "fAntes", legenda: "Evaporadora suja, antes" } }]);
    expect(r.json.resultados[0]).toMatchObject({ ok: true });
    expect((await prisma.fotoAtendimento.findUnique({ where: { id: "fAntes" } })).legenda).toBe("Evaporadora suja, antes");
    expect((await prisma.osAnexo.findUnique({ where: { id: "anPedro" } })).legenda).toBe("Placa da condensadora");
  });

  it("a regra no servidor: sem OS › Editar e fora do modo técnico, recusa com o motivo", async () => {
    const { editarLegendaFoto } = await import("@/lib/os/legenda-foto-server");
    const r = await editarLegendaFoto({ empresaId: "e1", usuarioId: "uA", escopo: { restrito: false } as never, podeEditarOs: false }, "osA", { origem: "ANEXO", fotoId: "anEscr", legenda: "Fachada nova" });
    expect(r).toEqual({ ok: false, status: 403, erro: MSG_LEGENDA_SEM_PERMISSAO });
  });
  /* ───────── Leva I.2 (11): Restaurar legenda do sistema ───────── */
  it("restaurar a legenda do sistema: volta à automática (galeria e histórico); anexo não tem; sem OS › Editar, 403; já na automática, nada", async () => {
    const restaurar = (fotoId: string, origem: string, osId = "osA") => chamar("ordens/[id]/fotos/[fotoId]", "PATCH", { id: osId, fotoId }, { restaurar: true }, `?origem=${origem}`);
    comoEscritorio();
    const antes = (await prisma.fotoAtendimento.findUnique({ where: { id: "fAntes" } })).legenda;
    expect(antes).not.toBeNull(); // foi escrita nos testes de cima
    expect(await restaurar("fAntes", "EXECUCAO")).toEqual({ status: 200, json: { legenda: "Antes do serviço" } });
    expect((await prisma.fotoAtendimento.findUnique({ where: { id: "fAntes" } })).legenda).toBeNull();
    expect((await legendasDaGaleria()).fAntes).toBe("Antes do serviço");
    const g = (await chamar("ordens/[id]/fotos", "GET", { id: "osA" })).json;
    expect(g.fotos.find((f: any) => f.id === "fAntes").legendaSistema).toBe("Antes do serviço");
    expect(g.fotos.find((f: any) => f.id === "anApp").legendaSistema ?? null).toBeNull(); // anexo: não tem
    const trilha = await prisma.osHistorico.findMany({ where: { acao: "Legenda do sistema restaurada" } });
    expect(trilha.map((h: any) => [h.ordemServicoId, h.usuarioId, h.detalhes])).toEqual([["osA", "uA", `“${antes}” → “Antes do serviço”`]]);
    // de novo: já está na automática — nada muda, nada vai para o histórico
    expect((await restaurar("fAntes", "EXECUCAO")).status).toBe(200);
    expect(await prisma.osHistorico.count({ where: { acao: "Legenda do sistema restaurada" } })).toBe(1);
    // serviço adicional também volta (a descrição do serviço)
    expect(await restaurar("fAd", "ADICIONAL")).toEqual({ status: 200, json: { legenda: "Serviço adicional: Troca do controle remoto" } });
    // anexo: não tem legenda do sistema
    expect(await restaurar("anApp", "ANEXO")).toEqual({ status: 400, json: { erro: MSG_SEM_LEGENDA_SISTEMA } });
    // mesmas permissões da edição
    await prisma.fotoAtendimento.update({ where: { id: "fAntes" }, data: { legenda: "Escrita de novo" } });
    comoEscritorio(soVer());
    expect((await restaurar("fAntes", "EXECUCAO")).status).toBe(403);
    comoEscritorio(permissoesTotais(), "uB", "e2");
    expect((await restaurar("fAntes", "EXECUCAO")).status).toBe(404);
    expect((await prisma.fotoAtendimento.findUnique({ where: { id: "fAntes" } })).legenda).toBe("Escrita de novo");
  });

  it("D4: a legenda opcional da foto antes/depois pelo app (operação fotoLegenda): pelo id ou pelo id do aparelho; vazia volta à do sistema; trilha", async () => {
    comoTecnico();
    const opD4 = (dados: Record<string, unknown>, atividadeId = "a1") => ({ ...opLegenda(atividadeId, dados), tipo: "fotoLegenda" });
    await prisma.fotoAtendimento.create({ data: { id: "fDepois", empresaId: "e1", atividadeId: "a1", equipamentoId: "eqA", momento: "DEPOIS", url: "data:image/png;base64,AA", clientId: "cli-dep", criadoPorId: "uT" } });
    await prisma.fotoAtendimento.update({ where: { id: "fAntes" }, data: { legenda: null } });
    const n = await prisma.osHistorico.count();
    let r = await sync([opD4({ id: "fAntes", legenda: "Serpentina antes da limpeza" }), opD4({ clientId: "cli-dep", legenda: "Serpentina limpa" })]);
    expect(r.json.resultados.map((x: any) => x.ok)).toEqual([true, true]);
    expect((await prisma.fotoAtendimento.findMany({ where: { id: { in: ["fAntes", "fDepois"] } }, orderBy: { id: "asc" } })).map((f: any) => f.legenda))
      .toEqual(["Serpentina antes da limpeza", "Serpentina limpa"]);
    const trilha = (await prisma.osHistorico.findMany({ orderBy: { criadoEm: "asc" }, skip: n })).map((h: any) => h.detalhes);
    expect(trilha).toEqual(["“Antes do serviço” → “Serpentina antes da limpeza” (app do colaborador)", "“Depois do serviço” → “Serpentina limpa” (app do colaborador)"]);
    // a mesma operação reenviada não grava de novo
    const op = opD4({ id: "fAntes", legenda: "Antes: serpentina com limo" });
    await sync([op]); await sync([op]);
    expect(await prisma.osHistorico.count()).toBe(n + 3);
    // vazia: volta à legenda do sistema (e fica na trilha)
    r = await sync([opD4({ clientId: "cli-dep", legenda: "" })]);
    expect(r.json.resultados[0]).toMatchObject({ ok: true, dados: { legenda: "Depois do serviço", mudou: true } });
    expect((await prisma.fotoAtendimento.findUnique({ where: { id: "fDepois" } })).legenda).toBeNull();
    // a foto de outra atividade (do outro técnico) não; OS encerrada não
    expect((await sync([opD4({ id: "fAntes", legenda: "Outra" }, "a3")])).json.resultados[0]).toMatchObject({ ok: false });
    expect((await prisma.fotoAtendimento.findUnique({ where: { id: "fAntes" } })).legenda).toBe("Antes: serpentina com limo");
  });
});
