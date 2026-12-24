/**
 * RELATÓRIOS DO OPERACIONAL › Veículos, Despesas e Climatização (PostgreSQL real; o schema é descartável). Dados
 * fictícios. O que se prova:
 *  - TODO número da tela é o total da lista que ele abre (nas despesas, também o valor em reais), sem filtro e com filtro;
 *  - os cartões fecham: cada veículo em um só, e reembolsado + pendente + pago pela empresa = total;
 *  - o PMOC é o do documento do plano e o retorno é o do Desempenho: os mesmos números das leituras deles;
 *  - o técnico vê só o que é dele, cada aba pede a permissão do módulo que ela mostra, e a outra empresa não aparece.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/relatorios-frota-despesas-clima-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS } from "@/lib/permissoes";
import type { RecorteLista } from "@/lib/relatorios-operacional/abas";
import { SITUACOES_PMOC } from "@/lib/relatorios-operacional/climatizacao";
import { contextoRelatorio, type UsuarioRelatorio } from "@/lib/relatorios-operacional/contexto";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relatorios_vdc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** Quarta-feira, 10 h em Brasília. Os últimos 7 dias: de 17 a 23/12 */
const AGORA = new Date("2026-12-23T13:00:00Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const usuario = (extra: Partial<UsuarioRelatorio> = {}): UsuarioRelatorio => ({ id: "uA", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null, ...extra });
const r = (lista: RecorteLista["lista"], extra: Partial<RecorteLista> = {}): RecorteLista => ({ lista, em: null, nota: null, colab: null, tipo: null, ...extra });
const dia = (d: string, hora = "12:00", mes = "12") => new Date(`2026-${mes}-${d}T${hora}:00-03:00`);
const civil = (d: string, mes = "12", ano = "2026") => new Date(`${ano}-${mes}-${d}T00:00:00Z`);

describe.skipIf(!URL_PG)("Relatórios: Veículos, Despesas e Climatização (PostgreSQL real)", () => {
  let prisma: any;
  let s: typeof import("@/lib/relatorios-operacional/servidor");
  let vei: typeof import("@/lib/relatorios-operacional/veiculos-server");
  let des: typeof import("@/lib/relatorios-operacional/despesas-server");
  let cli: typeof import("@/lib/relatorios-operacional/climatizacao-server");
  const ctx = (sp: Record<string, string> = {}, u = usuario()) => contextoRelatorio(u, sp, AGORA);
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
    vei = await import("@/lib/relatorios-operacional/veiculos-server");
    des = await import("@/lib/relatorios-operacional/despesas-server");
    cli = await import("@/lib/relatorios-operacional/climatizacao-server");
    await import("@/app/api/relatorios/operacional/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" }, { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tC", empresaId: "e1", nome: "Carlos Fictício", cpf: "1", telefone: "1" }, { id: "tJ", empresaId: "e1", nome: "João Fictício", cpf: "2", telefone: "1" }, { id: "tZ", empresaId: "e2", nome: "Zeca Outra", cpf: "9", telefone: "1" },
    ] });
    await prisma.usuario.createMany({ data: [["uA", "e1"], ["uV", "e1"], ["uJ", "e1"], ["uZ", "e2"]].map(([id, empresaId]) => ({ id, empresaId, nome: id, email: `${id.toLowerCase()}@ficticio.test`, senha: "x" })) });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "1" }, { id: "c2", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "2" }, { id: "cZ", empresaId: "e2", nome: "Loja Outra", cpfCnpj: "3" }] });
    await prisma.unidade.createMany({ data: [{ id: "l1", empresaId: "e1", clienteId: "c1", nome: "Bloco A" }, { id: "l2", empresaId: "e1", clienteId: "c1", nome: "Bloco B" }, { id: "l3", empresaId: "e1", clienteId: "c2", nome: "Sede" }, { id: "lZ", empresaId: "e2", clienteId: "cZ", nome: "Loja" }] });
    await prisma.tipoOs.createMany({ data: [{ id: "prev", empresaId: "e1", nome: "Preventiva" }, { id: "corr", empresaId: "e1", nome: "Corretiva" }, { id: "prevZ", empresaId: "e2", nome: "Preventiva" }] });
    const eq = (id: string, unidadeId: string, empresaId = "e1") => ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: `Split ${id}` });
    await prisma.equipamento.createMany({ data: [eq("q1", "l1"), eq("q2", "l1"), eq("q3", "l2"), eq("q4", "l3"), eq("qZ", "lZ", "e2")] });

    // A frota: v1 é o padrão do João; v4 inativo mas usado; v5 inativo e sem uso (não aparece)
    await prisma.veiculo.createMany({ data: [
      { id: "v1", empresaId: "e1", placa: "FIC1A01", modelo: "Fiorino" }, { id: "v2", empresaId: "e1", placa: "FIC1A02", modelo: "Strada" }, { id: "v3", empresaId: "e1", placa: "FIC1A03", modelo: "Kangoo", status: "MANUTENCAO" },
      { id: "v4", empresaId: "e1", placa: "FIC1A04", modelo: "Uno", status: "INATIVO" }, { id: "v5", empresaId: "e1", placa: "FIC1A05", modelo: "Uno", status: "INATIVO" }, { id: "v6", empresaId: "e1", placa: "FIC1A06", modelo: "Saveiro" },
      { id: "vZ", empresaId: "e2", placa: "FIC1A01", modelo: "Outro" },
    ] });
    await prisma.tecnico.update({ where: { id: "tJ" }, data: { veiculoId: "v1" } });

    let k = 0;
    const os = (id: string, extra: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${String(++k).padStart(4, "0")}`, clienteId: "c1", criadoPorId: "uA", descricao: "Serviço fictício", criadoEm: dia("01"), ...extra } });
    const at = (id: string, ordemServicoId: string, tecnicoId: string | null, extra: Record<string, unknown> = {}) => prisma.atividadeOs.create({ data: { id, empresaId: "e1", ordemServicoId, titulo: "Visita", tecnicoId, tipoOsId: "prev", dataAgendada: dia("20"), ...extra } });
    const aviso = (atividadeId: string, evento: string, d: string, hora: string) => prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId, evento, dia: civil(d), registradoEm: dia(d, hora), usuarioId: "uA" } });
    await os("oV1"); await at("aV1", "oV1", "tC", { veiculoId: "v1", status: "CONCLUIDA", iniciadaEm: dia("18", "09:00"), concluidaEm: dia("18", "11:00") });
    await aviso("aV1", "A_CAMINHO", "18", "08:00"); await aviso("aV1", "CHEGOU", "18", "08:45");
    // Outra atividade no mesmo carro, com o deslocamento por cima do primeiro: 08:30 a 09:15 (30 min a mais)
    await os("oV2", { clienteId: "c2" }); await at("aV2", "oV2", "tJ", { veiculoId: "v1", status: "EM_ANDAMENTO", iniciadaEm: dia("18", "23:30") });
    await aviso("aV2", "A_CAMINHO", "18", "08:30"); await aviso("aV2", "CHEGOU", "18", "09:15");
    await os("oV3"); await at("aV3", "oV3", "tC", { veiculoId: "v4", status: "AGENDADA" }); await aviso("aV3", "A_CAMINHO", "22", "08:00"); // a caminho, sem chegar
    await os("oVc"); await at("aVc", "oVc", "tC", { veiculoId: "v6", status: "CANCELADA", iniciadaEm: dia("20") }); // cancelada não é uso
    await os("oVf"); await at("aVf", "oVf", "tC", { veiculoId: "v2", status: "CONCLUIDA", iniciadaEm: dia("16", "23:50"), concluidaEm: dia("17", "00:20") }); // iniciada antes do período
    const check = (tecnicoId: string, d: string, veiculoId: string | null, situacao = "FEITO", empresaId = "e1") => prisma.checklistDiario.create({ data: { empresaId, tecnicoId, dia: civil(d), situacao, veiculoId, feitoEm: dia(d, "07:00"), clientId: `ck-${tecnicoId}-${d}` } });
    await check("tJ", "18", "v1"); await check("tJ", "19", "v1"); await check("tC", "21", null); await check("tZ", "20", "vZ", "FEITO", "e2");

    // As despesas
    await prisma.contaPagar.createMany({ data: [{ id: "cpP", status: "PAGO_TOTAL", numero: "CP-1" }, { id: "cpA", status: "PENDENTE", numero: "CP-2" }, { id: "cpE", status: "PAGO_TOTAL", numero: "CP-3" }].map((c) => ({ ...c, empresaId: "e1", fornecedor: "x", descricao: "Reembolso", valorTotal: 1, saldoRestante: 0, dataVencimento: dia("30") })) });
    const d = (id: string, tecnicoId: string, categoria: string, valor: number, dd: string, pagamento: string, status: string, extra: Record<string, unknown> = {}) => prisma.despesaCampo.create({ data: { id, empresaId: "e1", tecnicoId, usuarioId: "uA", categoria, valor, data: civil(dd), pagamento, status, clientId: id, ...extra } });
    await d("dReemb", "tC", "COMBUSTIVEL", 100.1, "17", "PROPRIO", "APROVADA", { reembolsoContaId: "cpP", ordemServicoId: "oV1" });
    await d("dAntiga", "tC", "PEDAGIO", 10.2, "18", "PROPRIO", "APROVADA", { contaPagarId: "cpE" });
    await d("dAprov", "tJ", "ALIMENTACAO", 33.33, "23", "PROPRIO", "APROVADA", { reembolsoContaId: "cpA", ordemServicoId: "oV2" });
    await d("dPend", "tJ", "COMBUSTIVEL", 50, "20", "PROPRIO", "PENDENTE"); await d("dEmp", "tJ", "COMBUSTIVEL", 200, "20", "EMPRESA", "APROVADA"); await d("dEmpPend", "tC", "MATERIAL", 5.05, "21", "EMPRESA", "PENDENTE");
    await d("dRec", "tC", "OUTROS", 999, "20", "PROPRIO", "RECUSADA"); await d("dFora", "tC", "OUTROS", 70, "16", "PROPRIO", "PENDENTE");
    await d("dZ", "tZ", "OUTROS", 1, "20", "PROPRIO", "PENDENTE", { empresaId: "e2", usuarioId: "uZ" });
    const orc = (id: string, totalDespesas: number, extra: Record<string, unknown> = {}) => prisma.orcamento.create({ data: { id, empresaId: "e1", codigo: id, nome: id, clienteId: "c1", criadoPorId: "uA", status: "APROVADO", assinadoEm: dia("20"), tokenPublico: `tk-${id}`, totalServicos: 10, totalDespesas, totalGeral: 10 + totalDespesas, ...extra } });
    await orc("ocD", 12.34, { vendedorId: "uV" }); await orc("ocD2", 7.66, { clienteId: "c2" }); await orc("ocSem", 0); await orc("ocFora", 80, { assinadoEm: dia("10") });

    // O PMOC de dezembro no plano pl1 (q1, q2, q3) e no pl2 (q4), e o de novembro
    const plano = (id: string, clienteId: string, unidadeId: string, extra: Record<string, unknown> = {}) => prisma.pmoc.create({ data: { id, empresaId: "e1", clienteId, unidadeId, nome: id, status: "PUBLICADO", dataInicio: civil("01", "11"), dataExpiracao: civil("30", "11", "2027"), ...extra } });
    await plano("pl1", "c1", "l1"); await plano("pl2", "c2", "l3"); await plano("plRasc", "c1", "l1", { status: "RASCUNHO" }); await plano("plInat", "c1", "l1", { ativo: false }); await plano("plZ", "cZ", "lZ", { empresaId: "e2" });
    for (const p of ["pl1", "pl2", "plRasc", "plInat", "plZ"]) await prisma.pmocCronograma.create({ data: { id: `cr-${p}`, pmocId: p, tipoOsId: p === "plZ" ? "prevZ" : "prev", dataInicio: civil("01", "11"), diaExecucao: 10 } });
    const feito = (atividadeId: string, equipamentoId: string, quando: Date | null) => prisma.atividadeEquipamento.create({ data: { atividadeId, equipamentoId, feito: !!quando, feitoEm: quando } });
    const ex = (id: string, pmocId: string, equipamentoId: string, dataPrevista: Date, ordemServicoId: string | null, periodo = "2026-12") => prisma.pmocExecucao.create({ data: { id, pmocId, cronogramaId: `cr-${pmocId}`, equipamentoId, periodo, dataPrevista, ordemServicoId } });
    await os("oP1", { status: "CONCLUIDA", dataConclusao: dia("10") }); await at("aP1", "oP1", "tC", { dataAgendada: dia("10"), status: "CONCLUIDA", iniciadaEm: dia("10", "09:00"), concluidaEm: dia("10", "11:00") });
    await feito("aP1", "q1", dia("10", "10:00"));
    await os("oP2"); await at("aP2", "oP2", "tJ", { dataAgendada: dia("12") }); await feito("aP2", "q3", null);
    await os("oP3", { clienteId: "c2" }); await at("aP3", "oP3", "tJ", { dataAgendada: dia("28") }); await feito("aP3", "q4", null);
    await ex("x1", "pl1", "q1", dia("10"), "oP1"); await ex("x2", "pl1", "q2", dia("10"), "oP1"); await ex("x3", "pl1", "q3", dia("12"), "oP2"); await ex("x4", "pl2", "q4", dia("28"), "oP3");
    await ex("xNov", "pl1", "q1", dia("10", "12:00", "11"), null, "2026-11"); await ex("xRasc", "plRasc", "q1", dia("10"), null); await ex("xInat", "plInat", "q1", dia("10"), null); await ex("xZ", "plZ", "qZ", dia("10"), null);

    // Os retornos: a corretiva no q1 dez dias depois do serviço do Carlos (e do João, na equipe)
    await prisma.desempenhoTipoRetorno.create({ data: { empresaId: "e1", tipoOsId: "corr" } });
    await prisma.atividadeTecnico.create({ data: { atividadeId: "aP1", tecnicoId: "tJ" } });
    const corretiva = async (id: string, equipamentoId: string, aberta: Date, extra: Record<string, unknown> = {}) => { await os(id, { criadoEm: aberta, equipamentoId, ...extra }); await at(`a-${id}`, id, "tC", { tipoOsId: "corr", dataAgendada: aberta }); };
    await corretiva("oR1", "q1", dia("20")); await corretiva("oR2", "q1", dia("22"));
    await corretiva("oRorc", "q1", dia("21"), { orcamentoOrigemId: "ocSem" }); // nasceu de orçamento: serviço previsto
    await corretiva("oRsem", "q3", dia("21")); // nenhum serviço antes
    await corretiva("oRcanc", "q1", dia("21"), { status: "CANCELADA" });
    // A garantia: do tipo de retorno no q1 (não repete) e de outro tipo, no q2
    await corretiva("oG1", "q1", dia("19"), { emGarantia: true, garantiaDeOsId: "oP1" });
    await os("oG2", { criadoEm: dia("23", "09:00"), emGarantia: true, garantiaDeOsId: "oP1", equipamentoId: "q2" }); await at("aG2", "oG2", "tJ");
    await os("oG3", { criadoEm: dia("23", "09:30"), emGarantia: true, garantiaDeOsId: "oV1" }); // sem equipamento; o original é só do Carlos
    await os("oGfora", { criadoEm: dia("12"), emGarantia: true, garantiaDeOsId: "oP1", equipamentoId: "q2" });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("Veículos: o uso pelo dia de Brasília, e o deslocamento simultâneo uma vez só", async () => {
    const c = ctx();
    const p = await vei.painelVeiculos(c);
    expect([p.emUso, p.parados, p.manutencao, p.total, p.usos]).toEqual([2, 2, 1, 5, 3]);
    expect(await ids(c, r("vei-uso"))).toEqual(["v1", "v4"]);
    expect(await ids(c, r("vei-parados"))).toEqual(["v2", "v6"]);
    expect(await ids(c, r("vei-usos"))).toEqual(["v1|2026-12-18", "v1|2026-12-19", "v4|2026-12-22"]);
    expect(p.horas).toBeCloseTo(1.25, 6); // 08:00 a 09:15
    const uso = (await lista(c, r("vei-usos", { em: "2026-12-18" }))).linhas[0];
    expect([uso.colaboradores, uso.ordens.length, uso.checklist]).toEqual([["Carlos Fictício", "João Fictício"], 2, true]);
    expect(await ids(ctx({ mes: "2026-12" }), r("vei-usos", { veiculo: "v2" }))).toEqual(["v2|2026-12-16"]);
  });

  it("Veículos: os quilômetros rodados, pela quilometragem do checklist; o inativado e a outra empresa não contam", async () => {
    await prisma.checklistTemplate.create({ data: { id: "tplH", empresaId: "e1", nome: "Diário" } });
    const ler = async (id: string, veiculoId: string, d: string, quilometragem: number, extra: Record<string, unknown> = {}, empresaId = "e1") => {
      await prisma.checklistPreenchido.create({ data: { id, empresaId, veiculoId, templateId: "tplH", criadoEm: dia(d, "07:00"), ...extra } });
      await prisma.veiculoHodometro.create({ data: { empresaId, veiculoId, checklistId: id, dia: civil(d), lidoEm: dia(d, "07:00"), quilometragem } });
    };
    await ler("h1", "v1", "10", 1000); await ler("h2", "v1", "16", 1100); await ler("h3", "v1", "18", 1180); await ler("h4", "v1", "19", 1250);
    await ler("h5", "v1", "20", 9000, { inativadoEm: new Date() }); // excluído pelo escritório
    await ler("h6", "v4", "22", 500); // uma leitura só: sem número
    await ler("h7", "vZ", "16", 10, {}, "e2"); await ler("h8", "vZ", "20", 5010, {}, "e2");
    const c = ctx(), p = await vei.painelVeiculos(c);
    expect(p.veiculos.map((v: any) => [v.id, v.km])).toEqual([["v1", 150], ["v4", null]]); // de 1.100, antes do período, a 1.250
    expect(p.km).toBe(150);
    const usos = (await lista(c, r("vei-usos"))).linhas;
    expect(Object.fromEntries(usos.map((u: any) => [u.id, u.hodometro]))).toEqual({ "v1|2026-12-18": 1180, "v1|2026-12-19": 1250, "v4|2026-12-22": 500 });
  });

  it("Despesas: a recusada fica fora, e o reembolso pago pela conta nova ou pela antiga", async () => {
    const c = ctx();
    const p = await des.painelDespesasDaTela(c, true);
    expect([p.total, p.reembolsadas, p.pendentes, p.empresa, p.aguardando, p.orcamentos]).toEqual([
      { quantas: 6, valor: 398.68 }, { quantas: 2, valor: 110.3 }, { quantas: 2, valor: 83.33 }, { quantas: 2, valor: 205.05 }, 1, { quantos: 2, valor: 20 },
    ]);
    expect(await ids(c, r("des-reembolsadas"))).toEqual(["dAntiga", "dReemb"]);
    // Com um filtro que o orçamento não tem, ou sem acesso a orçamentos, o cartão não aparece
    expect((await des.painelDespesasDaTela(ctx({ tecnicoId: "tC" }), true)).orcamentos).toBeNull();
    expect((await des.painelDespesasDaTela(c, false)).orcamentos).toBeNull();
  });

  it("Climatização: o PMOC é o do documento; o rascunho, o inativo e os outros meses não entram", async () => {
    const c = ctx();
    const p = (await cli.painelClimatizacao(c, true)).pmoc!;
    expect(p.meses).toEqual({ de: "2026-12", ate: "2026-12" });
    const da = (sit: string) => ids(c, r("pmoc", { sit }));
    // a OS da x2 foi concluída sem o q2
    expect([await da("REALIZADA"), await da("NAO_REALIZADA"), await da("ATRASADA"), await da("PREVISTA")]).toEqual([["x1"], ["x2"], ["x3"], ["x4"]]);
    expect([p.percentual, p.locais.map((l) => l.id)]).toEqual([33, ["l2", "l1", "l3"]]);
    expect((await cli.painelClimatizacao(ctx({ periodo: "todos" }), true)).pmoc!.situacoes).toEqual({ REALIZADA: 1, NAO_REALIZADA: 2, ATRASADA: 1, PREVISTA: 1 });
    const { numerosDosPlanos } = await import("@/lib/pmoc-cumprimento-server");
    const pl1 = await prisma.pmoc.findUnique({ where: { id: "pl1" } });
    const doPlano = (await numerosDosPlanos([pl1], AGORA)).get("pl1")!;
    const doRelatorio = (await cli.painelClimatizacao(ctx({ periodo: "todos", clienteId: "c1" }), true)).pmoc!;
    expect([doRelatorio.percentual, doRelatorio.situacoes.REALIZADA + doRelatorio.situacoes.ATRASADA + doRelatorio.situacoes.NAO_REALIZADA]).toEqual([doPlano.percentual, doPlano.devidas]);
    expect((await cli.painelClimatizacao(c, false)).pmoc).toBeNull();
  });

  it("Climatização: os retornos e as garantias são os que o Desempenho detecta", async () => {
    const c = ctx();
    const p = await cli.painelClimatizacao(c, true);
    expect(await ids(c, r("retornos"))).toEqual(["oG1|q1", "oG2|q2", "oR1|q1", "oR2|q1"]);
    expect(p.equipamentos.map((e) => [e.id, e.retornos])).toEqual([["q1", 3], ["q2", 1]]);
    expect([p.garantias, p.tecnicos.map((t) => [t.id, t.quantas])]).toEqual([3, [["tC", 3], ["tJ", 2]]]);
    const linha = (await lista(c, r("retornos"))).linhas.find((l: any) => l.id === "oR1|q1");
    expect([linha.garantia, linha.dias, linha.tecnicos]).toEqual([false, 10, ["Carlos Fictício", "João Fictício"]]);
    // Sem tipo marcado como retorno, ficam as de garantia
    await prisma.desempenhoTipoRetorno.deleteMany({ where: { empresaId: "e1" } });
    const sem = await cli.painelClimatizacao(c, true);
    await prisma.desempenhoTipoRetorno.create({ data: { empresaId: "e1", tipoOsId: "corr" } });
    expect([sem.temTipos, sem.retornos]).toEqual([false, 2]);
  });

  it("a variação compara com os mesmos dias logo antes, com o mesmo filtro; todo o período não tem com o que comparar", async () => {
    // 19 a 21/12 olha 16 a 18/12: o tempo do dia 18 é o que o próprio dia 18 mostra
    const depois = await vei.painelVeiculos(ctx({ de: "2026-12-19", ate: "2026-12-21" })), antes = await vei.painelVeiculos(ctx({ de: "2026-12-16", ate: "2026-12-18" }));
    expect(antes.horas).toBeGreaterThan(0);
    expect(depois.anterior).toEqual({ horas: antes.horas, km: antes.km ?? null });
    expect((await vei.painelVeiculos(ctx({ de: "2026-12-19", ate: "2026-12-21", veiculoId: "v2" }))).anterior!.horas).toBe(0);
    expect((await vei.painelVeiculos(ctx({ periodo: "todos" }))).anterior).toBeNull();
  });

  const FILTROS: Record<string, string>[] = [
    {}, { periodo: "todos" }, { mes: "2026-12" }, { mes: "2026-11" }, { de: "2026-12-18", ate: "2026-12-19" }, { de: "2026-11-01", ate: "2026-12-31" }, { clienteId: "c1" }, { clienteId: "c2", periodo: "todos" }, { tecnicoId: "tC" },
    { tecnicoId: "tJ", periodo: "todos" }, { veiculoId: "v1" }, { categoria: "COMBUSTIVEL" }, { categoria: "COMBUSTIVEL", tecnicoId: "tJ", clienteId: "c2" }, { tecnicoId: "tC,tJ", periodo: "todos" },
  ];
  it.each(FILTROS)("todo número é o total da lista que ele abre: %j", async (filtro) => {
    const c = ctx(filtro);
    const v = await vei.painelVeiculos(c);
    expect(v.emUso + v.parados + v.manutencao).toBe(v.total);
    for (const [n, l] of [[v.emUso, "vei-uso"], [v.parados, "vei-parados"], [v.manutencao, "vei-manutencao"], [v.total, "vei-todos"]] as const) expect(await total(c, r(l)), l).toBe(n);
    const usos = await lista(c, r("vei-usos"));
    expect([usos.total, usos.horas, usos.km]).toEqual([v.usos, v.horas, v.km]);
    expect(v.serie.pontos.reduce((n, x) => n + (x.valor ?? 0), 0)).toBe(v.usos);
    for (const pt of v.serie.pontos) if (pt.valor) expect(await total(c, r("vei-usos", { em: pt.chave })), pt.chave).toBe(pt.valor);
    for (const x of v.veiculos) { const li = await lista(c, r("vei-usos", { veiculo: x.id })); expect([li.total, li.horas, li.km], x.placa).toEqual([x.dias, x.horas, x.km]); }

    const d = await des.painelDespesasDaTela(c, true);
    const cent = (x: number) => Math.round(x * 100);
    expect(cent(d.reembolsadas.valor) + cent(d.pendentes.valor) + cent(d.empresa.valor)).toBe(cent(d.total.valor));
    for (const [x, l] of [[d.total, "des-total"], [d.reembolsadas, "des-reembolsadas"], [d.pendentes, "des-pendentes"], [d.empresa, "des-empresa"]] as const) {
      const li = await lista(c, r(l));
      expect([li.total, li.valor], l).toEqual([x.quantas, x.valor]);
      expect(li.linhas.reduce((n: number, y: any) => n + cent(y.valor), 0), l).toBe(cent(x.valor));
    }
    expect(await total(c, r("des-aprovar")), "a aprovar").toBe(d.aguardando);
    for (const [grupos, k] of [[d.porTipo, "cat"], [d.porColaborador, "colab"]] as const) {
      expect(grupos.reduce((n, g) => n + cent(g.valor), 0)).toBe(cent(d.total.valor));
      for (const g of grupos) { const li = await lista(c, r("des-total", { [k]: g.id })); expect([li.total, li.valor], g.nome).toEqual([g.quantas, g.valor]); }
    }
    if (d.orcamentos) { const li = await lista(c, r("orc-despesas")); expect([li.total, li.valores.despesas]).toEqual([d.orcamentos.quantos, d.orcamentos.valor]); }

    const m = await cli.painelClimatizacao(c, true), pmoc = m.pmoc!;
    expect(await total(c, r("pmoc"))).toBe(pmoc.total);
    for (const sit of SITUACOES_PMOC) {
      expect(await total(c, r("pmoc", { sit })), sit).toBe(pmoc.situacoes[sit]);
      expect(pmoc.locais.reduce((n, l) => n + l.situacoes[sit], 0)).toBe(pmoc.situacoes[sit]);
      for (const l of pmoc.locais) expect(await total(c, r("pmoc", { sit, local: l.id })), `${l.local} ${sit}`).toBe(l.situacoes[sit]);
    }
    expect([await total(c, r("retornos")), await total(c, r("garantias"))]).toEqual([m.retornos, m.garantias]);
    for (const e of m.equipamentos) expect(await total(c, r("retornos", { equip: e.id })), e.nome).toBe(e.retornos);
    for (const t of m.tecnicos) expect(await total(c, r("garantias", { colab: t.id })), t.nome).toBe(t.quantas);
  }, 90_000);

  it("o técnico vê só o que é dele, mesmo com o id de outro no endereço", async () => {
    const c = ctx({ mes: "2026-12", tecnicoId: "tC" }, usuario({ id: "uJ", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tJ" }));
    expect(await ids(c, r("vei-todos"))).toEqual(["v1"]);
    expect(await ids(c, r("des-total"))).toEqual(["dAprov", "dEmp", "dPend"]);
    // A x1 e a x2 são da OS em que ele estava na equipe
    expect(await ids(c, r("pmoc"))).toEqual(["x1", "x2", "x3", "x4"]);
    expect((await cli.painelClimatizacao(c, true)).tecnicos.map((t) => t.id)).toEqual(["tJ"]);
    expect(await ids(c, r("garantias"))).toEqual(["oG1", "oG2", "oGfora"]); // a oG3 é de um serviço só do Carlos
  });

  it("a outra empresa não aparece, nem com o id dela no endereço", async () => {
    const outra = ctx({ periodo: "todos" }, usuario({ empresaId: "e2" }));
    expect([await ids(outra, r("vei-todos")), await ids(outra, r("des-total")), await ids(outra, r("pmoc")), await ids(outra, r("retornos"))]).toEqual([["vZ"], ["dZ"], ["xZ"], []]);
    for (const f of [{ tecnicoId: "tZ" }, { clienteId: "cZ" }, { veiculoId: "vZ" }] as Record<string, string>[]) {
      const c = ctx({ periodo: "todos", ...f });
      if (!f.clienteId) expect(await total(c, r("vei-todos")), JSON.stringify(f)).toBe(0);
      if (!f.veiculoId) expect([await total(c, r("des-total")), await total(c, r("pmoc")), await total(c, r("retornos"))], JSON.stringify(f)).toEqual([0, 0, 0]);
    }
  });

  describe("o Exportar", () => {
    beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA); });
    afterAll(() => { vi.useRealTimers(); });
    const logar = (permissoes: Record<string, string[]>) => { sessao.atual = { user: { id: "uA", name: "Ana", email: "ua@ficticio.test", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ relatorios: ["visualizar", "exportar"], ...permissoes } as any) } }; };
    const pedir = async (q: string) => (await import("@/app/api/relatorios/operacional/route")).GET(new NextRequest(`http://localhost/api/relatorios/operacional?${q}`));
    const csv = async (q: string) => Buffer.from(await (await pedir(`${q}&formato=csv`)).arrayBuffer()).toString("utf8");

    it("as três abas e as listas saem nos três formatos, com as linhas da tela", async () => {
      logar({ veiculos: ["visualizar"], financeiro: ["visualizar"], pmoc: ["visualizar"], orcamentos: ["visualizar"] });
      for (const aba of ["veiculos", "despesas", "climatizacao"]) for (const formato of ["pdf", "xlsx", "csv"]) expect((await pedir(`aba=${aba}&formato=${formato}`)).status, `${aba} ${formato}`).toBe(200);
      for (const [q, texto] of [["veiculos&lista=vei-usos", "FIC1A04"], ["veiculos&lista=vei-todos", "FIC1A03"], ["despesas&lista=des-total", "398,68"], ["despesas&lista=orc-despesas", "ocD2"], ["climatizacao&lista=pmoc", "Split q3"], ["climatizacao&lista=retornos", "Split q2"], ["climatizacao&lista=garantias", "Carlos"]]) {
        expect(await csv(`aba=${q}`), q).toContain(texto);
      }
    });

    it("cada aba pede a permissão do módulo dela; a Climatização abre sem o PMOC, e a lista dele não sai", async () => {
      logar({});
      for (const q of ["aba=veiculos", "aba=despesas", "aba=climatizacao&lista=pmoc", "aba=atividades&lista=des-total", "aba=climatizacao&lista=vei-todos"]) expect((await pedir(`${q}&formato=csv`)).status, q).toBe(403);
      expect(await csv("aba=climatizacao")).not.toContain("Manutenções do PMOC");
      logar({ financeiro: ["visualizar"] });
      expect((await pedir("aba=despesas&lista=orc-despesas&formato=csv")).status).toBe(403);
      expect(await csv("aba=despesas")).not.toContain("Em orçamentos aprovados");
    });
  });
});
