/**
 * Licitações, fase 1 (PR C): as DATAS CRÍTICAS nas rotas e regras de verdade, sobre PostgreSQL.
 *
 * O que se prova:
 *  - o módulo desligado barra as datas (403, até o administrador);
 *  - permissão: 401 sem sessão; só Visualizar lê, mas não cria, não altera, não conclui, não exclui;
 *  - data: tipo, "Outra" pede o que é, data e hora válidas; sem hora vale o dia todo (23:59 de Brasília); o
 *    responsável é pessoa ATIVA da empresa; alterar, concluir, reabrir e excluir;
 *  - empresa: cartão e data de outra empresa são 404, e data de outro cartão também; as listas só trazem as da empresa;
 *  - próximas: as que passaram sem concluir e as de até 7 dias; a sessão dos abertos; Perdida não entra, Ganha entra;
 *    `?todas=1` traz as de depois e os cartões; o cartão mostra a data mais próxima;
 *  - documentos que vencem antes da sessão: só com o módulo Documentos da empresa ligado E a permissão de vê-lo;
 *  - o sino e as Pendências: atrasadas e chegando entram no número; módulo desligado zera; o documento antes da sessão
 *    fica só no painel.
 * Dados fictícios. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { chaveDiaBR, deLocalBR, inicioHojeBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_licit_datas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "OPERADOR") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, empresaNome: "Empresa", role, permissoes, tecnicoId: null } };
};

const ROTAS = { todas: "api/licitacoes/datas", cartao: "api/licitacoes/[id]/datas", data: "api/licitacoes/[id]/datas/[dataId]", lista: "api/licitacoes" } as const;

async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; dataId?: string; json?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${ROTAS[rota]}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${op.query ? `?${op.query}` : ""}`, {
    method: metodo,
    headers: op.json !== undefined ? { "Content-Type": "application/json" } : {},
    body: op.json !== undefined ? JSON.stringify(op.json) : undefined,
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", dataId: op.dataId ?? "" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

/** "AAAA-MM-DD" daqui a n dias (Brasília) */
const dia = (n: number) => chaveDiaBR(inicioHojeBR(new Date(), n));

