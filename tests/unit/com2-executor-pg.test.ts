/**
 * COM-2A — a comissão do TÉCNICO no PostgreSQL real (dados fictícios):
 *  - a unidade (equipamento atendido × linha; % da venda = linha ÷ equipamentos vinculados), a divisão igual entre os
 *    técnicos da atividade, o extrato da pessoa por OS (nunca a base em reais);
 *  - a trava de qualidade: equipamento feito sem o checklist respondido não gera; responder gera; relatório reaberto
 *    antes de liberar tira a Prevista; OS cancelada depois de liberar estorna;
 *  - o gatilho (conclusão da OS) libera; a regra congelada: mudar a regra não mexe no que já nasceu;
 *  - "% por cargo" e "para quem executou"; OS sem equipamento (a linha, na conclusão);
 *  - o retorno no mesmo equipamento abre a revisão e segura a liberação; ESTORNAR estorna;
 *  - o teto mensal: a folha paga o teto, o excedente vai para o mês seguinte; reabrir o mês desfaz o par;
 *  - outra empresa não enxerga nada; rodar a conta de novo não duplica.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/com2-executor-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

// Relógio fixo no meio do mês (dia 15, 15h UTC = 12h no Brasil) — o mês de HOJE NO BRASIL, que é o do banco (os carimbos
// `now()` do Postgres seguem o relógio real). Os cenários montam "o mês corrente" em UTC e datam as OS com "agora − 1 dia":
// no dia 1º (e nas 3 primeiras horas UTC dele, ainda o último dia do mês no Brasil) o mês do teste, o do sistema (horário
// do Brasil) e o do banco divergiam, e estes testes falhavam só nesses dias (falha de calendário, não do código).
// O relógio anda normalmente a partir daí (shouldAdvanceTime).
vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), 15, 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_com2_exec_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const NOMES: Record<string, [string, string]> = { uAdm: ["e1", "Gestora Fictícia"], uCarlos: ["e1", "Carlos Técnico"], uAna: ["e1", "Ana Ajudante"], uB: ["e2", "Beto Outra"] };
const logar = (id: string, permissoes: Permissoes = permissoesTotais(), role = "OPERADOR") => {
  sessao.atual = { user: { id, name: NOMES[id][1], email: `${id}@ficticio.test`, empresaId: NOMES[id][0], role, permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = metodo === "GET" && mod.GET.length === 0 ? await mod.GET() : await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
vi.setConfig({ testTimeout: 90_000 });

const DIA = 86_400_000;
const competencia = (d = new Date()) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const r2 = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;

describe.skipIf(!URL_PG)("COM-2A — comissão do técnico (PostgreSQL real)", () => {
  let prisma: any;
  let exe: typeof import("@/lib/comissoes/executor-server");
  let srv: typeof import("@/lib/comissoes/servidor");
  let fech: typeof import("@/lib/desempenho/fechamento-server");
  let regras: typeof import("@/lib/comissoes/regras");
  let n = 0;
  const agora = new Date();
  const haDias = (d: number) => new Date(agora.getTime() - d * DIA);

  /** Uma OS com uma linha de serviço, os equipamentos vinculados numa atividade e o que foi feito (e respondido) */
  async function novaOs(o: {
    empresaId?: string; valor?: number; servicoId?: string; equipamentos?: { id: string; feito?: boolean; respondido?: boolean; feitoPor?: string | null }[];
    tecnicos?: string[]; status?: "ABERTA" | "CONCLUIDA"; criadaEm?: Date; feitoEm?: Date; extraOs?: Record<string, unknown>;
  } = {}) {
    n++;
    const empresaId = o.empresaId ?? "e1";
    const id = `os${n}`;
    const feitoEm = o.feitoEm ?? haDias(2);
    await prisma.ordemServico.create({ data: {
      id, empresaId, numero: `OS-${700 + n}`, clienteId: empresaId === "e1" ? "c1" : "c2", criadoPorId: empresaId === "e1" ? "uAdm" : "uB", descricao: "Manutenção fictícia",
      status: o.status ?? "ABERTA", criadoEm: o.criadaEm ?? haDias(3), dataConclusao: o.status === "CONCLUIDA" ? haDias(1) : null, ...o.extraOs,
      itensOrcamento: { create: [{ descricao: "Limpeza de split", quantidade: 1, valorUnitario: o.valor ?? 300, valorTotal: o.valor ?? 300, servicoId: o.servicoId ?? "sLimp", tipo: "SERVICO" }] },
    } });
    const [resp, ...equipe] = o.tecnicos ?? ["tCarlos", "tAna"];
    await prisma.atividadeOs.create({ data: {
      id: `at-${id}`, empresaId, ordemServicoId: id, titulo: "Limpeza", tipoOsId: empresaId === "e1" ? "toPrev" : null, tecnicoId: resp ?? null,
      status: o.status === "CONCLUIDA" ? "CONCLUIDA" : "EM_ANDAMENTO", concluidaEm: o.status === "CONCLUIDA" ? haDias(1) : null,
      tecnicosEquipe: { create: equipe.map((tecnicoId) => ({ tecnicoId })) },
    } });
    for (const e of o.equipamentos ?? []) {
      await prisma.atividadeEquipamento.create({ data: { atividadeId: `at-${id}`, equipamentoId: e.id, feito: !!e.feito, feitoEm: e.feito ? feitoEm : null, feitoPorId: e.feitoPor ?? null } });
      if (e.feito && e.respondido !== false && empresaId === "e1") {
        await prisma.checklistResposta.create({ data: { empresaId, atividadeId: `at-${id}`, equipamentoId: e.id, itemId: "i1", textoItem: "Filtro", status: "OK" } });
      }
    }
    return id;
  }
  const doOs = (osId: string) => prisma.comissao.findMany({ where: { ordemServicoId: osId }, orderBy: [{ beneficiarioNome: "asc" }, { equipamentoId: "asc" }], include: { lancamentos: { orderBy: { criadoEm: "asc" } }, revisoes: true } });
  const liberado = async (osId: string, usuarioId?: string) => r2((await prisma.comissaoLancamento.aggregate({ where: { comissao: { ordemServicoId: osId }, ...(usuarioId ? { usuarioId } : {}) }, _sum: { valor: true } }))._sum.valor);
  const sincronizar = (osIds?: string[]) => exe.sincronizarExecutor("e1", osIds ? { osIds } : {}, agora);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (const sql of ["2027-02-11_comissoes.sql", "2027-02-14_comissao_executor.sql", "2027-05-11_comissao_equipe.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    exe = await import("@/lib/comissoes/executor-server");
    srv = await import("@/lib/comissoes/servidor");
    fech = await import("@/lib/desempenho/fechamento-server");
    regras = await import("@/lib/comissoes/regras");
    await Promise.all(["comissoes", "comissoes/regras", "comissoes/tetos", "comissoes/tetos/[id]", "comissoes/revisoes", "comissoes/revisoes/[id]", "configuracoes"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@ficticio.test" }, { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e2@ficticio.test" }] });
    // QA-59: sem data de corte, a divisão em equipe vale para tudo (o cenário da conta de antes liga a data de corte)
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", comissaoEquipeDesde: null }, { empresaId: "e2", comissaoEquipeDesde: null }] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Gestora Fictícia", email: "adm@ficticio.test", senha: "x" },
      { id: "uCarlos", empresaId: "e1", nome: "Carlos Técnico", email: "carlos@ficticio.test", senha: "x" },
      { id: "uAna", empresaId: "e1", nome: "Ana Ajudante", email: "ana@ficticio.test", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto Outra", email: "beto@ficticio.test", senha: "x" },
    ] });
    await prisma.cargo.createMany({ data: [{ id: "cgTec", empresaId: "e1", nome: "Técnico" }, { id: "cgAj", empresaId: "e1", nome: "Ajudante" }] });
    await prisma.tecnico.createMany({ data: [
      { id: "tCarlos", empresaId: "e1", nome: "Carlos Técnico", cpf: "1", telefone: "1", email: "CARLOS@ficticio.test", cargoId: "cgTec" },
      { id: "tAna", empresaId: "e1", nome: "Ana Ajudante", cpf: "2", telefone: "1", email: "ana@ficticio.test", cargoId: "cgAj" },
      { id: "tSemLogin", empresaId: "e1", nome: "Sem Login", cpf: "3", telefone: "1", email: null },
      { id: "tBeto", empresaId: "e2", nome: "Beto Outra", cpf: "4", telefone: "1", email: "beto@ficticio.test" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e2", nome: "Padaria da Outra", cpfCnpj: "11222333000262" }] });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.servico.createMany({ data: [{ id: "sLimp", empresaId: "e1", nome: "Limpeza", codigo: "LIMP01", categoria: "Manutenção" }, { id: "sOut", empresaId: "e2", nome: "Da outra", codigo: "OUT01" }] });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split" } });
    await prisma.checklistTipoItem.create({ data: { id: "i1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Filtro", tipoResposta: "OK_ATENCAO_NA", ordem: 1, criadoEm: new Date("2026-01-01") } });
    await prisma.equipamento.createMany({ data: ["q1", "q2", "q3", "q4", "q5"].map((id, i) => ({
      id, empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", nome: `Split ${i + 1}`, patrimonio: `AC-00${i + 1}`, tipoEquipamentoId: "te1",
    })) });
    await prisma.tipoOs.createMany({ data: [{ id: "toPrev", empresaId: "e1", nome: "Preventiva" }, { id: "toCorr", empresaId: "e1", nome: "Corretiva" }] });
    // Regra do técnico (e1): todos, 10% da venda, dividido igual. A outra empresa tem a regra dela.
    await prisma.comissaoRegra.create({ data: { id: "rTodos", empresaId: "e1", quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 10, divisao: "IGUAL" } });
    await prisma.comissaoRegra.create({ data: { id: "rOutra", empresaId: "e2", quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 50 } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let osA = "";
  let osCancelada = "";
  it("a unidade: o equipamento atendido ganha a parte da linha (÷ vinculados), dividida igual; o não atendido e o sem checklist não geram", async () => {
    // 3 vinculados: q1 feito e respondido; q2 feito SEM o checklist; q3 não atendido. Linha R$ 300 → R$ 100 por equipamento
    osA = await novaOs({ equipamentos: [{ id: "q1", feito: true, feitoPor: "tCarlos" }, { id: "q2", feito: true, respondido: false }, { id: "q3" }] });
    const r = await sincronizar([osA]);
    expect(r.criadas).toBe(2);
    const cs = await doOs(osA);
    // 10% de R$ 100 = R$ 10, metade para cada um (Carlos e Ana); só o q1
    expect(cs.map((c: any) => [c.beneficiarioNome, c.equipamentoId, r2(c.valor), Number(c.parte), c.divisao, c.papel, c.quando])).toEqual([
      ["Ana Ajudante", "q1", 5, 0.5, "IGUAL", "EXECUTOR", "CONCLUSAO_OS"],
      ["Carlos Técnico", "q1", 5, 0.5, "IGUAL", "EXECUTOR", "CONCLUSAO_OS"],
    ]);
    expect(cs.every((c: any) => c.orcamentoId === null && c.lancamentos.length === 0)).toBe(true);
    // de novo: nada duplica
    expect(await sincronizar([osA])).toMatchObject({ criadas: 0, removidas: 0, lancamentos: 0 });
  });

  it("responder o checklist do q2 faz nascer a comissão dele (a trava de qualidade é a do app)", async () => {
    await prisma.checklistResposta.create({ data: { empresaId: "e1", atividadeId: `at-${osA}`, equipamentoId: "q2", itemId: "i1", textoItem: "Filtro", status: "OK" } });
    expect((await sincronizar([osA])).criadas).toBe(2);
    expect((await doOs(osA)).filter((c: any) => c.equipamentoId === "q2").map((c: any) => r2(c.valor))).toEqual([5, 5]);
  });

  it("relatório reaberto ANTES de liberar: a Prevista some (sem estorno, nada tinha sido liberado)", async () => {
    await prisma.checklistResposta.deleteMany({ where: { atividadeId: `at-${osA}`, equipamentoId: "q2" } });
    expect((await sincronizar([osA])).removidas).toBe(2);
    expect((await doOs(osA)).map((c: any) => c.equipamentoId)).toEqual(["q1", "q1"]);
  });

  it("o extrato do técnico: a OS com o equipamento, Prevista; sem base, custo ou valor dos colegas", async () => {
    const ex = await srv.extratoDoUsuario("e1", "uCarlos", agora);
    const linha = ex.vendas.find((v) => v.chave === `os:${osA}`)!;
    expect(linha).toMatchObject({ tipo: "OS", orcamentoId: null, codigo: expect.stringMatching(/^OS-/), cliente: "Hospital Fictício", prevista: 5, liberada: 0, paga: 0 });
    // serviço — equipamento, pelo nome (como em todo o sistema; marca e modelo não entram na linha)
    expect(linha.itens).toEqual([{ descricao: "Limpeza de split — Split 1", regra: "Todos · Todos os serviços · 10% da venda", valor: 5 }]);
    expect(JSON.stringify(ex)).not.toMatch(/baseValor|custo|Ana Ajudante/);
  });

  it("concluir a OS libera (gatilho padrão: conclusão da OS); OS cancelada depois estorna", async () => {
    await prisma.ordemServico.update({ where: { id: osA }, data: { status: "CONCLUIDA", dataConclusao: haDias(1) } });
    expect((await sincronizar([osA])).lancamentos).toBe(2);
    expect(await liberado(osA, "uCarlos")).toBe(5);
    const lib = await prisma.comissaoLancamento.findFirst({ where: { comissao: { ordemServicoId: osA }, usuarioId: "uCarlos" } });
    expect(lib).toMatchObject({ tipo: "LIBERACAO", motivo: "OS concluída" });
    const ex = await srv.extratoDoUsuario("e1", "uCarlos", agora);
    expect(ex.vendas.find((v) => v.chave === `os:${osA}`)).toMatchObject({ prevista: 0, liberada: 5 });

    const osC = await novaOs({ status: "CONCLUIDA", equipamentos: [{ id: "q4", feito: true }] });
    osCancelada = osC;
    await sincronizar([osC]);
    expect(await liberado(osC)).toBe(30); // 10% de R$ 300 (1 equipamento), 15 + 15
    await prisma.ordemServico.update({ where: { id: osC }, data: { status: "CANCELADA" } });
    await sincronizar([osC]);
    expect(await liberado(osC)).toBe(0);
    const est = await prisma.comissaoLancamento.findFirst({ where: { comissao: { ordemServicoId: osC }, tipo: "ESTORNO" } });
    expect(est.motivo).toBe("OS cancelada");
  });

  it("% por cargo (60/40) e 'para quem executou'; a regra é congelada: mudar a regra não mexe no que já nasceu", async () => {
    await prisma.comissaoRegra.update({ where: { id: "rTodos" }, data: { divisao: "POR_CARGO", divisaoCargos: { cgTec: 60, cgAj: 40 } } });
    const osP = await novaOs({ equipamentos: [{ id: "q5", feito: true, feitoPor: "tAna" }] });
    await sincronizar([osP]);
    expect((await doOs(osP)).map((c: any) => [c.beneficiarioNome, r2(c.valor), Number(c.parte), c.divisao])).toEqual([["Ana Ajudante", 12, 0.4, "POR_CARGO"], ["Carlos Técnico", 18, 0.6, "POR_CARGO"]]);
    // a OS de antes continua como nasceu
    expect((await doOs(osA)).map((c: any) => [r2(c.valor), c.divisao])).toEqual([[5, "IGUAL"], [5, "IGUAL"]]);

    await prisma.comissaoRegra.update({ where: { id: "rTodos" }, data: { divisao: "POR_EXECUTOR", divisaoCargos: null } });
    const osE = await novaOs({ equipamentos: [{ id: "q5", feito: true, feitoPor: "tAna" }] });
    await sincronizar([osE]);
    expect((await doOs(osE)).map((c: any) => [c.beneficiarioNome, r2(c.valor), Number(c.parte)])).toEqual([["Ana Ajudante", 30, 1]]);
    await prisma.comissaoRegra.update({ where: { id: "rTodos" }, data: { divisao: "IGUAL" } });
  });

  let osL = "";
  it("OS sem equipamento: a linha inteira, na conclusão, para os técnicos; o colega sem login recebe a parte dele (QA-59)", async () => {
    osL = await novaOs({ valor: 200, tecnicos: ["tCarlos", "tSemLogin"] });
    await sincronizar([osL]);
    expect(await doOs(osL)).toEqual([]); // ainda aberta
    await prisma.ordemServico.update({ where: { id: osL }, data: { status: "CONCLUIDA", dataConclusao: haDias(1) } });
    await sincronizar([osL]);
    // 10% de R$ 200 = R$ 20, metade de cada. O colega sem login recebe no nome dele (sem usuário, pela ficha)
    expect((await doOs(osL)).map((c: any) => [c.beneficiarioNome, r2(c.valor), Number(c.parte), c.equipamentoId, c.usuarioId, c.tecnicoId])).toEqual([
      ["Carlos Técnico", 10, 0.5, null, "uCarlos", "tCarlos"],
      ["Sem Login", 10, 0.5, null, null, "tSemLogin"],
    ]);
    // a conclusão libera os dois; a liberação do sem login também fica sem usuário
    expect(await liberado(osL)).toBe(20);
    expect((await prisma.comissaoLancamento.findMany({ where: { comissao: { ordemServicoId: osL } } })).map((l: any) => l.usuarioId).sort()).toEqual(["uCarlos", null].sort());
    // de novo: nada duplica
    expect(await sincronizar([osL])).toMatchObject({ criadas: 0, removidas: 0, lancamentos: 0 });
  });

  it("QA-59: a parte do sem login aparece no nome dele na folha do mês e no relatório (com a equipe da OS)", async () => {
    const previa = await fech.previaDoFechamento("e1", competencia(agora), agora);
    const dele = previa.folha.linhas.filter((l) => l.tecnicoId === "tSemLogin");
    expect(dele).toHaveLength(1);
    expect(dele[0]).toMatchObject({ nome: "Sem Login", usuarioId: null });
    expect(dele[0].comissao).toBeGreaterThanOrEqual(10);
    const rel = await srv.relatorioDeComissoes("e1", competencia(agora), "EMISSAO");
    const semLogin = rel.pessoas.find((p) => p.nome === "Sem Login")!;
    const v = semLogin.vendas.find((x) => x.chave === `os:${osL}`)!;
    expect(v.valor).toBe(10);
    expect(v.equipe).toEqual([{ nome: "Carlos Técnico", valor: 10 }, { nome: "Sem Login", valor: 10 }]);
    // a OS de uma pessoa só não repete a equipe
    expect(rel.pessoas.flatMap((p) => p.vendas).filter((x) => x.chave === `os:${osA}`).every((x) => x.equipe?.length === 2)).toBe(true);
  });

  it("QA-59: sozinho, 100% dele (com ou sem login)", async () => {
    const so = await novaOs({ tecnicos: ["tSemLogin"], equipamentos: [{ id: "q1", feito: true, feitoPor: "tSemLogin" }] });
    await sincronizar([so]);
    expect((await doOs(so)).map((c: any) => [c.beneficiarioNome, r2(c.valor), Number(c.parte), c.usuarioId])).toEqual([["Sem Login", 30, 1, null]]);
    const soCarlos = await novaOs({ tecnicos: ["tCarlos"], equipamentos: [{ id: "q2", feito: true, feitoPor: "tCarlos" }] });
    await sincronizar([soCarlos]);
    expect((await doOs(soCarlos)).map((c: any) => [c.beneficiarioNome, r2(c.valor), Number(c.parte)])).toEqual([["Carlos Técnico", 30, 1]]);
  });

  it("QA-59: participante com regra zero não recebe e a parte dele vai para os outros (a soma fecha com o total)", async () => {
    await prisma.comissaoRegra.create({ data: { id: "rAjZero", empresaId: "e1", quemTipo: "CARGO", cargoId: "cgAj", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 0, divisao: "IGUAL" } });
    try {
      const os = await novaOs({ tecnicos: ["tCarlos", "tAna", "tSemLogin"], equipamentos: [{ id: "q3", feito: true }] });
      await sincronizar([os]);
      // 10% de R$ 300 = R$ 30: a Ana (Ajudante, regra 0%) sai; Carlos e o colega sem login dividem os R$ 30
      const cs = await doOs(os);
      expect(cs.map((c: any) => [c.beneficiarioNome, r2(c.valor), Number(c.parte)])).toEqual([["Carlos Técnico", 15, 0.5], ["Sem Login", 15, 0.5]]);
      expect(r2(cs.reduce((s: number, c: any) => s + Number(c.valor), 0))).toBe(30);
    } finally {
      await prisma.comissaoRegra.delete({ where: { id: "rAjZero" } });
    }
  });

  it("QA-59: o serviço feito antes da data de corte fica com a conta de antes (nada do passado é refeito)", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { comissaoEquipeDesde: agora } });
    try {
      const antiga = await novaOs({ tecnicos: ["tCarlos", "tSemLogin"], equipamentos: [{ id: "q4", feito: true }], feitoEm: haDias(2) });
      await sincronizar([antiga]);
      // antes: o sem login entrava na divisão e não recebia (o Carlos fica com a metade dele)
      expect((await doOs(antiga)).map((c: any) => [c.beneficiarioNome, r2(c.valor), Number(c.parte)])).toEqual([["Carlos Técnico", 15, 0.5]]);
      // o diagnóstico (só leitura) conta o que ficou sem dono, para o dono decidir: só esta OS, R$ 15, por um colega sem login
      const diag = execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", "-f", path.join(RAIZ, "prisma/sql/diagnostico/qa59-comissao-equipe.sql")], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA}` }, encoding: "utf8",
      });
      expect(diag.trim()).toBe("Clima Fictícia|1|1|1|0|0|15.00|1");
      // a comissão já liberada pela regra nova não muda
      await sincronizar([osL]);
      expect((await doOs(osL)).map((c: any) => [c.beneficiarioNome, r2(c.valor)])).toEqual([["Carlos Técnico", 10], ["Sem Login", 10]]);
      // o feito depois da data de corte já divide pela regra nova
      const nova = await novaOs({ tecnicos: ["tCarlos", "tSemLogin"], equipamentos: [{ id: "q5", feito: true }], feitoEm: new Date(agora.getTime() + 60_000) });
      await sincronizar([nova]);
      expect((await doOs(nova)).map((c: any) => [c.beneficiarioNome, r2(c.valor), Number(c.parte)])).toEqual([["Carlos Técnico", 15, 0.5], ["Sem Login", 15, 0.5]]);
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { comissaoEquipeDesde: null } });
    }
  });

  it("RETORNO no mesmo equipamento: abre a revisão e segura a liberação; ESTORNAR estorna; quem registrou o problema não entra", async () => {
    const osR = await novaOs({ equipamentos: [{ id: "q3", feito: true }], feitoEm: haDias(10), criadaEm: haDias(11) });
    await sincronizar([osR]);
    expect((await doOs(osR)).length).toBe(2);
    // a corretiva no q3, 5 dias depois do serviço (não veio de orçamento nem de ocorrência do PMOC)
    const corretiva = (id: string, numero: string, criadoEm: Date, equipamentoId: string) => prisma.ordemServico.create({ data: {
      id, empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uAdm", descricao: "Voltou a dar problema", status: "ABERTA", criadoEm, equipamentoId,
      atividades: { create: [{ id: `at-${id}`, empresaId: "e1", titulo: "Corretiva", tipoOsId: "toCorr", status: "AGENDADA" }] },
    } });
    await corretiva("osRet", "OS-RET", haDias(5), "q3");
    // sem tipo de retorno marcado, a revisão fica desligada (nem a preventiva nem a corretiva contam)
    expect((await sincronizar([osR])).revisoes).toBe(0);
    await prisma.desempenhoTipoRetorno.create({ data: { empresaId: "e1", tipoOsId: "toCorr" } });
    const r = await sincronizar([osR]);
    expect(r.revisoes).toBe(2);
    const revs = await prisma.comissaoRevisao.findMany({ where: { comissao: { ordemServicoId: osR } } });
    expect(revs.map((x: any) => x.situacao)).toEqual(["A_REVISAR", "A_REVISAR"]);
    expect(revs[0].descricao).toMatch(/^OS-RET aberta 5 dias depois do serviço da OS-\d+ em Split 3 LG S4$/);
    // concluir: em revisão, não libera
    await prisma.ordemServico.update({ where: { id: osR }, data: { status: "CONCLUIDA", dataConclusao: haDias(9) } });
    await sincronizar([osR]);
    expect(await liberado(osR)).toBe(0);
    const ex = await srv.extratoDoUsuario("e1", "uCarlos", agora);
    expect(ex.vendas.find((v) => v.chave === `os:${osR}`)!.itens[0].emRevisao).toBe(true);
    // MANTER libera; ESTORNAR (de uma delas) estorna o que tinha sido liberado
    await prisma.comissaoRevisao.updateMany({ where: { comissao: { ordemServicoId: osR } }, data: { situacao: "MANTER" } });
    await sincronizar([osR]);
    expect(await liberado(osR)).toBe(30);
    await prisma.comissaoRevisao.updateMany({ where: { comissao: { ordemServicoId: osR, usuarioId: "uCarlos" } }, data: { situacao: "ESTORNAR" } });
    await sincronizar([osR]);
    expect(await liberado(osR, "uCarlos")).toBe(0);
    expect(await liberado(osR, "uAna")).toBe(15);
    expect((await prisma.comissaoLancamento.findFirst({ where: { comissao: { ordemServicoId: osR }, usuarioId: "uCarlos", tipo: "ESTORNO" } })).motivo).toMatch(/^Retorno no mesmo equipamento/);

    // Quem anotou "Atenção" no equipamento avisou do problema: o retorno não vira revisão
    const osAt = await novaOs({ equipamentos: [{ id: "q2", feito: true, respondido: false }], feitoEm: haDias(10), criadaEm: haDias(11) });
    await prisma.checklistResposta.create({ data: { empresaId: "e1", atividadeId: `at-${osAt}`, equipamentoId: "q2", itemId: "i1", textoItem: "Filtro", status: "ATENCAO", observacao: "Compressor fazendo barulho" } });
    await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: `at-${osAt}`, equipamentoId: "q2", itemId: "i1", url: "data:image/png;base64,QQ==" } });
    await corretiva("osRet2", "OS-RET2", haDias(4), "q2");
    const r2b = await sincronizar([osAt]);
    expect(r2b.criadas).toBe(2); // o relatório está completo (Atenção com foto e observação): a comissão nasce
    expect(r2b.revisoes).toBe(0); // ...mas quem avisou do problema não entra no retorno

    // A corretiva que nasceu de um ORÇAMENTO aprovado é serviço previsto, não retorno
    const osOrc = await novaOs({ equipamentos: [{ id: "q1", feito: true }], feitoEm: haDias(10), criadaEm: haDias(11) });
    await prisma.orcamento.create({ data: { id: "orcRet", empresaId: "e1", codigo: "ORC-RET", nome: "Troca do compressor", clienteId: "c1", criadoPorId: "uAdm", status: "APROVADO", tipo: "COMUM", tokenPublico: "tok-orc-ret" } });
    await corretiva("osDoOrc", "OS-ORC", haDias(4), "q1");
    await prisma.ordemServico.update({ where: { id: "osDoOrc" }, data: { orcamentoOrigemId: "orcRet" } });
    const r3 = await sincronizar([osOrc]);
    expect(r3.criadas).toBe(2);
    expect(r3.revisoes).toBe(0);
  });

  it("os papéis da pessoa ('Minhas comissões' vazio fala do que ela faz): a regra de Executor para todos vale para o técnico; a de outra empresa não", async () => {
    expect(await srv.papeisDoUsuario("e1", "uCarlos")).toEqual({ vendedor: false, executor: true });
    // regra de Vendedor só para a gestora: o técnico continua só executor; a gestora vira os dois
    await prisma.comissaoRegra.create({ data: { id: "rVendAdm", empresaId: "e1", quemTipo: "PESSOA", usuarioId: "uAdm", papel: "VENDEDOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 5 } });
    try {
      expect(await srv.papeisDoUsuario("e1", "uCarlos")).toEqual({ vendedor: false, executor: true });
      expect(await srv.papeisDoUsuario("e1", "uAdm")).toEqual({ vendedor: true, executor: true });
      expect(await srv.papeisDoUsuario("e2", "uB")).toEqual({ vendedor: false, executor: true }); // a regra da e2 (rOutra)
    } finally {
      await prisma.comissaoRegra.delete({ where: { id: "rVendAdm" } });
    }
  });

  it("outra empresa: a conta dela não vê nada desta (e a desta não vê a dela)", async () => {
    await novaOs({ empresaId: "e2", status: "CONCLUIDA", tecnicos: ["tBeto"] });
    const antes = await prisma.comissao.count({ where: { empresaId: "e1" } });
    await exe.sincronizarExecutor("e2", {}, agora);
    expect(await prisma.comissao.count({ where: { empresaId: "e1" } })).toBe(antes);
    expect((await prisma.comissao.findMany({ where: { empresaId: "e2" } })).map((c: any) => [c.beneficiarioNome, r2(c.valor)])).toEqual([["Beto Outra", 150]]);
    const ex = await srv.extratoDoUsuario("e1", "uCarlos", agora);
    expect(JSON.stringify(ex)).not.toMatch(/Padaria da Outra/);
  });

  it("TETO mensal: a folha paga o teto; o excedente vira o par −/+ (passa para o mês seguinte); reabrir o mês desfaz o par", async () => {
    await prisma.comissaoTeto.create({ data: { empresaId: "e1", quemTipo: "PESSOA", usuarioId: "uCarlos", valor: 10 } });
    const autor = { empresaId: "e1", usuarioId: "uAdm", nome: "Gestora Fictícia" };
    const previa = await fech.previaDoFechamento("e1", competencia(agora), agora);
    const aberto = r2((await prisma.comissaoLancamento.aggregate({ where: { usuarioId: "uCarlos", fechamentoId: null, data: { lt: regras.inicioDaCompetencia(competencia(new Date(agora.getTime() + 32 * DIA))) } }, _sum: { valor: true } }))._sum.valor);
    expect(aberto).toBeGreaterThan(10);
    expect(previa.folha.linhas.find((l) => l.usuarioId === "uCarlos")!.comissao).toBe(10);
    expect(previa.folha.linhas.find((l) => l.usuarioId === "uAna")!.comissao).toBeGreaterThan(0); // a Ana não tem teto

    const f = await fech.fecharMes(autor, { competencia: competencia(agora), ciente: true }, agora);
    const par = await prisma.comissaoLancamento.findMany({ where: { tetoCompetencia: competencia(agora) }, orderBy: { valor: "asc" } });
    expect(par.map((l: any) => [l.tipo, r2(l.valor), l.fechamentoId === f.id, l.motivo])).toEqual([
      ["ESTORNO", -(aberto - 10), true, srv.MOTIVO_TETO_SAI],
      ["LIBERACAO", aberto - 10, false, srv.MOTIVO_TETO_ENTRA],
    ]);
    expect(par[1].data.getTime()).toBe(regras.fimDaCompetencia(competencia(agora)).getTime());
    const linha = await prisma.desempenhoFechamentoLinha.findFirst({ where: { fechamentoId: f.id, usuarioId: "uCarlos" }, include: { contaPagar: true } });
    expect(Number(linha.contaPagar.valorTotal)).toBe(10);

    await fech.reabrirMes(autor, f.id, "Conferir o teto do Carlos", agora);
    expect(await prisma.comissaoLancamento.count({ where: { tetoCompetencia: competencia(agora) } })).toBe(0);
  });

  it("Configurações › Comissões: regra de Executor com % por cargo (cargo de outra empresa recusado); o técnico e os tipos de retorno; a tela antiga e a tela geral não apagam", async () => {
    logar("uAdm");
    await prisma.cargo.create({ data: { id: "cgOutra", empresaId: "e2", nome: "Da outra" } });
    const regraCargo = { quemTipo: "CARGO", cargoId: "cgAj", papel: "EXECUTOR", sobreTipo: "SERVICO", servicoId: "sLimp", base: "FIXO_ITEM", valor: 12, divisao: "POR_CARGO" };
    expect((await chamar("comissoes/regras", "POST", {}, { ...regraCargo, divisaoCargos: { cgOutra: 50 } })).status).toBe(400);
    const criada = await chamar("comissoes/regras", "POST", {}, { ...regraCargo, divisaoCargos: { cgTec: 70, cgAj: 30 } });
    expect(criada.status).toBe(201);
    expect(await prisma.comissaoRegra.findUnique({ where: { id: criada.json.id } })).toMatchObject({ papel: "EXECUTOR", divisao: "POR_CARGO", divisaoCargos: { cgTec: 70, cgAj: 30 } });
    await prisma.comissaoRegra.update({ where: { id: criada.json.id }, data: { ativo: false } }); // não atrapalha as contas abaixo

    // o tipo de OS de outra empresa é recusado; o daqui grava (a mesma lista do Desempenho)
    await prisma.tipoOs.create({ data: { id: "toOutra", empresaId: "e2", nome: "Corretiva da outra" } });
    const cfg = { quando: "RECEBIMENTO", liquidaImpostos: false, executorQuando: "ACEITE", retornoDias: 45 };
    expect((await chamar("comissoes", "PUT", {}, { ...cfg, tiposRetorno: ["toCorr", "toOutra"] })).status).toBe(400);
    expect((await chamar("comissoes", "PUT", {}, { ...cfg, tiposRetorno: ["toCorr", "toPrev"] })).status).toBe(200);
    expect(await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).toMatchObject({ comissaoExecutorQuando: "ACEITE", comissaoRetornoDias: 45 });
    expect((await prisma.desempenhoTipoRetorno.findMany({ where: { empresaId: "e1" }, orderBy: { tipoOsId: "asc" } })).map((t: any) => t.tipoOsId)).toEqual(["toCorr", "toPrev"]);
    // a tela antiga (só os dois campos de antes) não mexe no técnico nem nos tipos
    expect((await chamar("comissoes", "PUT", {}, { quando: "RECEBIMENTO", liquidaImpostos: false })).status).toBe(200);
    expect(await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).toMatchObject({ comissaoExecutorQuando: "ACEITE", comissaoRetornoDias: 45 });
    expect(await prisma.desempenhoTipoRetorno.count({ where: { empresaId: "e1" } })).toBe(2);
    // tirar um tipo
    expect((await chamar("comissoes", "PUT", {}, { ...cfg, tiposRetorno: ["toCorr"] })).status).toBe(200);
    expect((await prisma.desempenhoTipoRetorno.findMany({ where: { empresaId: "e1" } })).map((t: any) => t.tipoOsId)).toEqual(["toCorr"]);
    // a tela geral de Configurações manda tudo de volta: não sobrescreve o técnico
    const geral = (await chamar("configuracoes", "GET")).json;
    expect((await chamar("configuracoes", "PUT", {}, { ...geral, comissaoExecutorQuando: "RECEBIMENTO", comissaoRetornoDias: 1 })).status).toBe(200);
    expect(await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).toMatchObject({ comissaoExecutorQuando: "ACEITE", comissaoRetornoDias: 45 });
    // a tela traz tudo isso de volta
    const tela = (await chamar("comissoes", "GET")).json;
    expect(tela.config).toMatchObject({ executorQuando: "ACEITE", retornoDias: 45, tiposRetorno: ["toCorr"] });
    expect(tela.opcoes.tiposOs.map((t: any) => t.id).sort()).toEqual(["toCorr", "toPrev"]);
    expect(tela.regras.find((r: any) => r.id === criada.json.id)).toMatchObject({ divisao: "POR_CARGO", divisaoCargos: { cgTec: 70, cgAj: 30 } });
  });

  it("gatilho 'aceite do cliente' (congelado na comissão): a OS concluída não basta; o aceite confirmado libera", async () => {
    const os = await novaOs({ status: "CONCLUIDA", equipamentos: [{ id: "q1", feito: true }] });
    await sincronizar([os]);
    const cs = await doOs(os);
    expect(cs.map((c: any) => c.quando)).toEqual(["ACEITE", "ACEITE"]);
    expect(await liberado(os)).toBe(0);
    await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: os, token: `tok-${os}`, situacao: "CONFIRMADO", confirmadoEm: haDias(1) } });
    await sincronizar([os]);
    expect(await liberado(os)).toBe(30);
    expect((await prisma.comissaoLancamento.findFirst({ where: { comissao: { ordemServicoId: os } } })).motivo).toBe("Aceite do cliente");
  });

  it("gatilho 'recebimento da OS': libera a parte do que entrou na fatura da OS", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { comissaoExecutorQuando: "RECEBIMENTO" } });
    const os = await novaOs({ status: "CONCLUIDA", equipamentos: [{ id: "q2", feito: true }] });
    await sincronizar([os]);
    expect(await liberado(os)).toBe(0);
    // A fatura junta esta OS (R$ 300) com OUTRA OS (R$ 300, sem orçamento): só a metade dela é desta OS
    await prisma.medicao.create({ data: {
      id: `med-${os}`, empresaId: "e1", clienteId: "c1", numero: `FAT-${os}`, tokenPublico: `tokm-${os}`, status: "BOLETO_GERADO", valorLiquido: 600,
      itens: { create: [{ descricao: "Limpeza de split", valorUnitario: 300, valorTotal: 300, ordemServicoId: os }, { descricao: "Outra OS", valorUnitario: 300, valorTotal: 300, ordemServicoId: osA }] },
    } });
    const conta = await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: `CR-${os}`, descricao: "Fatura fictícia", valor: 600, status: "A_RECEBER", medicaoId: `med-${os}`, dataVencimento: agora } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: conta.id, valor: 300, data: haDias(1) } });
    await sincronizar([os]);
    expect(await liberado(os)).toBe(15); // entrou metade da fatura → metade desta OS → metade de R$ 30
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { comissaoExecutorQuando: "CONCLUSAO_OS" } });
  });

  it("teto pela tela: criar, repetido 409, pessoa de outra empresa 400, excluir; sem 'Desempenho › Gerenciar' 403", async () => {
    logar("uAdm");
    expect((await chamar("comissoes/tetos", "POST", {}, { quemTipo: "CARGO", cargoId: "cgAj", valor: 900 })).status).toBe(201);
    expect((await chamar("comissoes/tetos", "POST", {}, { quemTipo: "CARGO", cargoId: "cgAj", valor: 500 })).status).toBe(409);
    expect((await chamar("comissoes/tetos", "POST", {}, { quemTipo: "PESSOA", usuarioId: "uB", valor: 500 })).status).toBe(400);
    const tela = (await chamar("comissoes", "GET")).json;
    const doCargo = tela.tetos.find((x: any) => x.cargoId === "cgAj");
    expect(doCargo).toMatchObject({ quemTipo: "CARGO", nome: "Ajudante", valor: 900 });
    expect((await chamar("comissoes/tetos/[id]", "DELETE", { id: doCargo.id })).status).toBe(200);
    expect((await chamar("comissoes/tetos/[id]", "DELETE", { id: doCargo.id })).status).toBe(404);
    logar("uCarlos", montarPermissoes({ desempenho: ["visualizar"] }));
    expect((await chamar("comissoes/tetos", "POST", {}, { quemTipo: "CARGO", cargoId: "cgAj", valor: 900 })).status).toBe(403);
    expect((await chamar("comissoes/revisoes", "GET")).status).toBe(403);
  });

  it("revisão pela tela: ninguém decide a própria; MANTER libera; a decisão troca até o mês fechar; ESTORNAR estorna", async () => {
    const os = await novaOs({ status: "CONCLUIDA", equipamentos: [{ id: "q5", feito: true }], feitoEm: haDias(9), criadaEm: haDias(9) });
    await prisma.ordemServico.create({ data: {
      id: "osRet3", empresaId: "e1", numero: "OS-RET3", clienteId: "c1", criadoPorId: "uAdm", descricao: "Voltou", status: "ABERTA", criadoEm: haDias(6), equipamentoId: "q5",
      atividades: { create: [{ id: "at-osRet3", empresaId: "e1", titulo: "Corretiva", tipoOsId: "toCorr", status: "AGENDADA" }] },
    } });
    await sincronizar([os]);
    logar("uAdm");
    const lista = (await chamar("comissoes/revisoes", "GET")).json.revisoes.filter((r: any) => r.descricao.startsWith("OS-RET3"));
    expect(lista.map((r: any) => `${r.beneficiario}:${r.situacao}:${r.valor}`).sort()).toEqual(["Ana Ajudante:A_REVISAR:15", "Carlos Técnico:A_REVISAR:15"]);
    const doCarlos = lista.find((r: any) => r.beneficiario === "Carlos Técnico");
    const daAna = lista.find((r: any) => r.beneficiario === "Ana Ajudante");
    expect(await liberado(os)).toBe(0);

    logar("uCarlos");
    const propria = await chamar("comissoes/revisoes/[id]", "POST", { id: doCarlos.id }, { decisao: "MANTER", motivo: "Foi outro defeito" });
    expect(propria).toMatchObject({ status: 403, json: { erro: expect.stringMatching(/própria comissão/) } });
    expect((await chamar("comissoes/revisoes/[id]", "POST", { id: daAna.id }, { decisao: "MANTER", motivo: "abc" })).status).toBe(400);

    logar("uAdm");
    expect((await chamar("comissoes/revisoes/[id]", "POST", { id: doCarlos.id }, { decisao: "MANTER", motivo: "Foi outro defeito" })).status).toBe(200);
    expect(await liberado(os, "uCarlos")).toBe(15);
    // Decisão do Edione (22/12): troca até o mês fechar, com o registro de quem trocou. A mesma decisão de novo: 409
    const decidir = (decisao: string, motivo: string) => chamar("comissoes/revisoes/[id]", "POST", { id: doCarlos.id }, { decisao, motivo });
    const doCarlosNaTela = async () => (await chamar("comissoes/revisoes", "GET")).json.revisoes.find((r: any) => r.id === doCarlos.id);
    expect((await decidir("MANTER", "De novo a mesma")).status).toBe(409);
    expect((await decidir("ESTORNAR", "Mudei de ideia")).status).toBe(200);
    expect(await liberado(os, "uCarlos")).toBe(0);
    expect((await decidir("MANTER", "Era outro defeito mesmo")).status).toBe(200);
    expect(await liberado(os, "uCarlos")).toBe(15);
    expect(await doCarlosNaTela()).toMatchObject({ situacao: "MANTER", podeTrocar: true, trocas: [
      { de: "ESTORNAR", para: "MANTER", por: "Gestora Fictícia", motivoAnterior: "Mudei de ideia" }, { de: "MANTER", para: "ESTORNAR", motivo: "Mudei de ideia", motivoAnterior: "Foi outro defeito" },
    ] });
    // Mês fechado: não troca, e nada fica registrado; reaberto, volta a trocar
    const f = await prisma.desempenhoFechamento.create({ data: { empresaId: "e1", competencia: competencia(), versao: 90, situacao: "FECHADO", painel: {}, premios: [], fechadoPorNome: "Gestora Fictícia", fechadoEm: new Date() } });
    expect(await decidir("ESTORNAR", "Tarde demais")).toMatchObject({ status: 409, json: { erro: expect.stringMatching(/já foi fechado/) } });
    expect(await doCarlosNaTela()).toMatchObject({ situacao: "MANTER", podeTrocar: false });
    expect(await prisma.comissaoRevisaoTroca.count({ where: { revisaoId: doCarlos.id } })).toBe(2);
    await prisma.desempenhoFechamento.delete({ where: { id: f.id } });
    expect((await doCarlosNaTela()).podeTrocar).toBe(true);
    logar("uCarlos");
    expect((await decidir("ESTORNAR", "A minha própria")).status).toBe(403);
    logar("uAdm");
    expect((await chamar("comissoes/revisoes/[id]", "POST", { id: daAna.id }, { decisao: "ESTORNAR", motivo: "Mesmo vazamento" })).status).toBe(200);
    expect(await liberado(os, "uAna")).toBe(0);
    const decidida = (await chamar("comissoes/revisoes", "GET")).json.revisoes.find((r: any) => r.id === daAna.id);
    expect(decidida).toMatchObject({ situacao: "ESTORNAR", motivo: "Mesmo vazamento", decididoPorNome: "Gestora Fictícia" });
    // outra empresa não acha
    logar("uB");
    expect((await chamar("comissoes/revisoes/[id]", "POST", { id: daAna.id }, { decisao: "MANTER", motivo: "Não é minha" })).status).toBe(404);
  });

  it("o extrato refaz a conta do técnico sozinho (sem ninguém chamar a sincronização antes)", async () => {
    const os = await novaOs({ equipamentos: [{ id: "q3", feito: true }] });
    const ex = await srv.extratoDoUsuario("e1", "uCarlos", agora);
    expect(ex.vendas.find((v) => v.chave === `os:${os}`)).toMatchObject({ tipo: "OS", prevista: 15 });
  });

  it("o relatório do mês (por emissão) traz as OS do técnico ao lado das vendas", async () => {
    const rel = await srv.relatorioDeComissoes("e1", competencia(agora), "EMISSAO");
    const carlos = rel.pessoas.find((p) => p.usuarioId === "uCarlos")!;
    expect(carlos.vendas.some((v) => v.chave.startsWith("os:") && v.orcamentoId === null && v.nome === "Serviço executado" && v.cliente === "Hospital Fictício")).toBe(true);
    // a OS cancelada (que tinha comissão) fica de fora
    expect(await prisma.comissao.count({ where: { ordemServicoId: osCancelada } })).toBeGreaterThan(0);
    expect(carlos.vendas.some((v) => v.chave === `os:${osCancelada}`)).toBe(false);
  });

  it("A26: o equipamento em duas atividades da OS conta uma vez (a última); com \"Atender de novo (refazer)\", conta de novo na atividade dele", async () => {
    const os = await novaOs({ equipamentos: [{ id: "q5", feito: true, feitoPor: "tCarlos" }], feitoEm: haDias(3) });
    const retorno = `at2-${os}`;
    await prisma.atividadeOs.create({ data: { id: retorno, empresaId: "e1", ordemServicoId: os, titulo: "Retorno", tipoOsId: "toPrev", tecnicoId: "tCarlos", status: "EM_ANDAMENTO" } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: retorno, equipamentoId: "q5", feito: true, feitoEm: haDias(2), feitoPorId: "tCarlos" } });
    await prisma.checklistResposta.create({ data: { empresaId: "e1", atividadeId: retorno, equipamentoId: "q5", itemId: "i1", textoItem: "Filtro", status: "OK" } });
    const quem = async () => (await doOs(os)).map((c: any) => `${c.atividadeId === retorno ? "retorno" : "primeira"}:${c.beneficiarioNome}`).sort();
    await sincronizar([os]);
    // sem refazer: só a última vez em que foi feito (o retorno, do Carlos)
    expect(await quem()).toEqual(["retorno:Carlos Técnico"]);
    const doRetorno = r2((await doOs(os))[0].valor);
    await prisma.atividadeEquipamento.update({ where: { atividadeId_equipamentoId: { atividadeId: retorno, equipamentoId: "q5" } }, data: { refazer: true } });
    await sincronizar([os]);
    // com refazer: a primeira volta a contar (Carlos e Ana) e o retorno conta à parte, com o mesmo valor
    expect(await quem()).toEqual(["primeira:Ana Ajudante", "primeira:Carlos Técnico", "retorno:Carlos Técnico"]);
    expect(r2((await doOs(os)).find((c: any) => c.atividadeId === retorno).valor)).toBe(doRetorno);
    // de novo: nada duplica
    expect(await sincronizar([os])).toMatchObject({ criadas: 0, removidas: 0 });
  });

  it("PJ4: a comissão já liberada do técnico NÃO estorna quando a regra é desativada, o login é inativado ou o cargo muda; tirar a pessoa da atividade estorna", async () => {
    const os = await novaOs({ status: "CONCLUIDA", equipamentos: [{ id: "q4", feito: true, feitoPor: "tCarlos" }] });
    await sincronizar([os]);
    const carlos = await liberado(os, "uCarlos"), ana = await liberado(os, "uAna");
    expect(carlos).toBeGreaterThan(0);
    expect(ana).toBeGreaterThan(0);
    const estornos = () => prisma.comissaoLancamento.count({ where: { comissao: { ordemServicoId: os }, tipo: "ESTORNO" } });
    const ativas = await prisma.comissaoRegra.findMany({ where: { empresaId: "e1", papel: "EXECUTOR", ativo: true }, select: { id: true } });
    // 1) regra desativada
    await prisma.comissaoRegra.updateMany({ where: { id: { in: ativas.map((r: any) => r.id) } }, data: { ativo: false } });
    await sincronizar([os]);
    expect([await liberado(os, "uCarlos"), await liberado(os, "uAna"), await estornos()]).toEqual([carlos, ana, 0]);
    await prisma.comissaoRegra.updateMany({ where: { id: { in: ativas.map((r: any) => r.id) } }, data: { ativo: true } });
    // 2) login da Ana inativado (saiu da empresa) e cargo do Carlos trocado
    await prisma.usuario.update({ where: { id: "uAna" }, data: { ativo: false } });
    await prisma.tecnico.update({ where: { id: "tCarlos" }, data: { cargoId: null } });
    await sincronizar([os]);
    expect([await liberado(os, "uCarlos"), await liberado(os, "uAna"), await estornos()]).toEqual([carlos, ana, 0]);
    await prisma.usuario.update({ where: { id: "uAna" }, data: { ativo: true } });
    await prisma.tecnico.update({ where: { id: "tCarlos" }, data: { cargoId: "cgTec" } });
    // 3) a Ana saiu da atividade (lançada por engano): estorna só a dela
    await prisma.atividadeTecnico.deleteMany({ where: { atividadeId: `at-${os}`, tecnicoId: "tAna" } });
    await sincronizar([os]);
    expect(await liberado(os, "uAna")).toBe(0);
    expect(await liberado(os, "uCarlos")).toBeGreaterThanOrEqual(carlos);
  });

  /* ───────── D-34: a OS de garantia (decisão do Edione, 23/12/2026) ───────── */

  const garantia = (osId: string, garantiaDeOsId: string | null, extra: Record<string, unknown> = {}) =>
    prisma.ordemServico.update({ where: { id: osId }, data: { emGarantia: !!garantiaDeOsId, garantiaDeOsId, garantiaCortesiaMotivo: null, ...extra } });
  const porPessoa = async (osId: string) => Object.fromEntries((await doOs(osId)).map((c: any) => [c.beneficiarioNome, r2(c.lancamentos.reduce((s: number, l: any) => s + Number(l.valor), 0))]));

  describe("D-34: comissão na OS de garantia", () => {
    let original = "";
    beforeAll(async () => {
      await prisma.comissaoRegra.updateMany({ where: { empresaId: "e1", papel: "EXECUTOR" }, data: { ativo: false } });
      await prisma.comissaoRegra.create({ data: { id: "rD34", empresaId: "e1", quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 10, divisao: "IGUAL" } });
      await prisma.desempenhoTipoRetorno.deleteMany({ where: { empresaId: "e1" } });
      await prisma.equipamento.createMany({ data: ["g1", "g2"].map((id) => ({ id, empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", nome: id, tipoEquipamentoId: "te1" })) });
      original = await novaOs({ status: "CONCLUIDA", tecnicos: ["tCarlos"], equipamentos: [{ id: "g1", feito: true }], valor: 300, criadaEm: haDias(12), feitoEm: haDias(11) });
      await sincronizar([original]);
    });
    const volta = (tecnicos: string[], eq = "g1") => novaOs({ status: "CONCLUIDA", tecnicos, equipamentos: [{ id: eq, feito: true }], valor: 200 });

    it("o serviço original paga normal: 10% de R$ 300 = R$ 30", async () => {
      expect(await porPessoa(original)).toEqual({ "Carlos Técnico": 30 });
    });

    it("quem fez o original não recebe de novo; outro técnico recebe os 10% de R$ 200 = R$ 20", async () => {
      const mesmo = await volta(["tCarlos"]);
      const outro = await volta(["tAna"]);
      for (const id of [mesmo, outro]) await garantia(id, original);
      await sincronizar([mesmo, outro]);
      expect(await porPessoa(mesmo)).toEqual({});
      expect(await porPessoa(outro)).toEqual({ "Ana Ajudante": 20 });
    });

    it("os dois juntos: a colega recebe só a metade dela (R$ 10); a parte de quem fez o original não passa para ela", async () => {
      const os = await volta(["tCarlos", "tAna"]);
      await garantia(os, original);
      await sincronizar([os]);
      expect(await porPessoa(os)).toEqual({ "Ana Ajudante": 10 });
    });

    it("garantia por cortesia paga normal, também a quem fez o original", async () => {
      const os = await volta(["tCarlos"]);
      await garantia(os, original, { garantiaCortesiaMotivo: "Cliente antigo" });
      await sincronizar([os]);
      expect(await porPessoa(os)).toEqual({ "Carlos Técnico": 20 });
    });

    it("marcada depois de liberada: estorna uma vez só; cobrar normalmente devolve", async () => {
      const os = await volta(["tCarlos"]);
      await sincronizar([os]);
      expect(await liberado(os)).toBe(20);
      const extrato = async () => (await srv.extratoDoUsuario("e1", "uCarlos", agora)).vendas.find((v) => v.chave === `os:${os}`);
      const relatorio = async () => (await srv.relatorioDeComissoes("e1", competencia(agora), "EMISSAO")).pessoas.flatMap((p) => p.vendas).find((v) => v.chave === `os:${os}`)?.valor;
      await prisma.comissao.updateMany({ where: { ordemServicoId: os }, data: { criadoEm: agora } });
      expect([(await extrato())?.liberada, await relatorio()]).toEqual([20, 20]);
      await garantia(os, original);
      await sincronizar([os]);
      await sincronizar([os]);
      // O extrato da pessoa e "Comissões do mês" não mostram mais como prevista
      expect([await extrato(), await relatorio()]).toEqual([undefined, undefined]);
      const [c] = await doOs(os);
      expect(c.lancamentos.map((l: any) => [l.tipo, r2(l.valor)])).toEqual([["LIBERACAO", 20], ["ESTORNO", -20]]);
      expect(c.lancamentos[1].motivo).toBe("OS de garantia: o serviço original é da mesma pessoa");
      await garantia(os, null);
      await sincronizar([os]);
      expect(await liberado(os)).toBe(20);
      expect([(await extrato())?.liberada, await relatorio()]).toEqual([20, 20]);
    });

    it("comissão que já entrou num fechamento pago não muda", async () => {
      const os = await volta(["tCarlos"]);
      await sincronizar([os]);
      const f = await prisma.desempenhoFechamento.create({ data: { empresaId: "e1", competencia: "2020-01", versao: 1, situacao: "FECHADO", painel: {}, premios: [], fechadoPorId: "uAdm", fechadoPorNome: "Gestora", fechadoEm: agora } });
      await prisma.comissaoLancamento.updateMany({ where: { comissao: { ordemServicoId: os } }, data: { fechamentoId: f.id } });
      await garantia(os, original);
      expect((await sincronizar([os])).lancamentos).toBe(0);
      expect(await liberado(os)).toBe(20);
    });

    it("dois aparelhos feitos por pessoas diferentes: vale quem fez aquele aparelho", async () => {
      const base = await novaOs({ status: "CONCLUIDA", tecnicos: ["tCarlos"], equipamentos: [{ id: "g1", feito: true }] });
      await prisma.atividadeOs.create({ data: { id: `b-${base}`, empresaId: "e1", ordemServicoId: base, titulo: "Outro aparelho", tipoOsId: "toPrev", tecnicoId: "tAna", status: "CONCLUIDA", concluidaEm: haDias(1), equipamentos: { create: [{ equipamentoId: "g2", feito: true, feitoEm: haDias(2) }] } } });
      const noDela = await volta(["tCarlos"], "g2");
      await garantia(noDela, base);
      await sincronizar([noDela]);
      expect(await porPessoa(noDela)).toEqual({ "Carlos Técnico": 20 });
    });

    it("garantia da garantia: nem quem fez o primeiro serviço nem quem fez a volta recebe de novo", async () => {
      const segunda = await volta(["tAna"]);
      await garantia(segunda, original);
      const terceira = await volta(["tCarlos", "tAna"]);
      await garantia(terceira, segunda);
      await sincronizar([terceira]);
      expect(await porPessoa(terceira)).toEqual({});
    });

    it("o app: a prévia de quem fez o original vem sem valor; a da colega, com a parte dela", async () => {
      const os = await novaOs({ tecnicos: ["tCarlos", "tAna"], equipamentos: [{ id: "g1" }], valor: 200 });
      await garantia(os, original);
      expect((await exe.comissaoParaRetrato("e1", `at-${os}`, "uCarlos"))!.porEquipamento).toEqual({});
      expect((await exe.comissaoParaRetrato("e1", `at-${os}`, "uAna"))!.porEquipamento).toEqual({ g1: 10 });
    });
  });
});
