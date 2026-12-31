/**
 * DOCUMENTOS EM LOTE nas rotas de verdade, sobre PostgreSQL de verdade.
 *  - só vai modelo que pede assinatura, sem lista de itens, não disciplinar e sem campo desconhecido;
 *  - recebe quem é da empresa da sessão, está ativo e tem os dados que o modelo usa; os outros ficam de fora com o motivo;
 *  - cada pessoa tem o próprio texto e o próprio link, e assina com a mesma prova; o mesmo clique não cria dois envios;
 *  - o e-mail vai a quem falta, renova o link vencido e não repete em seguida; o assinado nunca muda;
 *  - permissão, módulo desligado, aviso ao RH e isolamento por empresa. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { montarPermissoes } from "@/lib/permissoes";
import { MSG_LOTE_INDISPONIVEL, MSG_LOTE_MAX, MSG_LOTE_NAO_ENCONTRADO, MSG_LOTE_NINGUEM, MSG_LOTE_VAZIO } from "@/lib/documentos/lote";
import { PNG } from "./assinatura-reforcada-util";
import { URL_PG, bancoDeTeste, chamarRota, desligar, logarComo, religarTudo } from "../util/modulos-pg";

const AGORA = new Date("2026-11-16T12:00:00.000Z"), DIA = 24 * 60 * 60_000;
const sessao = vi.hoisted(() => ({ atual: null as any }));
const depois = vi.hoisted(() => ({ fila: [] as (() => Promise<unknown>)[] }));
const correio = vi.hoisted(() => ({ ativo: true, falha: "" as string, enviados: [] as any[] }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (f: () => Promise<unknown>) => { depois.fila.push(f); } }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// O e-mail é falso: registra o que sairia, com o mesmo registro que o envio de verdade grava
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<typeof import("@/lib/email")>()),
  emailConfigAtiva: vi.fn(async () => correio.ativo),
  enviarEmail: vi.fn(async (empresaId: string, p: any) => {
    const ok = p.para !== correio.falha;
    correio.enviados.push({ empresaId, ...p });
    const { prisma } = await import("@/lib/prisma");
    await prisma.emailLog.create({ data: { empresaId, para: p.para, assunto: p.tipo, referenciaId: p.referenciaId, referenciaTipo: p.referenciaTipo, status: ok ? "ENVIADO" : "ERRO", enviadoEm: new Date() } });
    return ok ? { ok: true } : { ok: false, erro: "falhou" };
  }) }));

const banco = bancoDeTeste("teste_lote");
const CHAVE = "clique-0001", TODOS = ["t1", "t2", "t3", "t4"], VALORES = { vigenciaEm: "2026-12-01", alteracao: "Jornada de 44 horas" };
const pedido = (extra: object = {}) => ({ modeloId: "mA", valores: VALORES, colaboradorIds: TODOS, ...extra });
const previa = (extra: object = {}) => chamarRota("documentos-em-lote/previa", "POST", pedido(extra));
const criar = (extra: object = {}) => chamarRota("documentos-em-lote", "POST", pedido({ chave: CHAVE, ...extra }));
const email = (id: string, ids: string[]) => chamarRota("documentos-em-lote/[id]/email", "POST", { ids }, { id });
const erro = (r: { status: number; json: any }) => `${r.status} ${r.json?.erro ?? ""}`;

describe.skipIf(!URL_PG)("Documentos em lote (PostgreSQL real)", () => {
  let prisma: any;
  const docs = (loteId?: string) => prisma.documentoEmitido.findMany({ where: loteId ? { loteId } : {}, orderBy: { colaboradorId: "asc" } });
  const detalhe = async (id: string, empresaId = "e1") => (await import("@/lib/documentos/lote-server")).detalheDoLote(id, empresaId);

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Modelo Ltda", nomeFantasia: "Clima Modelo", cnpj: "1", email: "c@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.perfilAcesso.create({ data: { id: "pDoc", empresaId: "e1", nome: "Documentos", permissoes: montarPermissoes({ documentos: ["criar"] }) } });
    await prisma.usuario.createMany({ data: [{ id: "uAdmin", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" }, { id: "uD", empresaId: "e1", nome: "Davi", email: "davi@x.com", senha: "x", role: "OPERADOR", perfilAcessoId: "pDoc" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x", role: "ADMIN" }] });
    await prisma.cargo.create({ data: { id: "c1", empresaId: "e1", nome: "Técnico" } });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
    depois.fila = []; Object.assign(correio, { ativo: true, falha: "", enviados: [] });
    for (const m of ["pushEnvio", "emailLog", "documentoEmitido", "documentoLote", "colaboradorDocumento", "documentoModelo", "admissao", "admissaoConfig", "tecnico"]) await prisma[m].deleteMany({});
    const t = (id: string, nome: string, extra: object = {}) => ({ id, empresaId: "e1", nome, cpf: `0000000000${id.slice(1)}`, telefone: "11900000000", email: `${id}@exemplo.com`, cargoId: "c1", salario: 2500, ...extra });
    await prisma.tecnico.createMany({ data: [
      t("t1", "Bruno Exemplo"), t("t2", "Carla Exemplo", { email: null }), t("t3", "Diego Exemplo", { cpf: "" }), t("t4", "Elisa Exemplo", { salario: null }),
      t("t5", "Fabio Inativo", { ativo: false }), { ...t("t6", "De Outra Empresa"), empresaId: "e2", cargoId: null }] });
    const m = (id: string, nome: string, extra: object = {}) => ({ id, empresaId: "e1", nome, tipo: "ADITIVO", exigeAssinatura: true, texto: "CLÁUSULA 1 - MUDANÇA\n{{nome}}, salário de {{salario}}. A partir de {{vigenciaEm}}: {{alteracao}}. Antes: {{valorAnterior}}.\n\nCLÁUSULA 2 - FIM\nO contrato segue igual.", ...extra });
    await prisma.documentoModelo.createMany({ data: [
      m("mA", "Aditivo de jornada"), m("mI", "Ficha de EPI", { tipo: "EPI", temItens: true }), m("mD", "Advertência", { tipo: "ADVERTENCIA" }), m("mS", "Sem assinatura", { exigeAssinatura: false }),
      m("mN", "Inativo", { ativo: false }), m("mC", "Campo errado", { texto: "{{nome}} {{sobrenome}}" }), { ...m("mX", "De outra"), empresaId: "e2" }] });
    await prisma.admissaoConfig.createMany({ data: ["e1", "e2"].map((empresaId) => ({ empresaId, contratoModelo: "", assinaturaReforcada: true, representanteNome: "Paulo Modelo", representanteCargo: "Diretor" })) });
    logarComo(sessao);
    await religarTudo(prisma);
  });

  it("a prévia diz quem recebe e quem fica de fora, com o motivo, e não grava nada", async () => {
    const r = await previa();
    expect(r.status).toBe(200);
    expect(r.json.prontos).toEqual([{ id: "t1", nome: "Bruno Exemplo", temEmail: true }, { id: "t2", nome: "Carla Exemplo", temEmail: false }]);
    expect(r.json.fora).toEqual([{ id: "t3", nome: "Diego Exemplo", motivo: "Sem CPF no cadastro" }, { id: "t4", nome: "Elisa Exemplo", motivo: "Falta no cadastro: Salário" }]);
    expect(r.json.exemplo.texto).toContain("A partir de 01/12/2026: Jornada de 44 horas. Antes: .");
    expect(r.json.exemplo.texto).not.toContain("{{");
    expect(await prisma.documentoEmitido.count() + await prisma.documentoLote.count()).toBe(0);
  });

  it("recusa modelo que não vai em lote, campo em branco e gente que não pode receber", async () => {
    const motivo = { mI: "Pede lista de itens", mD: "Documento disciplinar", mS: "Não pede assinatura", mC: "Campo desconhecido: {{sobrenome}}" };
    for (const [modeloId, m] of Object.entries(motivo)) expect(erro(await criar({ modeloId })), modeloId).toBe(`409 Modelo indisponível para envio em lote: ${m}.`);
    expect((await criar({ modeloId: "mN" })).status).toBe(409);
    expect((await criar({ modeloId: "mX" })).status).toBe(404);
    expect(erro(await criar({ valores: {} }))).toBe("400 Preencha: A partir de, O que muda.");
    expect(erro(await criar({ colaboradorIds: [] }))).toBe(`400 ${MSG_LOTE_VAZIO}`);
    expect(erro(await criar({ colaboradorIds: Array.from({ length: 201 }, (_, i) => `x${i}`) }))).toBe(`400 ${MSG_LOTE_MAX}`);
    // Inativo, de outra empresa ou inexistente: nada é criado, nem para os que poderiam
    for (const id of ["t5", "t6", "nada"]) expect(erro(await criar({ colaboradorIds: ["t1", id] })), id).toBe(`409 ${MSG_LOTE_INDISPONIVEL}`);
    expect(erro(await criar({ colaboradorIds: ["t3"] }))).toBe(`409 ${MSG_LOTE_NINGUEM}`);
    expect((await criar({ chave: "" })).status).toBe(400);
    await prisma.admissaoConfig.updateMany({ data: { assinaturaReforcada: false } });
    expect((await criar()).status).toBe(409);
    expect(await prisma.documentoEmitido.count() + await prisma.documentoLote.count()).toBe(0);
  });

  it("cada pessoa recebe o próprio texto e link; o mesmo clique não cria outro envio", async () => {
    const [a, b] = await Promise.all([criar(), criar()]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(b.json.id).toBe(a.json.id);
    expect((await criar()).json.id).toBe(a.json.id);
    const d = await docs();
    expect(d.map((x: any) => [x.colaboradorId, x.loteId, x.titulo, x.criadoPorId])).toEqual([["t1", a.json.id, "Aditivo de jornada", "uAdmin"], ["t2", a.json.id, "Aditivo de jornada", "uAdmin"]]);
    expect(d[0].texto).toContain("Bruno Exemplo, salário de");
    expect(d[1].texto).toContain("Carla Exemplo");
    expect(new Set(d.map((x: any) => x.linkToken)).size).toBe(2);
    expect(d[0].linkExpiraEm.getTime()).toBe(AGORA.getTime() + 7 * DIA);
    expect(d[0].valores).toMatchObject(VALORES);
    expect(correio.enviados).toEqual([]); // criar não manda e-mail
    // Mudar o modelo depois não muda o que foi enviado
    await prisma.documentoModelo.update({ where: { id: "mA" }, data: { texto: "Outro", nome: "Outro" } });
    expect((await docs()).map((x: any) => [x.texto, x.titulo])).toEqual(d.map((x: any) => [x.texto, x.titulo]));
  });

  it("o primeiro clique termina enquanto o segundo confere: o segundo devolve o mesmo envio, sem erro", async () => {
    const lotes = prisma.documentoLote, procurar = lotes.findUnique;
    let primeiro: any;
    // O segundo clique procura o envio e não acha; antes de ele seguir, o primeiro grava tudo
    lotes.findUnique = (async (args: any) => {
      lotes.findUnique = procurar;
      const nada = await procurar(args);
      primeiro = await criar();
      return nada;
    }) as any;
    try {
      const segundo = await criar();
      expect([primeiro.status, segundo.status]).toEqual([201, 201]);
      expect(segundo.json.id).toBe(primeiro.json.id);
    } finally { lotes.findUnique = procurar; }
    expect(await docs()).toHaveLength(2);
    // Outro clique, com outra chave: ninguém mais pode receber, e a recusa continua
    expect(erro(await criar({ chave: "clique-0002" }))).toBe(`409 ${MSG_LOTE_NINGUEM}`);
  });

  it("quem já tem o mesmo documento por assinar fica de fora; com outros valores, recebe", async () => {
    await criar({ colaboradorIds: ["t1"] });
    expect((await previa()).json.fora).toContainEqual({ id: "t1", nome: "Bruno Exemplo", motivo: "Já tem este documento por assinar" });
    expect((await previa({ valores: { ...VALORES, alteracao: "Função de líder" } })).json.prontos.map((p: any) => p.id)).toEqual(["t1", "t2"]);
    await prisma.documentoEmitido.updateMany({ data: { canceladoEm: AGORA } });
    expect((await previa()).json.prontos.map((p: any) => p.id)).toEqual(["t1", "t2"]);
  });

  it("o e-mail leva o link a quem falta, não repete em seguida e renova o vencido", async () => {
    const { id } = (await criar()).json, [d1, d2] = await docs();
    expect((await chamarRota("documentos-em-lote/[id]/email", "GET", undefined, { id })).json.ids).toEqual([d1.id]);
    const r = await email(id, [d1.id, d2.id]);
    expect(r.json.envios).toEqual([{ id: d1.id, ok: true, erro: null }, { id: d2.id, ok: false, erro: "Colaborador sem e-mail no cadastro" }]);
    expect(correio.enviados).toHaveLength(1);
    expect(correio.enviados[0]).toMatchObject({ empresaId: "e1", tipo: "DOCUMENTO_ASSINAR", para: "t1@exemplo.com", variaveis: { colaborador_nome: "Bruno Exemplo", link_documento: `http://localhost/assinar-documento/${d1.linkToken}`, validade_link: "23/11/2026" } });
    await email(id, [d1.id]);
    expect(correio.enviados).toHaveLength(1);
    expect((await detalhe(id))!.documentos.map((d) => [d.nome, d.situacao, d.linkVale, !!d.emailEm, d.temEmail])).toEqual([["Bruno Exemplo", "FALTA", true, true, true], ["Carla Exemplo", "FALTA", true, false, false]]);

    vi.setSystemTime(new Date(AGORA.getTime() + 8 * DIA));
    expect((await detalhe(id))!.documentos.every((d) => !d.linkVale)).toBe(true);
    correio.falha = "t1@exemplo.com";
    expect((await email(id, [d1.id])).json.envios).toEqual([{ id: d1.id, ok: false, erro: "falhou" }]);
    const novo = (await docs())[0];
    expect(novo.linkToken).not.toBe(d1.linkToken);
    expect((await detalhe(id))!.documentos[0]).toMatchObject({ emailErro: "Falha no envio", linkVale: true });

    correio.ativo = false;
    expect((await email(id, [d1.id])).status).toBe(409);
  });

  it("assinado pelo link sai de quem falta, avisa o RH com o envio e não recebe mais e-mail", async () => {
    const { id } = (await criar()).json, [d1] = await docs(), { assinarNoLink, leituraNoLink, vistoNoLink } = await import("@/lib/documentos/documentos-server") as any;
    const cpf = "00000000001", leitura = (await leituraNoLink(d1.linkToken, cpf)).leitura;
    for (const p of leitura.partes) await vistoNoLink(d1.linkToken, cpf, p);
    await assinarNoLink(d1.linkToken, cpf, { nome: "Bruno Exemplo", selfie: PNG, desenho: PNG, hash: leitura.hash, localizacao: null });
    while (depois.fila.length) await depois.fila.shift()!();
    const l = (await detalhe(id))!;
    expect([l.total, l.assinados, l.documentos.map((d) => `${d.nome}:${d.situacao}`)]).toEqual([2, 1, ["Carla Exemplo:FALTA", "Bruno Exemplo:ASSINADO"]]);
    const avisos = await prisma.pushEnvio.findMany({ where: { titulo: { contains: "Aditivo de jornada" } } });
    expect(avisos.map((a: any) => a.usuarioId).sort()).toEqual(["uAdmin", "uD"]);
    expect(avisos.every((a: any) => a.url === `/documentos-em-lote/${id}`)).toBe(true);
    const antes = await prisma.documentoEmitido.findUnique({ where: { id: d1.id }, include: { prova: true } });
    expect((await email(id, [d1.id])).json.envios).toEqual([]);
    expect(await prisma.documentoEmitido.findUnique({ where: { id: d1.id }, include: { prova: true } })).toEqual(antes);
    const { listarLotes } = await import("@/lib/documentos/lote-server");
    expect((await listarLotes("e1", { pagina: 1, porPagina: 25 })).lotes).toMatchObject([{ id, titulo: "Aditivo de jornada", total: 2, assinados: 1, criadoPor: "Ana" }]);
  });

  it("outra empresa, sem permissão ou com o módulo desligado, nada abre", async () => {
    const { id } = (await criar()).json, [d1] = await docs();
    logarComo(sessao, { id: "uB", empresaId: "e2" });
    expect(await detalhe(id, "e2")).toBeNull();
    expect((await (await import("@/lib/documentos/lote-server")).listarLotes("e2", { pagina: 1, porPagina: 25 })).total).toBe(0);
    expect(erro(await email(id, [d1.id]))).toBe(`404 ${MSG_LOTE_NAO_ENCONTRADO}`);
    expect((await chamarRota("documentos-em-lote/[id]/email", "GET", undefined, { id })).status).toBe(404);
    expect((await criar({ chave: "clique-0002" })).status).toBe(404); // o modelo é da e1
    // A mesma chave em outra empresa não devolve o envio da primeira
    expect(await prisma.documentoLote.count()).toBe(1);
    logarComo(sessao, { id: "uX", role: "OPERADOR", permissoes: montarPermissoes({ documentos: ["enviar"], equipes: ["visualizar", "gerenciar"] }) });
    for (const r of [await previa(), await criar(), await email(id, [d1.id])]) expect(r.status).toBe(403);
    logarComo(sessao);
    await desligar(prisma, "e1", "documentos");
    expect((await previa()).status).toBe(403);
    expect(correio.enviados).toEqual([]);
  });
});