describe.skipIf(!URL_PG)("Licitações: as datas críticas (PostgreSQL real)", () => {
  let prisma: any;
  let modulos: typeof import("@/lib/modulos/servidor");

  async function ligar(empresaId: string, modulo: string, ativo = true) {
    await prisma.empresaModulo.upsert({ where: { empresaId_modulo: { empresaId, modulo } }, update: { ativo }, create: { empresaId, modulo, ativo } });
    modulos.esquecerModulos();
  }
  let n = 0;
  async function cartao(op: { empresaId?: string; sessao?: string | null; etapa?: string; numero?: string } = {}) {
    const l = await prisma.licitacao.create({
      data: {
        empresaId: op.empresaId ?? "e1", numero: op.numero ?? `PE ${++n}/2027`, orgao: "Órgão fictício", objeto: "Objeto fictício",
        etapa: op.etapa ?? "TRIAGEM", sessaoEm: op.sessao ? deLocalBR(op.sessao) : null,
      },
      select: { id: true },
    });
    return l.id as string;
  }
  async function novaData(id: string, json: Record<string, unknown>) {
    como();
    const r = await chamar("cartao", "POST", { id, json });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  }
  const limpar = async () => { await prisma.licitacaoData.deleteMany({}); await prisma.licitacao.deleteMany({}); await prisma.documentoEmpresa.deleteMany({}); };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    modulos = await import("@/lib/modulos/servidor");
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa A (fictícia)", cnpj: "00.000.000/0001-00", email: "empresa@exemplo.com" },
      { id: "e2", nome: "Empresa B (fictícia)", cnpj: "00.000.000/0002-00", email: "outra@exemplo.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@exemplo.com", senha: "x" },
      { id: "uC", empresaId: "e1", nome: "Caio (fictício, inativo)", email: "caio@exemplo.com", senha: "x", ativo: false },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "beto@exemplo.com", senha: "x" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o módulo desligado barra as datas (até o administrador)", async () => {
    const id = await cartao();
    modulos.esquecerModulos();
    como(permissoesTotais(), "e1", "ADMIN");
    for (const [rota, metodo] of [["todas", "GET"], ["cartao", "GET"], ["cartao", "POST"]] as const) {
      const r = await chamar(rota, metodo, { id, json: metodo === "POST" ? { tipo: "VISITA", dia: dia(2) } : undefined });
      expect(r.status, `${rota} ${metodo}`).toBe(403);
      expect(r.json.modulo).toBe("licitacoes");
    }
    await ligar("e1", "licitacoes");
    await ligar("e2", "licitacoes");
    expect((await chamar("cartao", "GET", { id })).status).toBe(200);
    await limpar();
  });

  it("permissão: 401 sem sessão; só Visualizar lê, mas não cria, não altera, não conclui, não exclui", async () => {
    const id = await cartao();
    const dataId = await novaData(id, { tipo: "VISITA", dia: dia(2) });
    sessao.atual = null;
    expect((await chamar("todas", "GET")).status).toBe(401);
    como(montarPermissoes({ licitacao: ["visualizar"] }));
    expect((await chamar("todas", "GET")).status).toBe(200);
    expect((await chamar("cartao", "GET", { id })).status).toBe(200);
    expect((await chamar("cartao", "POST", { id, json: { tipo: "VISITA", dia: dia(2) } })).status).toBe(403);
    expect((await chamar("data", "PUT", { id, dataId, json: { tipo: "VISITA", dia: dia(3) } })).status).toBe(403);
    expect((await chamar("data", "PATCH", { id, dataId, json: { concluida: true } })).status).toBe(403);
    expect((await chamar("data", "DELETE", { id, dataId })).status).toBe(403);
    // Criar cartão não é editar: só "Criar" também não mexe nas datas
    como(montarPermissoes({ licitacao: ["visualizar", "criar"] }));
    expect((await chamar("cartao", "POST", { id, json: { tipo: "VISITA", dia: dia(2) } })).status).toBe(403);
    await limpar();
  });

  it("data: validação, sem hora vale o dia todo, responsável ativo da empresa; alterar, concluir, reabrir e excluir", async () => {
    const id = await cartao();
    como();
    const vazio = await chamar("cartao", "POST", { id, json: {} });
    expect(vazio.status).toBe(400);
    expect(Object.keys(vazio.json.campos).sort()).toEqual(["dia", "tipo"]);
    expect((await chamar("cartao", "POST", { id, json: { tipo: "OUTRA", dia: dia(2) } })).json.campos).toEqual({ descricao: "Diga que data é." });
    expect((await chamar("cartao", "POST", { id, json: { tipo: "VISITA", dia: "2027-02-30" } })).json.campos).toEqual({ dia: "Data inválida. Confira o dia, o mês e o ano." });
    expect((await chamar("cartao", "POST", { id, json: { tipo: "VISITA", dia: dia(2), hora: "25:00" } })).json.campos).toEqual({ hora: "Hora inválida. Use o formato 00:00." });
    expect((await chamar("cartao", "POST", { id, json: { tipo: "VISITA", dia: dia(2), responsavelId: "uC" } })).status).toBe(404);
    expect((await chamar("cartao", "POST", { id, json: { tipo: "VISITA", dia: dia(2), responsavelId: "uB" } })).status).toBe(404);

    const semHora = await novaData(id, { tipo: "ESCLARECIMENTO", dia: "2027-04-02" });
    let d = await prisma.licitacaoData.findUnique({ where: { id: semHora } });
    expect([d.quando.toISOString(), d.temHora, d.criadoPorId]).toEqual(["2027-04-03T02:59:00.000Z", false, "uA"]);
    const comHora = await novaData(id, { tipo: "OUTRA", descricao: "Prova de conceito", dia: "2027-04-05", hora: "09:30", responsavelId: "uA" });
    d = await prisma.licitacaoData.findUnique({ where: { id: comHora } });
    expect([d.quando.toISOString(), d.temHora, d.descricao, d.responsavelId]).toEqual(["2027-04-05T12:30:00.000Z", true, "Prova de conceito", "uA"]);

    let r = await chamar("data", "PUT", { id, dataId: comHora, json: { tipo: "VISITA", dia: "2027-04-06" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    d = await prisma.licitacaoData.findUnique({ where: { id: comHora } });
    expect([d.tipo, d.temHora, d.responsavelId]).toEqual(["VISITA", false, null]);

    expect((await chamar("data", "PATCH", { id, dataId: comHora, json: { concluida: "sim" } })).status).toBe(400);
    expect((await chamar("data", "PATCH", { id, dataId: comHora, json: { concluida: true } })).status).toBe(200);
    r = await chamar("cartao", "GET", { id });
    // a aberta primeiro, a concluída depois; as pessoas da empresa vêm junto (as ativas)
    expect(r.json.datas.map((x: any) => [x.tipo, !!x.concluidaEm])).toEqual([["ESCLARECIMENTO", false], ["VISITA", true]]);
    expect(r.json.pessoas.map((p: any) => p.id)).toEqual(["uA"]);
    expect((await chamar("data", "PATCH", { id, dataId: comHora, json: { concluida: false } })).status).toBe(200);
    expect((await prisma.licitacaoData.findUnique({ where: { id: comHora } })).concluidaEm).toBeNull();

    expect((await chamar("data", "DELETE", { id, dataId: comHora })).status).toBe(200);
    expect(await prisma.licitacaoData.count({ where: { licitacaoId: id } })).toBe(1);
    // excluir o cartão leva as datas
    await prisma.licitacao.delete({ where: { id } });
    expect(await prisma.licitacaoData.count()).toBe(0);
    await limpar();
  });

  it("empresa: cartão e data de outra empresa são 404; data de outro cartão também; as listas são da própria empresa", async () => {
    const meu = await cartao(), outroMeu = await cartao();
    const deles = await cartao({ empresaId: "e2" });
    const minha = await novaData(meu, { tipo: "VISITA", dia: dia(1) });
    como(permissoesTotais(), "e2");
    const dele = (await chamar("cartao", "POST", { id: deles, json: { tipo: "PROPOSTA", dia: dia(1) } })).json.id;

    como();
    expect((await chamar("cartao", "GET", { id: deles })).status).toBe(404);
    expect((await chamar("cartao", "POST", { id: deles, json: { tipo: "VISITA", dia: dia(1) } })).status).toBe(404);
    for (const [metodo, json] of [["PUT", { tipo: "VISITA", dia: dia(1) }], ["PATCH", { concluida: true }], ["DELETE", undefined]] as const) {
      expect((await chamar("data", metodo, { id: deles, dataId: dele, json })).status, `${metodo} da outra empresa`).toBe(404);
      expect((await chamar("data", metodo, { id: outroMeu, dataId: minha, json })).status, `${metodo} pelo outro cartão`).toBe(404);
    }
    expect(await prisma.licitacaoData.count({ where: { concluidaEm: { not: null } } })).toBe(0);
    const r = await chamar("todas", "GET", { query: "todas=1" });
    expect(r.json.itens.map((i: any) => i.dataId)).toEqual([minha]);
    expect(r.json.cartoes.map((c: any) => c.id).sort()).toEqual([meu, outroMeu].sort());
    await limpar();
  });

  it("próximas: passaram e até 7 dias, a sessão dos abertos; Perdida não, Ganha sim; o cartão mostra a mais próxima", async () => {
    const aberto = await cartao({ sessao: `${dia(5)}T10:00`, numero: "PE 1/2027" });
    const ganha = await cartao({ etapa: "GANHA", numero: "PE 2/2027" });
    const perdida = await cartao({ etapa: "PERDIDA", sessao: `${dia(2)}T10:00`, numero: "PE 3/2027" });
    const passou = await novaData(aberto, { tipo: "PROPOSTA", dia: dia(-2) });
    const amanha = await novaData(aberto, { tipo: "VISITA", dia: dia(1), hora: "09:00" });
    const longe = await novaData(aberto, { tipo: "IMPUGNACAO", dia: dia(20) });
    const concluida = await novaData(aberto, { tipo: "ESCLARECIMENTO", dia: dia(1) });
    expect((await chamar("data", "PATCH", { id: aberto, dataId: concluida, json: { concluida: true } })).status).toBe(200);
    const assinatura = await novaData(ganha, { tipo: "ASSINATURA", dia: dia(3) });
    await novaData(perdida, { tipo: "RECURSO", dia: dia(1) });

    let r = await chamar("todas", "GET");
    expect(r.status).toBe(200);
    expect(r.json.itens.map((i: any) => i.chave)).toEqual([`data:${passou}`, `data:${amanha}`, `data:${assinatura}`, `sessao:${aberto}`]);
    expect(r.json.pessoas).toBeUndefined();
    r = await chamar("todas", "GET", { query: "todas=1" });
    expect(r.json.itens.map((i: any) => i.chave)).toEqual([`data:${passou}`, `data:${amanha}`, `data:${assinatura}`, `sessao:${aberto}`, `data:${longe}`]);
    expect(r.json.cartoes.map((c: any) => c.id).sort()).toEqual([aberto, ganha].sort());

    // o cartão: a que passou sem concluir vem antes da sessão; sem datas, a sessão
    const quadro = await chamar("lista", "GET");
    expect(quadro.json.licitacoes.find((l: any) => l.id === aberto).proxima).toMatchObject({ tipo: "PROPOSTA", temHora: false });
    await prisma.licitacaoData.updateMany({ where: { licitacaoId: aberto }, data: { concluidaEm: new Date() } });
    expect((await chamar("lista", "GET")).json.licitacoes.find((l: any) => l.id === aberto).proxima).toMatchObject({ tipo: "SESSAO" });
    const enc = await chamar("lista", "GET", { query: "encerradas=1" });
    expect(enc.json.licitacoes.find((l: any) => l.id === ganha).proxima).toMatchObject({ tipo: "ASSINATURA" });
    expect(enc.json.licitacoes.find((l: any) => l.id === perdida).proxima).toBeNull();
    await limpar();
  });

  it("documento antes da sessão: só com Documentos da empresa ligado e a permissão; substituído não conta", async () => {
    const aberto = await cartao({ sessao: `${dia(10)}T10:00`, numero: "PE 7/2027" });
    await cartao({ sessao: `${dia(-1)}T10:00`, numero: "PE 8/2027" }); // a sessão passou: não avisa
    const dataCivil = (n: number) => new Date(`${dia(n)}T00:00:00.000Z`);
    await prisma.documentoEmpresa.createMany({ data: [
      { id: "dVence", empresaId: "e1", tipo: "CND_FEDERAL", nome: "CND federal", validoAte: dataCivil(4) },
      { id: "dDia", empresaId: "e1", tipo: "CNDT", nome: "CNDT", validoAte: dataCivil(10) }, // vence no dia da sessão: ainda vale
      { id: "dVelho", empresaId: "e1", tipo: "CRF_FGTS", nome: "CRF do FGTS", validoAte: dataCivil(2), substituidoPorId: "dDia" },
      { id: "dOutra", empresaId: "e2", tipo: "CND_FEDERAL", nome: "CND federal", validoAte: dataCivil(1) },
    ] });
    const documentos = async (permissoes: Permissoes = permissoesTotais()) => {
      como(permissoes);
      const r = await chamar("cartao", "GET", { id: aberto });
      expect(r.status).toBe(200);
      return r.json.documentos.map((d: any) => d.id);
    };
    modulos.esquecerModulos();
    expect(await documentos()).toEqual([]); // módulo Documentos desligado
    await ligar("e1", "documentosEmpresa");
    expect(await documentos()).toEqual(["dVence"]);
    expect(await documentos(montarPermissoes({ licitacao: ["visualizar"] }))).toEqual([]); // sem ver Documentos
    como();
    const r = await chamar("todas", "GET");
    expect(r.json.itens.filter((i: any) => i.origem === "DOCUMENTO").map((i: any) => [i.chave, i.nome])).toEqual([[`documento:${aberto}:dVence`, "CND federal vence antes da sessão"]]);
    await ligar("e1", "documentosEmpresa", false);
    await limpar();
  });

  it("sino e Pendências: atrasadas e chegando entram no número; módulo desligado zera; documento antes da sessão só no painel", async () => {
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    const { painelDePendencias } = await import("@/lib/alertas/pendencias");
    const { AVISOS_DO_NUMERO } = await import("@/lib/alertas/lidos");
    expect(AVISOS_DO_NUMERO).toMatchObject({ licitacaoDatasAtrasadas: "licitacaoDataAtrasadaId", licitacaoDatasProximas: "licitacaoDataProximaId" });

    const a = await cartao({ sessao: `${dia(2)}T10:00`, numero: "PE 20/2027" });
    const b = await cartao({ numero: "PE 21/2027" });
    await novaData(a, { tipo: "PROPOSTA", dia: dia(-1) });
    await novaData(b, { tipo: "VISITA", dia: dia(1) });
    await novaData(b, { tipo: "IMPUGNACAO", dia: dia(9) }); // longe: não avisa
    await prisma.documentoEmpresa.create({ data: { empresaId: "e1", tipo: "CND_FEDERAL", nome: "CND federal", validoAte: new Date(`${dia(1)}T00:00:00.000Z`) } });
    await ligar("e1", "documentosEmpresa");

    const contar = (permissoes: Permissoes, painel = true) => contarSino({ empresaId: "e1", usuarioId: "uA", escopo: escopoDoSino({ permissoes, role: "OPERADOR", restrito: false }), filtroTecnico: {} as any, painel });
    let c: any = await contar(permissoesTotais());
    expect([c.licitacaoDatasAtrasadas, c.licitacaoDataAtrasadaId, c.licitacaoDataAtrasada]).toEqual([1, a, { licitacaoId: a, numero: "PE 20/2027", nome: "Proposta" }]);
    // chegando: a visita de amanhã e a sessão de depois de amanhã (a mais cedo no detalhe)
    expect([c.licitacaoDatasProximas, c.licitacaoDataProximaId]).toEqual([2, b]);
    expect(c.foraDoNumero.licitacoesDocumentoAntes).toBe(1);
    expect(c.foraDoNumero.licitacaoDocumentoAntes).toEqual({ licitacaoId: a, numero: "PE 20/2027", nome: "CND federal" });
    const total = c.total;
    const escopo = escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false });
    const comercial = painelDePendencias(c, escopo).find((x) => x.area === "comercial")!.itens;
    expect(comercial.filter((i) => i.id.startsWith("licitac")).map((i) => [i.id, i.valor, i.href, i.detalhe])).toEqual([
      ["licitacaoDatasAtrasadas", 1, `/licitacoes?datas=${a}`, "PE 20/2027 · Proposta"],
      ["licitacaoDatasProximas", 2, "/licitacoes?aba=datas", null],
      ["licitacoesDocumentoAntes", 1, `/licitacoes?datas=${a}`, "PE 20/2027 · CND federal"],
    ]);

    // o sino (sem o painel) não conta o documento antes da sessão; as datas sim
    c = await contar(permissoesTotais(), false);
    expect([c.licitacaoDatasAtrasadas, c.licitacaoDatasProximas, c.foraDoNumero.licitacoesDocumentoAntes ?? 0]).toEqual([1, 2, 0]);
    // quem não vê Documentos da empresa não recebe o documento antes da sessão
    c = await contar(montarPermissoes({ licitacao: ["visualizar"] }));
    expect([c.licitacaoDatasAtrasadas, c.foraDoNumero.licitacoesDocumentoAntes ?? 0]).toEqual([1, 0]);
    // quem não vê Licitações não recebe nada
    c = await contar(montarPermissoes({ documentosEmpresa: ["visualizar"] }));
    expect([c.licitacaoDatasAtrasadas, c.licitacaoDatasProximas, c.foraDoNumero.licitacoesDocumentoAntes ?? 0]).toEqual([0, 0, 0]);
    // módulo Licitações desligado: zera, e o número do sino cai junto
    await ligar("e1", "licitacoes", false);
    c = await contar(permissoesTotais());
    expect([c.licitacaoDatasAtrasadas, c.licitacaoDatasProximas, c.foraDoNumero.licitacoesDocumentoAntes ?? 0]).toEqual([0, 0, 0]);
    expect(c.total).toBe(total - 3);
    await ligar("e1", "licitacoes");
    await ligar("e1", "documentosEmpresa", false);
    await limpar();
  });
});
