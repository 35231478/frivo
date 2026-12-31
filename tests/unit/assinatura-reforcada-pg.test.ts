/**
 * ASSINATURA REFORÇADA nas rotas de verdade, sobre PostgreSQL de verdade.
 *  - desligada, a admissão e o documento assinam como antes: sem prova, sem link, sem vistos;
 *  - ligar pede nome e cargo do representante;
 *  - admissão: não assina sem todos os vistos, sem o desenho ou com o texto mudado; o visto tem a hora do servidor; o
 *    código é o SHA-256 do texto congelado; a localização recusada não impede; a via baixa no link;
 *  - documento à distância: o link só mostra algo com o CPF certo, CPF errado conta no limite, vence e desativa; o app só
 *    mostra o que foi enviado para a própria pessoa; a advertência segue a permissão própria;
 *  - outra empresa é 404, dois toques não assinam duas vezes, e o que já foi assinado não muda quando a chave liga.
 * Pula sem PG_TESTE_URL.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_CPF_NAO_CONFERE, MSG_FALTA_DESENHO, MSG_FALTA_VISTO, MSG_TEXTO_MUDOU, SEM_LOCALIZACAO } from "@/lib/assinatura-reforcada/regras";
import { formVazio } from "@/lib/admissao/admissao";
import { PNG, contratoComprido } from "./assinatura-reforcada-util";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_reforcada_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-16T12:00:00.000Z");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (op: { permissoes?: Permissoes; empresaId?: string; tecnicoId?: string | null; id?: string } = {}) => {
  sessao.atual = { user: { id: op.id ?? "uA", name: "Ana", email: "ana@x.com", empresaId: op.empresaId ?? "e1", empresaNome: "Empresa", role: "OPERADOR", permissoes: op.permissoes ?? permissoesTotais(), tecnicoId: op.tecnicoId ?? null } };
};
const PUB = "api/publico/admissao/[token]", DOC = "api/documentos-gerados/[id]", LINK = "api/publico/documento/[token]", APP = "api/tecnico/documentos";
async function chamar(rota: string, metodo: string, op: { id?: string; token?: string; corpo?: unknown; ip?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${rota}/route`);
  const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json", "user-agent": "Mozilla/5.0 (iPhone)", "x-forwarded-for": op.ip ?? "200.1.2.3" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", token: op.token ?? "" }) });
  const pdf = (res.headers.get("Content-Type") ?? "").includes("pdf");
  return { status: res.status, json: pdf ? null : await res.json().catch(() => null), bytes: pdf ? new Uint8Array(await res.arrayBuffer()) : null };
}
const erro = async (r: ReturnType<typeof chamar>) => { const x = await r; return `${x.status} ${x.json?.erro ?? ""}`; };
const CPF = "52998224725", LOCAL = { latitude: -16.68, longitude: -49.26, precisao: 12 };
const envio = (hash: string, extra: object = {}) => ({ nome: "Marina Exemplo", selfie: PNG, desenho: PNG, hash, localizacao: LOCAL, ...extra });
const REPRESENTANTE = { assinaturaReforcada: true, representanteNome: "Paulo Modelo", representanteCargo: "Diretor" };

describe.skipIf(!URL_PG)("Assinatura reforçada (PostgreSQL real)", () => {
  let prisma: any;
  const config = (corpo: object) => chamar("api/admissoes/config", "PUT", { corpo });
  /** Uma admissão pronta para assinar */
  const admissao = async (token = "tok-1") => prisma.admissao.create({ data: {
    empresaId: "e1", colaboradorId: "t1", token, situacao: "AGUARDANDO_ASSINATURA", etapa: "CONTRATO", expiraEm: new Date("2026-12-01"), consentimentoEm: AGORA,
    rascunho: { ...formVazio(), nome: "Marina Exemplo", cpf: CPF } } });
  const documento = async (extra: object = {}) => prisma.documentoEmitido.create({ data: {
    empresaId: "e1", colaboradorId: "t1", tipo: "TERMO", titulo: "Termo de responsabilidade", texto: "CLÁUSULA 1 - DA GUARDA\nRecebi o material.\n\nCLÁUSULA 2 - DA DEVOLUÇÃO\nDevolvo ao sair.",
    itens: [{ descricao: "Furadeira", quantidade: 1 }], valores: { opcoesDoModelo: { exigeAssinatura: true } }, ...extra } });
  const verTudo = async (partes: any[], dar: (p: { ordem: number; hash: string }) => Promise<any>) => { for (const p of partes) expect((await dar({ ordem: p.ordem, hash: p.hash })).status).toBe(200); };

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
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" }] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Marina Exemplo", cpf: CPF, telefone: "11988887777" }, { id: "t2", empresaId: "e1", nome: "Carlos Exemplo", cpf: "11144477735", telefone: "" },
      { id: "t3", empresaId: "e2", nome: "De outra empresa", cpf: "1", telefone: "" }] });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
    for (const m of ["tentativaAcesso", "documentoEmitido", "admissao", "colaboradorDocumento", "admissaoConfig"]) await prisma[m].deleteMany({});
    como();
    expect((await config({ contratoModelo: contratoComprido() })).status).toBe(200);
  });

  it("desligada: a admissão assina como antes, sem prova, sem leitura por partes e sem via no link", async () => {
    await admissao();
    const aberta = (await chamar(PUB, "GET", { token: "tok-1" })).json;
    expect(aberta).toMatchObject({ assinaturaReforcada: false, leitura: null, viaAssinada: false });
    expect(aberta.contrato).toContain("CLÁUSULA 1ª");
    expect((await chamar(`${PUB}/assinar`, "POST", { token: "tok-1", corpo: { nome: "Marina Exemplo", selfie: PNG } })).status).toBe(200);
    expect(await prisma.assinaturaProva.count()).toBe(0);
    expect((await chamar(`${PUB}/contrato`, "GET", { token: "tok-1" })).status).toBe(404);
    // Ligar depois não muda o que já foi assinado
    await config(REPRESENTANTE);
    expect((await chamar(PUB, "GET", { token: "tok-1" })).json).toMatchObject({ leitura: null, viaAssinada: false });
    const { contratoDaAdmissao } = await import("@/lib/admissao/admissao-entrega-server");
    const a = await prisma.admissao.findFirst();
    expect(await textoDoPdf((await contratoDaAdmissao(a.id, "e1")).bytes)).not.toMatch(/Rubrica|SHA-256/);
  });

  it("ligar pede o nome e o cargo do representante, e nada é gravado sem eles", async () => {
    expect(await erro(config({ assinaturaReforcada: true }))).toBe("400 Informe o nome de quem assina pela empresa.");
    expect(await erro(config({ ...REPRESENTANTE, representanteCargo: " " }))).toBe("400 Informe o cargo de quem assina pela empresa.");
    expect((await chamar("api/admissoes/config", "GET")).json.assinaturaReforcada).toBe(false);
    expect((await config(REPRESENTANTE)).json).toMatchObject(REPRESENTANTE);
  });

  it("admissão reforçada: vistos com a hora do servidor, código do texto congelado, localização, representante e a via no link", async () => {
    await config(REPRESENTANTE);
    const a = await admissao(), token = "tok-1";
    const { leitura } = (await chamar(PUB, "GET", { token })).json;
    expect(leitura.partes).toHaveLength(15);
    const assinar = (corpo: object) => chamar(`${PUB}/assinar`, "POST", { token, corpo });
    expect(await erro(assinar(envio(leitura.hash)))).toBe(`409 ${MSG_FALTA_VISTO}`);
    const dar = (p: object) => chamar(`${PUB}/visto`, "POST", { token, corpo: p });
    expect(await erro(dar({ ordem: 1, hash: "0" }))).toBe(`409 ${MSG_TEXTO_MUDOU}`);
    expect(await erro(dar({ ordem: 99, hash: leitura.partes[0].hash }))).toBe(`409 ${MSG_TEXTO_MUDOU}`);
    await verTudo(leitura.partes, dar);
    // O visto repetido fica com a primeira hora; dois ao mesmo tempo gravam um
    vi.setSystemTime(new Date(AGORA.getTime() + 60_000));
    const [r1, r2] = await Promise.all([dar(leitura.partes[0]), dar(leitura.partes[0])]);
    expect([r1.json.vistoEm, r2.json.vistoEm]).toEqual([AGORA.toISOString(), AGORA.toISOString()]);
    expect(await prisma.assinaturaVisto.count()).toBe(15);

    expect(await erro(assinar(envio(leitura.hash, { desenho: "" })))).toBe(`400 ${MSG_FALTA_DESENHO}`);
    expect((await assinar(envio(leitura.hash, { desenho: "data:image/png;base64,PGh0bWw+" }))).status).toBe(400);
    expect(await erro(assinar(envio("0")))).toBe(`409 ${MSG_TEXTO_MUDOU}`);
    expect((await prisma.admissao.findUnique({ where: { id: a.id } })).assinaturaEm).toBeNull();

    // Dois toques ao mesmo tempo: uma assinatura só
    const status = (await Promise.all([assinar(envio(leitura.hash)), assinar(envio(leitura.hash))])).map((r) => r.status).sort();
    expect(status).toEqual([200, 409]);
    const g = await prisma.admissao.findUnique({ where: { id: a.id }, include: { prova: true } });
    expect(g.prova).toMatchObject({ canal: "LINK", latitude: LOCAL.latitude, longitude: LOCAL.longitude, precisao: 12, representanteNome: "Paulo Modelo", representanteCargo: "Diretor", texto: g.contratoTexto });
    expect(g.prova.hash).toBe(createHash("sha256").update(g.contratoTexto, "utf8").digest("hex"));
    expect(g.contratoTexto).toContain("Clima Modelo (Clima Modelo Refrigeração Ltda)");
    expect((await chamar(PUB, "GET", { token })).json).toMatchObject({ viaAssinada: true, leitura: null });
    const texto = (await textoDoPdf((await chamar(`${PUB}/contrato`, "GET", { token })).bytes!));
    for (const t of [g.prova.hash, "Paulo Modelo", "precisão de 12 m", "Rubrica: Marina Exemplo", "Link próprio", "16/11/2026 09:00:00"]) expect(texto, t).toContain(t);
    // Trocar o representante depois não muda o que foi assinado
    await config({ representanteNome: "Outra Pessoa" });
    expect(await textoDoPdf((await chamar(`${PUB}/contrato`, "GET", { token })).bytes!)).not.toContain("Outra Pessoa");
  });

  it("o texto que muda derruba só o visto da parte mudada, e o visto velho não fica na prova", async () => {
    await config(REPRESENTANTE);
    await admissao();
    const antes = (await chamar(PUB, "GET", { token: "tok-1" })).json.leitura;
    const dar = (p: object) => chamar(`${PUB}/visto`, "POST", { token: "tok-1", corpo: p });
    await verTudo(antes.partes, dar);
    await config({ contratoModelo: contratoComprido().replace("DO SIGILO", "DO SIGILO PROFISSIONAL") });
    const depois = (await chamar(PUB, "GET", { token: "tok-1" })).json.leitura;
    const sem = depois.partes.filter((p: any) => !p.vistoEm);
    expect(sem.map((p: any) => p.titulo)).toEqual(["CLÁUSULA 6ª - DO SIGILO PROFISSIONAL"]);
    expect(await erro(chamar(`${PUB}/assinar`, "POST", { token: "tok-1", corpo: envio(antes.hash) }))).toBe(`409 ${MSG_TEXTO_MUDOU}`);
    await verTudo(sem, dar);
    // Sem a localização, assina assim mesmo, e o papel diz
    expect((await chamar(`${PUB}/assinar`, "POST", { token: "tok-1", corpo: envio(depois.hash, { localizacao: null }) })).status).toBe(200);
    expect(await prisma.assinaturaVisto.count()).toBe(15);
    expect(await textoDoPdf((await chamar(`${PUB}/contrato`, "GET", { token: "tok-1" })).bytes!)).toContain(SEM_LOCALIZACAO);
  });

  it("documento pelo link: o CPF abre, o errado conta no limite; vistos, assinatura, anexo na ficha e a via", async () => {
    const d = await documento();
    expect((await chamar(`${DOC}/link`, "POST", { id: d.id })).status).toBe(409); // desligada
    await config(REPRESENTANTE);
    const r = await chamar(`${DOC}/link`, "POST", { id: d.id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const token = r.json.link.split("/").pop();
    expect(r.json.link).toContain("/assinar-documento/");
    expect(decodeURIComponent(r.json.whatsapp)).not.toContain("Termo");
    expect((await chamar(`${DOC}/link`, "POST", { id: d.id })).json.link).toBe(r.json.link);

    const abrir = (cpf: string, ip?: string) => chamar(LINK, "POST", { token, corpo: { cpf }, ip });
    const errado = await abrir("11144477735");
    expect(errado).toMatchObject({ status: 403, json: { erro: MSG_CPF_NAO_CONFERE } });
    expect(JSON.stringify(errado.json)).not.toMatch(/Termo|Marina/);
    expect((await abrir("529.982.247-25")).status).toBe(200);
    for (let i = 0; i < 20; i++) await abrir("11144477735", "9.9.9.9");
    expect((await abrir(CPF, "9.9.9.9")).status).toBe(429);

    const { leitura } = (await abrir(CPF)).json;
    expect(leitura.partes.map((p: any) => p.titulo)).toEqual(["CLÁUSULA 1 - DA GUARDA", "CLÁUSULA 2 - DA DEVOLUÇÃO", "Material sob guarda"]);
    expect((await chamar(`${LINK}/visto`, "POST", { token, corpo: { ...leitura.partes[0], cpf: "11144477735" } })).status).toBe(403);
    await verTudo(leitura.partes, (p) => chamar(`${LINK}/visto`, "POST", { token, corpo: { ...p, cpf: CPF } }));
    expect((await chamar(`${LINK}/pdf`, "POST", { token, corpo: { cpf: CPF } })).status).toBe(409);
    const fim = await chamar(`${LINK}/assinar`, "POST", { token, corpo: { ...envio(leitura.hash), cpf: CPF } });
    expect(fim.json).toMatchObject({ leitura: null, assinadoPor: "Marina Exemplo" });
    const g = await prisma.documentoEmitido.findUnique({ where: { id: d.id }, include: { prova: true } });
    expect(g.documentoId).toBeTruthy();
    expect(g.prova).toMatchObject({ canal: "LINK", empresaId: "e1" });
    expect(g.prova.texto).toContain("Furadeira");
    const via = await textoDoPdf((await chamar(`${LINK}/pdf`, "POST", { token, corpo: { cpf: CPF } })).bytes!);
    for (const t of [g.prova.hash, "Rubrica: Marina Exemplo", "Paulo Modelo"]) expect(via).toContain(t);
  });

  it("o link vence, é desativado e morre com o cancelamento; outra empresa e quem não tem a permissão recebem 404", async () => {
    await config(REPRESENTANTE);
    const d = await documento();
    const novo = async () => (await chamar(`${DOC}/link`, "POST", { id: d.id })).json.link.split("/").pop();
    const abre = async (token: string) => (await chamar(LINK, "POST", { token, corpo: { cpf: CPF } })).status;
    const [t1, repetido] = await Promise.all([novo(), novo()]);
    expect(repetido).toBe(t1);
    vi.setSystemTime(new Date(AGORA.getTime() + 7 * 24 * 60 * 60_000));
    expect(await abre(t1)).toBe(404);
    const t2 = await novo();
    expect(t2).not.toBe(t1); expect(await abre(t2)).toBe(200);
    expect((await chamar(`${DOC}/link`, "DELETE", { id: d.id })).json.linkExpiraEm).toBeNull();
    expect(await abre(t2)).toBe(404);
    const t3 = await novo();
    expect((await chamar(`${DOC}/cancelar`, "POST", { id: d.id, corpo: { motivo: "Gerado por engano" } })).status).toBe(200);
    expect(await abre(t3)).toBe(404);

    const outro = await documento(), adv = await documento({ tipo: "ADVERTENCIA", titulo: "Advertência" });
    como({ permissoes: montarPermissoes({ documentos: ["criar"] }) });
    for (const [rota, metodo] of [["link", "POST"], ["link", "DELETE"], ["visto", "GET"], ["visto", "POST"]]) expect((await chamar(`${DOC}/${rota}`, metodo, { id: adv.id, corpo: metodo === "POST" ? {} : undefined })).status, `${metodo} ${rota}`).toBe(404);
    como({ empresaId: "e2", id: "uB" });
    for (const [rota, metodo] of [["link", "POST"], ["link", "DELETE"], ["visto", "GET"], ["visto", "POST"], ["assinar", "POST"]]) expect((await chamar(`${DOC}/${rota}`, metodo, { id: outro.id, corpo: metodo === "POST" ? {} : undefined })).status, `${metodo} ${rota}`).toBe(404);
  });

  it("no app, só o que foi enviado para a própria pessoa; assina e baixa a via", async () => {
    await config(REPRESENTANTE);
    const d = await documento(), preparo = await documento({ tipo: "ADVERTENCIA", titulo: "Advertência em preparo" });
    await chamar(`${DOC}/link`, "POST", { id: d.id });
    como({ tecnicoId: "t2" });
    expect((await chamar(APP, "GET")).json.documentos).toEqual([]);
    expect((await chamar(`${APP}/[id]`, "GET", { id: d.id })).status).toBe(404);
    como({ tecnicoId: "t1" });
    expect((await chamar(APP, "GET")).json.documentos.map((x: any) => x.id)).toEqual([d.id]);
    expect((await chamar(`${APP}/[id]`, "GET", { id: preparo.id })).status).toBe(404);
    const { leitura } = (await chamar(`${APP}/[id]`, "GET", { id: d.id })).json;
    await verTudo(leitura.partes, (p) => chamar(`${APP}/[id]/visto`, "POST", { id: d.id, corpo: p }));
    expect((await chamar(`${APP}/[id]/assinar`, "POST", { id: d.id, corpo: envio(leitura.hash) })).status).toBe(200);
    expect(await textoDoPdf((await chamar(`${APP}/[id]/pdf`, "GET", { id: d.id })).bytes!)).toContain("App do colaborador");
    expect(await erro(chamar(`${APP}/[id]/assinar`, "POST", { id: d.id, corpo: envio(leitura.hash) }))).toContain("409");
  });

  it("no aparelho do RH: ligada, pede vistos e desenho; desligada, assina como antes", async () => {
    const antigo = await documento();
    const s = await chamar(`${DOC}/assinar`, "POST", { id: antigo.id, corpo: { nome: "Marina Exemplo", selfie: PNG } });
    expect(s.json).toMatchObject({ aDistancia: false, reforcada: false });
    expect(await prisma.assinaturaProva.count()).toBe(0);
    await config(REPRESENTANTE);
    const d = await documento();
    expect(await erro(chamar(`${DOC}/assinar`, "POST", { id: d.id, corpo: { nome: "Marina Exemplo", selfie: PNG } }))).toBe(`409 ${MSG_TEXTO_MUDOU}`);
    const { leitura } = (await chamar(`${DOC}/visto`, "GET", { id: d.id })).json;
    await verTudo(leitura.partes, (p) => chamar(`${DOC}/visto`, "POST", { id: d.id, corpo: p }));
    expect((await chamar(`${DOC}/assinar`, "POST", { id: d.id, corpo: envio(leitura.hash) })).status).toBe(200);
    expect((await prisma.assinaturaProva.findFirst()).canal).toBe("PRESENCIAL");
    // O assinado antes da chave continua sem a prova nova no papel
    expect(await textoDoPdf((await chamar(`${DOC}/pdf`, "GET", { id: antigo.id })).bytes!)).not.toContain("Rubrica");
  });
});
