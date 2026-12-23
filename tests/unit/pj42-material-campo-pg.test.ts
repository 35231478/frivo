/**
 * PJ4.2 (item 17) — MATERIAL DE CAMPO NAS OS DE CONTRATO, pelas rotas reais, o Prisma real e o PostgreSQL real
 * (dados fictícios). Prova:
 *  (a) contrato SEM a opção = o comportamento de antes (a regra da empresa; a consolidação puxa o item como antes);
 *  (b) "Junto na fatura do mês": o uso em campo vira item a conferir mesmo com a empresa "Incluso"; antes de conferir
 *      não entra na medição; conferido, entra em linha própria (produto, quantidade, valor da tabela do cliente, total)
 *      somada à mensalidade; não se repete; medição cancelada devolve; consolidado não duplica como serviço; OS
 *      cancelada fica fora; usado depois do fim da competência fica para o mês seguinte;
 *  (c) o corte `materiaisCampoDesde`: o conferido antes de o contrato escolher a opção fica como era;
 *  (d) "Cobrança à parte": a fatura só dos materiais (permissão, a conferir, nada a faturar, outra empresa, sem a opção);
 *  (e) "Incluso no contrato": o uso em campo não cria item cobrado;
 *  (f) a rotina automática não aprova sozinha a medição com material de campo; aprovada à mão, segue;
 *  (g) o sino/painel (contagem por empresa) e o filtro da lista de OS;
 *  (h) nunca cobrar duas vezes (a trava dos itens; a troca de opção com o material já numa medição viva).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pj42-material-campo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { inicioHojeBR, partesBR } from "@/lib/fuso";
import {
  FILTRO_MATERIAL_CONFERIR, MSG_FATURAR_MATERIAIS_SEM_MODO, MSG_MATERIAIS_A_CONFERIR, MSG_NADA_A_FATURAR_MATERIAIS, MSG_ROTINA_MATERIAIS,
} from "@/lib/contratos/materiais-campo";

// Relógio fixo no meio do mês (dia 15, 15h UTC = 12h no Brasil) — o mês de hoje em UTC: este arquivo fecha o mês com
// `new Date(ano, mes, 0, 23, 59…)` no fuso do servidor (UTC), que é onde caem os carimbos `now()` do banco. Sem isso, no
// dia 1º (nas 3 primeiras horas UTC, ainda o último dia do mês no Brasil) o mês do teste, o do sistema e o do banco
// divergiam e estes testes falhavam só nessa janela (falha de calendário, não do código). O relógio anda a partir daí.
vi.hoisted(() => {
  const d = new Date();
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true, advanceTimeDelta: 1 });
  vi.setSystemTime(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 15, 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pj42_mc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<typeof import("@/lib/push/servidor")>()), usuariosComAparelho: vi.fn(async () => []), enviarPush: vi.fn(async () => ({ enviados: 0 })) }));
// A corrida da medição: entre montar a lista dos materiais e a transação, outra fatura leva o mesmo item
const corrida = vi.hoisted(() => ({ antes: null as null | ((itemIds: string[]) => Promise<void>) }));
vi.mock("@/lib/contratos/materiais-campo-server", async (orig) => {
  const m = await orig<typeof import("@/lib/contratos/materiais-campo-server")>();
  return {
    ...m,
    materiaisConferidosDoContrato: async (...a: Parameters<typeof m.materiaisConferidosDoContrato>) => {
      const r = await m.materiaisConferidosDoContrato(...a);
      if (corrida.antes) await corrida.antes(r.map((x) => x.itemId));
      return r;
    },
  };
});
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  enviarEmail: vi.fn(async () => ({ ok: true })), enviarMedicao: vi.fn(async () => ({ ok: true })), enviarBoleto: vi.fn(async () => ({ ok: true })),
}));

const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@clima.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoEscritorio = (permissoes = permissoesTotais(), role = "ADMIN") => { sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@clima.test", empresaId: "e1", role, permissoes, tecnicoId: null } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const H = 3_600_000;

describe.skipIf(!URL_PG)("PJ4.2 — material de campo nas OS de contrato (PostgreSQL real)", () => {
  let prisma: any;
  let mc: typeof import("@/lib/contratos/materiais-campo-server");
  let med: typeof import("@/lib/faturamento/medicao-contrato-server");
  let rotina: typeof import("@/lib/faturamento/rotina-contratos-server");
  let aprov: typeof import("@/lib/faturamento/aprovar-medicao-server");
  let filtros: typeof import("@/lib/listas/filtros");
  const hoje = inicioHojeBR();
  const agoraBR = partesBR(new Date());
  const M = { ano: agoraBR.ano, mes: agoraBR.mes + 1 };
  const M1 = M.mes === 12 ? { ano: M.ano + 1, mes: 1 } : { ano: M.ano, mes: M.mes + 1 };
  let seq = 0;

  const sync = async (operacoes: unknown[]) => { comoTecnico(); return (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[]; };
  const usar = async (atividadeId: string, quantidade = 2, produtoId = "pCap") => {
    const clientId = `uso-${++seq}`;
    const [r] = await sync([op("material", atividadeId, { dados: { clientId, produtoId, quantidade } })]);
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    return clientId;
  };
  const itemDoUso = async (clientId: string) => {
    const uso = await prisma.atividadeMaterial.findFirst({ where: { clientId } });
    return prisma.osItemOrcamento.findFirst({ where: { materialCampoId: uso.id } });
  };
  const conferir = async (osId: string, itemId: string) => {
    comoEscritorio();
    const r = await chamar("ordens/[id]/orcamento/[itemId]/conferir-campo", "POST", { id: osId, itemId }, { acao: "confirmar" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
  };
  const criarContrato = async (extra: Record<string, unknown>) => {
    comoEscritorio();
    const r = await chamar("contratos", "POST", {}, { clienteId: "c1", numero: `CT-PJ42-${++seq}`, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: "2026-01-01", valorMensal: 1000, ...extra });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  /** Uma OS do contrato com uma atividade do técnico em andamento */
  const osDoContrato = async (contratoId: string, extra: Record<string, unknown> = {}) => {
    const n = ++seq;
    const os = await prisma.ordemServico.create({ data: { id: `os${n}`, empresaId: "e1", numero: `OS-${String(n).padStart(4, "0")}`, clienteId: "c1", unidadeId: "un1", contratoId, criadoPorId: "uA", descricao: "Preventiva mensal", ...extra } });
    await prisma.atividadeOs.create({ data: { id: `a${n}`, empresaId: "e1", ordemServicoId: os.id, titulo: "Preventiva", tecnicoId: "t1", dataAgendada: new Date(hoje.getTime() + 14 * H), status: "EM_ANDAMENTO" } });
    return { osId: os.id, atividadeId: `a${n}`, numero: os.numero as string };
  };
  const gerar = async (contratoId: string, c = M) => {
    const [cliente, contrato] = await Promise.all([prisma.cliente.findUnique({ where: { id: "c1" } }), prisma.contrato.findUnique({ where: { id: contratoId } })]);
    return med.gerarMedicaoDeContratos({ empresaId: "e1", cliente, contratos: [contrato], ano: c.ano, mes: c.mes, porContrato: true });
  };
  const linhas = (medicaoId: string) => prisma.medicaoItem.findMany({ where: { medicaoId }, orderBy: { ordem: "asc" } });
  const cancelar = (medicaoId: string) => prisma.medicao.update({ where: { id: medicaoId }, data: { status: "CANCELADA" } });
  const empresaCobra = (regra: "INCLUSO" | "A_PARTE") => prisma.configuracao.update({ where: { empresaId: "e1" }, data: { orcamentoCobrancaMateriais: regra } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    mc = await import("@/lib/contratos/materiais-campo-server");
    med = await import("@/lib/faturamento/medicao-contrato-server");
    rotina = await import("@/lib/faturamento/rotina-contratos-server");
    aprov = await import("@/lib/faturamento/aprovar-medicao-server");
    filtros = await import("@/lib/listas/filtros");
    await Promise.all(["tecnico/sync", "contratos", "contratos/[id]", "ordens/[id]/orcamento/[itemId]/conferir-campo", "ordens/[id]/materiais-campo/faturar"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "contato@clima.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@outra.test" },
    ] });
    // A empresa NÃO cobra materiais (Incluso): o contrato que escolheu manda
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", orcamentoCobrancaMateriais: "INCLUSO" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "ana@clima.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@clima.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@outra.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.test" } });
    await prisma.produto.createMany({ data: [
      { id: "pCap", empresaId: "e1", codigo: 104, nome: "Capacitor 35 µF", unidade: "un", valorPadrao: 45, saldo: 100, controlaEstoque: true },
      { id: "pB", empresaId: "e2", codigo: 1, nome: "Peça da outra", unidade: "un", valorPadrao: 10 },
    ] });
    await prisma.tabelaPreco.create({ data: { id: "tab1", empresaId: "e1", nome: "Contrato Hospital (fictício)" } });
    await prisma.tabelaPrecoItem.create({ data: { tabelaId: "tab1", produtoId: "pCap", valorFinal: 60 } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11222333000181", tabelaPrecoId: "tab1", diaFaturamento: 1 },
      { id: "cB", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "11222333000343" },
    ] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  /* ═════════════ (a) sem a opção: como antes ═════════════ */

  it("(a) contrato sem a opção: segue a empresa; com a empresa cobrando à parte, a consolidação puxa o item pela OS (peça = produto, sem a ligação do material)", async () => {
    const ct = await criarContrato({ faturamentoAdicionais: "CONSOLIDADO" });
    const c = await prisma.contrato.findUnique({ where: { id: ct } });
    expect([c.materiaisCampo, c.materiaisCampoDesde]).toEqual([null, null]);
    // empresa Incluso: o uso em campo não cria item (como sempre)
    const os0 = await osDoContrato(ct);
    expect(await itemDoUso(await usar(os0.atividadeId))).toBeNull();
    // empresa "Cobrado à parte": vira item a conferir pela regra da empresa
    await empresaCobra("A_PARTE");
    const os = await osDoContrato(ct);
    const it1 = await itemDoUso(await usar(os.atividadeId));
    expect([it1.conferirCampo, Number(it1.valorUnitario)]).toEqual([true, 60]);
    await conferir(os.osId, it1.id);
    await empresaCobra("INCLUSO");
    await prisma.ordemServico.update({ where: { id: os.osId }, data: { status: "CONCLUIDA", dataConclusao: new Date() } });
    const r = await gerar(ct);
    expect(r.status).toBe("criada");
    const ls = await linhas((r as any).medicao.id);
    const doMaterial = ls.find((l: any) => l.descricao.includes("Capacitor"));
    // 28ª volta: a mesma linha da OS solta (E3.3b); antes a peça saía como serviço dentro do contrato
    expect([doMaterial.tipo, doMaterial.ordemServicoId, doMaterial.osItemId]).toEqual(["PRODUTO", os.osId, null]);
    expect(ls.some((l: any) => l.osItemId)).toBe(false);
  });

  /* ═════════════ (b) junto na fatura do mês ═════════════ */

  it("(b) junto na fatura: vira item a conferir mesmo com a empresa Incluso; a conferir não entra (e é contado); conferido, entra em linha própria somada à mensalidade", async () => {
    const ct = await criarContrato({ materiaisCampo: "JUNTO_FATURA" });
    const c = await prisma.contrato.findUnique({ where: { id: ct } });
    expect(c.materiaisCampo).toBe("JUNTO_FATURA");
    expect(c.materiaisCampoDesde).toBeInstanceOf(Date);
    const os = await osDoContrato(ct);
    const it1 = await itemDoUso(await usar(os.atividadeId, 2));
    expect([it1.tipo, it1.produtoId, Number(it1.quantidade), Number(it1.valorUnitario), Number(it1.valorTotal), it1.conferirCampo]).toEqual(["PRODUTO", "pCap", 2, 60, 120, true]);
    const fim = new Date(M.ano, M.mes, 0, 23, 59, 59, 999);
    expect(await mc.aConferirDoContrato(prisma, ct, fim)).toBe(1);
    // antes de conferir: só a mensalidade
    const antes = await gerar(ct);
    expect((await linhas((antes as any).medicao.id)).map((l: any) => l.osItemId)).toEqual([null]);
    await cancelar((antes as any).medicao.id);
    // conferido: a linha do material, com a ligação ao item
    await conferir(os.osId, it1.id);
    expect(await mc.aConferirDoContrato(prisma, ct, fim)).toBe(0);
    const r = await gerar(ct);
    expect(r.status).toBe("criada");
    const m = await prisma.medicao.findUnique({ where: { id: (r as any).medicao.id }, include: { itens: { orderBy: { ordem: "asc" } } } });
    expect(Number(m.valorTotal)).toBe(1120);
    const mat = m.itens.find((l: any) => l.osItemId);
    expect([mat.tipo, mat.produtoId, Number(mat.quantidade), Number(mat.valorUnitario), Number(mat.valorTotal), mat.osItemId, mat.ordemServicoId, mat.descricao])
      .toEqual(["PRODUTO", "pCap", 2, 60, 120, it1.id, null, `${os.numero} — Capacitor 35 µF`]);
    expect((await mc.materiaisDaMedicao(m.id)).map((x) => [x.osNumero, x.valorTotal])).toEqual([[os.numero, 120]]);
    // o mês seguinte não repete o material
    const prox = await gerar(ct, M1);
    expect((await linhas((prox as any).medicao.id)).some((l: any) => l.osItemId)).toBe(false);
    // a medição cancelada devolve o material (a do mês seguinte não o tem): gerar de novo o mês o traz
    await cancelar(m.id);
    const de2 = await gerar(ct);
    expect((await linhas((de2 as any).medicao.id)).filter((l: any) => l.osItemId).map((l: any) => l.osItemId)).toEqual([it1.id]);
  });

  it("(b) consolidado + junto na fatura: os serviços da OS entram e o material não vira serviço duplicado; OS cancelada fica fora; usado depois do mês vai para o seguinte", async () => {
    const ct = await criarContrato({ materiaisCampo: "JUNTO_FATURA", faturamentoAdicionais: "CONSOLIDADO" });
    const os1 = await osDoContrato(ct);
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: os1.osId, descricao: "Limpeza de evaporadora", quantidade: 1, valorUnitario: 300, valorTotal: 300, executado: true, ordem: 0 } });
    const iA = await itemDoUso(await usar(os1.atividadeId, 1));
    await conferir(os1.osId, iA.id);
    await prisma.ordemServico.update({ where: { id: os1.osId }, data: { status: "CONCLUIDA", dataConclusao: new Date() } });
    // OS cancelada, com material conferido: fora
    const os2 = await osDoContrato(ct);
    const iB = await itemDoUso(await usar(os2.atividadeId, 3));
    await conferir(os2.osId, iB.id);
    await prisma.ordemServico.update({ where: { id: os2.osId }, data: { status: "CANCELADA" } });
    // usado depois do fim da competência: fica para o mês seguinte
    const os3 = await osDoContrato(ct);
    const usoC = await usar(os3.atividadeId, 4);
    const iC = await itemDoUso(usoC);
    await conferir(os3.osId, iC.id);
    await prisma.atividadeMaterial.updateMany({ where: { clientId: usoC }, data: { criadoEm: new Date(M1.ano, M1.mes - 1, 2, 12) } });

    const r = await gerar(ct);
    const ls = await linhas((r as any).medicao.id);
    expect(ls.filter((l: any) => l.ordemServicoId === os1.osId).map((l: any) => [l.tipo, l.descricao])).toEqual([["SERVICO", `${os1.numero} — Limpeza de evaporadora`]]);
    expect(ls.filter((l: any) => l.osItemId).map((l: any) => [l.tipo, l.osItemId, Number(l.valorTotal)])).toEqual([["PRODUTO", iA.id, 60]]);
    expect(ls.some((l: any) => l.descricao.includes("Capacitor") && l.tipo === "SERVICO")).toBe(false);
    const prox = await gerar(ct, M1);
    expect((await linhas((prox as any).medicao.id)).filter((l: any) => l.osItemId).map((l: any) => l.osItemId)).toEqual([iC.id]);
  });

  /* ═════════════ (c) o corte "desde" ═════════════ */

  it("(c) opção gravada sem a data (contrato antigo mexido direto): sem corte, mas o material a conferir continua fora", async () => {
    const c = await prisma.contrato.create({ data: { id: `ctSemData${++seq}`, numero: `CT-SD-${seq}`, empresaId: "e1", clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO",
      dataInicio: new Date("2026-01-01"), valorMensal: 500, materiaisCampo: "JUNTO_FATURA", materiaisCampoDesde: null } });
    const os = await osDoContrato(c.id);
    const it1 = await itemDoUso(await usar(os.atividadeId, 1));
    expect(it1.conferirCampo).toBe(true);
    const r = await gerar(c.id);
    expect(r.status).toBe("criada");
    expect((await linhas((r as any).medicao.id)).some((l: any) => l.osItemId)).toBe(false);
    await cancelar((r as any).medicao.id);
    await conferir(os.osId, it1.id);
    const r2 = await gerar(c.id);
    expect((await linhas((r2 as any).medicao.id)).map((l: any) => l.osItemId)).toContain(it1.id);
  });

  it("(c) contrato existente que passa a ter a opção: o material conferido antes fica como era; o conferido depois entra; voltar a nulo limpa a data", async () => {
    const ct = await criarContrato({});
    await empresaCobra("A_PARTE");
    const os = await osDoContrato(ct);
    const iAntes = await itemDoUso(await usar(os.atividadeId, 1));
    await conferir(os.osId, iAntes.id);
    await empresaCobra("INCLUSO");
    const corpo = { clienteId: "c1", numero: (await prisma.contrato.findUnique({ where: { id: ct } })).numero, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: "2026-01-01", valorMensal: 1000 };
    comoEscritorio();
    expect((await chamar("contratos/[id]", "PUT", { id: ct }, { ...corpo, materiaisCampo: "JUNTO_FATURA" })).status).toBe(200);
    const desde = (await prisma.contrato.findUnique({ where: { id: ct } })).materiaisCampoDesde;
    expect(desde.getTime()).toBeGreaterThan(new Date(iAntes.conferidoCampoEm ?? (await prisma.osItemOrcamento.findUnique({ where: { id: iAntes.id } })).conferidoCampoEm).getTime());
    const iDepois = await itemDoUso(await usar(os.atividadeId, 2));
    await conferir(os.osId, iDepois.id);
    const r = await gerar(ct);
    expect((await linhas((r as any).medicao.id)).filter((l: any) => l.osItemId).map((l: any) => l.osItemId)).toEqual([iDepois.id]);
    // trocar de opção mantém a data; voltar a "como antes" limpa
    expect((await chamar("contratos/[id]", "PUT", { id: ct }, { ...corpo, materiaisCampo: "A_PARTE" })).status).toBe(200);
    expect((await prisma.contrato.findUnique({ where: { id: ct } })).materiaisCampoDesde.getTime()).toBe(desde.getTime());
    expect((await chamar("contratos/[id]", "PUT", { id: ct }, { ...corpo, materiaisCampo: null })).status).toBe(200);
    expect(await prisma.contrato.findUnique({ where: { id: ct }, select: { materiaisCampo: true, materiaisCampoDesde: true } })).toEqual({ materiaisCampo: null, materiaisCampoDesde: null });
  });

  /* ═════════════ (d) cobrança à parte ═════════════ */

  it("(d) cobrança à parte: espera a conferência; conferido, sai a fatura só dos materiais (com a conta a receber); de novo, nada a faturar; a medição do mês não leva o material", async () => {
    const ct = await criarContrato({ materiaisCampo: "A_PARTE" });
    const os = await osDoContrato(ct);
    const it1 = await itemDoUso(await usar(os.atividadeId, 3));
    comoEscritorio();
    expect(await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).toEqual({ status: 400, json: { erro: MSG_MATERIAIS_A_CONFERIR } });
    await conferir(os.osId, it1.id);
    // sem Financeiro › Medições: 403
    comoEscritorio(montarPermissoes({ ordens: ["visualizar", "editar"] }), "OPERADOR");
    expect((await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).status).toBe(403);
    comoEscritorio();
    const r = await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect([r.json.total, r.json.itens]).toEqual([180, 1]);
    const m = await prisma.medicao.findUnique({ where: { id: r.json.fatura.id }, include: { itens: true, contasReceber: true } });
    // sem o contrato na fatura dos materiais: a conta dela não adota a previsão da mensalidade
    expect([m.avulsa, m.contratoId, Number(m.valorLiquido), m.status]).toEqual([true, null, 180, "PC_RECEBIDO"]);
    expect(m.contasReceber.map((c: any) => [c.contratoId, Number(c.valor)])).toEqual([[null, 180]]);
    expect(m.itens.map((l: any) => [l.tipo, l.osItemId, l.ordemServicoId, l.produtoId, Number(l.quantidade), Number(l.valorUnitario)])).toEqual([["PRODUTO", it1.id, null, "pCap", 3, 60]]);
    expect(m.contasReceber.length).toBe(1);
    expect(await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).toEqual({ status: 400, json: { erro: MSG_NADA_A_FATURAR_MATERIAIS } });
    const mes = await gerar(ct);
    expect(mes.status).toBe("criada");
    expect((await linhas((mes as any).medicao.id)).some((l: any) => l.osItemId)).toBe(false);
    // a previsão da mensalidade continua sendo da medição do mês (não da fatura dos materiais)
    expect((await prisma.contaReceber.findMany({ where: { contratoId: ct, refAno: M.ano, refMes: M.mes } })).map((c: any) => c.medicaoId)).toEqual([(mes as any).medicao.id]);
  });

  it("(d) a fatura dos materiais: contrato sem a cobrança à parte → 400; OS de outra empresa → 404", async () => {
    const ct = await criarContrato({ materiaisCampo: "JUNTO_FATURA" });
    const os = await osDoContrato(ct);
    comoEscritorio();
    expect(await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).toEqual({ status: 400, json: { erro: MSG_FATURAR_MATERIAIS_SEM_MODO } });
    await prisma.ordemServico.create({ data: { id: "osOutra", empresaId: "e2", numero: "OS-9001", clienteId: "cB", criadoPorId: "uB", descricao: "Da outra" } });
    expect((await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: "osOutra" })).status).toBe(404);
  });

  it("(d) a fatura dos materiais: OS cancelada → 400; o cliente exige o pedido e a OS não tem → 400 (nada sai)", async () => {
    const ct = await criarContrato({ materiaisCampo: "A_PARTE" });
    const os = await osDoContrato(ct);
    const it1 = await itemDoUso(await usar(os.atividadeId, 1));
    await conferir(os.osId, it1.id);
    const faturas = () => prisma.medicaoItem.count({ where: { osItemId: it1.id } });
    await prisma.ordemServico.update({ where: { id: os.osId }, data: { status: "CANCELADA" } });
    comoEscritorio();
    expect(await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).toEqual({ status: 400, json: { erro: "OS cancelada: nada a faturar." } });
    await prisma.ordemServico.update({ where: { id: os.osId }, data: { status: "EM_ANDAMENTO" } });
    await prisma.cliente.update({ where: { id: "c1" }, data: { exigePcAntesNf: true } });
    try {
      const r = await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId });
      expect(r.status, JSON.stringify(r.json)).toBe(400);
      expect(r.json.erro).toMatch(/pedido/i);
    } finally {
      await prisma.cliente.update({ where: { id: "c1" }, data: { exigePcAntesNf: false } });
    }
    expect(await faturas()).toBe(0);
  });

  it("(d) OS de garantia: a cobrança à parte também não fatura o material; sem a garantia, fatura", async () => {
    const ct = await criarContrato({ materiaisCampo: "A_PARTE" });
    const os = await osDoContrato(ct);
    await conferir(os.osId, (await itemDoUso(await usar(os.atividadeId, 1))).id);
    await prisma.ordemServico.update({ where: { id: os.osId }, data: { emGarantia: true } });
    comoEscritorio();
    expect(await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).toEqual({ status: 400, json: { erro: "OS de garantia não gera cobrança." } });
    await prisma.ordemServico.update({ where: { id: os.osId }, data: { emGarantia: false } });
    expect((await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).status).toBe(201);
  });

  it("(d) material já faturado: o item não sai nem é desmarcado, a OS não é inativada nem vira garantia; cancelada a fatura, volta a poder", async () => {
    const { motivoBloqueioInativacao } = await import("@/lib/os-server");
    const { materialJaFaturado } = await import("@/lib/faturamento-os");
    const ct = await criarContrato({ materiaisCampo: "A_PARTE" });
    const os = await osDoContrato(ct);
    const it1 = await itemDoUso(await usar(os.atividadeId, 1));
    const it2 = await itemDoUso(await usar(os.atividadeId, 2));
    await conferir(os.osId, it1.id);
    await conferir(os.osId, it2.id);
    comoEscritorio();
    const p = { id: os.osId, itemId: it1.id };
    expect(await motivoBloqueioInativacao(os.osId)).toBeNull();
    const f = (await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).json.fatura;
    expect(await materialJaFaturado(os.osId)).toMatchObject({ id: f.id });
    // A conta da fatura do material aparece na Cobrança da OS (a linha dela não aponta para a OS, e sim para o item)
    const contas = (await prisma.contaReceber.findMany({ where: { medicaoId: f.id }, select: { id: true } })).map((c: any) => c.id);
    expect(contas).toHaveLength(1);
    const { contasVinculadas } = await import("@/lib/financeiro/conta-receber-server");
    expect((await contasVinculadas("e1", { ordemServicoId: os.osId })).map((c) => c.id)).toEqual(contas);
    expect(await contasVinculadas("e2", { ordemServicoId: os.osId })).toEqual([]);
    // O uso em campo já cobrado também não muda mais pelo escritório
    const campo = await import("@/lib/execucao/materiais-campo");
    const linha = (await prisma.osItemOrcamento.findUnique({ where: { id: it1.id } })).materialCampoId;
    const recusa = { ok: false, status: 409, erro: expect.stringMatching(/^Este material já está na fatura .+: não pode mais ser alterado\.$/) };
    expect(await campo.corrigirMaterialEscritorio("e1", os.osId, linha, "u1", 5)).toMatchObject(recusa);
    expect(await campo.estornarMaterialEscritorio("e1", os.osId, linha, "u1")).toMatchObject(recusa);
    const del = await chamar("ordens/[id]/orcamento/[itemId]", "DELETE", p);
    expect([del.status, del.json.erro]).toEqual([400, expect.stringMatching(/^Este material já está na fatura /)]);
    expect((await chamar("ordens/[id]/orcamento/[itemId]", "PUT", p, { executado: false })).json.erro).toMatch(/já está na fatura/);
    expect(await motivoBloqueioInativacao(os.osId)).toMatch(/^O material desta OS já está na fatura .+ antes de inativar a OS\.$/);
    expect(await prisma.osItemOrcamento.count({ where: { id: it1.id, executado: true } })).toBe(1);
    // outra OS concluída no mesmo local dá a garantia: a recusa é a fatura do material
    const g = await chamar("ordens/[id]/garantia", "PUT", { id: os.osId }, { emGarantia: true });
    expect([g.status, g.json.erro]).toEqual([409, "A OS já tem fatura. Cancele a fatura antes de marcar como garantia."]);
    await prisma.medicao.update({ where: { id: f.id }, data: { status: "CANCELADA" } });
    expect(await motivoBloqueioInativacao(os.osId)).toBeNull();
    expect((await chamar("ordens/[id]/orcamento/[itemId]", "DELETE", p)).status).toBe(200);
  });

  const concluir = async (osId: string) => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { conferenciaDesde: new Date("2026-01-01") } });
    return prisma.ordemServico.update({ where: { id: osId }, data: { status: "CONCLUIDA", dataConclusao: new Date(), materiaisConferidosEm: new Date() } });
  };
  const servicoNaOs = (osId: string) => prisma.osItemOrcamento.create({ data: { ordemServicoId: osId, tipo: "SERVICO", descricao: "Limpeza", quantidade: 1, valorUnitario: 300, valorTotal: 300, executado: true, ordem: 9 } });
  const medir = async (osId: string) => { comoEscritorio(); return chamar("ordens/[id]/gerar-medicao", "POST", { id: osId }); };
  const naFila = async (osId: string) => {
    const { idsAFaturar } = await import("@/lib/os/a-faturar-server");
    return (await idsAFaturar("e1", { role: "ADMIN" } as any)).includes(osId);
  };

  it("(d) \"Gerar medição\" da OS não cobra o material que o contrato cobra por fora: nem o já faturado, nem o da fatura do mês; o serviço sai sozinho", async () => {
    // Cobrança à parte: material faturado, e depois a medição da OS com o serviço
    const ct = await criarContrato({ materiaisCampo: "A_PARTE" });
    const os = await osDoContrato(ct);
    await conferir(os.osId, (await itemDoUso(await usar(os.atividadeId, 1))).id);
    await concluir(os.osId);
    expect(await naFila(os.osId)).toBe(true); // falta o "Faturar materiais"
    expect(await medir(os.osId)).toMatchObject({ status: 400, json: { erro: expect.stringMatching(/^Nada a faturar/) } });
    comoEscritorio();
    expect((await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).status).toBe(201);
    expect(await naFila(os.osId)).toBe(false); // não falta mais nada
    await servicoNaOs(os.osId);
    expect(await naFila(os.osId)).toBe(true);
    const { contarAFaturar } = await import("@/lib/os/a-faturar-server");
    const total = (await contarAFaturar("e1", { role: "ADMIN" } as any)).osAFaturarTotal;
    // o contrato perdeu a opção depois: o que já está em fatura continua fora
    await prisma.contrato.update({ where: { id: ct }, data: { materiaisCampo: null, materiaisCampoDesde: null } });
    const m = await medir(os.osId);
    expect(m.status, JSON.stringify(m.json)).toBe(201);
    expect((await linhas(m.json.id)).map((l: any) => [l.descricao, Number(l.valorTotal)])).toEqual([["Limpeza", 300]]);
    expect(total - (await contarAFaturar("e1", { role: "ADMIN" } as any)).osAFaturarTotal).toBe(300); // o material de R$ 60 já não contava

    // Junto na fatura do mês: a medição da OS também não leva, e a do mês leva uma vez só
    const ct2 = await criarContrato({ materiaisCampo: "JUNTO_FATURA" });
    const os2 = await osDoContrato(ct2);
    const it2 = await itemDoUso(await usar(os2.atividadeId, 1));
    await conferir(os2.osId, it2.id);
    await concluir(os2.osId);
    expect(await naFila(os2.osId)).toBe(false);
    expect((await medir(os2.osId)).status).toBe(400);
    const mes = (await gerar(ct2)) as any;
    expect((await linhas(mes.medicao.id)).filter((l: any) => l.osItemId).map((l: any) => l.osItemId)).toEqual([it2.id]);
  });

  it("(c) o material conferido antes da opção segue sendo cobrado pela OS; sem a opção, o que falta conferir segura a medição", async () => {
    await empresaCobra("A_PARTE");
    const ct = await criarContrato({});
    const os = await osDoContrato(ct);
    const antes = await itemDoUso(await usar(os.atividadeId, 1));
    await concluir(os.osId);
    const { MSG_TRAVA_FATURAR_CAMPO } = await import("@/lib/os/material-campo-cobranca");
    expect(await medir(os.osId)).toEqual({ status: 400, json: { erro: MSG_TRAVA_FATURAR_CAMPO } });
    await conferir(os.osId, antes.id);
    await empresaCobra("INCLUSO");
    await prisma.contrato.update({ where: { id: ct }, data: { materiaisCampo: "JUNTO_FATURA", materiaisCampoDesde: new Date(Date.now() + 60_000) } });
    expect(await naFila(os.osId)).toBe(true);
    // pela consolidação do mês (adicionais na fatura do contrato) ele também entra, uma vez
    await prisma.contrato.update({ where: { id: ct }, data: { faturamentoAdicionais: "CONSOLIDADO" } });
    const mes = (await gerar(ct)) as any;
    expect((await linhas(mes.medicao.id)).filter((l: any) => l.ordemServicoId === os.osId).map((l: any) => Number(l.valorTotal))).toEqual([60]);
    await cancelar(mes.medicao.id);
    const m = await medir(os.osId);
    expect(m.status, JSON.stringify(m.json)).toBe(201);
    expect((await linhas(m.json.id)).map((l: any) => [l.produtoId, Number(l.valorTotal)])).toEqual([["pCap", 60]]);
  });

  /* ═════════════ (e) incluso no contrato ═════════════ */

  it("(e) incluso no contrato: o uso em campo não cria item cobrado (mesmo com a empresa cobrando à parte)", async () => {
    await empresaCobra("A_PARTE");
    const ct = await criarContrato({ materiaisCampo: "INCLUSO" });
    const os = await osDoContrato(ct);
    const uso = await usar(os.atividadeId);
    await empresaCobra("INCLUSO");
    expect(await prisma.atividadeMaterial.findFirst({ where: { clientId: uso } })).toBeTruthy();
    expect(await itemDoUso(uso)).toBeNull();
    // sem item com material, nada fixa a regra na OS (como sempre): ela segue lendo a opção do contrato
    expect((await prisma.ordemServico.findUnique({ where: { id: os.osId } })).cobrancaMateriais).toBeNull();
    // um segundo uso, com a empresa ainda cobrando à parte, também não cria item: vale o contrato
    await empresaCobra("A_PARTE");
    expect(await itemDoUso(await usar(os.atividadeId, 1))).toBeNull();
    await empresaCobra("INCLUSO");
  });

  /* ═════════════ (f) a rotina automática ═════════════ */

  it("(f) a rotina não aprova sozinha a medição com material de campo (pendência); aprovada à mão, segue; sem material, aprova como sempre", async () => {
    const base = { empresaId: "e1", clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA" as const, status: "ATIVO" as const, dataInicio: new Date("2026-01-01"), valorMensal: 800,
      diaFaturamento: 1, faturamentoAutomatico: true, aprovacaoAutomatica: true, materiaisCampo: "JUNTO_FATURA" as const, materiaisCampoDesde: new Date("2026-01-01") };
    const comMat = await prisma.contrato.create({ data: { ...base, id: "ctRot", numero: "CT-ROT-1" } });
    const semMat = await prisma.contrato.create({ data: { ...base, id: "ctRot2", numero: "CT-ROT-2" } });
    const os = await osDoContrato(comMat.id);
    const it1 = await itemDoUso(await usar(os.atividadeId, 1));
    await conferir(os.osId, it1.id);

    await rotina.rodarFaturamentoContratos({ empresaId: "e1" });
    const ex = await prisma.faturamentoContratoExecucao.findFirst({ where: { contratoId: comMat.id }, include: { medicao: true } });
    expect([ex.situacao, ex.erro, ex.medicao.status]).toEqual(["PENDENCIA", MSG_ROTINA_MATERIAIS, "RASCUNHO"]);
    expect(await prisma.medicaoItem.count({ where: { medicaoId: ex.medicaoId, osItemId: it1.id } })).toBe(1);
    const ex2 = await prisma.faturamentoContratoExecucao.findFirst({ where: { contratoId: semMat.id }, include: { medicao: true } });
    expect(ex2.situacao).toBe("CONCLUIDA");
    expect(["APROVADA", "PC_RECEBIDO"]).toContain(ex2.medicao.status);

    // de novo, sem ninguém: continua parada
    await rotina.rodarFaturamentoContratos({ empresaId: "e1" });
    expect((await prisma.medicao.findUnique({ where: { id: ex.medicaoId } })).status).toBe("RASCUNHO");
    // alguém conferiu a prévia e aprovou: a rotina segue
    await aprov.marcarEnviada(ex.medicaoId);
    await aprov.aprovarMedicao(ex.medicaoId);
    await rotina.rodarFaturamentoContratos({ empresaId: "e1" });
    expect((await prisma.faturamentoContratoExecucao.findUnique({ where: { id: ex.id } })).situacao).toBe("CONCLUIDA");
  });

  /* ═════════════ (g) sino e filtro ═════════════ */

  it("(g) o sino conta o material a conferir só da empresa; o filtro da lista de OS traz só as OS com material a conferir", async () => {
    const ct = await criarContrato({ materiaisCampo: "JUNTO_FATURA" });
    const os = await osDoContrato(ct);
    await usar(os.atividadeId, 1);
    // um item a conferir na outra empresa (não conta para a primeira)
    await prisma.atividadeOs.create({ data: { id: "aOutra", empresaId: "e2", ordemServicoId: "osOutra", titulo: "X", status: "EM_ANDAMENTO" } });
    const usoB = await prisma.atividadeMaterial.create({ data: { empresaId: "e2", ordemServicoId: "osOutra", atividadeId: "aOutra", produtoId: "pB", descricao: "Peça da outra", quantidade: 1, clientId: "b-1" } });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: "osOutra", tipo: "PRODUTO", produtoId: "pB", descricao: "Peça da outra", quantidade: 1, valorUnitario: 10, valorTotal: 10, materialCampoId: usoB.id, conferirCampo: true, executado: true } });

    const esperado = await prisma.osItemOrcamento.count({ where: { conferirCampo: true, materialCampoId: { not: null }, ordemServico: { empresaId: "e1", status: { not: "CANCELADA" } } } });
    const r1 = await mc.contarMateriaisAConferir("e1");
    expect(r1.materiaisConferir).toBe(esperado);
    expect(esperado).toBeGreaterThan(0);
    expect(await mc.contarMateriaisAConferir("e2")).toEqual({ materiaisConferir: 1, materialConferirOsId: "osOutra" });

    const where = filtros.whereOrdens("e1", { material: FILTRO_MATERIAL_CONFERIR, periodo: "todos" } as any);
    const ids = (await prisma.ordemServico.findMany({ where, select: { id: true } })).map((o: any) => o.id).sort();
    const comAConferir = (await prisma.osItemOrcamento.findMany({ where: { conferirCampo: true, materialCampoId: { not: null }, ordemServico: { empresaId: "e1" } }, select: { ordemServicoId: true } }))
      .map((i: any) => i.ordemServicoId);
    expect(ids).toEqual([...new Set(comAConferir)].sort());
    expect(ids).toContain(os.osId);
    expect(ids).not.toContain("osOutra");
  });

  /* ═════════════ (h) nunca duas vezes ═════════════ */

  it("(h) o material numa medição viva não sai de novo: a trava dos itens e a troca para cobrança à parte", async () => {
    const ct = await criarContrato({ materiaisCampo: "JUNTO_FATURA" });
    const os = await osDoContrato(ct);
    const it1 = await itemDoUso(await usar(os.atividadeId, 1));
    await conferir(os.osId, it1.id);
    const r = await gerar(ct);
    expect((await linhas((r as any).medicao.id)).some((l: any) => l.osItemId === it1.id)).toBe(true);
    // dentro de uma transação, quem tenta levar o mesmo item desiste
    expect(await prisma.$transaction((tx: any) => mc.travarMateriais(tx, [it1.id]))).toBe(true);
    // trocar o contrato para cobrança à parte: o material já cobrado na medição viva não fatura de novo
    await prisma.contrato.update({ where: { id: ct }, data: { materiaisCampo: "A_PARTE" } });
    comoEscritorio();
    expect(await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).toEqual({ status: 400, json: { erro: MSG_NADA_A_FATURAR_MATERIAIS } });
    // cancelada a medição, o material fica livre para a cobrança à parte
    await cancelar((r as any).medicao.id);
    expect(await prisma.$transaction((tx: any) => mc.travarMateriais(tx, [it1.id]))).toBe(false);
    expect((await chamar("ordens/[id]/materiais-campo/faturar", "POST", { id: os.osId })).status).toBe(201);
  });

  it("(h) a corrida: outra fatura leva o material entre a lista e a gravação → a medição do mês desiste (fica para a próxima rodada)", async () => {
    const ct = await criarContrato({ materiaisCampo: "JUNTO_FATURA" });
    const os = await osDoContrato(ct);
    const it1 = await itemDoUso(await usar(os.atividadeId, 1));
    await conferir(os.osId, it1.id);
    corrida.antes = async (ids) => {
      if (!ids.includes(it1.id)) return;
      await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: `MED-CORRIDA-${++seq}`, tipo: "ADICIONAL", avulsa: true, mes: M.mes, ano: M.ano,
        status: "RASCUNHO", valorTotal: 60, valorLiquido: 60, tokenPublico: randomUUID(),
        itens: { create: [{ tipo: "PRODUTO", descricao: "Levado na corrida", quantidade: 1, valorUnitario: 60, valorTotal: 60, osItemId: it1.id, ordem: 0 }] } } });
    };
    try {
      const r = await gerar(ct);
      expect(r.status).toBe("item-faturado");
    } finally { corrida.antes = null; }
    expect(await prisma.medicao.count({ where: { contratoId: ct } })).toBe(0);
    expect(await prisma.medicaoItem.count({ where: { osItemId: it1.id } })).toBe(1);
  });
});
