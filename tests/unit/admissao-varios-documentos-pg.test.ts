/**
 * VÁRIOS DOCUMENTOS NA MESMA ADMISSÃO nas rotas de verdade, sobre PostgreSQL de verdade.
 *  - sem lista, ou com a assinatura reforçada desligada, a admissão assina e admite como antes;
 *  - a configuração só aceita modelo e cargo da empresa da sessão, e o modelo em uso não é inativado nem estragado;
 *  - os documentos do cargo nascem com a assinatura do contrato, com a mesma prova; foto, desenho e localização valem para a
 *    sequência por um prazo, e os vistos são de cada documento;
 *  - o voluntário é recusado com registro, o obrigatório não; sem os obrigatórios não admite;
 *  - o prazo, o reenvio, o cancelamento, os avisos ao RH e o isolamento por empresa. Pula sem PG_TESTE_URL.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_FALTA_VISTO } from "@/lib/assinatura-reforcada/regras";
import { MSG_FILA_CARGOS, MSG_FILA_MODELO, MSG_MODELO_NA_FILA, MSG_OBRIGATORIO, MSG_PRAZO_DA_FILA, MSG_RECUSADO, MSG_SEQUENCIA_VENCEU } from "@/lib/admissao/fila";
import { formVazio } from "@/lib/admissao/admissao";
import { PNG } from "./assinatura-reforcada-util";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_fila_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-16T12:00:00.000Z");
const sessao = vi.hoisted(() => ({ atual: null as any }));
const depois = vi.hoisted(() => ({ fila: [] as (() => Promise<unknown>)[] }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (f: () => Promise<unknown>) => { depois.fila.push(f); } }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
/** O que o servidor deixou para depois da resposta (os avisos) */
const terminar = async () => { while (depois.fila.length) await depois.fila.shift()!(); };

