/**
 * Importação "Etiquetas QR dos equipamentos" com as ROTAS reais e o Prisma real num PostgreSQL real (schema
 * descartável). Dados fictícios. Prova:
 *  - prévia sem gravar; token de OUTRA empresa: a mesma mensagem de quando é desta, sem dizer de quem é;
 *  - gravar em lotes de até 100: número do contador (QR-n), UUID em minúsculas, já no equipamento, num só lote;
 *    reenviar não duplica; a leitura do link antigo abre o equipamento; só a empresa da sessão;
 *  - disputa no meio do caminho: a linha perdida fica com o motivo e as outras entram;
 *  - desfazer: tira só as etiquetas do lote que ninguém mudou; permissão e módulos.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { gerarXlsx } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_import_etiquetas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// O que acontece no banco depois da análise e antes de gravar (a disputa)
const antesDeNumerar = vi.hoisted(() => ({ fazer: null as null | (() => Promise<unknown>) }));
vi.mock("@/lib/numeracao-server", async (original) => {
  const m = await original<typeof import("@/lib/numeracao-server")>();
  return { ...m, reservarNumeros: async (...a: Parameters<typeof m.reservarNumeros>) => { const f = antesDeNumerar.fazer; antesDeNumerar.fazer = null; await f?.(); return m.reservarNumeros(...a); } };
});
vi.setConfig({ testTimeout: 90_000 });

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => { sessao.atual = { user: { id: "u1", name: "Zé", email: "ze@x.com", empresaId, role: "OPERADOR", permissoes } }; };
const U = (n: number) => `0a1b2c3d-1111-4222-8333-${String(n).padStart(12, "0")}`;
const LINK = (n: number) => `https://etiquetas.exemplo.test/publico/#/${U(n)}`;
const CAB = ["Número de Série", "Tag de identificação", "Url da Imagem", "QR Code"];
const arquivo = (abas: Record<string, string[][]>) => new File([new Uint8Array(gerarXlsx(Object.entries(abas).map(([nome, linhas]) => ({ nome, linhas: [CAB, ...linhas] }))))], "exportada.xlsx");

async function importar(f: File, etapa: "previa" | "gravar", linhas?: number[], loteId?: string) {
  const fd = new FormData();
  fd.append("arquivo", f); fd.append("etapa", etapa);
  if (linhas) fd.append("linhas", JSON.stringify(linhas));
  if (loteId) fd.append("loteId", loteId);
  const { POST } = await import("@/app/api/importacao/etiquetas-equipamentos/route");
  const res = await POST(new NextRequest("http://localhost/api/importacao/etiquetas-equipamentos", { method: "POST", body: fd }));
  return { status: res.status, json: (await res.json()) as any };
}
async function lote(id: string, desfazer = false) {
  const p = { params: Promise.resolve({ id }) };
  const res: Response = desfazer
    ? await (await import("@/app/api/importacao/lotes/[id]/desfazer/route")).POST(new Request("http://localhost/x", { method: "POST" }), p)
    : await (await import("@/app/api/importacao/lotes/[id]/route")).GET(new Request("http://localhost/x"), p);
  return { status: res.status, json: (await res.json()) as any };
}

describe.skipIf(!URL_PG)("importação de etiquetas QR dos equipamentos (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;
  const etiquetaDe = (equipamentoId: string) => prisma.qrcode.findUnique({ where: { equipamentoId } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(async () => {
    for (const m of ["importacaoLote", "qrcode", "numeracao", "equipamento", "unidade", "cliente", "empresaModulo", "usuario", "empresa"]) await prisma[m].deleteMany({});
    esquecerModulos();
    logar();
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Teste", cnpj: "1", email: "e@x.com" }, { id: "e2", nome: "Empresa Sigilosa", cnpj: "2", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Zé", email: "ze@x.com", senha: "x", role: "OPERADOR" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11" }, { id: "c9", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "33" }] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "un9", empresaId: "e2", clienteId: "c9", nome: "Sede" }] });
    const equip = (id: string, numeroSerie: string | null, o = {}) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX", numeroSerie, ...o });
    await prisma.equipamento.createMany({ data: [
      equip("eqA", "9000-01"), equip("eqB", "9.000 01"), equip("eqC", null, { patrimonio: "TAG 7" }), equip("eqD", "NS-4"), equip("eqE", "NS-5"), equip("eqF", "NS-6"),
      equip("eqZ", "9000-01", { empresaId: "e2", unidadeId: "un9" }),
    ] });
    await prisma.qrcode.createMany({ data: [
      { id: "q1", empresaId: "e1", codigo: "QR-41", equipamentoId: "eqD" },
      { id: "q2", empresaId: "e1", codigo: "QR-12", tokenPublico: U(50) },
      { id: "q9", empresaId: "e2", codigo: "QR-900", equipamentoId: "eqZ", tokenPublico: U(60) },
    ] });
  });

  // Split: linhas 2 a 6 do arquivo; Cassete: 6 linhas depois (o cabeçalho e as 5 da primeira), 8 a 10
  const PLANILHA = () => arquivo({
    Split: [["9000-01", "", "", LINK(1).toUpperCase()], ["9.000 01", "", "", LINK(2)], ["NS-4", "", "", LINK(4)], ["NS-5", "", "", LINK(50)], ["NS-6", "", "", LINK(60)]],
    Cassete: [["", "TAG-7", "", LINK(7)], ["NAO-TEM", "", "", LINK(8)], ["NS-5", "", "", ""]],
  });

  it("prévia: as situações sem gravar nada, e o token de outra empresa não aparece como de outra empresa", async () => {
    const r = await importar(PLANILHA(), "previa");
    expect(r.status).toBe(200);
    expect(r.json.analise.linhas.map((l: any) => `${l.linha}:${l.situacao}:${l.equipamentoId ?? ""}`)).toEqual(["2:achado:eqA", "3:achado:eqB", "4:ja_tem:eqD", "5:em_uso:eqE", "6:em_uso:eqF", "8:achado:eqC", "9:nao_achado:"]);
    expect(r.json.analise.puladas).toBe(1);
    const [daqui, deFora] = [5, 6].map((n) => r.json.analise.linhas.find((l: any) => l.linha === n));
    expect(deFora.motivo).toBe(daqui.motivo);
    expect(JSON.stringify(r.json)).not.toMatch(/Sigilosa|QR-900|"e2"|eqZ/);
    expect([await prisma.qrcode.count(), await prisma.importacaoLote.count()]).toEqual([3, 0]);
  });

  it("grava pelo contador, em minúsculas e já no equipamento; reenviar não duplica; o QR antigo abre o equipamento", async () => {
    const g1 = await importar(PLANILHA(), "gravar", [2, 3]);
    expect(g1.json.resultados).toEqual([{ linha: 2, ok: true }, { linha: 3, ok: true }]);
    const g2 = await importar(PLANILHA(), "gravar", [8, 4, 6, 99], g1.json.loteId);
    expect(g2.json.loteId).toBe(g1.json.loteId);
    expect(g2.json.resultados.map((r: any) => [r.linha, r.ok])).toEqual([[4, false], [6, false], [8, true], [99, false]]);
    expect(await etiquetaDe("eqA")).toMatchObject({ empresaId: "e1", codigo: "QR-42", tokenPublico: U(1), ativo: true });
    expect([await etiquetaDe("eqB"), await etiquetaDe("eqC")].map((q: any) => [q.codigo, q.tokenPublico])).toEqual([["QR-43", U(2)], ["QR-44", U(7)]]);
    expect((await etiquetaDe("eqD")).codigo).toBe("QR-41");
    expect((await etiquetaDe("eqZ")).tokenPublico).toBe(U(60));
    expect(await prisma.importacaoLote.findMany({ select: { entidade: true, criados: true, comErro: true, usuarioId: true } })).toEqual([{ entidade: "etiquetasEquipamentos", criados: 3, comErro: 3, usuarioId: "u1" }]);
    // A resposta se perdeu e a tela manda de novo, com ou sem o lote: conta como feita, sem etiqueta nova
    for (const id of [g1.json.loteId, undefined]) expect((await importar(PLANILHA(), "gravar", [2, 3], id)).json.resultados).toEqual(g1.json.resultados);
    expect([await prisma.qrcode.count(), await prisma.importacaoLote.count()]).toEqual([6, 1]);
    const { gerarQrCodeEquipamento } = await import("@/lib/qrcode-server");
    expect((await gerarQrCodeEquipamento("e1", "eqF")).codigo).toBe("QR-45");

    const { GET } = await import("@/app/api/tecnico/equipamentos/qr/route");
    const ficha = await GET(new NextRequest(`http://localhost/api/tecnico/equipamentos/qr?valor=${encodeURIComponent(LINK(2))}`));
    expect((await ficha.json()).equipamento.id).toBe("eqB");
  });

  it("100 por vez; pedido inválido ou lote de outra importação: 400", async () => {
    await prisma.equipamento.createMany({ data: Array.from({ length: 120 }, (_, i) => ({ id: `m${i}`, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", numeroSerie: `MASSA ${i}` })) });
    const f = () => arquivo({ Split: Array.from({ length: 120 }, (_, i) => [`MASSA ${i}`, "", "", U(1000 + i)]) });
    const todas = Array.from({ length: 120 }, (_, i) => i + 2);
    expect((await importar(f(), "gravar", todas.slice(0, 101))).status).toBe(400);
    expect((await importar(f(), "gravar", [])).status).toBe(400);
    const g = await importar(f(), "gravar", todas.slice(0, 100));
    await importar(f(), "gravar", todas.slice(100), g.json.loteId);
    expect(await prisma.qrcode.count({ where: { equipamentoId: { startsWith: "m" } } })).toBe(120);
    expect((await prisma.importacaoLote.findFirst({})).criados).toBe(120);
    expect((await importar(f(), "gravar", [2], "nao-existe")).json.erro).toMatch(/não encontrada/);
  });

  it("disputa: o banco decide, a linha perdida diz o motivo e as outras entram", async () => {
    // Entre a análise e a gravação, alguém põe etiqueta no eqA e outra empresa fica com o UUID do eqB
    antesDeNumerar.fazer = () => prisma.qrcode.createMany({ data: [{ empresaId: "e1", codigo: "QR-1", equipamentoId: "eqA" }, { empresaId: "e2", codigo: "QR-2", tokenPublico: U(2) }] });
    const g = await importar(PLANILHA(), "gravar", [2, 3, 8]);
    expect(g.json.resultados.map((r: any) => r.ok)).toEqual([false, false, true]);
    expect(g.json.resultados[0].erro).toBe(g.json.resultados[1].erro);
    expect((await etiquetaDe("eqC")).tokenPublico).toBe(U(7));
    expect(await etiquetaDe("eqB")).toBeNull();
  });

  it("desfazer tira só as do lote que ninguém mudou, libera o UUID e aparece na lista de importações", async () => {
    const { json: { loteId } } = await importar(PLANILHA(), "gravar", [2, 3, 8]);
    // A do eqB foi solta e posta no eqE; a do eqC, inativada
    await prisma.qrcode.update({ where: { equipamentoId: "eqB" }, data: { equipamentoId: "eqE" } });
    const { inativarQrcode } = await import("@/lib/qrcodes/regras");
    await inativarQrcode((await etiquetaDe("eqC")).id, { empresaId: "e1", usuarioId: "u1", usuarioNome: "Zé", motivo: "Ilegível" } as any);
    const p = await lote(loteId);
    expect(p.json.apagar.map((i: any) => i.rotulo)).toEqual(["QR-42 de Daikin FTX (série 9000-01)"]);
    expect(p.json.ficam.map((i: any) => i.motivos[0]).sort()).toEqual(["alterada depois desta importação", "inativada depois desta importação"]);
    const { listarLotes } = await import("@/lib/importacao/lotes");
    expect((await listarLotes("e1")).map((l: any) => [l.entidade, l.arquivo, l.criados])).toEqual([["etiquetasEquipamentos", "exportada.xlsx", 3]]);
    logar(permissoesTotais(), "e2");
    expect((await lote(loteId)).status).toBe(404);
    expect((await lote(loteId, true)).status).toBe(404);
    logar();
    expect((await lote(loteId, true)).json).toMatchObject({ ok: true, apagados: 1 });
    expect(await etiquetaDe("eqA")).toBeNull();
    expect([(await etiquetaDe("eqE")).tokenPublico, (await etiquetaDe("eqD")).codigo]).toEqual([U(2), "QR-41"]);
    expect((await importar(PLANILHA(), "gravar", [2], loteId)).json.erro).toMatch(/desfeita/);
    expect((await importar(PLANILHA(), "gravar", [2])).json.resultados).toEqual([{ linha: 2, ok: true }]);
  });

  it("permissão de editar equipamentos, com os módulos Equipamentos e QR Codes ligados; idem para desfazer", async () => {
    logar(montarPermissoes({ equipamentos: ["visualizar"], qrcodes: ["gerenciar"] }));
    expect((await importar(PLANILHA(), "previa")).status).toBe(403);
    logar(montarPermissoes({ equipamentos: ["visualizar", "editar"] }));
    const g = await importar(PLANILHA(), "gravar", [2]);
    expect(g.status).toBe(200);
    logar(montarPermissoes({ configuracoes: ["gerenciar"], equipamentos: ["visualizar"] }));
    expect((await lote(g.json.loteId)).json).toMatchObject({ apagar: [], ficam: [{ motivos: ["sem permissão para editar equipamentos"] }] });
    logar();
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "qrcodes", ativo: false } }); esquecerModulos();
    expect((await importar(PLANILHA(), "previa")).json).toMatchObject({ modulo: "qrcodes" });
    const { GET } = await import("@/app/api/importacao/etiquetas-equipamentos/modelo/route");
    expect((await GET(new NextRequest("http://localhost/x"))).status).toBe(403);
  });

  it("app do colaborador: não importa nem baixa o modelo, mesmo com Editar equipamentos; o escritório segue", async () => {
    const permissoes = montarPermissoes({ ordens: ["visualizar"], equipamentos: ["visualizar", "editar"] });
    const { GET } = await import("@/app/api/importacao/etiquetas-equipamentos/modelo/route");
    const modelo = async () => (await GET(new NextRequest("http://localhost/x"))).status;
    logar(permissoes);
    expect([(await importar(PLANILHA(), "previa")).status, await modelo()]).toEqual([200, 200]);
    sessao.atual.user.role = "TECNICO";
    expect([(await importar(PLANILHA(), "previa")).status, await modelo()]).toEqual([403, 403]);
  });
});
