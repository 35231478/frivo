/**
 * Decisão do Edione (30/12/2026): a ART que não cobre mais nenhum plano vigente não é encerrada sozinha; o Frivo avisa.
 *
 * O que se prova, nas rotas e no PostgreSQL de verdade:
 *  - publicar o plano renovado com outra ART avisa da anterior e NÃO a encerra; o plano antigo ainda em vigor segura a ART;
 *  - outro plano, rascunho, contrato, local ou obra ainda cobertos: sem aviso. Terminou o último, avisa;
 *  - na múltipla, vale por item: avisa, encerra, mantém e reabre um item sem mexer nos outros;
 *  - Manter: o aviso não volta. Encerrar e reabrir: ela volta como estava;
 *  - sem uso, não vence: nem Pendências, nem a ficha do plano, nem o e-mail ao responsável técnico;
 *  - a ART nunca usada segue avisando vencimento; a outra empresa não vê nem altera nada;
 *  - o SQL do PR só cria coluna e pode rodar de novo.
 * Dados fictícios. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_arts_sem_uso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** 10/03/2027, 12:00 em Brasília */
const AGORA = new Date("2027-03-10T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const correio = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("@/lib/email", () => ({
  emailConfigAtiva: vi.fn(async () => true),
  enviarEmail: vi.fn(async (_: string, p: any) => { correio.enviados.push(p); return { ok: true, para: p.para }; }),
  enviarEmailInterno: vi.fn(async () => ({ ok: true })),
}));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, empresaNome: "Empresa", role: "OPERADOR", permissoes, tecnicoId: null } };
};

const dia = (s: string) => new Date(`${s}T00:00:00Z`);
const PASSADO = { dataInicio: dia("2026-01-01"), dataExpiracao: dia("2026-12-31") };
const VIGENTE = { dataInicio: dia("2027-01-01"), dataExpiracao: dia("2027-12-31") };

