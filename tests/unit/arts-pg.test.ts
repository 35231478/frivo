/**
 * Anotações 01/12 (D): as ARTs nas rotas e regras de verdade, sobre PostgreSQL de verdade.
 *
 * O que se prova:
 *  - permissão (Clientes): 401 sem sessão, 403 sem Criar/Editar/Excluir; empresa: a ART de outra empresa é 404;
 *  - cadastro: número único por empresa; arquivo pelos BYTES; excluir só a que ninguém usa (a usada, encerra-se);
 *  - um jeito só: o contrato tem UMA ART aberta (o item); o número/vencimento do contrato e do PMOC são o espelho;
 *    a ART de outro cliente não entra no PMOC/orçamento;
 *  - Pendências: cada ART individual e cada item da múltipla vencendo/vencido;
 *  - renovação: só com a empresa ligando; aviso e lembrete UMA vez cada; RT sem e-mail registra a falha uma vez;
 *    contrato sem vigência confirmada avisa o escritório antes e o e-mail diz "aguardando renovação do contrato";
 *  - o link: só abre a ART dele; 404 inválido; 410 usado ou vencido; receber a ART nova encerra a anterior (ou o item),
 *    leva PMOC e espelhos e avisa o escritório.
 * Dados fictícios. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_arts_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** 10/03/2027, 12:00 em Brasília */
const AGORA = new Date("2027-03-10T15:00:00.000Z");
const DIA = 86_400_000;

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
/** O e-mail é o único "de fora": aqui só registra o que sairia */
const correio = vi.hoisted(() => ({ enviados: [] as any[], falhar: false }));
vi.mock("@/lib/email", () => ({
  emailConfigAtiva: vi.fn(async () => true),
  enviarEmail: vi.fn(async (empresaId: string, p: any) => {
    if (correio.falhar) return { ok: false, erro: "SMTP fora" };
    correio.enviados.push({ empresaId, ...p }); return { ok: true, para: p.para };
  }),
  enviarEmailInterno: vi.fn(async () => ({ ok: true })),
}));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, empresaNome: "Empresa", role: "OPERADOR", permissoes, tecnicoId: null } };
};

const ROTAS = {
  arts: "api/arts",
  art: "api/arts/[id]",
  arquivo: "api/arts/[id]/arquivo",
  itens: "api/arts/[id]/itens",
  item: "api/arts/[id]/itens/[itemId]",
  config: "api/arts/config",
  publico: "api/publico/arts/[token]",
  gerarContrato: "api/orcamentos/[id]/gerar-contrato",
} as const;

const PDF = new Uint8Array([...new TextEncoder().encode("%PDF-1.4\n"), ...new Uint8Array(200).fill(0x20)]);
const pdf = (nome = "art.pdf") => new File([PDF], nome, { type: "application/pdf" });
const formulario = (campos: Record<string, string | File | null | undefined>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) if (v != null) f.set(k, v);
  return f;
};

