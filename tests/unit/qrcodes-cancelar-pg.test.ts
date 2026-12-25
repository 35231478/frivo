/**
 * QR CODES (anotações de 02/12) — inativar com motivo e CANCELAR etiqueta, com o Prisma real num PostgreSQL real e as
 * rotas de verdade:
 *  - regras (lib/qrcodes/regras): inativar exige motivo e grava quem/quando/por quê (o vínculo fica); reativar limpa;
 *    cancelar exige motivo, inativa, SOLTA o equipamento (que pode ganhar etiqueta nova) e guarda de qual era;
 *    idempotentes ("já estava…"); cancelada não reativa, não vincula, não "desvincula";
 *  - pelo endpoint único /api/acoes-massa: permissão POR ITEM (só QR Codes › gerenciar), motivo obrigatório (400 sem
 *    tocar no banco), outra empresa = "não encontrado" e intacta, "todos do filtro" com o filtro da tela, exportar;
 *  - a ação da LINHA (PATCH /api/qrcodes/[id]) usa a mesma regra; o DELETE (apagar de vez) não existe mais;
 *  - cancelada nunca mais vale: página pública (404), chamado (404), leitor do app (404), leitura na OS (404), cadastro
 *    em campo (não religa: gera número novo e avisa), lista de "livres" para vincular (GET /api/qrcodes?vinculado=false).
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/qrcodes-cancelar-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_qr_cancelar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));

const GERENCIA = montarPermissoes({ qrcodes: ["visualizar", "gerenciar"], equipamentos: ["visualizar"] });
const SO_VE = montarPermissoes({ qrcodes: ["visualizar"], equipamentos: ["visualizar"], relatorios: ["exportar"] });
const logar = (permissoes: Permissoes = GERENCIA, empresaId = "e1", id = "uA", nome = "Ana Gestora") => {
  sessao.atual = { user: { id, name: nome, email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

vi.setConfig({ testTimeout: 90_000 });

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, {
    method: metodo, headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const fn = (mod as any)[metodo];
  if (!fn) return { status: 405, json: null, texto: "" };
  const res: Response = await fn(req, { params: Promise.resolve(params) });
  const texto = await res.text();
  let json: any = null;
  try { json = JSON.parse(texto); } catch { /* CSV */ }
  return { status: res.status, json, texto };
}
const massa = (acao: string, ids: string[], extra: Record<string, unknown> = {}) => chamar("acoes-massa", "POST", { entidade: "qrcodes", acao, ids, ...extra });
const porId = (j: any) => Object.fromEntries(j.resultados.map((r: any) => [r.id, r]));