describe.skipIf(!URL_PG)("ART que não cobre mais nenhum plano vigente (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/arts/art-server");
  let url = "";

  async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: Record<string, string> | { json: unknown }) {
    const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const f = new FormData();
    if (corpo && !("json" in corpo)) for (const [k, v] of Object.entries(corpo)) f.set(k, v);
    const json = corpo && "json" in corpo;
    const req = new NextRequest("https://app.exemplo.com/x", {
      method: metodo, headers: json ? { "Content-Type": "application/json" } : {},
      body: metodo === "GET" || metodo === "DELETE" ? undefined : json ? JSON.stringify((corpo as { json: unknown }).json) : f,
    });
    const r: Response = await mod[metodo](req, { params: Promise.resolve(params) });
    return { status: r.status, json: await r.json().catch(() => null) };
  }
  const naArt = (id: string, acao: string) => chamar("arts/[id]", "PUT", { id }, { acao });
  const noItem = (id: string, itemId: string, acao: string) => chamar("arts/[id]/itens/[itemId]", acao === "encerrar" ? "DELETE" : "PUT", { id, itemId }, { acao });

  const art = (id: string, extra: Record<string, unknown> = {}) => prisma.art.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: id.toUpperCase(), termino: dia("2027-02-28"), responsavelTecnicoId: "t1", ...extra } });
  const item = (id: string, artId: string, extra: Record<string, unknown> = {}) => prisma.artItem.create({ data: { id, empresaId: "e1", artId, clienteId: "c1", ...extra } });
  const plano = (id: string, artId: string | null, extra: Record<string, unknown> = {}) => prisma.pmoc.create({ data: {
    id, empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: `Plano ${id} (fictício)`, status: "PUBLICADO", ...PASSADO, artId, artNumero: artId?.toUpperCase() ?? null,
    responsavelTecnicoId: "t1", rtNome: "Eng. Fictício", rtCrea: "CREA-SP 1", ...extra,
  } });
  const contrato = (id: string, extra: Record<string, unknown> = {}) => prisma.contrato.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA", dataInicio: dia("2026-01-01"), status: "ATIVO", ...extra } });
  /** O que a pessoa vê: os avisos da lista, "ART" ou "ART:item" */
  const avisos = async (empresaId = "e1") => (await srv.listarArts(empresaId, {}, AGORA)).flatMap((a) => a.avisosSemUso.map((x) => (x.itemId ? `${x.numero}:${x.itemId}` : x.numero))).sort();
  const contagem = () => srv.contarAvisosArt("e1", AGORA);
  const publicar = (pmocId: string) => chamar("pmocs/publicar", "POST", {}, { json: { pmocId } });

  beforeAll(async () => {
    url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/arts/art-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "00.000.000/0001-00", email: "empresa@exemplo.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "00.000.000/0002-00", email: "outra@exemplo.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@exemplo.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "beto@exemplo.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "00.000.000/0003-00" },
      { id: "c2", empresaId: "e1", nome: "Hotel Brisa (fictício)", cpfCnpj: "00.000.000/0004-00" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Torre A" },
      { id: "u2", empresaId: "e1", clienteId: "c1", nome: "Torre B" },
      { id: "u3", empresaId: "e1", clienteId: "c2", nome: "Recepção" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Eng. Fictício", cpf: "00000000001", telefone: "11999990000", email: "rt@exemplo.com", tipo: "RESPONSAVEL_TECNICO", crea: "CREA-SP 1" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca (fictícia)", modelo: "M1" } });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.projeto.deleteMany({});
    await prisma.artRenovacao.deleteMany({});
    await prisma.artEnvio.deleteMany({});
    await prisma.pmoc.deleteMany({});
    await prisma.artItem.deleteMany({});
    await prisma.orcamento.deleteMany({});
    await prisma.art.deleteMany({});
    await prisma.contrato.deleteMany({});
    await prisma.configuracao.deleteMany({});
    correio.enviados = [];
    como();
  });

  it("publicar o plano renovado com outra ART avisa da anterior e não a encerra; publicar de novo não repete", async () => {
    await art("a26"); await art("a27", { termino: dia("2027-12-31") });
    await plano("p26", "a26");
    await plano("p27", "a27", { status: "RASCUNHO", ...VIGENTE, equipamentos: { create: [{ equipamentoId: "eq1" }] } });
    const r = await publicar("p27");
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.artsSemUso).toEqual([{ artId: "a26", itemId: null, numero: "A26", clienteNome: "Condomínio Aurora (fictício)", item: null }]);
    expect((await prisma.art.findUnique({ where: { id: "a26" } })).encerradaEm).toBeNull();
    expect((await publicar("p27")).json).toMatchObject({ jaPublicado: true, artsSemUso: [] });
    // Nos outros três lugares: a lista, a ART aberta e as Pendências
    expect(await avisos()).toEqual(["A26"]);
    expect((await chamar("arts/[id]", "GET", { id: "a26" })).json).toMatchObject({ semUso: true, avisosSemUso: [{ numero: "A26" }] });
    expect(await contagem()).toMatchObject({ artsSemUso: 1, artSemUso: { artId: "a26", numero: "A26" }, artsVencidas: 0, artsVencendo: 0 });
  });

  it("o plano antigo ainda em vigor segura a ART: publicar o do ano seguinte não avisa; no dia seguinte ao fim, avisa", async () => {
    await art("a26", { termino: dia("2027-03-31") }); await art("a27", { termino: dia("2028-03-31") });
    await plano("p26", "a26", { dataInicio: dia("2026-04-01"), dataExpiracao: dia("2027-03-31") });
    await plano("p27", "a27", { status: "RASCUNHO", dataInicio: dia("2027-04-01"), dataExpiracao: dia("2028-03-31"), equipamentos: { create: [{ equipamentoId: "eq1" }] } });
    expect((await publicar("p27")).json.artsSemUso).toEqual([]);
    expect((await contagem()).artsVencendo).toBe(1); // ainda em uso: o vencimento continua avisando
    expect((await srv.contarAvisosArt("e1", new Date("2027-04-01T15:00:00Z"))).artsSemUso).toBe(1);
  });

  it("trocar só a ART do plano publicado, na edição: avisa da que saiu, e o histórico do plano guarda qual foi", async () => {
    await art("a1"); await art("a2", { termino: dia("2027-12-31") });
    await plano("p1", "a1", { ...VIGENTE, equipamentos: { create: [{ equipamentoId: "eq1" }] } });
    const corpo = { nome: "Plano (fictício)", clienteId: "c1", unidadeId: "u1", status: "PUBLICADO", dataInicio: "2027-01-01", dataExpiracao: "2027-12-31", responsavelTecnicoId: "t1", rtNome: "Eng. Fictício", rtCrea: "CREA-SP 1" };
    const r = await chamar("pmocs/[id]", "PUT", { id: "p1" }, { json: { ...corpo, artId: "a2", artNumero: "A2" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.artsSemUso.map((a: any) => a.numero)).toEqual(["A1"]);
    expect(await prisma.pmocHistorico.findFirst({ where: { pmocId: "p1", acao: "ART do plano trocada" }, select: { detalhes: true } })).toEqual({ detalhes: "De ART A1 para ART A2." });
    expect(await avisos()).toEqual(["A1"]);
    // Salvar sem mudar a ART não repete o aviso nem o histórico
    expect((await chamar("pmocs/[id]", "PUT", { id: "p1" }, { json: { ...corpo, artId: "a2", artNumero: "A2" } })).json.artsSemUso).toEqual([]);
    expect(await prisma.pmocHistorico.count({ where: { pmocId: "p1", acao: "ART do plano trocada" } })).toBe(1);
  });

  it("ainda cobre outro plano, um rascunho ou o plano que digitou o número: sem aviso", async () => {
    await art("a1"); await plano("p1", "a1");
    expect(await avisos()).toEqual(["A1"]);
    await plano("p2", "a1", { ...VIGENTE, unidadeId: "u2" });
    expect(await avisos()).toEqual([]);
    await prisma.pmoc.update({ where: { id: "p2" }, data: { status: "RASCUNHO" } });
    expect(await avisos()).toEqual([]);
    await prisma.pmoc.update({ where: { id: "p2" }, data: { status: "PUBLICADO", artId: null, artNumero: "ART a1" } });
    expect(await avisos()).toEqual([]);
    await prisma.pmoc.update({ where: { id: "p2" }, data: { ativo: false } });
    expect(await avisos()).toEqual(["A1"]);
  });

  it("ainda cobre um contrato ou um local: sem aviso; outra ART assumiu, ou o contrato terminou: avisa", async () => {
    await contrato("k1"); await contrato("k2");
    await art("a1"); await art("a2", { termino: dia("2027-12-31") });
    await plano("p1", "a1", { contratoId: "k1" });
    await item("i1", "a1", { contratoId: "k1" }); await item("i2", "a1", { contratoId: "k2" });
    expect(await avisos()).toEqual([]);
    // O plano novo do k1 sai com a a2: só o k2 segura a a1
    await plano("p2", "a2", { ...VIGENTE, contratoId: "k1" });
    expect(await avisos()).toEqual([]);
    await prisma.contrato.update({ where: { id: "k2" }, data: { status: "SUSPENSO" } });
    expect(await avisos()).toEqual([]);
    await prisma.contrato.update({ where: { id: "k2" }, data: { status: "ENCERRADO" } });
    expect(await avisos()).toEqual(["A1"]);
    // O local sem outro plano em vigor também segura
    const i3 = await item("i3", "a1", { unidadeId: "u2" });
    expect(await avisos()).toEqual([]);
    await plano("p3", "a2", { ...VIGENTE, unidadeId: "u2" });
    expect(await avisos()).toEqual(["A1"]);
    expect(i3.id).toBe("i3");
  });

  it("ainda cobre uma obra: sem aviso até a obra terminar; o orçamento sem obra segura enquanto está aberto", async () => {
    await art("a1"); await plano("p1", "a1");
    await prisma.orcamento.create({ data: { id: "o1", empresaId: "e1", clienteId: "c1", codigo: "ORC-1", tokenPublico: "tok-ficticio-1", nome: "Obra (fictícia)", criadoPorId: "uA", status: "ENVIADO", artId: "a1", artNumero: "A1" } });
    expect(await avisos()).toEqual([]);
    await prisma.projeto.create({ data: { id: "ob1", empresaId: "e1", clienteId: "c1", numero: "OBR-1", titulo: "Obra (fictícia)", situacao: "EM_EXECUCAO", orcamentoId: "o1" } });
    await prisma.orcamento.update({ where: { id: "o1" }, data: { status: "APROVADO" } });
    expect(await avisos()).toEqual([]);
    await prisma.projeto.update({ where: { id: "ob1" }, data: { situacao: "ENTREGUE" } });
    expect(await avisos()).toEqual(["A1"]);
  });

  it("múltipla, por item: avisa, encerra e reabre um sem mexer nos outros", async () => {
    await art("m1", { tipo: "MULTIPLA" }); await art("a2", { termino: dia("2027-12-31") });
    await item("i1", "m1", { unidadeId: "u1" }); await item("i2", "m1", { unidadeId: "u2" }); await item("i3", "m1", { clienteId: "c2", unidadeId: "u3", termino: dia("2027-03-20") });
    await plano("p1", "m1"); await plano("p2", "m1", { unidadeId: "u2", ...VIGENTE }); await plano("p3", "m1", { clienteId: "c2", unidadeId: "u3", ...VIGENTE });
    await plano("p4", "a2", VIGENTE);
    expect(await avisos()).toEqual(["M1:i1"]);
    // O item sem uso (vencido em 28/02) não conta; os outros dois, sim
    expect(await contagem()).toMatchObject({ artsSemUso: 1, artsVencidas: 1, artsVencendo: 1, artVencendo: { clienteNome: "Hotel Brisa (fictício)" } });
    expect((await noItem("m1", "i1", "encerrar")).status).toBe(200);
    expect(await avisos()).toEqual([]);
    expect((await prisma.art.findUnique({ where: { id: "m1" } })).encerradaEm).toBeNull();
    expect(await prisma.artItem.count({ where: { artId: "m1", encerradoEm: null } })).toBe(2);
    expect((await noItem("m1", "i1", "reabrir")).status).toBe(200);
    expect(await avisos()).toEqual(["M1:i1"]);
    expect((await noItem("m1", "i1", "manter")).status).toBe(200);
    expect(await avisos()).toEqual([]);
    expect((await contagem()).artsVencidas).toBe(1);
    // Manter vale para aquele item: o seguinte que ficar sem uso avisa
    await prisma.pmoc.update({ where: { id: "p2" }, data: PASSADO });
    await plano("p5", "a2", { unidadeId: "u2", ...VIGENTE });
    expect(await avisos()).toEqual(["M1:i2"]);
  });

  it("reabrir o item de contrato que já está em outra ART é recusado, com o número dela; o renovado também", async () => {
    await contrato("k1");
    await art("m1", { tipo: "MULTIPLA" }); await art("a2");
    await item("i1", "m1", { contratoId: "k1", encerradoEm: new Date() }); await item("i2", "a2", { contratoId: "k1" });
    const r = await noItem("m1", "i1", "reabrir");
    expect([r.status, r.json.erro]).toEqual([409, "O contrato deste item já está na ART A2. O item continua encerrado."]);
    await prisma.artItem.update({ where: { id: "i2" }, data: { encerradoEm: new Date() } });
    await prisma.artItem.update({ where: { id: "i1" }, data: { substituidoPorArtId: "a2" } });
    expect((await noItem("m1", "i1", "reabrir")).status).toBe(409);
    await prisma.artItem.update({ where: { id: "i1" }, data: { substituidoPorArtId: null } });
    expect((await noItem("m1", "i1", "reabrir")).status).toBe(200);
    expect((await prisma.contrato.findUnique({ where: { id: "k1" } })).artNumero).toBe("M1");
  });

  it("encerrada, deixa de ser a ART atual do contrato: vira a anterior, o plano novo não a herda, e reabrir devolve", async () => {
    const { artsDoContrato } = await import("@/lib/arts/do-contrato");
    const { rtEArtDoContrato, artsDosContratos } = await import("@/lib/pmoc-rt-art-do-contrato-server");
    const doContrato = async (id = "k1") => {
      const c = await prisma.contrato.findUnique({ where: { id }, select: { id: true, clienteId: true, artNumero: true } });
      const r = (await artsDoContrato("e1", [c])).get(id)!;
      return { atual: r.atual?.numero ?? null, digitada: r.digitada, anterior: r.anterior && `${r.anterior.numero} ${r.anterior.encerrada ? "encerrada" : "retirada"}` };
    };
    await contrato("k1"); await art("a26");
    await prisma.$transaction((tx: any) => srv.definirArtDoContrato(tx, "e1", "k1", "c1", "a26"));
    expect(await doContrato()).toEqual({ atual: "A26", digitada: null, anterior: null });

    expect((await naArt("a26", "encerrar")).status).toBe(200);
    expect(await doContrato()).toEqual({ atual: null, digitada: null, anterior: "A26 encerrada" });
    expect(await rtEArtDoContrato("e1", "k1")).toMatchObject({ artId: null, artNumero: null });
    expect((await artsDosContratos("e1", ["k1"])).size).toBe(0);
    // O número gravado no contrato não é apagado: reaberta, tudo volta
    expect((await prisma.contrato.findUnique({ where: { id: "k1" } })).artNumero).toBe("A26");
    expect((await naArt("a26", "reabrir")).status).toBe(200);
    expect(await doContrato()).toEqual({ atual: "A26", digitada: null, anterior: null });
    expect(await rtEArtDoContrato("e1", "k1")).toMatchObject({ artId: "a26", artNumero: "A26" });

    // Escolhida a nova, ela é a atual, e a encerrada some
    await naArt("a26", "encerrar"); await art("a27", { termino: dia("2027-12-31") });
    await prisma.$transaction((tx: any) => srv.definirArtDoContrato(tx, "e1", "k1", "c1", "a27"));
    expect(await doContrato()).toEqual({ atual: "A27", digitada: null, anterior: null });

    // Item da múltipla encerrado; número digitado de uma ART encerrada sem item; número digitado sem cadastro; retirado de uma ART aberta
    await art("m1", { tipo: "MULTIPLA" }); await contrato("k2"); await item("i2", "m1", { contratoId: "k2" }); await srv.espelhar(prisma, "e1", "m1");
    await noItem("m1", "i2", "encerrar");
    expect(await doContrato("k2")).toEqual({ atual: null, digitada: null, anterior: "M1 encerrada" });
    await contrato("k3", { artNumero: "ART a26" });
    expect(await doContrato("k3")).toEqual({ atual: null, digitada: null, anterior: "A26 encerrada" });
    await contrato("k4", { artNumero: "SP-777" });
    expect(await doContrato("k4")).toEqual({ atual: null, digitada: "SP-777", anterior: null });
    await prisma.$transaction((tx: any) => srv.definirArtDoContrato(tx, "e1", "k1", "c1", null));
    expect(await doContrato()).toEqual({ atual: null, digitada: null, anterior: "A27 retirada" });
    await contrato("k5");
    expect(await doContrato("k5")).toEqual({ atual: null, digitada: null, anterior: null });
    // Outra empresa não lê os itens desta
    expect((await artsDoContrato("e2", [{ id: "k1", clienteId: "c1", artNumero: null }])).get("k1")).toEqual({ atual: null, digitada: null, anterior: null });
  });

  it("contrato sem ART atual: sugere a do plano vigente, nada é gravado antes de Usar, e só quem edita contratos confirma", async () => {
    const { artsDoContrato, artsSugeridas } = await import("@/lib/arts/do-contrato");
    const lerContrato = (id: string) => prisma.contrato.findUnique({ where: { id } });
    const sugeridas = async (id = "k1", empresaId = "e1") => {
      const c = await lerContrato(id);
      return (await artsSugeridas(empresaId, c, (await artsDoContrato(empresaId, [c])).get(id)!, AGORA)).map((a) => `${a.numero} ${a.termino} ${a.planos.length}`);
    };
    const usar = (id: string, artId: string) => chamar("contratos/[id]/art", "POST", { id }, { json: { artId } });
    await contrato("k1"); await art("a26");
    await prisma.$transaction((tx: any) => srv.definirArtDoContrato(tx, "e1", "k1", "c1", "a26"));
    await art("a27", { termino: dia("2027-12-31") });
    await plano("p26", "a26", { contratoId: "k1" }); await plano("p27", "a27", { contratoId: "k1", ...VIGENTE }); await plano("p27b", "a27", { contratoId: "k1", unidadeId: "u2", ...VIGENTE });
    // Com ART atual, não sugere nem troca
    expect(await sugeridas()).toEqual([]);
    expect((await usar("k1", "a27")).status).toBe(409);

    await naArt("a26", "encerrar");
    const antes = await lerContrato("k1");
    expect(await sugeridas()).toEqual(["A27 2027-12-31 2"]);
    expect(await lerContrato("k1")).toEqual(antes);
    expect(await prisma.artItem.count({ where: { artId: "a27" } })).toBe(0);

    // Sem Contratos › Editar, de outra empresa ou com outra ART: recusado, e nada muda
    como(montarPermissoes({ contratos: ["visualizar"], clientes: ["visualizar", "editar"] }));
    expect((await usar("k1", "a27")).status).toBe(403);
    como(permissoesTotais(), "e2");
    expect((await usar("k1", "a27")).status).toBe(404);
    como();
    expect((await usar("k1", "a26")).status).toBe(409);
    expect(await lerContrato("k1")).toEqual(antes);

    // Confirmada: vira a atual, com o número e o vencimento, uma linha no Histórico; repetir o toque não duplica
    expect(await usar("k1", "a27")).toEqual({ status: 200, json: { numero: "A27" } });
    expect((await usar("k1", "a27")).status).toBe(200);
    expect(await lerContrato("k1")).toMatchObject({ artNumero: "A27", artVencimento: dia("2027-12-31") });
    expect(await prisma.artItem.count({ where: { artId: "a27", contratoId: "k1", encerradoEm: null } })).toBe(1);
    expect((await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: "k1" } })).map((h: any) => [h.motivo, h.usuarioId])).toEqual([["ART: A26 → A27", "uA"]]);
    expect(await sugeridas()).toEqual([]);
    // A pessoa tirou esta ART do contrato: não volta como sugestão
    await prisma.$transaction((tx: any) => srv.definirArtDoContrato(tx, "e1", "k1", "c1", null));
    expect(await sugeridas()).toEqual([]);
  });

  it("não sugere a ART vencida, a de plano que não está em vigor, nem por cima de número digitado; na múltipla, vale o término do item", async () => {
    const { artsDoContrato, artsSugeridas } = await import("@/lib/arts/do-contrato");
    const sugeridas = async (id: string) => {
      const c = await prisma.contrato.findUnique({ where: { id } });
      return (await artsSugeridas("e1", c, (await artsDoContrato("e1", [c])).get(id)!, AGORA)).map((a) => `${a.numero} ${a.termino}`);
    };
    await art("a27", { termino: dia("2027-12-31") }); await art("velha");
    const caso = async (id: string, artId: string, doPlano: Record<string, unknown> = {}, doContrato: Record<string, unknown> = {}) => {
      await contrato(id, doContrato); await plano(`p-${id}`, artId, { contratoId: id, ...VIGENTE, ...doPlano }); return sugeridas(id);
    };
    expect(await caso("k1", "a27")).toEqual(["A27 2027-12-31"]);
    expect(await caso("k2", "velha")).toEqual([]);
    expect(await caso("k3", "a27", PASSADO)).toEqual([]);
    expect(await caso("k4", "a27", { status: "RASCUNHO" })).toEqual([]);
    expect(await caso("k5", "a27", { dataInicio: dia("2027-04-01") })).toEqual([]);
    expect(await caso("k6", "a27", {}, { status: "CANCELADO" })).toEqual([]);
    expect(await caso("k7", "a27", {}, { artNumero: "SP-777" })).toEqual([]);
    expect(await caso("k8", "a27", {}, { artNumero: "ART a27" })).toEqual(["A27 2027-12-31"]);

    await art("m1", { tipo: "MULTIPLA", clienteId: "c2", termino: null }); await item("i1", "m1", { unidadeId: "u1", termino: dia("2027-08-31") });
    expect(await caso("k9", "m1")).toEqual(["M1 2027-08-31"]);
    // Encerrada depois de a tela abrir: a confirmação é recusada
    await naArt("a27", "encerrar");
    expect((await chamar("contratos/[id]/art", "POST", { id: "k1" }, { json: { artId: "a27" } })).status).toBe(409);
    expect(await sugeridas("k1")).toEqual([]);
  });

  it("publicar pela proposta ou pelo contrato devolve o mesmo aviso, sem encerrar a ART", async () => {
    await art("a26"); await art("a27", { termino: dia("2027-12-31") }); await contrato("k1");
    await plano("p26", "a26", { contratoId: "k1" });
    await plano("p27", null, { status: "RASCUNHO", contratoId: "k1", ...VIGENTE, equipamentos: { create: [{ equipamentoId: "eq1" }] } });
    expect((await chamar("pmocs/do-contrato/completar", "POST", {}, { json: { contratoId: "k1", artId: "a27" } })).status).toBe(200);
    const r = await chamar("pmocs/do-contrato/publicar", "POST", {}, { json: { pmocId: "p27" } });
    expect(r.json.artsSemUso, JSON.stringify(r.json)).toEqual([expect.objectContaining({ artId: "a26", itemId: null, numero: "A26" })]);
    expect((await prisma.art.findUnique({ where: { id: "a26" } })).encerradaEm).toBeNull();
  });

  it("Manter: o aviso não volta, nem depois de usar e parar de usar; Encerrar e reabrir devolvem a ART como estava", async () => {
    await art("a1"); await art("b1"); await plano("p1", "a1"); await plano("p2", "b1", { unidadeId: "u2" });
    expect(await avisos()).toEqual(["A1", "B1"]);
    expect((await naArt("a1", "manter")).status).toBe(200);
    expect(await avisos()).toEqual(["B1"]);
    await plano("p3", "a1", VIGENTE);
    await prisma.pmoc.delete({ where: { id: "p3" } });
    expect(await avisos()).toEqual(["B1"]);
    expect((await naArt("b1", "encerrar")).status).toBe(200);
    expect([await avisos(), (await contagem()).artsSemUso]).toEqual([[], 0]);
    expect((await naArt("b1", "reabrir")).status).toBe(200);
    expect(await avisos()).toEqual(["B1"]);
  });

  it("sem uso, não vence: nem Pendências, nem a ficha do plano, nem e-mail ao RT; a nunca usada segue avisando", async () => {
    await prisma.configuracao.create({ data: { empresaId: "e1", artRenovacaoAuto: true, artAvisoDias: 30, artLembreteDias: 7, artEmailEscritorio: "escritorio@exemplo.com" } });
    await art("a1"); await plano("p1", "a1");
    await art("nova");
    const c = await contagem();
    expect([c.artsVencidas, c.artVencida?.numero, c.artsSemUso]).toEqual([1, "NOVA", 1]);
    expect(await srv.avisoDaArtDoPlano("e1", "a1", { clienteId: "c1", unidadeId: "u1" }, AGORA)).toBeNull();
    const { processarRenovacoesDaEmpresa } = await import("@/lib/arts/renovacao-server");
    await processarRenovacoesDaEmpresa("e1", AGORA);
    expect(correio.enviados.map((e) => e.variaveis.art_numero)).toEqual(["NOVA"]);
    // Mantida, continua sem avisar vencimento
    await naArt("a1", "manter");
    expect(await contagem()).toMatchObject({ artsVencidas: 1, artsSemUso: 0 });
  });

  it("sem Clientes › Editar não decide; a outra empresa não vê nem altera", async () => {
    await art("a1"); await plano("p1", "a1"); await art("m1", { tipo: "MULTIPLA" }); await item("i1", "m1", { unidadeId: "u1" });
    como(montarPermissoes({ clientes: ["visualizar"] }));
    expect([(await naArt("a1", "manter")).status, (await noItem("m1", "i1", "manter")).status]).toEqual([403, 403]);
    como(permissoesTotais(), "e2");
    expect(await avisos("e2")).toEqual([]);
    expect([(await naArt("a1", "manter")).status, (await noItem("m1", "i1", "manter")).status, (await noItem("m1", "i1", "reabrir")).status]).toEqual([404, 404, 404]);
    expect((await prisma.art.findUnique({ where: { id: "a1" } })).manterSemUsoEm).toBeNull();
  });

  it("o SQL do PR só cria as duas colunas, roda duas vezes e não altera nenhuma linha", async () => {
    const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-07-22_art_sem_uso.sql"), "utf8");
    expect(sql.replace(/^--.*$/gm, "")).not.toMatch(/\b(UPDATE|DELETE|INSERT|DROP|TRUNCATE)\b/i);
    await art("a1");
    await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}"."arts" DROP COLUMN "manter_sem_uso_em"`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}"."art_itens" DROP COLUMN "manter_sem_uso_em"`);
    for (const _ of [1, 2]) execFileSync("psql", [URL_PG!, "-q", "-v", "ON_ERROR_STOP=1"], { input: `SET search_path TO ${SCHEMA};\n${sql}`, stdio: ["pipe", "pipe", "pipe"] });
    expect(await prisma.art.findUnique({ where: { id: "a1" }, select: { manterSemUsoEm: true, encerradaEm: true } })).toEqual({ manterSemUsoEm: null, encerradaEm: null });
    expect((await naArt("a1", "manter")).status).toBe(200);
  });
});