const como = (op: { permissoes?: Permissoes; empresaId?: string; id?: string } = {}) => {
  sessao.atual = { user: { id: op.id ?? "uA", name: "Ana", email: "ana@x.com", empresaId: op.empresaId ?? "e1", empresaNome: "Empresa", role: "OPERADOR", permissoes: op.permissoes ?? permissoesTotais(), tecnicoId: null } };
};
const PUB = "api/publico/admissao/[token]", RH = "api/admissoes/[id]", DOC = "api/documentos-gerados/[id]";
async function chamar(rota: string, metodo: string, op: { id?: string; token?: string; corpo?: unknown; busca?: string; entidade?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${rota}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${op.busca ?? ""}`, { method: metodo, headers: { "Content-Type": "application/json", "user-agent": "Mozilla/5.0 (iPhone)", "x-forwarded-for": "200.1.2.3" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", token: op.token ?? "tok-1", entidade: op.entidade ?? "" }) });
  const pdf = (res.headers.get("Content-Type") ?? "").includes("pdf");
  return { status: res.status, json: pdf ? null : await res.json().catch(() => null), bytes: pdf ? new Uint8Array(await res.arrayBuffer()) : null };
}
const erro = async (r: ReturnType<typeof chamar>) => { const x = await r; return `${x.status} ${x.json?.erro ?? ""}`; };
const LOCAL = { latitude: -16.68, longitude: -49.26, precisao: 12 };
const envio = (hash: string, extra: object = {}) => ({ nome: "Marina Exemplo", selfie: PNG, desenho: PNG, hash, localizacao: LOCAL, ...extra });
const LISTA = [{ modeloId: "m1", cargoIds: null, obrigatorio: true }, { modeloId: "m2", cargoIds: ["c1"], obrigatorio: true }, { modeloId: "m3", cargoIds: null, obrigatorio: false }, { modeloId: "m4", cargoIds: ["c2"], obrigatorio: true }];

describe.skipIf(!URL_PG)("Vários documentos na mesma admissão (PostgreSQL real)", () => {
  let prisma: any;
  const config = (corpo: object) => chamar("api/admissoes/config", "PUT", { corpo });
  const admissao = (extra: object = {}) => prisma.admissao.create({ data: {
    empresaId: "e1", colaboradorId: "t1", token: "tok-1", situacao: "AGUARDANDO_ASSINATURA", etapa: "CONTRATO", expiraEm: new Date("2026-12-01"), consentimentoEm: AGORA, criadoPorId: "uA",
    rascunho: { ...formVazio(), nome: "Marina Exemplo", cpf: "52998224725" }, ...extra } });
  const abrir = async () => (await chamar(PUB, "GET")).json;
  const doc = (id: string, corpo?: object) => chamar(`${PUB}/assinaturas/[id]`, corpo ? "POST" : "GET", { id, corpo });
  const assinarContrato = async (extra: object = {}) => {
    const { leitura } = await abrir();
    for (const p of leitura.partes) await chamar(`${PUB}/visto`, "POST", { corpo: p });
    return chamar(`${PUB}/assinar`, "POST", { corpo: envio(leitura.hash, extra) });
  };
  const verTudo = async (id: string) => {
    const d = (await doc(id)).json;
    for (const p of d.leitura.partes) expect((await doc(id, { acao: "visto", ordem: p.ordem, hash: p.hash })).status).toBe(200);
    return d;
  };
  const assinarDoc = async (id: string) => { const d = await verTudo(id); return doc(id, { acao: "assinar", sequencia: true, hash: d.leitura.hash }); };
  const situacoes = (fila: any[]) => fila.map((i) => `${i.titulo}:${i.situacao}`);
  const avisos = async () => (await prisma.pushEnvio.findMany({ orderBy: { criadoEm: "asc" } })).map((p: any) => `${p.usuarioId} ${p.titulo} | ${p.corpo}`);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Modelo Refrigeração Ltda", nomeFantasia: "Clima Modelo", cnpj: "12.345.678/0001-90", email: "c@x.com", cidade: "Campinas", estado: "SP" },
      { id: "e2", nome: "Outra Climatização", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pRh", empresaId: "e1", nome: "RH", permissoes: montarPermissoes({ admissao: ["gerenciar"] }) },
      { id: "pDoc", empresaId: "e1", nome: "Documentos", permissoes: montarPermissoes({ documentos: ["criar"] }) },
      { id: "pOs", empresaId: "e1", nome: "Operação", permissoes: montarPermissoes({ ordens: ["visualizar"] }) }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "OPERADOR", perfilAcessoId: "pRh" }, { id: "uD", empresaId: "e1", nome: "Davi", email: "davi@x.com", senha: "x", role: "OPERADOR", perfilAcessoId: "pDoc" },
      { id: "uO", empresaId: "e1", nome: "Olga", email: "olga@x.com", senha: "x", role: "OPERADOR", perfilAcessoId: "pOs" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x", role: "ADMIN" }] });
    await prisma.cargo.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Técnico" }, { id: "c2", empresaId: "e1", nome: "Motorista" }, { id: "cX", empresaId: "e2", nome: "De outra" }] });
    await prisma.tecnico.createMany({ data: [{ id: "t1", empresaId: "e1", nome: "Marina Exemplo", cpf: "52998224725", telefone: "11988887777", cargoId: "c1" }] });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
    depois.fila = [];
    for (const m of ["pushEnvio", "tentativaAcesso", "documentoEmitido", "admissao", "colaboradorDocumento", "admissaoConfig", "documentoModelo"]) await prisma[m].deleteMany({});
    const m = (id: string, nome: string, extra: object = {}) => ({ id, empresaId: "e1", nome, tipo: "OUTRO", texto: `CLÁUSULA 1 - ${nome}\n{{nome}}, admissão por contrato de {{contratoEm}}.\n\nCLÁUSULA 2 - FIM\nPIS {{pis}}.`, exigeAssinatura: true, ...extra });
    await prisma.documentoModelo.createMany({ data: [
      m("m1", "Uso do celular", { tipo: "TERMO", texto: "CLÁUSULA 1 - ENTREGA\nEntregue em {{entregaEm}} a {{nome}}.\n\nCLÁUSULA 2 - PIS\nPIS: {{pis}}." }), m("m2", "Política de frota"), m("m3", "Uso de imagem"), m("m4", "Regras do motorista"),
      m("mA", "Aditivo", { tipo: "ADITIVO", texto: "Vigência {{vigenciaEm}}." }), m("mI", "Ficha de EPI", { tipo: "EPI", temItens: true }), m("mD", "Advertência", { tipo: "ADVERTENCIA" }), m("mS", "Sem assinatura", { exigeAssinatura: false }),
      { ...m("mX", "De outra empresa"), empresaId: "e2" }] });
    como();
    expect((await config({ contratoModelo: "CLÁUSULA 1 - DO OBJETO\n{{nome}} é contratada.\n\nCLÁUSULA 2 - DO SIGILO\nMantém sigilo.", assinaturaReforcada: true, representanteNome: "Paulo Modelo", representanteCargo: "Diretor" })).status).toBe(200);
  });

  it("sem lista, ou com a reforçada desligada, assina e admite como antes", async () => {
    const a = await admissao();
    expect((await abrir()).fila).toEqual([]);
    expect((await assinarContrato()).status).toBe(200);
    expect(await prisma.documentoEmitido.count()).toBe(0);
    expect((await chamar(RH, "GET", { id: a.id })).json.admissao.assinaturas).toEqual([]);
    // Ligar a lista depois não põe documento em quem já assinou
    await config({ documentosAssinar: LISTA });
    expect((await chamar(RH, "GET", { id: a.id })).json.admissao.assinaturas).toEqual([]);
    expect((await chamar(`${RH}/admitir`, "POST", { id: a.id })).status).toBe(200);

    await terminar();
    await prisma.admissao.deleteMany({});
    await config({ assinaturaReforcada: false });
    await admissao();
    expect((await abrir()).fila).toEqual([]);
    expect((await chamar(`${PUB}/assinar`, "POST", { corpo: { nome: "Marina Exemplo", selfie: PNG } })).status).toBe(200);
    expect(await prisma.documentoEmitido.count()).toBe(0);
    await terminar();
    expect((await avisos()).filter((x: string) => x.includes("Contrato assinado"))).toHaveLength(1); // só o da reforçada
  });

  it("a configuração oferece os modelos com o motivo do que não pode, e recusa o que não é da empresa", async () => {
    const { modelos, cargos } = (await chamar("api/admissoes/config", "GET")).json;
    expect(cargos.map((c: any) => c.id).sort()).toEqual(["c1", "c2"]);
    expect(Object.fromEntries(modelos.map((m: any) => [m.id, m.motivo]))).toEqual({ m1: null, m2: null, m3: null, m4: null, mA: "Pede “A partir de”", mI: "Pede lista de itens", mD: "Documento disciplinar", mS: "Não pede assinatura" });
    const um = (x: object) => erro(config({ documentosAssinar: [{ modeloId: "m1", cargoIds: null, obrigatorio: true, ...x }] }));
    for (const id of ["mX", "mA", "mI", "mD", "nada"]) expect(await um({ modeloId: id }), id).toBe(`400 ${MSG_FILA_MODELO}`);
    expect(await um({ cargoIds: [] })).toBe(`400 ${MSG_FILA_CARGOS}`);
    expect(await um({ cargoIds: ["cX"] })).toBe(`400 ${MSG_FILA_CARGOS}`); // cargo de outra empresa nunca vira "todos"
    expect((await config({ documentosAssinar: LISTA })).json.documentosAssinar).toEqual(LISTA);
  });

  it("o modelo e o cargo em uso não saem pelo cadastro", async () => {
    await config({ documentosAssinar: LISTA });
    const { CADASTROS } = await import("@/lib/cadastros/registro"), { editarCadastro, excluirCadastro } = await import("@/lib/cadastros/servidor"), { REGRAS } = await import("@/lib/cadastros/especificos");
    const ator = { id: "uA", nome: "Ana", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() } as any, def = CADASTROS["modelos-documento"];
    const m1 = await prisma.documentoModelo.findUnique({ where: { id: "m1" } });
    expect(await REGRAS["modelos-documento"]!.bloqueioAtivo!(m1, false, ator)).toBe(MSG_MODELO_NA_FILA);
    expect(await REGRAS["modelos-documento"]!.bloqueioAtivo!({ ...m1, id: "mA" }, false, ator)).toBeNull();
    expect(await editarCadastro(def, ator, "m1", { exigeAssinatura: false })).toMatchObject({ ok: false, status: 409, erro: `Não pede assinatura. ${MSG_MODELO_NA_FILA}` });
    expect(await editarCadastro(def, ator, "m1", { nome: "Uso do celular da empresa" })).toMatchObject({ ok: true });
    expect(await excluirCadastro("cargos", "c2", "e1", ator)).toMatchObject({ ok: false, status: 409 });
  });

  it("os documentos do cargo nascem com o contrato; a foto e o desenho valem para a sequência, e os vistos são de cada um", async () => {
    await config({ documentosAssinar: LISTA });
    const a = await admissao();
    expect(situacoes((await abrir()).fila)).toEqual(["Contrato de trabalho:PENDENTE", "Uso do celular:PENDENTE", "Política de frota:PENDENTE", "Uso de imagem:PENDENTE"]);
    const { fila } = (await assinarContrato()).json;
    expect(situacoes(fila)).toEqual(["Contrato de trabalho:ASSINADO", "Uso do celular:PENDENTE", "Política de frota:PENDENTE", "Uso de imagem:PENDENTE"]);
    const [, celular, frota, imagem] = fila;
    // Sem dado no cadastro, o campo some do texto; o dia da entrega é o de hoje
    const d = (await doc(celular.id)).json;
    expect(d).toMatchObject({ titulo: "Uso do celular", obrigatorio: true, sequencia: { nome: "Marina Exemplo" } });
    const texto = d.leitura.partes.map((p: any) => p.texto).join("");
    expect(texto).toContain("Entregue em 16/11/2026 a Marina Exemplo.");
    expect(texto).not.toMatch(/\{\{/);
    // A sequência não dispensa os vistos do documento
    expect(await erro(doc(celular.id, { acao: "assinar", sequencia: true, hash: d.leitura.hash }))).toBe(`409 ${MSG_FALTA_VISTO}`);
    vi.setSystemTime(new Date(AGORA.getTime() + 30 * 60_000));
    expect((await assinarDoc(celular.id)).status).toBe(200);
    const g = await prisma.documentoEmitido.findUnique({ where: { id: celular.id }, include: { prova: { include: { vistos: true } } } });
    expect(g).toMatchObject({ assinaturaNome: "Marina Exemplo", assinaturaIp: "200.1.2.3", admissaoId: a.id, criadoPorId: "uA", obrigatorio: true });
    expect(g.selfie).toBe(PNG); expect(g.documentoId).toBeTruthy();
    expect(g.prova).toMatchObject({ canal: "LINK", desenho: PNG, latitude: LOCAL.latitude, representanteNome: "Paulo Modelo" });
    expect(g.prova.sequenciaEm).toEqual(AGORA); expect(g.prova.localizacaoEm).toEqual(AGORA); expect(g.prova.vistos.map((v: any) => v.titulo)).toEqual(d.leitura.partes.map((p: any) => p.titulo));
    expect(g.assinaturaEm.getTime()).toBe(AGORA.getTime() + 30 * 60_000);
    const via = await textoDoPdf((await chamar(`${PUB}/assinaturas/[id]`, "GET", { id: celular.id, busca: "?via=1" })).bytes!);
    for (const t of [g.prova.hash, "Colhidos em 16/11/2026 09:00:00", "16/11/2026 09:30:00", "Paulo Modelo", "Rubrica: Marina Exemplo"]) expect(via, t).toContain(t);

    // Passadas 2 horas da coleta, pede de novo; e a nova coleta vale para os próximos
    vi.setSystemTime(new Date(AGORA.getTime() + 121 * 60_000));
    expect((await doc(frota.id)).json.sequencia).toBeNull();
    const f = await verTudo(frota.id);
    expect(await erro(doc(frota.id, { acao: "assinar", sequencia: true, hash: f.leitura.hash }))).toBe(`409 ${MSG_SEQUENCIA_VENCEU}`);
    expect((await doc(frota.id, { acao: "assinar", ...envio(f.leitura.hash, { localizacao: null }) })).status).toBe(200);
    expect((await prisma.assinaturaProva.findFirst({ where: { documentoEmitidoId: frota.id } })).sequenciaEm).toBeNull();
    expect((await assinarDoc(imagem.id)).status).toBe(200);
    expect(await prisma.assinaturaProva.findFirst({ where: { documentoEmitidoId: imagem.id } })).toMatchObject({ latitude: null, localizacaoEm: null });
  });

  it("dois toques assinam uma vez; o voluntário é recusado com registro e não volta; o obrigatório não é recusado", async () => {
    await config({ documentosAssinar: LISTA });
    await admissao();
    const [, celular, , imagem] = (await assinarContrato()).json.fila;
    const d = await verTudo(celular.id), corpo = { acao: "assinar", sequencia: true, hash: d.leitura.hash };
    expect((await Promise.all([doc(celular.id, corpo), doc(celular.id, corpo)])).map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await doc(imagem.id, { acao: "outra" })).status).toBe(400);
    const frota = (await abrir()).fila[2];
    expect(await erro(doc(frota.id, { acao: "recusar" }))).toBe(`409 ${MSG_OBRIGATORIO}`);
    const r = await doc(imagem.id, { acao: "recusar", motivo: "  Prefiro não autorizar.  " });
    expect(r.json.fila[3]).toMatchObject({ situacao: "RECUSADO", motivo: "Prefiro não autorizar." });
    const g = await prisma.documentoEmitido.findUnique({ where: { id: imagem.id } });
    expect(g).toMatchObject({ recusaIp: "200.1.2.3", recusaUserAgent: "Mozilla/5.0 (iPhone)", assinaturaEm: null }); expect(g.recusadoEm).toEqual(AGORA);
    // Recusado: nem o link, nem a ficha, nem um link próprio assinam depois
    expect(await erro(doc(imagem.id, { acao: "assinar", sequencia: true, hash: "x" }))).toBe(`409 ${MSG_RECUSADO}`);
    expect(await erro(chamar(`${DOC}/assinar`, "POST", { id: imagem.id, corpo: envio("x") }))).toBe(`409 ${MSG_RECUSADO}`);
    expect((await chamar(`${DOC}/link`, "POST", { id: imagem.id })).status).toBe(409);
    const papel = await textoDoPdf((await chamar(`${DOC}/pdf`, "GET", { id: imagem.id })).bytes!);
    for (const t of ["RECUSADO PELO COLABORADOR", "Prefiro não autorizar.", "200.1.2.3"]) expect(papel).toContain(t);
    expect(papel).not.toContain("PRÉVIA");
  });

  it("só admite com o contrato e os obrigatórios assinados, e diz o que falta; o cancelado na ficha deixa de ser exigido", async () => {
    await config({ documentosAssinar: LISTA });
    const a = await admissao();
    const [, celular, frota] = (await assinarContrato()).json.fila;
    const admitir = () => chamar(`${RH}/admitir`, "POST", { id: a.id });
    expect(await erro(admitir())).toBe("409 Falta assinar: Uso do celular, Política de frota.");
    await assinarDoc(celular.id);
    expect(await erro(admitir())).toBe("409 Falta assinar: Política de frota.");
    const { admissoesDaEmpresa } = await import("@/lib/admissao/admissao-server"), { textoDoQueFalta } = await import("@/lib/admissao/fila");
    const [linha] = await admissoesDaEmpresa("e1", {});
    expect(textoDoQueFalta(linha.assinaturas)).toBe("Falta assinar: Política de frota");
    // No aparelho do RH, o documento da admissão segue com a prova reforçada, mesmo com a chave desligada depois
    await config({ assinaturaReforcada: false });
    expect(await erro(chamar(`${DOC}/assinar`, "POST", { id: frota.id, corpo: { nome: "Marina Exemplo", selfie: PNG } }))).toMatch(/^409 /);
    const c = await chamar(`${DOC}/cancelar`, "POST", { id: frota.id, corpo: { motivo: "Não dirige mais" } });
    expect(c.status, JSON.stringify(c.json)).toBe(200);
    expect((await admitir()).status).toBe(200); // o voluntário pendente não impede
  });

  it("prazo vencido não assina, o reenvio reabre sem mudar a situação, desativar só encerra o prazo e cancelar derruba os pendentes", async () => {
    await config({ documentosAssinar: LISTA });
    const a = await admissao({ expiraEm: new Date(AGORA.getTime() + 3_600_000) });
    const [, celular, frota] = (await assinarContrato()).json.fila;
    await assinarDoc(celular.id);
    vi.setSystemTime(new Date(AGORA.getTime() + 3_600_001));
    expect((await abrir())).toMatchObject({ filaAberta: false });
    expect(await erro(doc(frota.id, { acao: "assinar", hash: "x" }))).toBe(`409 ${MSG_PRAZO_DA_FILA}`);
    expect((await chamar(`${PUB}/assinaturas/[id]`, "GET", { id: celular.id, busca: "?via=1" })).status).toBe(200); // a via continua
    const r = await chamar(`${RH}/reenviar`, "POST", { id: a.id, corpo: {} });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.admissao.situacao).toBe("ASSINADO");
    expect(r.json.mensagem).toContain("faltam documentos da admissão");
    expect((await abrir()).filaAberta).toBe(true);
    expect((await chamar(`${RH}/invalidar`, "POST", { id: a.id })).json).toMatchObject({ situacao: "ASSINADO", expirado: true });
    expect((await abrir()).filaAberta).toBe(false);
    expect((await chamar(`${RH}/cancelar`, "POST", { id: a.id, corpo: { motivo: "Desistiu da vaga" } })).status).toBe(200);
    const docs = await prisma.documentoEmitido.findMany({ orderBy: { ordem: "asc" } });
    expect(docs.map((x: any) => [!!x.canceladoEm, x.cancelamentoMotivo])).toEqual([[false, null], [true, "Admissão cancelada: Desistiu da vaga"], [true, "Admissão cancelada: Desistiu da vaga"]]);
    expect((await doc(frota.id)).status).toBe(409);
  });

  it("documento de outra admissão ou de fora dela é 404 no link; antes do contrato não abre", async () => {
    await config({ documentosAssinar: LISTA });
    await admissao();
    const avulso = await prisma.documentoEmitido.create({ data: { empresaId: "e1", colaboradorId: "t1", tipo: "OUTRO", titulo: "Avulso", texto: "x", itens: [], valores: {} } });
    expect((await doc(avulso.id)).status).toBe(409);
    await assinarContrato();
    for (const r of [doc(avulso.id), doc(avulso.id, { acao: "recusar" }), doc("nada")]) expect((await r).status).toBe(404);
    const daOutra = await prisma.documentoEmitido.findFirst({ where: { titulo: "Uso do celular" } });
    await prisma.admissao.create({ data: { empresaId: "e1", colaboradorId: "t1", token: "tok-2", situacao: "ASSINADO", assinaturaEm: AGORA, consentimentoEm: AGORA, expiraEm: new Date("2026-12-01") } });
    expect((await chamar(`${PUB}/assinaturas/[id]`, "GET", { token: "tok-2", id: daOutra.id })).status).toBe(404);
    como({ empresaId: "e2", id: "uB" });
    expect((await chamar("api/admissoes/config", "GET")).json).toMatchObject({ documentosAssinar: [], modelos: [{ id: "mX" }], cargos: [{ id: "cX" }] });
  });

  it("avisa o RH: contrato, fim dos obrigatórios, voluntário e recusa, uma vez cada, só a quem tem a permissão", async () => {
    await config({ documentosAssinar: LISTA });
    await admissao();
    const [, celular, frota, imagem] = (await assinarContrato()).json.fila;
    await terminar();
    expect(await avisos()).toEqual(["uA Contrato assinado | Marina Exemplo · falta assinar 2 documentos"]);
    await assinarDoc(celular.id); await terminar();
    expect(await avisos()).toHaveLength(1); // o obrigatório do meio não avisa
    await assinarDoc(frota.id); await terminar();
    await doc(imagem.id, { acao: "recusar" }); await terminar();
    expect((await avisos()).slice(1)).toEqual(["uA Documentos da admissão assinados | Marina Exemplo · contrato e 2 obrigatórios", "uA Documento recusado: Uso de imagem | Marina Exemplo"]);
    const { notificarDocumento } = await import("@/lib/push/eventos-assinatura");
    await notificarDocumento("e1", frota.id);
    expect(await avisos()).toHaveLength(3);
    // O documento avulso vai a quem gera documentos; o disciplinar, só a quem pode ver
    const novo = (tipo: string) => prisma.documentoEmitido.create({ data: { empresaId: "e1", colaboradorId: "t1", tipo, titulo: tipo, texto: "x", itens: [], valores: {}, assinaturaEm: AGORA } });
    await notificarDocumento("e1", (await novo("OUTRO")).id); await notificarDocumento("e1", (await novo("ADVERTENCIA")).id);
    expect((await avisos()).slice(3)).toEqual(["uD Documento assinado: OUTRO | Marina Exemplo"]);
  });
});