describe.skipIf(!URL_PG)("QR Codes — inativar com motivo e cancelar etiqueta (PostgreSQL real)", () => {
  let prisma: any;
  const qr = (id: string) => prisma.qrcode.findUnique({ where: { id } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    // Carrega as rotas uma vez (o import dinâmico de cada teste fica rápido)
    await Promise.all(["acoes-massa", "qrcodes", "qrcodes/[id]", "qr/[token]/chamado", "tecnico/equipamentos/qr", "equipamentos/[id]/qrcode"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Gestora", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Exemplo", cpfCnpj: "1" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "9" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un9", empresaId: "e2", clienteId: "c9", nome: "Sede" },
    ] });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", nome: "Split UTI 1", marca: "Daikin", modelo: "FTXS" },
      { id: "eq2", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4" },
      { id: "eq3", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Carrier", modelo: "X" },
      { id: "eq9", empresaId: "e2", unidadeId: "un9", tipo: "AR_CONDICIONADO_SPLIT", marca: "Outra", modelo: "Z" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Téo Técnico", cpf: "1", telefone: "1", email: "teo@x.com" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
  }, 240_000);

  /** Estado de partida de cada teste: etiquetas novas, sem histórico */
  beforeEach(async () => {
    logar();
    await prisma.qrcode.deleteMany({});
    await prisma.qrcode.createMany({ data: [
      { id: "q1", empresaId: "e1", codigo: "QR-1", equipamentoId: "eq1", tokenPublico: "tok-q1" },          // ativa, vinculada
      { id: "q2", empresaId: "e1", codigo: "QR-2", tokenPublico: "tok-q2" },                                // ativa, livre
      { id: "q3", empresaId: "e1", codigo: "QR-3", ativo: false, equipamentoId: "eq2", tokenPublico: "tok-q3" }, // inativa, vinculada
      { id: "q9", empresaId: "e2", codigo: "QR-1", equipamentoId: "eq9", tokenPublico: "tok-q9" },          // OUTRA empresa
    ] });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  /* ───────── regras pelo lote ───────── */
  it("inativar: motivo obrigatório (400 sem tocar no banco); com motivo, grava quem/quando/por quê e o vínculo fica; a inativa conta como 'já estava'", async () => {
    const sem = await massa("inativar", ["q1", "q2"]);
    expect(sem.status).toBe(400);
    expect(sem.json.erro).toBe("Informe o motivo.");
    expect((await qr("q1")).ativo).toBe(true);

    const r = await massa("inativar", ["q1", "q2", "q3"], { motivo: "  Etiqueta riscada  " });
    expect(r.status).toBe(200);
    expect(r.json.resumo).toEqual({ total: 3, feitas: 3, naoPuderam: 0 });
    expect(porId(r.json).q3.detalhe).toBe("Já estava inativa");
    expect(await qr("q1")).toMatchObject({ ativo: false, equipamentoId: "eq1", inativadoPorId: "uA", inativadoPorNome: "Ana Gestora", inativacaoMotivo: "Etiqueta riscada", canceladoEm: null });
    expect((await qr("q1")).inativadoEm).toBeInstanceOf(Date);
    expect((await qr("q3")).inativacaoMotivo).toBeNull(); // a que já estava inativa não ganha motivo inventado
  });

  it("reativar: volta a valer e limpa a inativação; a ativa conta como 'já estava'", async () => {
    await massa("inativar", ["q1"], { motivo: "Trocada" });
    const r = await massa("reativar", ["q1", "q2"]);
    expect(r.json.resumo).toMatchObject({ feitas: 2, naoPuderam: 0 });
    expect(porId(r.json).q2.detalhe).toBe("Já estava ativa");
    expect(await qr("q1")).toMatchObject({ ativo: true, equipamentoId: "eq1", inativadoEm: null, inativadoPorNome: null, inativacaoMotivo: null });
  });

  it("cancelar: motivo obrigatório; inativa, SOLTA o equipamento, guarda de qual era; o equipamento pode ganhar etiqueta nova", async () => {
    expect((await massa("cancelar", ["q1"])).status).toBe(400);
    expect((await qr("q1")).canceladoEm).toBeNull();

    const r = await massa("cancelar", ["q1", "q2", "q3"], { motivo: "Etiqueta arrancada na reforma" });
    expect(r.json.resumo).toMatchObject({ total: 3, feitas: 3, naoPuderam: 0 });
    expect(porId(r.json).q1.detalhe).toBe("Split UTI 1 · Daikin FTXS ficou sem etiqueta");
    expect(porId(r.json).q1.rotulo).toBe("QR-1");
    const q1 = await qr("q1");
    expect(q1).toMatchObject({
      ativo: false, equipamentoId: null, canceladoPorId: "uA", canceladoPorNome: "Ana Gestora", cancelamentoMotivo: "Etiqueta arrancada na reforma",
      canceladoEquipamentoId: "eq1", canceladoEquipamentoNome: "Split UTI 1 · Daikin FTXS",
    });
    expect(q1.canceladoEm).toBeInstanceOf(Date);
    expect(await qr("q2")).toMatchObject({ equipamentoId: null, canceladoEquipamentoId: null, canceladoEquipamentoNome: null });
    expect(await qr("q3")).toMatchObject({ equipamentoId: null, canceladoEquipamentoId: "eq2" }); // a inativa também é cancelada

    // O equipamento ficou livre: ganha uma etiqueta nova pela regra de sempre (gerar QR do equipamento)
    const { gerarQrEquipamento } = await import("@/lib/acoes-massa/regras");
    const novo = await gerarQrEquipamento("eq1", { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana Gestora" });
    expect(novo.ok).toBe(true);
    expect((await prisma.qrcode.findFirst({ where: { equipamentoId: "eq1" } })).id).not.toBe("q1");
  });

  it("idempotente e irreversível: cancelar de novo = 'já estava cancelada' (nada muda); inativar cancelada = já cancelada; reativar cancelada é recusado", async () => {
    await massa("cancelar", ["q1"], { motivo: "Perdida" });
    const antes = await qr("q1");
    const de_novo = await massa("cancelar", ["q1"], { motivo: "Outro motivo" });
    expect(porId(de_novo.json).q1).toMatchObject({ ok: true, detalhe: "Já estava cancelada" });
    const inativar = await massa("inativar", ["q1"], { motivo: "x" });
    expect(porId(inativar.json).q1).toMatchObject({ ok: true, detalhe: "Já estava cancelada (nada muda)" });
    const reativar = await massa("reativar", ["q1"]);
    expect(porId(reativar.json).q1).toMatchObject({ ok: false, codigo: "bloqueado" });
    expect(porId(reativar.json).q1.motivo).toContain("foi cancelada");
    expect(await qr("q1")).toEqual(antes);
  });

  /* ───────── RBAC e multiempresa ───────── */
  it("RBAC: quem só visualiza não inativa, não reativa nem cancela (403 sem tocar no banco), mas exporta", async () => {
    logar(SO_VE);
    for (const acao of ["inativar", "reativar", "cancelar"]) {
      const r = await massa(acao, ["q1", "q3"], { motivo: "x" });
      expect([acao, r.status]).toEqual([acao, 403]);
    }
    expect(await qr("q1")).toMatchObject({ ativo: true, canceladoEm: null, equipamentoId: "eq1" });
    expect(await qr("q3")).toMatchObject({ ativo: false });
    // a ação da linha também recusa
    expect((await chamar("qrcodes/[id]", "PATCH", { ativo: false, motivo: "x" }, { id: "q1" })).status).toBe(403);
    const csv = await massa("exportar", ["q1"]);
    expect(csv.status).toBe(200);
  });

  it("multiempresa: id de outra empresa no lote é 'não encontrado' e fica intacto; a da empresa é cancelada", async () => {
    const antes = await qr("q9");
    const r = await massa("cancelar", ["q2", "q9"], { motivo: "Perdida" });
    expect(porId(r.json).q9).toMatchObject({ ok: false, codigo: "nao_encontrado" });
    expect(porId(r.json).q2.ok).toBe(true);
    expect(await qr("q9")).toEqual(antes);
    // a rota individual responde 404
    expect((await chamar("qrcodes/[id]", "PATCH", { ativo: false, motivo: "x" }, { id: "q9" })).status).toBe(404);
    // e a empresa vizinha, agindo, também não acha as etiquetas da e1
    logar(GERENCIA, "e2", "uB", "Beto");
    const r2 = await massa("inativar", ["q1"], { motivo: "x" });
    expect(porId(r2.json).q1.codigo).toBe("nao_encontrado");
    expect((await qr("q1")).ativo).toBe(true);
  });

  /* ───────── a ação da linha (PATCH) usa a mesma regra; sem DELETE ───────── */
  it("PATCH: inativar sem motivo = 400; com motivo grava igual ao lote; cancelada recusa reativar, vincular e desvincular (409)", async () => {
    expect((await chamar("qrcodes/[id]", "PATCH", { ativo: false }, { id: "q2" })).status).toBe(400);
    expect((await chamar("qrcodes/[id]", "PATCH", { ativo: false, motivo: "Descolando" }, { id: "q2" })).status).toBe(200);
    expect(await qr("q2")).toMatchObject({ ativo: false, inativacaoMotivo: "Descolando", inativadoPorNome: "Ana Gestora" });

    await massa("cancelar", ["q2"], { motivo: "Danificada" });
    for (const corpo of [{ ativo: true }, { equipamentoId: "eq3" }, { equipamentoId: null }]) {
      const r = await chamar("qrcodes/[id]", "PATCH", corpo, { id: "q2" });
      expect([JSON.stringify(corpo), r.status]).toEqual([JSON.stringify(corpo), 409]);
      expect(r.json.erro).toContain("A etiqueta QR-2 foi cancelada");
    }
    expect(await qr("q2")).toMatchObject({ ativo: false, equipamentoId: null });
    expect(await prisma.qrcode.count({ where: { equipamentoId: "eq3" } })).toBe(0);
    // apagar de vez não existe mais (cancelar substituiu)
    expect((await chamar("qrcodes/[id]", "DELETE", undefined, { id: "q2" })).status).toBe(405);
    expect(await qr("q2")).not.toBeNull();
  });

  it("pela ficha do equipamento (POST /api/equipamentos/[id]/qrcode) a cancelada também não volta a ser vinculada", async () => {
    await massa("cancelar", ["q2"], { motivo: "Danificada" });
    logar(montarPermissoes({ equipamentos: ["visualizar", "editar"] }));
    const r = await chamar("equipamentos/[id]/qrcode", "POST", { qrcodeId: "q2" }, { id: "eq3" });
    expect(r.status).toBe(400);
    expect(r.json.erro).toContain("A etiqueta QR-2 foi cancelada");
    expect(await qr("q2")).toMatchObject({ equipamentoId: null });
    expect(await prisma.qrcode.count({ where: { equipamentoId: "eq3" } })).toBe(0);
  });

  /* ───────── cancelada nunca mais vale ───────── */
  it("lista de livres para vincular (GET /api/qrcodes?vinculado=false) e a lista geral não trazem a cancelada", async () => {
    await massa("cancelar", ["q2"], { motivo: "Perdida" });
    const livres = await chamar("qrcodes", "GET", undefined, {}, "?vinculado=false");
    expect(livres.json.map((q: any) => q.id).sort()).toEqual([]);
    const todas = await chamar("qrcodes", "GET");
    expect(todas.json.map((q: any) => q.id).sort()).toEqual(["q1", "q3"]);
  });

  it("página pública e chamado: a cancelada responde 'não encontrado' (como a inativa)", async () => {
    await massa("cancelar", ["q1"], { motivo: "Perdida" });
    const { default: QrPublicoPage } = await import("@/app/(publico)/qr/[token]/page");
    await expect(QrPublicoPage({ params: Promise.resolve({ token: "tok-q1" }) })).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/);
    const chamado = await chamar("qr/[token]/chamado", "POST", { tipo: "CHAMADO", nome: "Visitante", descricao: "Pingando na recepção do prédio" }, { token: "tok-q1" });
    expect(chamado.status).toBe(404);
    expect(await prisma.ordemServico.count({ where: { origem: "PORTAL_CLIENTE" } })).toBe(0);
  });

  it("leitor do app (ficha pelo QR) e leitura na OS: a cancelada não é reconhecida", async () => {
    await massa("cancelar", ["q1"], { motivo: "Perdida" });
    const ficha = await chamar("tecnico/equipamentos/qr", "GET", undefined, {}, "?valor=https%3A%2F%2Fapp.exemplo%2Fqr%2Ftok-q1");
    expect(ficha.status).toBe(404);
    const porCodigo = await chamar("tecnico/equipamentos/qr", "GET", undefined, {}, "?valor=QR-1");
    expect(porCodigo.status).toBe(404);

    const { carregarContexto } = await import("@/lib/execucao/contexto");
    const { vincularPorQr } = await import("@/lib/execucao/acoes");
    const ctx: any = await carregarContexto({ empresaId: "e1", usuarioId: "uA", escopo: { restrito: false, tecnicoId: null } }, "a1");
    expect(ctx.ok).toBe(true);
    const lido: any = await vincularPorQr(ctx, "tok-q1");
    expect(lido.ok).toBe(false);
    expect(lido.status).toBe(404);
    expect(await prisma.atividadeEquipamento.count({ where: { atividadeId: "a1" } })).toBe(0);
  });

  it("link de outro sistema que termina num UUID: a ficha, a leitura na OS e o cadastro em campo usam o UUID como token", async () => {
    const u1 = randomUUID(), u2 = randomUUID(), link = (u: string) => `https://etiquetas.exemplo.test/qrcode-publico/#/${u}`;
    await prisma.qrcode.update({ where: { id: "q1" }, data: { tokenPublico: u1 } });
    await prisma.qrcode.update({ where: { id: "q2" }, data: { tokenPublico: u2 } });
    const dono = (await qr("q1")).equipamentoId;
    const ficha = await chamar("tecnico/equipamentos/qr", "GET", undefined, {}, `?valor=${encodeURIComponent(link(u1))}`);
    expect([ficha.status, ficha.json.equipamento?.id]).toEqual([200, dono]);
    expect((await chamar("tecnico/equipamentos/qr", "GET", undefined, {}, `?valor=${encodeURIComponent(link(randomUUID()))}`)).status).toBe(404);

    const { carregarContexto } = await import("@/lib/execucao/contexto");
    const { vincularPorQr } = await import("@/lib/execucao/acoes");
    const { cadastrarEquipamentoEmCampo } = await import("@/lib/execucao/cadastro-campo");
    const ctx: any = await carregarContexto({ empresaId: "e1", usuarioId: "uA", escopo: { restrito: false, tecnicoId: null } }, "a1");
    expect(await vincularPorQr(ctx, link(u1))).toMatchObject({ ok: true, dados: { equipamentoId: dono } });
    const id = randomUUID();
    expect(await cadastrarEquipamentoEmCampo(ctx, { id, tipo: "AR_CONDICIONADO_SPLIT", qrLido: link(u2) } as any)).toMatchObject({ ok: true, dados: { qr: "QR-2" } });
    expect((await qr("q2")).equipamentoId).toBe(id);
  });

  it("cadastro em campo: etiqueta cancelada lida NÃO é religada — o equipamento ganha número novo e o técnico é avisado", async () => {
    await massa("cancelar", ["q2"], { motivo: "Perdida" });
    const { carregarContexto } = await import("@/lib/execucao/contexto");
    const { cadastrarEquipamentoEmCampo } = await import("@/lib/execucao/cadastro-campo");
    const ctx: any = await carregarContexto({ empresaId: "e1", usuarioId: "uA", escopo: { restrito: false, tecnicoId: null } }, "a1");
    const id = randomUUID();
    const r: any = await cadastrarEquipamentoEmCampo(ctx, { id, tipo: "AR_CONDICIONADO_SPLIT", qrLido: "https://app.exemplo/qr/tok-q2" } as any);
    expect(r.ok).toBe(true);
    expect(r.dados.qr).not.toBe("QR-2");
    expect(r.dados.aviso).toContain("a etiqueta QR-2 foi cancelada e não vale mais");
    expect(await qr("q2")).toMatchObject({ equipamentoId: null, ativo: false });
    expect((await prisma.qrcode.findFirst({ where: { equipamentoId: id } })).codigo).toBe(r.dados.qr);
  });

  /* ───────── selecionar todos do filtro e exportar ───────── */
  it("'todos do filtro': o mesmo filtro da tela — sem status, canceladas ficam de fora; 'Canceladas' só elas; presa à empresa", async () => {
    await massa("cancelar", ["q2"], { motivo: "Perdida" });
    const ids = async (filtro: string) => (await chamar("acoes-massa", "POST", { entidade: "qrcodes", acao: "ids-do-filtro", filtro })).json;
    expect((await ids("")).ids.sort()).toEqual(["q1", "q3"]);
    expect(await ids("status=cancelado")).toEqual({ ids: ["q2"], total: 1 });
    expect((await ids("status=inativo&vinculo=vinculado")).ids).toEqual(["q3"]);
    expect((await ids("q=uti")).ids).toEqual(["q1"]); // pesquisa pelo nome do equipamento, como a tela
    expect((await ids("empresaId=e2")).ids).not.toContain("q9");
  });

  it("exportar: CSV com situação, motivo, quem e quando (canceladas com o equipamento que tinham)", async () => {
    logar(montarPermissoes({ qrcodes: ["visualizar", "gerenciar"], relatorios: ["exportar"] }));
    await massa("cancelar", ["q1"], { motivo: "Arrancada" });
    const r = await massa("exportar", ["q1", "q2", "q9"]);
    expect(r.status).toBe(200);
    const linhas = r.texto.replace(/^﻿/, "").trim().split("\r\n");
    expect(linhas[0]).toBe("Código;Equipamento;Local;Situação;Motivo;Quem;Quando;Criada em");
    expect(linhas).toHaveLength(3); // a da outra empresa não vem
    expect(linhas.find((l) => l.startsWith("QR-1;"))).toMatch(/^QR-1;Split UTI 1 · Daikin FTXS;;Cancelada;Arrancada;Ana Gestora;\d\d\/\d\d\/\d{4};/);
  });

  it("administrador (todas as permissões) faz tudo; o resultado traz o código da etiqueta em cada item", async () => {
    logar(permissoesTotais());
    const r = await massa("cancelar", ["q1", "q2"], { motivo: "Lote danificado na umidade" });
    expect(r.json.resultados.map((x: any) => [x.rotulo, x.ok])).toEqual([["QR-1", true], ["QR-2", true]]);
  });
});
