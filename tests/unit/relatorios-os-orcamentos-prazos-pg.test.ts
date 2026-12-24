/**
 * RELATÓRIOS DO OPERACIONAL › Orçamentos, Ordens de serviço e Prazos (PostgreSQL real; o schema é descartável). Dados
 * fictícios. O que se prova:
 *  - TODO número da tela é o total da lista que ele abre (nos orçamentos, também o valor em reais), sem filtro e com filtro;
 *  - as datas: o orçamento no dia da resposta, a OS na abertura do chamado (ou na criação), no relógio de Brasília;
 *  - Prazos é o Cumprimento de prazos: os mesmos números da leitura dele, e o PDF do cliente com os filtros da tela;
 *  - o técnico vê só o que é dele, "Ver só os próprios" vale, valor em reais só com Orçamentos › Visualizar, e a outra
 *    empresa não aparece.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/relatorios-os-orcamentos-prazos-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS } from "@/lib/permissoes";
import type { RecorteLista } from "@/lib/relatorios-operacional/abas";
import { contextoRelatorio, type UsuarioRelatorio } from "@/lib/relatorios-operacional/contexto";
import { PRAZOS, SITUACOES_PRAZO, textoPercentual } from "@/lib/prazos/cumprimento";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relatorios_opz_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** Quarta-feira, 10 h em Brasília. Os últimos 7 dias: de 17 a 23/12 */
const AGORA = new Date("2026-12-23T13:00:00Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const usuario = (extra: Partial<UsuarioRelatorio> = {}): UsuarioRelatorio => ({ id: "uA", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null, ...extra });
const r = (lista: RecorteLista["lista"], extra: Partial<RecorteLista> = {}): RecorteLista => ({ lista, em: null, nota: null, colab: null, tipo: null, ...extra });
const dia = (d: string, hora = "12:00") => new Date(`2026-12-${d}T${hora}:00-03:00`);
const civil = (d: string) => new Date(`2026-12-${d}T00:00:00Z`);

describe.skipIf(!URL_PG)("Relatórios: Orçamentos, Ordens de serviço e Prazos (PostgreSQL real)", () => {
  let prisma: any;
  let s: typeof import("@/lib/relatorios-operacional/servidor");
  let orc: typeof import("@/lib/relatorios-operacional/orcamentos-server");
  let ord: typeof import("@/lib/relatorios-operacional/ordens-server");
  let prz: typeof import("@/lib/relatorios-operacional/prazos-server");
  const ctx = (sp: Record<string, string> = {}, u = usuario()) => contextoRelatorio(u, sp, AGORA);
  /** A lista inteira; confere que a página diz o mesmo total e que ninguém entra duas vezes */
  const lista = async (c: ReturnType<typeof ctx>, x: RecorteLista): Promise<any> => {
    const pagina = await s.listaDoNumero(c, x, { pagina: 1, porPagina: 2 });
    const inteira = await s.listaDoNumero(c, x, null);
    expect(pagina.total).toBe(inteira.total);
    expect(inteira.linhas).toHaveLength(inteira.total);
    expect(new Set(inteira.linhas.map((l: any) => l.id)).size).toBe(inteira.total);
    return inteira;
  };
  const total = async (c: ReturnType<typeof ctx>, x: RecorteLista) => (await lista(c, x)).total as number;
  const ids = async (c: ReturnType<typeof ctx>, x: RecorteLista) => (await lista(c, x)).linhas.map((l: any) => l.id).sort();

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    s = await import("@/lib/relatorios-operacional/servidor");
    orc = await import("@/lib/relatorios-operacional/orcamentos-server");
    ord = await import("@/lib/relatorios-operacional/ordens-server");
    prz = await import("@/lib/relatorios-operacional/prazos-server");
    await import("@/app/api/relatorios/operacional/route");
    await import("@/app/api/relatorios/cumprimento-prazos/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" }, { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tC", empresaId: "e1", nome: "Carlos Fictício", cpf: "1", telefone: "1" }, { id: "tJ", empresaId: "e1", nome: "João Fictício", cpf: "2", telefone: "1", email: "uj@ficticio.test" }, { id: "tZ", empresaId: "e2", nome: "Zeca Outra", cpf: "9", telefone: "1" },
    ] });
    await prisma.usuario.createMany({ data: ["uA", "uV", "uJ"].map((id) => ({ id, empresaId: "e1", nome: id, email: `${id.toLowerCase()}@ficticio.test`, senha: "x" })).concat([{ id: "uZ", empresaId: "e2", nome: "uZ", email: "uz@ficticio.test", senha: "x" }]) });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "1" }, { id: "c2", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "2" }, { id: "cZ", empresaId: "e2", nome: "Loja Outra", cpfCnpj: "3" }] });
    await prisma.unidade.createMany({ data: [{ id: "l1", empresaId: "e1", clienteId: "c1", nome: "Bloco A" }, { id: "l2", empresaId: "e1", clienteId: "c2", nome: "Sede" }, { id: "lZ", empresaId: "e2", clienteId: "cZ", nome: "Filial" }] });
    await prisma.contrato.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-0001", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: civil("01") } });
    await prisma.tipoOs.createMany({ data: [{ id: "prev", empresaId: "e1", nome: "Preventiva" }, { id: "corr", empresaId: "e1", nome: "Corretiva" }] });

    // Os orçamentos
    let n = 0;
    const o = (id: string, status: string, servicos: number, produtos: number, extra: Record<string, unknown> = {}) => prisma.orcamento.create({ data: {
      id, empresaId: "e1", codigo: `ORC-${String(++n).padStart(4, "0")}`, nome: `Proposta ${id}`, clienteId: "c1", criadoPorId: "uA", status, criadoEm: dia("01"), tokenPublico: `tk-${id}`,
      totalServicos: servicos, totalProdutos: produtos, totalGeral: servicos + produtos, ...extra,
    } });
    await o("ap1", "APROVADO", 100.1, 200.2, { assinadoEm: dia("18"), vendedorId: "uV", unidadeId: "l1" });
    await o("ap2", "CONVERTIDA", 1000, 0, { assinadoEm: dia("23", "09:00"), clienteId: "c2" });
    await o("ap3", "APROVADO", 0, 33.33, { assinadoEm: dia("18", "23:30"), vendedorId: "uJ" }); // 19/12 em UTC
    await o("apAntigo", "CONVERTIDA", 10, 0, { criadoEm: dia("20") }); // sem a data da resposta: o dia em que foi criado
    await o("apFora", "APROVADO", 5000, 0, { assinadoEm: dia("16", "23:59") });
    // Vendas diretas: contam na data da venda, não no dia em que foram digitadas (que grava a resposta também)
    await o("vd1", "APROVADO", 500, 0, { dataVenda: civil("19"), assinadoEm: dia("23"), clienteId: "c2" });
    await o("vdFora", "APROVADO", 7000, 0, { dataVenda: civil("10"), assinadoEm: dia("22") });
    await o("rec1", "REPROVADO", 70, 7.77, { recusadoEm: dia("22"), vendedorId: "uV", unidadeId: "l1" });
    await o("env", "ENVIADO", 999, 0, { criadoEm: dia("20") }); await o("canc", "RASCUNHO", 999, 0, { criadoEm: dia("20") });
    await prisma.orcamento.create({ data: { id: "orZ", empresaId: "e2", codigo: "ORC-0001", nome: "x", clienteId: "cZ", criadoPorId: "uZ", tokenPublico: "tk-z", status: "APROVADO", assinadoEm: dia("20"), totalServicos: 1, totalGeral: 1 } });

    // As OS
    let k = 0;
    const os = (id: string, extra: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${String(++k).padStart(4, "0")}`, clienteId: "c1", criadoPorId: "uA", descricao: "Serviço fictício", criadoEm: dia("20"), ...extra } });
    const at = (ordemServicoId: string, tecnicoId: string | null, tipoOsId: string | null, extra: Record<string, unknown> = {}) => prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId, titulo: "Visita", tecnicoId, tipoOsId, dataAgendada: dia("20"), ...extra } });
    await os("oTipo", { tipoOsId: "corr", prazoExecucao: civil("30") }); await at("oTipo", "tC", "prev"); // vale o tipo da OS
    await os("oAtiv", { vendedorId: "uV", unidadeId: "l1", prazoExecucao: civil("23") }); await at("oAtiv", "tJ", "prev"); await at("oAtiv", "tJ", "corr", { status: "CANCELADA" });
    await os("oVarios", { clienteId: "c2", prazoExecucao: civil("20") }); await at("oVarios", "tC", "prev"); await at("oVarios", "tJ", "corr");
    await os("oSem", {}); await at("oSem", null, null);
    // Aberta antes, concluída no período, com o prazo cumprido
    await os("oConc", { criadoEm: dia("02"), status: "CONCLUIDA", dataConclusao: dia("19", "23:30"), prazoExecucao: civil("19") }); await at("oConc", "tC", "prev", { status: "CONCLUIDA", iniciadaEm: dia("19", "22:00"), concluidaEm: dia("19", "23:30") });
    // O chamado: aberto pelo cliente no dia 21, a OS criada depois; atendido fora, resolvido a tempo
    await os("oCham", { criadoEm: dia("23", "08:00"), chamadoNumero: "CH-0001", origem: "PORTAL_CLIENTE", contratoId: "ct1", chamadoAbertoEm: dia("21", "08:00"), atendimentoComparecerAte: dia("21", "12:00"), atendimentoResolverAte: dia("23", "09:30"), atendimentoComparecidoEm: dia("21", "14:00"), status: "CONCLUIDA", dataConclusao: dia("23", "09:00"), atrasoJustificadoMotivo: "FALTA_DE_PECA", atrasoResponsavel: "EMPRESA" });
    await at("oCham", "tJ", "corr", { status: "CONCLUIDA", iniciadaEm: dia("21", "14:00"), concluidaEm: dia("23", "09:00") });
    // Causa do cliente; chamado estourado sem ninguém ir; concluído sem o Cheguei
    await os("oCausa", { chamadoAbertoEm: dia("18", "08:00"), atendimentoResolverAte: dia("19", "08:00"), atrasoJustificadoMotivo: "ACESSO_NEGADO", atrasoResponsavel: "CLIENTE", contratoId: "ct1" });
    await os("oEst", { chamadoAbertoEm: dia("22", "08:00"), atendimentoComparecerAte: dia("22", "12:00"), atendimentoResolverAte: dia("24", "08:00"), clienteId: "c2" });
    await os("oSemReg", { chamadoAbertoEm: dia("17", "00:10"), atendimentoComparecerAte: dia("17", "12:00"), status: "CONCLUIDA", dataConclusao: dia("18") });
    await os("oCanc", { status: "CANCELADA", prazoExecucao: civil("18") });
    await os("oFora", { criadoEm: dia("16", "23:59"), prazoExecucao: civil("18") });
    await os("oPend", { status: "AGUARDANDO_ATENDIMENTO", origem: "PORTAL_CLIENTE" }); // a solicitação pendente ainda não é OS
    await prisma.ordemServico.create({ data: { id: "oZ", empresaId: "e2", numero: "OS-0001", clienteId: "cZ", criadoPorId: "uZ", descricao: "x", criadoEm: dia("20"), prazoExecucao: civil("20") } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("Orçamentos: os valores em reais, no dia da resposta em Brasília", async () => {
    const p = await orc.painelOrcamentos(ctx());
    expect([p.aprovados, p.recusados, p.produtos, p.servicos]).toEqual([
      { quantos: 5, valor: 1843.63 }, { quantos: 1, valor: 77.77 }, { quantos: 2, valor: 233.53 }, { quantos: 4, valor: 1610.1 },
    ]);
    expect(p.serieAprovados.pontos.filter((x) => x.valor)).toEqual([{ chave: "2026-12-18", valor: 333.63 }, { chave: "2026-12-19", valor: 500 }, { chave: "2026-12-20", valor: 10 }, { chave: "2026-12-23", valor: 1000 }]);
    expect(await ids(ctx(), r("orc-aprovados"))).toEqual(["ap1", "ap2", "ap3", "apAntigo", "vd1"]);
  });

  it("Ordens de serviço: abertas pela abertura do chamado, concluídas pela conclusão, e o tipo da ficha", async () => {
    const c = ctx();
    const p = await ord.painelOrdens(c);
    expect(await ids(c, r("os-abertas"))).toEqual(["oAtiv", "oCanc", "oCausa", "oCham", "oEst", "oSem", "oSemReg", "oTipo", "oVarios"]);
    expect(await ids(c, r("os-concluidas"))).toEqual(["oCham", "oConc", "oSemReg"]);
    expect(Object.fromEntries(p.porTipo.map((t) => [t.id, t.quantas]))).toEqual({ sem: 5, corr: 2, prev: 1, varios: 1 });
    expect(p.serieAbertas.pontos.find((x) => x.chave === "2026-12-21")!.valor).toBe(1); // o chamado, não o dia da OS
    expect(p.serieConcluidas.pontos.find((x) => x.chave === "2026-12-19")!.valor).toBe(1);
    // As atrasadas são as da lista de OS, de todo o período
    const { whereOsAtrasada } = await import("@/lib/os/prazo-execucao");
    const daLista = (await prisma.ordemServico.findMany({ where: { AND: [{ empresaId: "e1" }, whereOsAtrasada(AGORA)] }, select: { id: true } })).map((x: any) => x.id).sort();
    expect(daLista.length).toBeGreaterThan(0);
    expect(await ids(ctx({ mes: "2026-11" }), r("os-atrasadas"))).toEqual(daLista);
  });

  it("Prazos: cada situação com a sua OS, e o resumo igual ao do Cumprimento de prazos", async () => {
    const c = ctx();
    const p = await prz.painelPrazos(c);
    const da = (prazo: string, sit: string) => ids(c, r("prazos", { prazo, sit }));
    expect([await da("comparecer", "CONCLUIDO_VIOLADO"), await da("comparecer", "VIOLADO"), await da("comparecer", "SEM_REGISTRO")]).toEqual([["oCham"], ["oEst"], ["oSemReg"]]);
    expect([await da("resolver", "CONCLUIDO"), await da("resolver", "CAUSA_CLIENTE")]).toEqual([["oCham"], ["oCausa"]]);
    expect([await da("execucao", "NO_PRAZO"), await da("execucao", "EM_RISCO"), await da("execucao", "VIOLADO")]).toEqual([["oTipo"], ["oAtiv"], ["oVarios"]]);
    expect(await ids(c, r("prazos", { prazo: "comparecer", sit: "VIOLADOS", motivo: "FALTA_DE_PECA" }))).toEqual(["oCham"]);
    expect(await ids(c, r("prazos", { prazo: "comparecer", sit: "VIOLADOS", motivo: "SEM" }))).toEqual(["oEst"]);
    const { relatorioCumprimento } = await import("@/lib/prazos/cumprimento-server");
    const { periodo } = c.filtros;
    expect(p.resumo).toEqual((await relatorioCumprimento("e1", { gte: periodo.gte!, lt: periodo.lt! }, AGORA, c.quem)).resumo);
  });

  it("Orçamentos por Situação e Localização: o convertido separado do aprovado, só os do local, e a aba Despesas sem os dois", async () => {
    const { opcoesDoRelatorio, nomesDoRelatorio, filtrosPorExtenso } = await import("@/lib/relatorios-operacional/opcoes-server");
    const ids = async (sp: Record<string, string>, l: "orc-aprovados" | "orc-recusados" = "orc-aprovados") => (await lista(ctx(sp), r(l))).linhas.map((x: any) => x.id).sort();
    const todos = await ids({});
    expect([...await ids({ situacao: "aprovado" }), ...await ids({ situacao: "convertido" })].sort()).toEqual(todos);
    expect(await ids({ situacao: "convertido" })).toEqual(["ap2", "apAntigo"]);
    expect([await ids({ situacao: "recusado" }), await ids({ situacao: "recusado" }, "orc-recusados"), await ids({ situacao: "aprovado" }, "orc-recusados")]).toEqual([[], ["rec1"], []]);
    expect([await ids({ unidadeId: "l1" }), await ids({ unidadeId: "l1" }, "orc-recusados"), await ids({ unidadeId: "lZ" })]).toEqual([["ap1"], ["rec1"], []]);
    expect(await ids({ situacao: "qualquer" })).toEqual(todos);
    // Trocar de aba leva o endereço junto: em Despesas, que não tem os dois filtros, eles não contam
    expect(await orc.despesasDosOrcamentos(ctx({ situacao: "recusado", unidadeId: "l1" }))).toEqual(await orc.despesasDosOrcamentos(ctx()));
    // As opções: só o local com orçamento, da empresa e do cliente escolhido
    const o = await opcoesDoRelatorio(ctx(), "orcamentos");
    expect([o.locais, o.situacoes.map((s) => s.label)]).toEqual([[{ value: "l1", label: "Hospital Fictício (Bloco A)" }], ["Aprovado", "Convertido", "Recusado"]]);
    expect((await opcoesDoRelatorio(ctx({ clienteId: "c2" }), "orcamentos")).locais).toEqual([]);
    const c = ctx({ situacao: "convertido", unidadeId: "l1" });
    expect(filtrosPorExtenso("orcamentos", "x", await nomesDoRelatorio(c, null))).toEqual(["Período: x", "Situação: Convertido", "Localização: Bloco A"]);
  });

  const FILTROS: Record<string, string>[] = [
    {}, { periodo: "todos" }, { clienteId: "c1" }, { clienteId: "c2", periodo: "todos" }, { tecnicoId: "tC", periodo: "todos" }, { tecnicoId: "tJ" }, { tipoOsId: "corr" }, { tipoOsId: "sem" }, { tipoOsId: "corr,sem", tecnicoId: "tC,tJ", periodo: "todos" }, { tipoOsId: "prev", tecnicoId: "tC", periodo: "todos" },
    { contratoId: "ct1" }, { unidadeId: "l1" }, { vendedorId: "uV" }, { situacao: "convertido" }, { situacao: "recusado", unidadeId: "l1" }, { de: "2026-12-18", ate: "2026-12-19" }, { mes: "2026-11" }, { ano: "2026" },
  ];
  it.each(FILTROS)("todo número é o total da lista que ele abre: %j", async (filtro) => {
    const c = ctx(filtro);
    const po = await orc.painelOrcamentos(c);
    for (const [x, campo, l] of [[po.aprovados, "total", "orc-aprovados"], [po.recusados, "total", "orc-recusados"], [po.produtos, "produtos", "orc-produtos"], [po.servicos, "servicos", "orc-servicos"]] as const) {
      const li = await lista(c, r(l));
      expect([li.total, li.valores[campo]], l).toEqual([x.quantos, x.valor]);
      expect(li.linhas.reduce((n: number, y: any) => n + Math.round(y[campo] * 100), 0), l).toBe(Math.round(x.valor * 100));
    }
    for (const [serie, l] of [[po.serieAprovados, "orc-aprovados"], [po.serieRecusados, "orc-recusados"]] as const) {
      for (const pt of serie.pontos) if (pt.valor) expect((await lista(c, r(l, { em: pt.chave }))).valores.total, `${l} ${pt.chave}`).toBe(pt.valor);
    }

    const p = await ord.painelOrdens(c);
    expect([await total(c, r("os-abertas")), await total(c, r("os-concluidas")), await total(c, r("os-atrasadas"))]).toEqual([p.abertas, p.concluidas, p.atrasadas]);
    expect(p.porTipo.reduce((n, t) => n + t.quantas, 0)).toBe(p.abertas);
    for (const t of p.porTipo) expect(await total(c, r("os-abertas", { tipo: t.id })), t.nome).toBe(t.quantas);
    for (const [serie, soma, l] of [[p.serieAbertas, p.abertas, "os-abertas"], [p.serieConcluidas, p.concluidas, "os-concluidas"]] as const) {
      expect(serie.pontos.reduce((n, x) => n + (x.valor ?? 0), 0), l).toBe(soma);
      for (const pt of serie.pontos) if (pt.valor) expect(await total(c, r(l, { em: pt.chave })), `${l} ${pt.chave}`).toBe(pt.valor);
    }

    const z = await prz.painelPrazos(c);
    expect(await total(c, r("prazos"))).toBe(z.linhas.length);
    expect(await total(c, r("prazos", { sit: "SEM_PRAZO" })), "sem prazo definido").toBe(z.semPrazo);
    let medidosTotal = 0;
    for (const prazo of PRAZOS) {
      for (const sit of SITUACOES_PRAZO) expect(await total(c, r("prazos", { prazo, sit })), `${prazo} ${sit}`).toBe(z.situacoes[prazo][sit]);
      // o percentual abre exatamente os medidos, e a lista dele dá o mesmo percentual
      const medida = await lista(c, r("prazos", { prazo, sit: "MEDIDOS" }));
      expect(medida.total, prazo).toBe(z.resumo[prazo].cumpridos + z.resumo[prazo].descumpridos);
      expect(textoPercentual(medida.resumo[prazo])).toBe(textoPercentual(z.resumo[prazo]));
      medidosTotal += medida.total;
      expect(await total(c, r("prazos", { prazo, sit: "VIOLADOS" }))).toBe(z.motivos[prazo].reduce((n, m) => n + m.quantas, 0));
      for (const m of z.motivos[prazo]) expect(await total(c, r("prazos", { prazo, sit: "VIOLADOS", motivo: m.motivo })), m.rotulo).toBe(m.quantas);
    }
    expect(medidosTotal).toBe(z.resumo.geral.cumpridos + z.resumo.geral.descumpridos);
  }, 90_000);

  it("Prazos: a localização recorta as OS, e o seletor oferece só as da empresa e do cliente escolhido", async () => {
    const { opcoesDoRelatorio } = await import("@/lib/relatorios-operacional/opcoes-server");
    expect(await ids(ctx({ unidadeId: "l1" }), r("prazos"))).toEqual(["oAtiv"]);
    expect(await ids(ctx({ unidadeId: "lZ" }), r("prazos"))).toEqual([]);
    const locais = async (sp = {}, u = usuario(), aba: "prazos" | "ordens" = "prazos") => (await opcoesDoRelatorio(ctx(sp, u), aba)).locais;
    expect(await locais()).toEqual([{ value: "l2", label: "Escola Fictícia (Sede)" }, { value: "l1", label: "Hospital Fictício (Bloco A)" }]);
    expect(await locais({ clienteId: "c1" })).toEqual([{ value: "l1", label: "Bloco A" }]);
    expect(await locais({}, usuario({ id: "uJ", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tJ" }))).toEqual([{ value: "l1", label: "Hospital Fictício (Bloco A)" }]);
    expect(await locais({}, usuario(), "ordens")).toEqual([]);
  });

  it("o técnico vê só o que é dele, e 'Ver só os próprios' vale", async () => {
    const tecnico = usuario({ id: "uJ", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tJ" });
    const c = ctx({ periodo: "todos", tecnicoId: "tC" }, tecnico);
    expect(await ids(c, r("os-abertas"))).toEqual(["oAtiv", "oCham", "oVarios"]);
    expect(await ids(c, r("prazos"))).toEqual(["oAtiv", "oCham", "oVarios"]);
    expect(await ids(c, r("orc-aprovados"))).toEqual(["ap3"]);
    const proprios = { visualizar: true, verSoProprios: true };
    const vendedor = usuario({ id: "uV", role: "OPERADOR", permissoes: { ...montarPermissoes({ relatorios: ["visualizar"] }), ordens: proprios, orcamentos: proprios } });
    const v = ctx({ periodo: "todos" }, vendedor);
    expect(await ids(v, r("os-abertas"))).toEqual(["oAtiv"]);
    expect(await ids(v, r("prazos"))).toEqual(["oAtiv"]);
    expect(await ids(v, r("orc-aprovados"))).toEqual(["ap1"]);
    expect((await orc.painelOrcamentos(v)).recusados).toEqual({ quantos: 1, valor: 77.77 });
  });

  it("a outra empresa não aparece, nem com o id dela no endereço", async () => {
    const outra = ctx({ periodo: "todos" }, usuario({ empresaId: "e2" }));
    expect([await ids(outra, r("os-abertas")), await ids(outra, r("prazos")), await ids(outra, r("orc-aprovados"))]).toEqual([["oZ"], ["oZ"], ["orZ"]]);
    for (const f of [{ clienteId: "cZ" }, { tecnicoId: "tZ" }] as Record<string, string>[]) {
      const c = ctx({ periodo: "todos", ...f });
      expect([await total(c, r("os-abertas")), await total(c, r("prazos"))], JSON.stringify(f)).toEqual([0, 0]);
    }
    expect(await total(ctx({ periodo: "todos", clienteId: "cZ" }), r("orc-aprovados"))).toBe(0);
  });

  describe("o Exportar", () => {
    beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA); });
    afterAll(() => { vi.useRealTimers(); });
    const logar = (permissoes: Record<string, string[]>, extra: Record<string, unknown> = {}) => { sessao.atual = { user: { id: "uA", name: "Ana", email: "ua@ficticio.test", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes(permissoes as any), ...extra } }; };
    const pedir = async (q: string) => (await import("@/app/api/relatorios/operacional/route")).GET(new NextRequest(`http://localhost/api/relatorios/operacional?${q}`));
    const csv = async (q: string) => Buffer.from(await (await pedir(`${q}&formato=csv`)).arrayBuffer()).toString("utf8").trim().split(/\r?\n/);

    it("as três abas e as listas saem nos três formatos, com as mesmas linhas da tela", async () => {
      logar({ relatorios: ["visualizar", "exportar"], ordens: ["visualizar"], orcamentos: ["visualizar"] });
      for (const aba of ["orcamentos", "ordens", "prazos"]) for (const formato of ["pdf", "xlsx", "csv"]) expect((await pedir(`aba=${aba}&formato=${formato}`)).status, `${aba} ${formato}`).toBe(200);
      expect((await csv("aba=orcamentos&lista=orc-aprovados")).join("\n")).toContain("ORC-0001");
      const { linhas } = await prz.painelPrazos(ctx());
      const daLista = (await csv("aba=prazos&lista=prazos")).join("\n");
      for (const l of linhas) expect(daLista).toContain(l.numero);
    });

    it("sem Orçamentos › Visualizar, nem a aba nem a lista em reais saem (403)", async () => {
      logar({ relatorios: ["visualizar", "exportar"], ordens: ["visualizar"] });
      expect((await pedir("aba=orcamentos&formato=xlsx")).status).toBe(403);
      expect((await pedir("aba=ordens&lista=orc-aprovados&formato=xlsx")).status).toBe(403);
      expect((await pedir("aba=ordens&formato=xlsx")).status).toBe(200);
    });

    it("o PDF do cliente leva os filtros da tela, escritos no papel; o técnico, só as OS dele", async () => {
      const { GET } = await import("@/app/api/relatorios/cumprimento-prazos/route");
      const papel = async (q: string) => textoDoPdf(new Uint8Array(await (await GET(new NextRequest(`http://localhost/api/relatorios/cumprimento-prazos?${q}`))).arrayBuffer()));
      logar({ relatorios: ["visualizar", "exportar"], ordens: ["visualizar"] });
      const t = await papel("periodo=7d&tecnicoId=tJ&tipoOsId=corr");
      expect(t).toMatch(/Colaboradores\s+João Fictício/);
      expect(t).toMatch(/Tipos de OS\s+Corretiva/);
      expect(t).toContain("CH-0001");
      expect(t).not.toContain("OS-0001");
      const doLocal = await papel("periodo=7d&unidadeId=l1");
      expect(doLocal).toMatch(/Localização\s+Bloco A/);
      expect(doLocal).toContain("Nenhum prazo a relatar no período."); // a OS do local ainda está no prazo
      expect(doLocal).not.toContain("OS-0001");
      logar({}, { role: "TECNICO", id: "uJ", tecnicoId: "tJ", permissoes: { ...PRESETS.TECNICO, relatorios: { visualizar: true, exportar: true } } });
      const dele = await papel("periodo=7d&tecnicoId=tC");
      expect(dele).toContain("CH-0001");
      expect(dele).not.toContain("OS-0001");
    });
  });
});