let ip = 1;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; token?: string; itemId?: string; form?: FormData; json?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${ROTAS[rota]}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${op.query ? `?${op.query}` : ""}`, {
    method: metodo,
    headers: { "x-forwarded-for": `200.1.2.${ip++ % 250}`, ...(op.json !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: op.form ?? (op.json !== undefined ? JSON.stringify(op.json) : undefined),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", token: op.token ?? "", itemId: op.itemId ?? "" }) });
  const tipo = res.headers.get("Content-Type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json().catch(() => null) : null, bytes: tipo.includes("json") ? null : new Uint8Array(await res.arrayBuffer()) };
}

/** O plano do cliente c1, sem contrato */
const P1 = { clienteId: "c1" };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const emDias = (n: number) => iso(new Date(AGORA.getTime() + n * DIA));

describe.skipIf(!URL_PG)("ARTs (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/arts/art-server");
  let ren: typeof import("@/lib/arts/renovacao-server");

  async function novaArt(campos: Record<string, string>, arquivo?: File) {
    como();
    const r = await chamar("arts", "POST", { form: formulario({ clienteId: "c1", ...campos, arquivo }) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  }
  async function ligarRenovacao(extra: Record<string, unknown> = {}) {
    como();
    const r = await chamar("config", "PUT", { json: { renovacaoAuto: true, avisoDias: 30, lembreteDias: 7, emailEscritorio: "escritorio@exemplo.com", ...extra } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
  }
  const tokenDoUltimo = () => String(correio.enviados.filter((e) => e.tipo === "ART_RENOVACAO").at(-1)?.variaveis.link_renovacao ?? "").split("/art/")[1];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/arts/art-server");
    ren = await import("@/lib/arts/renovacao-server");
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "00.000.000/0001-00", email: "empresa@exemplo.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "00.000.000/0002-00", email: "outra@exemplo.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@exemplo.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "beto@exemplo.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "00.000.000/0003-00", cep: "01000-000", endereco: "Rua Exemplo" },
      { id: "c2", empresaId: "e1", nome: "Hotel Brisa (fictício)", cpfCnpj: "00.000.000/0004-00" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "00.000.000/0005-00" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Torre A" },
      { id: "u2", empresaId: "e1", clienteId: "c2", nome: "Recepção" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Eng. Fictício", cpf: "00000000001", telefone: "11999990000", email: "rt@exemplo.com", tipo: "RESPONSAVEL_TECNICO", crea: "CREA-SP 1" },
      { id: "t2", empresaId: "e1", nome: "Eng. Sem E-mail", cpf: "00000000002", telefone: "11999990001", tipo: "RESPONSAVEL_TECNICO", crea: "CREA-SP 2" },
    ] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.artRenovacao.deleteMany({});
    await prisma.artEnvio.deleteMany({});
    await prisma.artItem.deleteMany({});
    await prisma.pmoc.deleteMany({});
    await prisma.orcamento.updateMany({ data: { artId: null } });
    await prisma.contrato.deleteMany({});
    await prisma.orcamento.deleteMany({});
    await prisma.art.updateMany({ data: { substituidaPorId: null } });
    await prisma.art.deleteMany({});
    await prisma.configuracao.deleteMany({});
    await prisma.tentativaAcesso?.deleteMany?.({}).catch?.(() => {});
    correio.enviados = []; correio.falhar = false;
    como();
  });

  /* ───────────────────────── permissão e empresa ───────────────────────── */

  it("sem sessão é 401; sem Clientes › Criar/Editar/Excluir é 403; a ART de outra empresa é 404 e não aparece na lista", async () => {
    const id = await novaArt({ numero: "SP-1", termino: emDias(90) });
    sessao.atual = null;
    expect((await chamar("arts", "GET")).status).toBe(401);
    como(montarPermissoes({ clientes: ["visualizar"] }));
    expect((await chamar("arts", "GET")).status).toBe(200);
    expect((await chamar("arts", "POST", { form: formulario({ clienteId: "c1", numero: "SP-2" }) })).status).toBe(403);
    expect((await chamar("art", "PUT", { id, form: formulario({ clienteId: "c1", numero: "SP-9" }) })).status).toBe(403);
    expect((await chamar("art", "DELETE", { id })).status).toBe(403);
    expect((await chamar("config", "PUT", { json: { renovacaoAuto: true, avisoDias: 30, lembreteDias: 7 } })).status).toBe(403);

    como(permissoesTotais(), "e2");
    expect((await chamar("arts", "GET")).json).toEqual([]);
    expect((await chamar("art", "GET", { id })).status).toBe(404);
    expect((await chamar("arquivo", "GET", { id })).status).toBe(404);
    expect((await chamar("art", "PUT", { id, form: formulario({ clienteId: "c9", numero: "SP-1" }) })).status).toBe(404);
    expect((await chamar("art", "DELETE", { id })).status).toBe(404);
    expect((await chamar("itens", "POST", { id, form: formulario({ unidadeId: "u1" }) })).status).toBe(404);
    // E o cliente de outra empresa não serve para cadastrar
    como();
    expect((await chamar("arts", "POST", { form: formulario({ clienteId: "c9", numero: "SP-3" }) })).status).toBe(404);
  });

  /* ───────────────────────── cadastro ───────────────────────── */

  it("cadastra com o PDF (conferido pelos bytes), o número é único por empresa e a lista diz a situação", async () => {
    const id = await novaArt({ numero: " SP-10 ", tipo: "INDIVIDUAL", responsavelTecnicoId: "t1", inicio: emDias(-300), termino: emDias(20), valor: "1.500,00" }, pdf());
    const dup = await chamar("arts", "POST", { form: formulario({ clienteId: "c2", numero: "SP-10" }) });
    expect(dup.status).toBe(409);
    expect(dup.json.campos.numero).toBeTruthy();
    const falso = await chamar("arts", "POST", { form: formulario({ clienteId: "c1", numero: "SP-11", arquivo: new File([new TextEncoder().encode("não é pdf")], "art.pdf", { type: "application/pdf" }) }) });
    expect(falso.status).toBe(400);

    const lista = (await chamar("arts", "GET")).json;
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id, numero: "SP-10", situacao: "VENCENDO", dias: 20, rtNome: "Eng. Fictício" });
    const arq = await chamar("arquivo", "GET", { id });
    expect(arq.status).toBe(200);
    expect(Buffer.from(arq.bytes!).subarray(0, 5).toString()).toBe("%PDF-");
    // Outra empresa pode ter o mesmo número
    como(permissoesTotais(), "e2");
    expect((await chamar("arts", "POST", { form: formulario({ clienteId: "c9", numero: "SP-10" }) })).status).toBe(201);
  });

  it("excluir só a ART que ninguém usa; a usada responde 409 e pode ser encerrada", async () => {
    const livre = await novaArt({ numero: "SP-20" });
    expect((await chamar("art", "DELETE", { id: livre })).status).toBe(200);
    const usada = await novaArt({ numero: "SP-21" });
    await chamar("itens", "POST", { id: usada, form: formulario({ unidadeId: "u1" }) });
    expect((await chamar("art", "DELETE", { id: usada })).status).toBe(409);
    expect((await chamar("art", "PUT", { id: usada, form: formulario({ acao: "encerrar" }) })).status).toBe(200);
    expect((await chamar("art", "GET", { id: usada })).json.situacao).toBe("ENCERRADA");
    // Trocar o cliente da ART em uso não pode
    const r = await chamar("art", "PUT", { id: usada, form: formulario({ clienteId: "c2", numero: "SP-21" }) });
    expect(r.status).toBe(409);
  });

  it("encerrada à mão: reabre (volta a valer) e, se ninguém usa, exclui; a renovada não reabre", async () => {
    const usada = await novaArt({ numero: "SP-24" });
    await chamar("itens", "POST", { id: usada, form: formulario({ unidadeId: "u1" }) });
    await chamar("art", "PUT", { id: usada, form: formulario({ acao: "encerrar" }) });
    expect((await chamar("art", "PUT", { id: usada, form: formulario({ acao: "reabrir" }) })).status).toBe(200);
    expect((await chamar("art", "GET", { id: usada })).json.encerrada).toBe(false);
    // Reabrir a que está aberta não muda nada
    expect((await chamar("art", "PUT", { id: usada, form: formulario({ acao: "reabrir" }) })).status).toBe(200);

    const engano = await novaArt({ numero: "SP-25" });
    await chamar("art", "PUT", { id: engano, form: formulario({ acao: "encerrar" }) });
    expect((await chamar("art", "DELETE", { id: engano })).status).toBe(200);

    const velha = await novaArt({ numero: "SP-26" });
    const nova = await novaArt({ numero: "SP-27" });
    await prisma.art.update({ where: { id: velha }, data: { encerradaEm: new Date(), substituidaPorId: nova } });
    const r = await chamar("art", "PUT", { id: velha, form: formulario({ acao: "reabrir" }) });
    expect(r).toMatchObject({ status: 409, json: { erro: srv.MSG_ART_RENOVADA_NAO_REABRE } });
    expect((await chamar("art", "GET", { id: velha })).json.encerrada).toBe(true);
    // Outra empresa não reabre
    await chamar("art", "PUT", { id: usada, form: formulario({ acao: "encerrar" }) });
    como(permissoesTotais(), "e2");
    expect((await chamar("art", "PUT", { id: usada, form: formulario({ acao: "reabrir" }) })).status).toBe(404);
  });

  /* ───────────────────────── um jeito só: contrato, PMOC, orçamento ───────────────────────── */

  it("o contrato tem UMA ART aberta (o item) e o número/vencimento dele são o espelho; o local de outro cliente não entra", async () => {
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-04-01"), dataFim: new Date("2027-12-31") } });
    const a = await novaArt({ numero: "SP-30", termino: emDias(100) });
    const b = await novaArt({ numero: "SP-31", tipo: "MULTIPLA", termino: emDias(200) });
    await prisma.$transaction((tx: any) => srv.definirArtDoContrato(tx, "e1", "k1", "c1", a));
    expect(await prisma.contrato.findUnique({ where: { id: "k1" }, select: { artNumero: true, artVencimento: true } })).toMatchObject({ artNumero: "SP-30", artVencimento: new Date(`${emDias(100)}T00:00:00Z`) });
    // Incluir o contrato na outra ART (múltipla, com o término do item): diz em qual ele está e não muda nada
    const dados = { contratoId: "k1", contratante: "Síndico (fictício)", termino: emDias(40) };
    const recusa = await chamar("itens", "POST", { id: b, form: formulario(dados) });
    expect(recusa.status).toBe(409);
    expect(recusa.json).toEqual({ erro: "O contrato CT-1 já está na ART SP-30.", artAtual: { id: a, numero: "SP-30", contratoNumero: "CT-1" } });
    // A ART que a tela mostrou já não é a dele: a pergunta volta
    expect((await chamar("itens", "POST", { id: b, form: formulario({ ...dados, moverDe: b }) })).status).toBe(409);
    expect((await prisma.artItem.findMany({ where: { contratoId: "k1", encerradoEm: null }, select: { artId: true } }))).toEqual([{ artId: a }]);
    expect(await prisma.artItem.count({ where: { artId: b } })).toBe(0);
    // Editar um item para o contrato que está em outra segue a mesma regra
    const livre = await chamar("itens", "POST", { id: b, form: formulario({ unidadeId: "u1" }) });
    expect(livre.status).toBe(201);
    expect((await chamar("item", "PUT", { id: b, itemId: livre.json.id, form: formulario(dados) })).status).toBe(409);
    // Mover: sai da primeira e entra nesta
    const item = await chamar("itens", "POST", { id: b, form: formulario({ ...dados, moverDe: a }) });
    expect(item.status, JSON.stringify(item.json)).toBe(201);
    expect(await prisma.artItem.count({ where: { contratoId: "k1", encerradoEm: null } })).toBe(1);
    expect(await prisma.contrato.findUnique({ where: { id: "k1" }, select: { artNumero: true, artVencimento: true } })).toMatchObject({ artNumero: "SP-31", artVencimento: new Date(`${emDias(40)}T00:00:00Z`) });
    // Local de outro cliente: 404 no campo
    const r = await chamar("itens", "POST", { id: a, form: formulario({ unidadeId: "u2" }) });
    expect(r.status).toBe(404);
    expect(r.json.campos.unidadeId).toBeTruthy();
    // A ART de outro cliente não serve para o contrato
    await expect(prisma.$transaction((tx: any) => srv.definirArtDoContrato(tx, "e1", "k1", "c2", a))).rejects.toThrow(/não encontrada neste cliente/);
  });

  it("PMOC: a ART do cadastro manda no número; a de outro cliente é erro no campo; o arquivo do plano vem do cadastro", async () => {
    const { artDoPmoc, ErroPmoc } = await import("@/lib/pmoc-server");
    const a = await novaArt({ numero: "SP-40", termino: emDias(100) }, pdf("art-sp40.pdf"));
    const d: any = { clienteId: "c1", artId: a, artNumero: "digitado" };
    expect(await artDoPmoc("e1", d)).toEqual({ artId: a });
    expect(d.artNumero).toBe("SP-40");
    expect(await artDoPmoc("e1", { clienteId: "c1", artId: "", artNumero: "antigo" } as any)).toEqual({ artId: null });
    expect(await artDoPmoc("e1", { clienteId: "c1", artNumero: "antigo" } as any)).toEqual({});
    const outro = artDoPmoc("e1", { clienteId: "c2", artId: a } as any);
    await expect(outro).rejects.toBeInstanceOf(ErroPmoc);
    await expect(artDoPmoc("e1", { clienteId: "c2", artId: a } as any)).rejects.toMatchObject({ campo: "artNumero", status: 404 });
    // Outra empresa não enxerga
    await expect(artDoPmoc("e2", { clienteId: "c1", artId: a } as any)).rejects.toMatchObject({ status: 404 });

    await prisma.pmoc.create({ data: { id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "Plano (fictício)", dataInicio: new Date("2027-01-01"), dataExpiracao: new Date("2027-12-31"), artId: a, artNumero: "SP-40" } });
    const l = await srv.arquivoDaArtDoPlano("e1", a, P1);
    expect(l?.nome).toBe("art-sp40.pdf");
    // O aviso na ficha do plano: em dia, nada; perto de vencer e vencida, com os dias; outra empresa, nada
    const em = (dias: number) => new Date(`${emDias(dias)}T00:00:00Z`);
    const aviso = async (termino: Date | null) => { await prisma.art.update({ where: { id: a }, data: { termino } }); return srv.avisoDaArtDoPlano("e1", a, P1); };
    expect(await aviso(em(200))).toBeNull();
    expect(await aviso(null)).toBeNull();
    expect(await aviso(em(10))).toMatchObject({ artId: a, situacao: "VENCENDO", dias: 10, termino: emDias(10) });
    expect(await aviso(em(-84))).toMatchObject({ situacao: "VENCIDA", dias: -84 });
    expect([await srv.avisoDaArtDoPlano("e2", a, P1), await srv.avisoDaArtDoPlano("e1", null, P1)]).toEqual([null, null]);
    // Editar o número no cadastro atualiza o espelho do plano
    como();
    expect((await chamar("art", "PUT", { id: a, form: formulario({ clienteId: "c1", numero: "SP-40A", termino: emDias(100) }) })).status).toBe(200);
    expect((await prisma.pmoc.findUnique({ where: { id: "p1" } })).artNumero).toBe("SP-40A");
    // E a ART em uso pelo plano não se exclui
    expect((await chamar("art", "DELETE", { id: a })).status).toBe(409);
  });

  it("proposta aprovada vira contrato já coberto pela ART escolhida na proposta (o item, com o espelho)", async () => {
    const a = await novaArt({ numero: "SP-45", termino: emDias(200) });
    await prisma.orcamento.create({ data: {
      id: "o1", empresaId: "e1", codigo: "ORC-1", nome: "Proposta (fictícia)", clienteId: "c1", criadoPorId: "uA", tokenPublico: "tok-orc-1",
      tipo: "PROPOSTA_CONTRATO", status: "APROVADO", valorMensal: 500, artId: a, artNumero: "SP-45", dataInicioContrato: new Date("2027-04-01"), dataFimContrato: new Date("2028-03-31"),
    } });
    como();
    const r = await chamar("gerarContrato", "POST", { id: "o1" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(await prisma.artItem.findFirst({ where: { contratoId: r.json.contratoId, encerradoEm: null }, select: { artId: true } })).toEqual({ artId: a });
    expect((await prisma.contrato.findUnique({ where: { id: r.json.contratoId } })).artNumero).toBe("SP-45");
  });

  /* ───────────────────────── a múltipla com vários clientes ───────────────────────── */

  it("a mesma ART cobre dois clientes: cada item com o contrato, a vigência e o PDF dele; o que é de um não aparece para o outro", async () => {
    await prisma.contrato.createMany({ data: [
      { id: "kA", empresaId: "e1", clienteId: "c1", numero: "CT-A", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-04-01") },
      { id: "kB", empresaId: "e1", clienteId: "c2", numero: "CT-B", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-04-01") },
    ] });
    const m = await novaArt({ numero: "SP-60", tipo: "MULTIPLA", termino: emDias(300), responsavelTecnicoId: "t1" }, pdf("geral.pdf"));
    // Recém-cadastrada, ainda sem item: vale a vigência dela (não aparece como encerrada)
    expect((await srv.listarArts("e1"))[0].situacao).toBe("VIGENTE");
    // Antes do item, a ART não serve ao outro cliente
    expect((await srv.artsParaEscolher("e1", "c2")).length).toBe(0);
    await expect(srv.artDoCliente(prisma, "e1", "c2", m)).rejects.toThrow(/não encontrada neste cliente/);
    const incluir = async (campos: Record<string, string | File>) => chamar("itens", "POST", { id: m, form: formulario(campos) });
    expect((await incluir({ clienteId: "c1", contratoId: "kA", inicio: emDias(-300), termino: emDias(200) })).status).toBe(201);
    const b = await incluir({ clienteId: "c2", contratoId: "kB", unidadeId: "u2", inicio: emDias(-350), termino: emDias(12), arquivo: pdf("hotel.pdf") });
    expect(b.status, JSON.stringify(b.json)).toBe(201);
    // Contrato, local e cliente trocados: erro no campo
    expect((await incluir({ clienteId: "c2", contratoId: "kA" })).json.campos.contratoId).toBeTruthy();
    expect((await incluir({ clienteId: "c2", unidadeId: "u1" })).json.campos.unidadeId).toBeTruthy();
    expect((await incluir({ clienteId: "c9" })).json.campos.clienteId).toBeTruthy();

    // O espelho de cada contrato tem o término do item dele
    const venc = async (id: string) => (await prisma.contrato.findUnique({ where: { id }, select: { artNumero: true, artVencimento: true } }));
    expect(await venc("kA")).toEqual({ artNumero: "SP-60", artVencimento: new Date(`${emDias(200)}T00:00:00Z`) });
    expect(await venc("kB")).toEqual({ artNumero: "SP-60", artVencimento: new Date(`${emDias(12)}T00:00:00Z`) });

    // A lista: uma ART só, com os dois clientes; pela ótica de cada cliente, a situação é a dele
    const [toda] = await srv.listarArts("e1");
    expect([toda.clientesResumo, toda.situacao, toda.itens.length]).toEqual(["Condomínio Aurora (fictício) e mais 1", "VENCENDO", 2]);
    const de = async (clienteId: string) => (await srv.listarArts("e1", { clienteId })).map((a) => [a.numero, a.situacao, a.itens.length, a.termino]);
    expect(await de("c1")).toEqual([["SP-60", "VIGENTE", 1, emDias(200)]]);
    expect(await de("c2")).toEqual([["SP-60", "VENCENDO", 1, emDias(12)]]);
    expect((await srv.artsParaEscolher("e1", "c2")).map((a) => [a.id, a.termino, a.situacao])).toEqual([[m, emDias(12), "VENCENDO"]]);

    // O aviso diz o cliente do item que vence, e só ele
    const c = await srv.contarAvisosArt("e1", AGORA);
    expect([c.artsVencendo, c.artsVencidas, c.artVencendo?.clienteNome, c.artVencendo?.dias]).toEqual([1, 0, "Hotel Brisa (fictício)", 12]);
    expect(await srv.avisoDaArtDoPlano("e1", m, { clienteId: "c1", contratoId: "kA" })).toBeNull();
    expect(await srv.avisoDaArtDoPlano("e1", m, { clienteId: "c2", contratoId: "kB" })).toMatchObject({ situacao: "VENCENDO", dias: 12 });
    expect(await srv.avisoDaArtDoPlano("e1", m, { clienteId: "c2", contratoId: null, unidadeId: "u2" })).toMatchObject({ dias: 12 }); // plano sem contrato: vale o local
    expect(await srv.avisoDaArtDoPlano("e1", m, { clienteId: "c2", contratoId: "kZ", unidadeId: "u2" })).toBeNull(); // o item é de outro contrato

    // O arquivo: o do item; sem PDF no item, o geral (com os contratos do outro cliente) não vai para o plano
    expect((await srv.arquivoDaArtDoPlano("e1", m, { clienteId: "c2", contratoId: "kB" }))?.nome).toBe("hotel.pdf");
    expect(await srv.arquivoDaArtDoPlano("e1", m, { clienteId: "c1", contratoId: "kA" })).toBeNull();

    // Com item de outro cliente, não volta a individual; o número repetido diz o que fazer
    const ind = await chamar("art", "PUT", { id: m, form: formulario({ clienteId: "c1", numero: "SP-60", tipo: "INDIVIDUAL" }) });
    expect([ind.status, ind.json.campos.tipo]).toEqual([409, srv.MSG_ITENS_DE_OUTROS_CLIENTES]);
    const rep = await chamar("arts", "POST", { form: formulario({ clienteId: "c2", numero: "SP-60" }) });
    expect(rep.json.erro).toMatch(/inclua um item nela/);
    // Os contratos e locais do cliente do item, para a tela; a outra empresa não lê nada
    const op = async () => (await chamar("arts", "GET", { query: "opcoes=1&clienteId=c2" })).json;
    expect(await op()).toEqual({ contratos: [{ id: "kB", numero: "CT-B" }], unidades: [{ id: "u2", nome: "Recepção" }] });
    como(permissoesTotais(), "e2");
    expect(await op()).toEqual({ contratos: [], unidades: [] });
    como();
    // O cliente com item na ART tem histórico: não se exclui
    const { historicoDosClientes } = await import("@/lib/clientes/exclusao-server");
    expect((await historicoDosClientes("e1", ["c2"])).get("c2")).toContain("ARTs");
  });

  it("o contrato do outro cliente escolhe a múltipla que já cobre o cliente: o item nasce com a mesma vigência", async () => {
    await prisma.contrato.create({ data: { id: "kC", empresaId: "e1", clienteId: "c2", numero: "CT-C", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-04-01") } });
    const m = await novaArt({ numero: "SP-61", tipo: "MULTIPLA", termino: emDias(300) });
    expect((await chamar("itens", "POST", { id: m, form: formulario({ clienteId: "c2", termino: emDias(90) }) })).status).toBe(201);
    await prisma.$transaction((tx: any) => srv.definirArtDoContrato(tx, "e1", "kC", "c2", m));
    expect(await prisma.artItem.findFirst({ where: { contratoId: "kC", encerradoEm: null }, select: { artId: true, clienteId: true, termino: true } }))
      .toEqual({ artId: m, clienteId: "c2", termino: new Date(`${emDias(90)}T00:00:00Z`) });
    const { artsDosContratos, rtEArtDoContrato } = await import("@/lib/pmoc-rt-art-do-contrato-server");
    expect((await artsDosContratos("e1", ["kC"])).get("kC")).toMatchObject({ id: m, termino: emDias(90) });
    expect(await rtEArtDoContrato("e1", "kC")).toMatchObject({ artId: m, artNumero: "SP-61" });
  });

  /* ───────────────────────── Pendências ───────────────────────── */

  it("Pendências: a individual e CADA item da múltipla, vencendo (nos dias da empresa) e vencida; encerrada não conta", async () => {
    await novaArt({ numero: "SP-50", termino: emDias(10) });
    await novaArt({ numero: "SP-51", termino: emDias(-2) });
    const m = await novaArt({ numero: "SP-52", tipo: "MULTIPLA", termino: emDias(300) });
    await chamar("itens", "POST", { id: m, form: formulario({ unidadeId: "u1", termino: emDias(5) }) });
    await chamar("itens", "POST", { id: m, form: formulario({ contratante: "Bloco B (fictício)", termino: emDias(-1) }) });
    await chamar("itens", "POST", { id: m, form: formulario({ contratante: "Bloco C (fictício)" }) }); // usa o término da ART: não vence
    const enc = await novaArt({ numero: "SP-53", termino: emDias(1) });
    await chamar("art", "PUT", { id: enc, form: formulario({ acao: "encerrar" }) });

    const c = await srv.contarAvisosArt("e1", AGORA);
    expect(c.artsVencendo).toBe(2);
    expect(c.artsVencidas).toBe(2);
    expect(c.artVencendo).toMatchObject({ numero: "SP-52", dias: 5 });
    expect(c.artVencida).toMatchObject({ numero: "SP-52", dias: -1 });
    expect(await srv.contarAvisosArt("e2", AGORA)).toEqual(srv.SEM_ARTS);
    // Com aviso de 5 dias, a de 10 dias ainda não está "vencendo"
    await ligarRenovacao({ renovacaoAuto: false, avisoDias: 5, lembreteDias: 2 });
    expect((await srv.contarAvisosArt("e1", AGORA)).artsVencendo).toBe(1);
  });

  /* ───────────────────────── renovação automática ───────────────────────── */

  it("desligada (o padrão), nada sai; ligada: aviso com cópia ao escritório, uma vez; depois o lembrete, uma vez", async () => {
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-04-01"), dataFim: new Date("2028-03-31"), valorMensal: 1000 } });
    const a = await novaArt({ numero: "SP-60", responsavelTecnicoId: "t1", inicio: emDias(-345), termino: emDias(20) });
    await chamar("itens", "POST", { id: a, form: formulario({ contratoId: "k1" }) });

    expect(await ren.processarRenovacoesArt(AGORA)).toMatchObject({ empresas: 0, enviados: 0 });
    expect(correio.enviados).toHaveLength(0);

    await ligarRenovacao();
    expect(await ren.processarRenovacoesArt(AGORA)).toMatchObject({ empresas: 1, enviados: 1, falhas: 0 });
    const e = correio.enviados[0];
    expect(e).toMatchObject({ empresaId: "e1", tipo: "ART_RENOVACAO", para: "rt@exemplo.com", cc: ["escritorio@exemplo.com"] });
    expect(e.variaveis.dados_art).toContain("Condomínio Aurora (fictício)");
    expect(e.variaveis.dados_art).toContain("CT-1");
    expect(e.variaveis.dados_art).not.toMatch(/Aguardando renovação/);
    expect(e.variaveis.link_renovacao).toMatch(/\/art\/[A-Za-z0-9_-]{40,}$/);

    // O mesmo dia, de novo: nada
    await ren.processarRenovacoesArt(AGORA);
    expect(correio.enviados).toHaveLength(1);
    // A 5 dias do fim: o lembrete; e não repete
    const perto = new Date(AGORA.getTime() + 15 * DIA);
    await ren.processarRenovacoesArt(perto);
    await ren.processarRenovacoesArt(perto);
    expect(correio.enviados.map((x) => x.tipo)).toEqual(["ART_RENOVACAO", "ART_RENOVACAO"]);
    const historico = (await chamar("art", "GET", { id: a })).json.envios.map((x: any) => `${x.etapa}:${x.ok}`);
    expect(historico.sort()).toEqual(["AVISO:true", "LEMBRETE:true"]);
  });

  it("duas rodadas ao mesmo tempo: um e-mail só; o nome com & chega puro ao assunto", async () => {
    await ligarRenovacao();
    await prisma.cliente.update({ where: { id: "c1" }, data: { nome: "Casa & Estilo (fictícia)" } });
    await novaArt({ numero: "SP-63", responsavelTecnicoId: "t1", termino: emDias(20) });
    const rs = await Promise.all([ren.processarRenovacoesDaEmpresa("e1", AGORA), ren.processarRenovacoesDaEmpresa("e1", AGORA), ren.processarRenovacoesDaEmpresa("e1", AGORA)]);
    expect(rs.map((r) => r.enviados).sort()).toEqual([0, 0, 1]);
    expect(correio.enviados).toHaveLength(1);
    expect(correio.enviados[0].variaveis.cliente_nome).toBe("Casa & Estilo (fictícia)");
  });

  it("e-mail que falhou fica no histórico e é tentado de novo; RT sem e-mail registra a falha UMA vez", async () => {
    await ligarRenovacao();
    await novaArt({ numero: "SP-61", responsavelTecnicoId: "t1", termino: emDias(20) });
    correio.falhar = true;
    expect(await ren.processarRenovacoesArt(AGORA)).toMatchObject({ enviados: 0, falhas: 1 });
    correio.falhar = false;
    expect(await ren.processarRenovacoesArt(AGORA)).toMatchObject({ enviados: 1 });

    await novaArt({ numero: "SP-62", responsavelTecnicoId: "t2", termino: emDias(20) });
    await ren.processarRenovacoesArt(AGORA);
    await ren.processarRenovacoesArt(AGORA);
    const semEmail = await prisma.artEnvio.findMany({ where: { art: { numero: "SP-62" } } });
    expect(semEmail).toHaveLength(1);
    expect(semEmail[0]).toMatchObject({ ok: false, etapa: "AVISO" });
    expect(semEmail[0].erro).toMatch(/não tem e-mail/);
    // Sem e-mail, nenhum link foi criado
    expect(await prisma.artRenovacao.count({ where: { art: { numero: "SP-62" } } })).toBe(0);
  });

  it("contrato com a vigência acabando antes da ART: o escritório é avisado antes e o e-mail diz \"aguardando renovação do contrato\"", async () => {
    await ligarRenovacao();
    await prisma.contrato.create({ data: { id: "k2", empresaId: "e1", clienteId: "c1", numero: "CT-2", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-04-01"), dataFim: new Date(`${emDias(10)}T00:00:00Z`) } });
    const a = await novaArt({ numero: "SP-63", responsavelTecnicoId: "t1", termino: emDias(20) });
    await chamar("itens", "POST", { id: a, form: formulario({ contratoId: "k2" }) });
    await ren.processarRenovacoesArt(AGORA);
    expect(correio.enviados.map((x) => `${x.tipo}>${x.para}`)).toEqual(["ART_ESCRITORIO>escritorio@exemplo.com", "ART_RENOVACAO>rt@exemplo.com"]);
    expect(correio.enviados[1].variaveis.dados_art).toMatch(/Aguardando renovação do contrato/);
    // O aviso ao escritório também é uma vez só
    await ren.processarRenovacoesArt(new Date(AGORA.getTime() + 15 * DIA));
    expect(correio.enviados.filter((x) => x.tipo === "ART_ESCRITORIO")).toHaveLength(1);
  });

  /* ───────────────────────── o link do RT ───────────────────────── */

  it("o link abre SÓ a ART dele; inválido é 404; receber a ART nova encerra a anterior, leva o PMOC e avisa o escritório; usado é 410", async () => {
    await ligarRenovacao();
    const a = await novaArt({ numero: "SP-70", responsavelTecnicoId: "t1", termino: emDias(20) });
    const b = await novaArt({ numero: "SP-71", responsavelTecnicoId: "t1", termino: emDias(25) });
    await prisma.pmoc.create({ data: { id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "Plano (fictício)", dataInicio: new Date("2027-01-01"), dataExpiracao: new Date("2027-12-31"), artId: a, artNumero: "SP-70" } });
    await ren.processarRenovacoesArt(AGORA);
    const tokens = correio.enviados.map((x) => [x.variaveis.art_numero, String(x.variaveis.link_renovacao).split("/art/")[1]]);
    const tokA = tokens.find(([n]) => n === "SP-70")![1];
    const tokB = tokens.find(([n]) => n === "SP-71")![1];

    sessao.atual = null; // o RT não tem login
    const abrir = await chamar("publico", "GET", { token: tokA });
    expect(abrir.status).toBe(200);
    expect(abrir.json.dados.artNumero).toBe("SP-70");
    expect(JSON.stringify(abrir.json)).not.toContain("SP-71");
    expect((await chamar("publico", "GET", { token: tokB })).json.dados.artNumero).toBe("SP-71");
    expect((await chamar("publico", "GET", { token: "x".repeat(43) })).status).toBe(404);
    expect((await chamar("publico", "GET", { token: "curto" })).status).toBe(404);

    // Sem o PDF: erro no campo; número já cadastrado: 409
    expect((await chamar("publico", "POST", { token: tokA, form: formulario({ numero: "SP-80", inicio: emDias(15), termino: emDias(380) }) })).status).toBe(400);
    expect((await chamar("publico", "POST", { token: tokA, form: formulario({ numero: "SP-71", inicio: emDias(15), termino: emDias(380), arquivo: pdf() }) })).status).toBe(409);

    correio.enviados = [];
    const r = await chamar("publico", "POST", { token: tokA, form: formulario({ numero: "SP-80", inicio: emDias(15), termino: emDias(380), arquivo: pdf("nova.pdf") }) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const nova = await prisma.art.findFirst({ where: { empresaId: "e1", numero: "SP-80" } });
    expect(nova).toMatchObject({ clienteId: "c1", responsavelTecnicoId: "t1", tipo: "INDIVIDUAL", arquivoNome: "nova.pdf" });
    expect(await prisma.art.findUnique({ where: { id: a } })).toMatchObject({ substituidaPorId: nova.id });
    expect((await prisma.art.findUnique({ where: { id: a } })).encerradaEm).not.toBeNull();
    expect(await prisma.pmoc.findUnique({ where: { id: "p1" } })).toMatchObject({ artId: nova.id, artNumero: "SP-80" });
    expect(correio.enviados.map((x) => `${x.tipo}>${x.para}`)).toEqual(["ART_ESCRITORIO>escritorio@exemplo.com"]);
    expect(correio.enviados[0].variaveis.mensagem_escritorio).toMatch(/SP-80/);
    // A outra ART não mudou
    expect((await prisma.art.findUnique({ where: { id: b } })).encerradaEm).toBeNull();

    // O link já usado: 410 (nem abre, nem recebe de novo)
    expect((await chamar("publico", "GET", { token: tokA })).status).toBe(410);
    expect((await chamar("publico", "POST", { token: tokA, form: formulario({ numero: "SP-81", inicio: emDias(15), termino: emDias(380), arquivo: pdf() }) })).status).toBe(410);
    // A ART encerrada não gera mais aviso (a 5 dias do fim da SP-71, só o lembrete dela)
    correio.enviados = [];
    await ren.processarRenovacoesArt(new Date(AGORA.getTime() + 20 * DIA));
    expect(correio.enviados.map((x) => x.variaveis.art_numero)).toEqual(["SP-71"]);
  });

  it("o link vence: depois da validade é 410", async () => {
    await ligarRenovacao();
    await novaArt({ numero: "SP-72", responsavelTecnicoId: "t1", termino: emDias(20) });
    await ren.processarRenovacoesArt(AGORA);
    const tok = tokenDoUltimo();
    vi.setSystemTime(new Date(AGORA.getTime() + 60 * DIA));
    expect((await chamar("publico", "GET", { token: tok })).status).toBe(410);
  });

  it("item da múltipla: o link renova SÓ o item (vira ART nova do contrato); a múltipla e os outros itens seguem", async () => {
    await ligarRenovacao();
    await prisma.contrato.create({ data: { id: "k3", empresaId: "e1", clienteId: "c1", numero: "CT-3", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-04-01"), dataFim: new Date("2028-03-31") } });
    const m = await novaArt({ numero: "SP-90", tipo: "MULTIPLA", responsavelTecnicoId: "t1", termino: emDias(300) });
    const i1 = (await chamar("itens", "POST", { id: m, form: formulario({ contratoId: "k3", termino: emDias(10) }, ) })).json.id;
    await chamar("itens", "POST", { id: m, form: formulario({ unidadeId: "u1" }) });
    await ren.processarRenovacoesArt(AGORA);
    expect(correio.enviados).toHaveLength(1); // só o item que vence
    const tok = tokenDoUltimo();
    expect((await chamar("publico", "GET", { token: tok })).json.dados.origem).toBe("ITEM_MULTIPLA");
    const r = await chamar("publico", "POST", { token: tok, form: formulario({ numero: "SP-91", inicio: emDias(5), termino: emDias(370), arquivo: pdf() }) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect((await prisma.art.findUnique({ where: { id: m } })).encerradaEm).toBeNull();
    expect((await prisma.artItem.findUnique({ where: { id: i1 } })).encerradoEm).not.toBeNull();
    expect(await prisma.artItem.count({ where: { artId: m, encerradoEm: null } })).toBe(1);
    expect(await prisma.contrato.findUnique({ where: { id: "k3" }, select: { artNumero: true, artVencimento: true } })).toMatchObject({ artNumero: "SP-91", artVencimento: new Date(`${emDias(370)}T00:00:00Z`) });
  });

  it("item de outro cliente: o e-mail e o link trazem os dados DELE, e a ART nova nasce no cadastro dele, com o PMOC do contrato", async () => {
    await ligarRenovacao();
    await prisma.contrato.create({ data: { id: "k4", empresaId: "e1", clienteId: "c2", numero: "CT-4", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-04-01"), dataFim: new Date("2028-03-31") } });
    const m = await novaArt({ numero: "SP-92", tipo: "MULTIPLA", responsavelTecnicoId: "t1", termino: emDias(300) });
    await chamar("itens", "POST", { id: m, form: formulario({ clienteId: "c2", contratoId: "k4", termino: emDias(10) }) });
    await chamar("itens", "POST", { id: m, form: formulario({ clienteId: "c1", unidadeId: "u1" }) });
    const vig = { dataInicio: new Date("2027-01-01"), dataExpiracao: new Date("2027-12-31"), artId: m, artNumero: "SP-92", empresaId: "e1" };
    await prisma.pmoc.createMany({ data: [
      { id: "pH", clienteId: "c2", unidadeId: "u2", contratoId: "k4", nome: "Plano do hotel (fictício)", ...vig },
      { id: "pC", clienteId: "c1", unidadeId: "u1", nome: "Plano do condomínio (fictício)", ...vig },
    ] });
    await ren.processarRenovacoesArt(AGORA);
    expect(correio.enviados.map((x) => x.variaveis.cliente_nome)).toEqual(["Hotel Brisa (fictício)"]);
    expect(correio.enviados[0].variaveis.dados_art).not.toContain("Aurora");
    const tok = tokenDoUltimo();
    expect((await chamar("publico", "GET", { token: tok })).json.dados.contratante).toMatchObject({ nome: "Hotel Brisa (fictício)", documento: "00.000.000/0004-00" });
    const r = await chamar("publico", "POST", { token: tok, form: formulario({ numero: "SP-93", inicio: emDias(5), termino: emDias(370), arquivo: pdf() }) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const nova = await prisma.art.findFirst({ where: { numero: "SP-93" }, select: { id: true, clienteId: true, itens: { select: { clienteId: true, contratoId: true } } } });
    expect(nova).toMatchObject({ clienteId: "c2", itens: [{ clienteId: "c2", contratoId: "k4" }] });
    expect(await prisma.pmoc.findUnique({ where: { id: "pH" }, select: { artId: true, artNumero: true } })).toEqual({ artId: nova.id, artNumero: "SP-93" });
    expect(await prisma.pmoc.findUnique({ where: { id: "pC" }, select: { artId: true, artNumero: true } })).toEqual({ artId: m, artNumero: "SP-92" });
  });
});
