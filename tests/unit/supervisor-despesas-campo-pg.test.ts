/**
 * O ENCARREGADO APROVA A DESPESA DE CAMPO (24/12): "Equipes › Aprovar despesas de campo" abre a lista, o cupom, a prévia,
 * aprovar e recusar, sem o resto do financeiro. Rotas reais e PostgreSQL real (dados fictícios):
 *  - o Supervisor pronto nasce com a permissão (decisão de 24/12); perfil gravado antes, sem ela, segue recusado;
 *  - com ela, vê, aprova e recusa; o PIX e a conta do colaborador não vão para ele;
 *  - quem aprova só por ela não aprova a PRÓPRIA despesa: sem botão, e o servidor recusa (uma a uma e em massa);
 *  - exportar, corrigir, reabrir, desaprovar, excluir, categorias, política e antecipar continuam recusados;
 *  - com o módulo Financeiro desligado, ninguém entra.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/supervisor-despesas-campo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PRESETS, moduloDaRota, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { perfisPadrao } from "@/lib/empresa/padroes";
import { DESTINO_NO_CADASTRO, MSG_DESPESA_PROPRIA, podeAprovarDespesasCampo, podeVerDespesasCampo } from "@/lib/despesas-campo/acesso";
import { escopoDoSino } from "@/lib/alertas/sino";
import { TIPOS_PUSH } from "@/lib/push/tipos";
import { abasVisiveis } from "@/lib/os/abas";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<typeof import("@/lib/push/servidor")>()), enviarPush: vi.fn(async () => ({ enviados: 0 })) }));
vi.setConfig({ testTimeout: 60_000 });

const SUP: Permissoes = PRESETS.SUPERVISOR;
/** O perfil gravado antes de 24/12: não muda sozinho */
const ANTIGO: Permissoes = { ...SUP, equipes: { ...SUP.equipes, aprovarDespesas: false } };
const entrar = (permissoes: any, role = "OPERADOR") => { sessao.atual = { user: { id: "uSup", name: "Paula", email: "paula@clima.ficticio", empresaId: "e1", role, permissoes, tecnicoId: null } }; };
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, qs = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const r: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${qs}`, { method: metodo, headers: { "content-type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  const texto = await r.text();
  let json: any = null; try { json = JSON.parse(texto); } catch { /* arquivo */ }
  return { status: r.status, texto, json };
}

describe("quem vê e quem aprova", () => {
  it("o Supervisor pronto aprova sem ver o financeiro; o gravado antes, sem a permissão, não; o Técnico não; o Financeiro e o administrador seguem", () => {
    expect([podeVerDespesasCampo(SUP), podeAprovarDespesasCampo(SUP), SUP.financeiro?.visualizar ?? false]).toEqual([true, true, false]);
    expect([podeVerDespesasCampo(ANTIGO), podeAprovarDespesasCampo(ANTIGO)]).toEqual([false, false]);
    expect([podeVerDespesasCampo(PRESETS.TECNICO), podeAprovarDespesasCampo(PRESETS.TECNICO)]).toEqual([false, false]);
    expect([podeVerDespesasCampo(PRESETS.FINANCEIRO), podeAprovarDespesasCampo(PRESETS.FINANCEIRO)]).toEqual([true, true]);
    expect(podeAprovarDespesasCampo(null, "ADMIN")).toBe(true);
  });
  it("de fábrica, só o Administrador e o Supervisor têm a permissão; o Gestor da empresa nova nasce com ela", () => {
    expect(Object.keys(PRESETS).filter((t) => PRESETS[t].equipes?.aprovarDespesas)).toEqual(["ADMINISTRADOR", "SUPERVISOR"]);
    expect(perfisPadrao().filter((p) => p.permissoes.equipes?.aprovarDespesas).map((p) => p.nome)).toEqual(["Administrador", "Gestor"]);
  });
  it("o portão do endereço, o sino, o aviso no celular e a aba da OS seguem a mesma regra", () => {
    expect(moduloDaRota("/financeiro/despesas-campo")).toBeNull();
    expect(moduloDaRota("/financeiro/contas-pagar")).toBe("financeiro");
    const sino = (permissoes: any) => escopoDoSino({ permissoes, role: "OPERADOR", restrito: false }).despesasCampo;
    expect([sino(SUP), sino(ANTIGO), sino(PRESETS.FINANCEIRO)]).toEqual([true, false, true]);
    const push = TIPOS_PUSH.find((t) => t.id === "DESPESA")!;
    expect([SUP, ANTIGO].map((permissoes) => push.podeReceber({ permissoes, role: "OPERADOR", restrito: false }))).toEqual([true, false]);
    expect(abasVisiveis({ verFinanceiro: false, verDespesas: true, temFinanceiro: true })).toContain("despesas");
    expect(abasVisiveis({ verFinanceiro: false, verDespesas: true, temFinanceiro: true })).not.toContain("cobranca");
    expect(abasVisiveis({ verFinanceiro: false, temFinanceiro: true })).not.toContain("despesas");
  });
});

const banco = bancoDeTeste("teste_sup_despesas");
describe.skipIf(!URL_PG)("rotas das despesas de campo como Supervisor (PostgreSQL real)", () => {
  let prisma: any; let n = 0;
  const nova = async (status = "PENDENTE", tecnicoId = "t1") => {
    const id = `d${++n}`;
    await prisma.despesaCampo.create({ data: { id, empresaId: "e1", tecnicoId, usuarioId: "uTec", categoria: "COMBUSTIVEL", valor: 50, data: diaCivilDeChave(chaveHojeBR())!, pagamento: "PROPRIO", clientId: `c-${id}`, status, criadoEm: new Date() } });
    return id;
  };
  const situacao = async (id: string) => (await prisma.despesaCampo.findUnique({ where: { id } })).status;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e@clima.ficticio" } });
    for (const [id, role] of [["uSup", "OPERADOR"], ["uTec", "TECNICO"]]) await prisma.usuario.create({ data: { id, empresaId: "e1", nome: id, email: `${id}@clima.ficticio`, senha: "x", role } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Bruno Teste", cpf: "11144477735", telefone: "1", pixChave: "bruno.pix@clima.ficticio", pixTipo: "EMAIL", titularNome: "Bruno Teste", titularDocumento: "11144477735" } });
  }, 240_000);
  afterAll(() => banco.descer());

  it("vê, aprova (reembolso na conta a pagar) e recusa com motivo; o PIX do colaborador não vai para o Supervisor", async () => {
    entrar(SUP);
    const [a, b, c, d] = [await nova(), await nova(), await nova(), await nova()];
    const lista = await chamar("despesas-campo", "GET");
    expect([lista.status, lista.json.despesas.length]).toEqual([200, 4]);
    expect(lista.json.despesas[0].contexto.destino).toBe(DESTINO_NO_CADASTRO);
    const previa = await chamar("despesas-campo/[id]/previa", "GET", { id: a });
    expect([previa.status, previa.json.destino, previa.json.semDadosPagamento]).toEqual([200, DESTINO_NO_CADASTRO, false]);
    for (const r of [lista, previa]) expect(r.texto).not.toMatch(/pix|11144477735|111\.444/i);
    expect((await chamar("despesas-campo/[id]/aprovar", "POST", { id: a }, {})).status).toBe(200);
    const paga = await prisma.despesaCampo.findUnique({ where: { id: a } });
    expect(paga.status).toBe("APROVADA");
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(1);
    expect((await chamar("despesas-campo/[id]/recusar", "POST", { id: b }, { motivo: "Sem relação com a OS" })).status).toBe(200);
    expect(await situacao(b)).toBe("RECUSADA");
    expect((await chamar("despesas-campo/lote", "POST", {}, { ids: [c, d], acao: "recusar", motivo: "Fora da política" })).status).toBe(200);
    // Quem vê os dados de pagamento continua vendo o destino
    entrar(permissoesTotais(), "ADMIN");
    expect((await chamar("despesas-campo/[id]/previa", "GET", { id: b })).json.destino).not.toBe(DESTINO_NO_CADASTRO);
  });

  it("o resto do financeiro das despesas continua recusado, e nada muda", async () => {
    entrar(SUP);
    const [p, r] = [await nova(), await nova("RECUSADA")];
    const recusas: [string, string, Record<string, string>, unknown?][] = [
      ["despesas-campo/exportar", "GET", {}], ["despesas-campo/categorias", "GET", {}], ["despesas-campo/categorias", "PUT", {}, { mapa: {} }],
      ["despesas-campo/politica", "PUT", {}, {}], ["despesas-campo/[id]/corrigir", "POST", { id: p }, { valor: 10, categoria: "COMBUSTIVEL", motivo: "Valor errado" }],
      ["despesas-campo/[id]/excluir", "POST", { id: p }, { motivo: "Lançada em dobro" }], ["despesas-campo/[id]/desaprovar", "POST", { id: p }, { motivo: "Engano" }],
      ["despesas-campo/[id]/reabrir", "POST", { id: r }, {}], ["despesas-campo/[id]/antecipar", "POST", { id: p }, { dia: chaveHojeBR(), motivo: "Urgente" }],
    ];
    for (const [rota, metodo, params, corpo] of recusas) expect([rota, metodo, (await chamar(rota, metodo, params, corpo)).status]).toEqual([rota, metodo, 403]);
    expect((await chamar("despesas-campo/[id]/aprovar", "POST", { id: p }, { antecipar: { dia: chaveHojeBR(), motivo: "Urgente" } })).status).toBe(403);
    expect([await situacao(p), await situacao(r)]).toEqual(["PENDENTE", "RECUSADA"]);
    entrar(ANTIGO);
    for (const [rota, metodo, params, corpo] of [["despesas-campo", "GET", {}], ["despesas-campo/[id]/aprovar", "POST", { id: p }, {}], ["despesas-campo/[id]/recusar", "POST", { id: p }, { motivo: "Teste" }]] as const)
      expect([rota, (await chamar(rota, metodo, params as Record<string, string>, corpo)).status]).toEqual([rota, 403]);
  });

  it("com o módulo Financeiro desligado, as sete rotas recusam e nada muda; religado, volta", async () => {
    entrar(SUP);
    const p = await nova();
    const rotas: [string, string, Record<string, string>, unknown?][] = [
      ["despesas-campo", "GET", {}], ["ordens/[id]/despesas-campo", "GET", { id: "os" }], ["despesas-campo/[id]/foto", "GET", { id: p }], ["despesas-campo/[id]/previa", "GET", { id: p }],
      ["despesas-campo/[id]/aprovar", "POST", { id: p }, {}], ["despesas-campo/[id]/recusar", "POST", { id: p }, { motivo: "Teste" }], ["despesas-campo/lote", "POST", {}, { ids: [p], acao: "recusar", motivo: "Teste" }],
    ];
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "financeiro", ativo: false } });
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    esquecerModulos("e1");
    for (const [rota, metodo, params, corpo] of rotas) { const r = await chamar(rota, metodo, params, corpo); expect([rota, r.status, r.json.modulo]).toEqual([rota, 403, "financeiro"]); }
    expect(await situacao(p)).toBe("PENDENTE");
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e1" }, data: { ativo: true } });
    esquecerModulos("e1");
    expect((await chamar("despesas-campo", "GET")).status).toBe(200);
  });

  it("a própria despesa: sem marca de aprovar na lista, fora do sino, recusada uma a uma e em massa; o Fluxo de caixa aprova", async () => {
    await prisma.despesaCampo.deleteMany({ where: { empresaId: "e1" } });
    // O cadastro de colaborador do próprio encarregado: ligado pelo e-mail, com maiúsculas e já inativo
    await prisma.tecnico.create({ data: { id: "tSup", empresaId: "e1", nome: "Paula Teste", cpf: "22255588846", telefone: "2", email: "USUP@clima.ficticio", ativo: false } });
    const [minha, outra] = [await nova("PENDENTE", "tSup"), await nova()];
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const sino = async (permissoes: any, role = "OPERADOR") =>
      (await contarSino({ empresaId: "e1", usuarioId: "uSup", filtroTecnico: {}, quem: { id: "uSup", role, permissoes } as any, escopo: escopoDoSino({ permissoes, role, restrito: false }) }) as any).despesasCampo;
    const marcas = async () => Object.fromEntries((await chamar("despesas-campo", "GET")).json.despesas.map((d: any) => [d.id, d.propria ?? false]));
    entrar(SUP);
    expect(await marcas()).toEqual({ [minha]: true, [outra]: false });
    expect(await sino(SUP)).toBe(1);
    const um = await chamar("despesas-campo/[id]/aprovar", "POST", { id: minha }, {});
    expect([um.status, um.json.erro]).toEqual([403, MSG_DESPESA_PROPRIA]);
    const lote = await chamar("despesas-campo/lote", "POST", {}, { ids: [minha], acao: "aprovar" });
    expect([lote.json.feitas, lote.json.puladas.length]).toEqual([[], 1]);
    // O colaborador da sessão também conta, mesmo sem e-mail igual
    sessao.atual.user.tecnicoId = "t1";
    expect((await chamar("despesas-campo/[id]/aprovar", "POST", { id: outra }, {})).status).toBe(403);
    expect([await situacao(minha), await situacao(outra), await prisma.despesaCampo.count({ where: { status: "APROVADA" } })]).toEqual(["PENDENTE", "PENDENTE", 0]);
    // Quem lança contas a pagar e o administrador seguem como antes
    entrar({ ...SUP, financeiro: { visualizar: true, fluxoCaixa: true } });
    expect(await marcas()).toEqual({ [minha]: false, [outra]: false });
    entrar(permissoesTotais(), "ADMIN");
    expect(await sino(permissoesTotais(), "ADMIN")).toBe(2);
    expect((await chamar("despesas-campo/[id]/aprovar", "POST", { id: minha }, {})).status).toBe(200);
  });
});
