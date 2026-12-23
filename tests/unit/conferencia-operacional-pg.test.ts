/**
 * Conferência dos números da operação: prazos, avaliações, desempenho e o que se exporta. Empresas fictícias, com cada
 * valor calculado à mão (a conta está ao lado) e comparado nos lugares em que aparece.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/conferencia-operacional-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { lerCsv } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_operacional_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });

/** "Hoje" é 22/12/2026, 12h em Brasília (como em helpers/empresa-conferencia, que carrega o Prisma antes da hora) */
const AGORA_CONFERENCIA = new Date("2026-12-22T15:00:00.000Z");
/** O instante no relógio de Brasília e o dia civil (meia-noite UTC) */
const br = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);
const civil = (dia: string) => new Date(`${dia}T00:00:00Z`);
/** Mais que o teto antigo das planilhas (5.000) */
const MUITAS = 5010;

describe.skipIf(!URL_PG)("conferência da operação (PostgreSQL real)", () => {
  let prisma: any;
  const logar = (empresaId: string) => {
    sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: "a@x.com", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  };
  const planilha = async (rota: string, query = "") => {
    const { GET } = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const res: Response = await GET(new NextRequest(`http://localhost/api/${rota}?${query}`));
    expect(res.status, rota).toBe(200);
    const [cab, ...ls] = lerCsv(await res.text()).map((l) => l.map((c) => String(c ?? "")));
    return ls.map((l) => Object.fromEntries(cab.map((c, i) => [c, l[i] ?? ""])));
  };
  /** Um arquivo do backup, em objetos */
  const doBackup = async (id: any, empresaId: string) => {
    const { conteudoDoArquivo, refsDaEmpresa } = await import("@/lib/exportacao/servidor");
    const partes: Uint8Array[] = [];
    for await (const p of conteudoDoArquivo(id, empresaId, () => refsDaEmpresa(empresaId), { linhas: 0 })) partes.push(p);
    const [cab, ...ls] = lerCsv(Buffer.concat(partes).toString("utf8")).map((l) => l.map((c) => String(c ?? "")));
    return ls.map((l) => Object.fromEntries(cab.map((c, i) => [c, l[i] ?? ""])));
  };
  const cent = (t: string) => Math.round(Number(t.replace(",", ".")) * 100);
  const periodo = async (mes: string) => {
    const { lerPeriodo } = await import("@/lib/periodo");
    const p = lerPeriodo({ mes }, AGORA_CONFERENCIA);
    return { gte: p.gte!, lt: p.lt! };
  };

  let seq = 0;
  const os = (id: string, x: Record<string, unknown> = {}, empresaId = "e1", clienteId = `${empresaId}-cA`) => prisma.ordemServico.create({
    data: { id, empresaId, numero: `OS-${String(++seq).padStart(4, "0")}`, clienteId, criadoPorId: `u-${empresaId}`, descricao: "Manutenção", status: "CONCLUIDA", ...x },
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA_CONFERENCIA);
    for (const [i, e] of ["e1", "e2", "e3"].entries()) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima Fictícia ${i + 1}`, cnpj: `1234567800019${i}`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `u@${e}.com`, senha: "x", role: "ADMIN" } });
      for (const c of ["cA", "cB"]) await prisma.cliente.create({ data: { id: `${e}-${c}`, empresaId: e, nome: `Mercado ${c} ${e}`, cpfCnpj: `${i}${c}`, tipoPessoa: "JURIDICA" } });
      await prisma.tecnico.create({ data: { id: `${e}-t1`, empresaId: e, nome: "Beto", cpf: `5299822472${i}`, telefone: "11900000000" } });
    }

    /* Prazos (cliente B da e1) */
    const doB = (id: string, x: Record<string, unknown>) => os(id, x, "e1", "e1-cB");
    await doB("p1", { chamadoAbertoEm: br("2026-12-01", "08:00"), criadoEm: br("2026-12-01", "08:00"), atendimentoComparecerAte: br("2026-12-01", "10:00"), atendimentoComparecidoEm: br("2026-12-01", "09:30"),
      atendimentoResolverAte: br("2026-12-01", "17:00"), prazoExecucao: civil("2026-12-01"), dataConclusao: br("2026-12-01", "16:00") }); // 3 cumpridos
    await doB("p2", { criadoEm: br("2026-12-05", "09:00"), prazoExecucao: civil("2026-12-10"), dataConclusao: br("2026-12-10", "23:30") }); // cumprido: 23h30 do dia do prazo (dia 11 em UTC)
    await doB("p3", { criadoEm: br("2026-12-05", "09:00"), prazoExecucao: civil("2026-12-10"), dataConclusao: br("2026-12-11", "00:30") }); // descumprido
    await doB("p4", { criadoEm: br("2026-11-30", "23:30"), prazoExecucao: civil("2026-12-02"), dataConclusao: br("2026-12-02", "10:00") }); // aberta em novembro (1º/12 em UTC)
    await doB("p5", { criadoEm: br("2026-12-02", "09:00"), prazoExecucao: civil("2026-12-05"), status: "CANCELADA" }); // cancelada: não mede
    await doB("p6", { criadoEm: br("2026-12-02", "09:00"), dataConclusao: br("2026-12-03", "10:00") }); // sem prazo
    await doB("p7", { criadoEm: br("2026-12-02", "09:00"), prazoExecucao: civil("2026-12-12"), dataConclusao: br("2026-12-14", "10:00"), atrasoJustificadoMotivo: "CLIENTE_AUSENTE", atrasoResponsavel: "CLIENTE" });
    await doB("p8", { criadoEm: br("2026-12-02", "09:00"), chamadoAbertoEm: br("2026-12-02", "09:00"), atendimentoComparecerAte: br("2026-12-02", "11:00"), dataConclusao: br("2026-12-02", "18:00") }); // sem registro
    await doB("p9", { criadoEm: br("2026-12-20", "09:00"), prazoExecucao: civil("2027-01-01"), status: "ABERTA" }); // ainda correndo; prazo na virada do ano
    await prisma.atividadeOs.create({ data: { id: "a9", empresaId: "e1", ordemServicoId: "p9", titulo: "Visita", prazo: civil("2027-01-01"), dataAgendada: br("2026-12-31", "23:30") } });

    /* Avaliações do cliente A: seis notas 5 e cinco notas 4 = 50 em 11 → 4,5454… */
    const avaliada = async (id: string, nota: number | null, confirmadoEm: Date, x: { statusOs?: string; situacao?: string } = {}) => {
      await os(id, { status: x.statusOs ?? "CONCLUIDA", criadoEm: br("2026-11-02", "09:00"), dataConclusao: confirmadoEm });
      await prisma.atividadeOs.create({ data: { id: `at-${id}`, empresaId: "e1", ordemServicoId: id, titulo: "Visita", tecnicoId: "e1-t1", status: "CONCLUIDA", dataAgendada: confirmadoEm, concluidaEm: confirmadoEm } });
      await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: id, token: `tk-${id}`, situacao: x.situacao ?? "CONFIRMADO", avaliacao: nota, confirmadoEm } });
    };
    for (let i = 0; i < 11; i++) await avaliada(`v${i}`, i < 6 ? 5 : 4, br("2026-12-10", `1${i % 10}:00`));
    await avaliada("v-nula", null, br("2026-12-11", "10:00"));
    await avaliada("v-cancelada", 1, br("2026-12-11", "10:00"), { statusOs: "CANCELADA" });
    await avaliada("v-pendente", 1, br("2026-12-11", "10:00"), { situacao: "PENDENTE" });

    /* Orçamentos */
    const orc = (id: string, x: Record<string, unknown>, empresaId = "e1") => ({ id, empresaId, codigo: id, nome: id, clienteId: `${empresaId}-cA`, criadoPorId: `u-${empresaId}`, tokenPublico: `t-${id}`, criadoEm: br("2026-12-10", "10:00"), ...x });
    await prisma.orcamento.createMany({ data: [
      // 1.000,10 + 200,05 + 50,00 − 100,15 = 1.150,00; ISS 5% × (1.000,10 − 100,10) = 45,00; total 1.195,00
      orc("ORC-1", { nome: "=2+2", criadoEm: br("2026-12-31", "23:30"), totalServicos: 1000.1, totalProdutos: 200.05, totalDespesas: 50, desconto: 100.15, descontoServicos: 100.1, descontoProdutos: 0.05, issAliquota: 5, valorIss: 45, totalGeral: 1195 }),
      // antigo, com o desconto em %: 350,00 − 10% (35,00) = 315,00
      orc("ORC-2", { totalServicos: 300, totalProdutos: 50, desconto: 10, tipoDesconto: "PERCENTUAL", totalGeral: 315 }),
    ] });

    /* Despesas de campo: 10,10 + 20,20 + 0,03 = 30,33 a aprovar; 100,00 recusada */
    const desp = (id: string, valor: number, x: Record<string, unknown> = {}, empresaId = "e1") => ({ id, empresaId, tecnicoId: `${empresaId}-t1`, usuarioId: `u-${empresaId}`, categoria: "PEDAGIO", valor, data: civil("2026-12-01"), pagamento: "PROPRIO", clientId: id, ...x });
    await prisma.despesaCampo.createMany({ data: [desp("d1", 10.1), desp("d2", 20.2, { data: civil("2026-12-31"), descricao: "-5 graus" }), desp("d3", 0.03), desp("d4", 100, { status: "RECUSADA" }), desp("d5", 7, {}, "e2")] });

    /* Empresa 2: o mês do Desempenho, os retornos e o estoque */
    await os("s1", { criadoEm: br("2026-11-20", "09:00") }, "e2");
    await os("s2", { criadoEm: br("2026-11-20", "09:00"), status: "CANCELADA" }, "e2");
    const ativ = (id: string, concluidaEm: Date, x: Record<string, unknown> = {}) => ({ id, empresaId: "e2", ordemServicoId: "s1", titulo: "Visita", tecnicoId: "e2-t1", status: "CONCLUIDA" as const, concluidaEm, ...x });
    await prisma.atividadeOs.createMany({ data: [
      ativ("b1", br("2026-12-10", "23:30"), { prazo: civil("2026-12-10") }), // no prazo (23h30 do dia)
      ativ("b2", br("2026-12-11", "00:30"), { prazo: civil("2026-12-10") }), // fora
      ativ("b3", br("2026-12-31", "23:30"), { dataAgendada: br("2026-12-31", "08:00") }), // dezembro, no prazo (janeiro em UTC)
      ativ("b4", br("2026-11-30", "23:30"), { prazo: civil("2026-11-29") }), // novembro
      ativ("b5", br("2026-12-10", "10:00"), { prazo: civil("2026-12-01"), ordemServicoId: "s2" }), // OS cancelada
    ] });
    const ret = (id: string, dia: string, valorEstimado: number | null, situacao = "PREVISTO") => ({ id, empresaId: "e2", clienteId: "e2-cA", dataPrevista: civil(dia), valorEstimado, situacao, criadoPorNome: "Ana" });
    await prisma.retornoProgramado.createMany({ data: [
      ret("r1", "2026-12-20", 10.1), ret("r2", "2027-01-21", 20.2), ret("r3", "2027-01-22", 0.03), ret("r4", "2027-03-22", null), ret("r5", "2027-03-23", 1000), ret("r6", "2026-12-23", 500, "DESISTIU"),
    ] });
    await prisma.produto.create({ data: { id: "e2-pr", empresaId: "e2", nome: "-Gás R410", codigo: 1, controlaEstoque: true, saldo: -2.5 } });

    /* Empresa 3: mais linhas que qualquer teto. 4.509 no prazo e as 501 últimas fora: 4.509 ÷ 5.010 = 90% */
    const n = Array.from({ length: MUITAS }, (_, i) => i);
    const aberta = (i: number) => new Date(br("2026-12-01", "06:00").getTime() + i * 60_000);
    await prisma.ordemServico.createMany({ data: n.map((i) => ({ id: `m${i}`, empresaId: "e3", numero: `M-${i}`, clienteId: "e3-cA", criadoPorId: "u-e3", descricao: "x", status: "CONCLUIDA", criadoEm: aberta(i),
      prazoExecucao: civil("2026-12-10"), dataConclusao: br(i < 4509 ? "2026-12-09" : "2026-12-12", "10:00") })) });
    await prisma.atividadeOs.createMany({ data: n.map((i) => ({ id: `ma${i}`, empresaId: "e3", ordemServicoId: `m${i}`, titulo: "Visita", status: "CONCLUIDA", dataAgendada: br("2026-12-09", "10:00") })) });
    await prisma.orcamento.createMany({ data: n.map((i) => orc(`Q-${i}`, { totalGeral: 1 }, "e3")) });
    await prisma.despesaCampo.createMany({ data: n.map((i) => desp(`md${i}`, 0.1, {}, "e3")) });
    logar("e1");
  });
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /* ───────── prazos ───────── */

  it("cumprimento de prazos de dezembro: 4 cumpridos de 5 medidos = 80%", async () => {
    const { relatorioCumprimento } = await import("@/lib/prazos/cumprimento-server");
    const { percentualCumprimento } = await import("@/lib/prazos/cumprimento");
    // cumpridos: p1 (comparecer, resolver, execução) + p2 = 4; descumprido: p3; causa do cliente: p7; sem registro: p8
    const dez = await relatorioCumprimento("e1", { ...(await periodo("2026-12")), clienteId: "e1-cB" }, AGORA_CONFERENCIA);
    expect(dez.resumo.geral).toEqual({ cumpridos: 4, descumpridos: 1, causaCliente: 1, semRegistro: 1 });
    expect(percentualCumprimento(dez.resumo.geral)).toBe(80);
    expect(dez.linhas.map((l) => l.id).sort()).toEqual(["p1", "p2", "p3", "p7", "p8"]);
    expect(dez.semPrazo).toBe(3); // p5 cancelada, p6 sem prazo, p9 ainda correndo
    // aberta às 23h30 de 30/11: é de novembro
    const nov = await relatorioCumprimento("e1", { ...(await periodo("2026-11")), clienteId: "e1-cB" }, AGORA_CONFERENCIA);
    expect(nov.resumo.geral).toEqual({ cumpridos: 1, descumpridos: 0, causaCliente: 0, semRegistro: 0 });
    // sem nada medido: traço, não 0%
    expect(percentualCumprimento((await relatorioCumprimento("e2", {}, AGORA_CONFERENCIA)).resumo.geral)).toBeNull();
  });

  it("cumprimento com mais OS que o lote de leitura: 4.509 de 5.010 = 90%, não os 100% das primeiras", async () => {
    const { relatorioCumprimento } = await import("@/lib/prazos/cumprimento-server");
    const { percentualCumprimento } = await import("@/lib/prazos/cumprimento");
    const r = await relatorioCumprimento("e3", await periodo("2026-12"), AGORA_CONFERENCIA);
    expect(r.resumo.geral).toMatchObject({ cumpridos: 4509, descumpridos: 501 });
    expect(new Set(r.linhas.map((l) => l.id)).size).toBe(MUITAS);
    expect(percentualCumprimento(r.resumo.geral)).toBe(90);
  });

  /* ───────── avaliações ───────── */

  it("a média das avaliações é a mesma no cliente, na Frivo IA e no Desempenho: 50 ÷ 11 = 4,5", async () => {
    const { satisfacaoDosClientes } = await import("@/lib/clientes/satisfacao-server");
    expect((await satisfacaoDosClientes("e1", ["e1-cA"])).get("e1-cA")).toEqual({ media: 4.5, avaliacoes: 11 });

    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    const r: any = await executarFerramenta("historico_cliente", { cliente: "Mercado cA e1" }, { empresaId: "e1", usuarioId: "u-e1", permissoes: permissoesTotais(), role: "ADMIN", agora: AGORA_CONFERENCIA, desligados: new Set<string>() } as any);
    expect(r.dados.avaliacoes).toMatchObject({ quantidade: 11, media: 4.5 });
    expect(r.dados.avaliacoes.ultimas).toHaveLength(5);
    expect(r.dados.avaliacoes.ultimas.every((u: any) => u.nota >= 4)).toBe(true); // nem a cancelada nem a não confirmada

    const { medirMes } = await import("@/lib/desempenho/medicao-server");
    const { calcularEscore, entradaDaGestao, entradaDoColaborador, REGRA_SUGERIDA } = await import("@/lib/desempenho/regras");
    const m = await medirMes("e1", "2026-12");
    for (const e of [entradaDoColaborador("e1-t1", m.atividades, m.avaliacoes.get("e1-t1"), undefined, false), entradaDaGestao({ equipeIds: [], membros: ["e1-t1"] }, m.atividades, m.avaliadas, undefined, false)]) {
      expect(calcularEscore(REGRA_SUGERIDA, e).composicao.find((c) => c.metrica === "avaliacao")!.detalhe).toBe("média 4,5 em 11 avaliações");
    }
  });

  it("os pontos de cada métrica somam a qualidade do mês (uma casa)", async () => {
    const { calcularEscore, REGRA_SUGERIDA } = await import("@/lib/desempenho/regras");
    const e = calcularEscore({ ...REGRA_SUGERIDA, pesoPrazo: 40, pesoRelatorio: 30, pesoAvaliacao: 30 }, {
      prazo: { certos: 6, total: 7 }, relatorio: { certos: 7, total: 8 }, avaliacao: { media: 5, avaliacoes: 2 }, retornos: 0, reclamacoes: 0,
    });
    // 85,7 × 40% = 34,28; 87,5 × 30% = 26,25; 100 × 30% = 30,00; soma 90,53 → 90,5
    expect(e.base).toBe(90.5);
    expect(e.composicao.map((c) => c.pontos)).toEqual([34.3, 26.2, 30]);
  });

  it("no prazo do Desempenho em dezembro: 2 de 3 = 66,7%; a de 30/11 às 23h30 e a de OS cancelada ficam fora", async () => {
    const { medirMes } = await import("@/lib/desempenho/medicao-server");
    const { entradaDoColaborador, percentual } = await import("@/lib/desempenho/regras");
    const prazoDe = async (mes: string) => { const m = await medirMes("e2", mes); return entradaDoColaborador("e2-t1", m.atividades, undefined, undefined, false).prazo; };
    const dez = await prazoDe("2026-12");
    expect(dez).toEqual({ certos: 2, total: 3 });
    expect(percentual(dez)).toBe(66.7);
    expect(await prazoDe("2026-11")).toEqual({ certos: 0, total: 1 });
    expect(percentual(await prazoDe("2026-10"))).toBeNull();
  });

  it("retornos previstos: 30 dias = até 21/01 (R$ 30,30); 90 dias = até 22/03 (R$ 30,33); a lista soma o mesmo", async () => {
    const { resumoRetornos, retornosPrevistos } = await import("@/lib/retornos/lista-server");
    // 22/12 + 30 = 21/01: r1 (atrasado) + r2 = 10,10 + 20,20; 22/12 + 90 = 22/03: mais r3 (0,03) e r4 (sem valor)
    expect(await resumoRetornos("e2", AGORA_CONFERENCIA)).toMatchObject({ proximos30: { quantidade: 2, valor: 30.3 }, proximos90: { quantidade: 4, valor: 30.33 } });
    const lista = await retornosPrevistos("e2", "aConfirmar", "", AGORA_CONFERENCIA);
    // por mês, sem o que desistiu: dezembro 10,10; janeiro 20,20 + 0,03; março r4 (sem valor) + r5
    expect(lista.meses.map((m) => [m.mes, m.quantidade, m.valor])).toEqual([["2026-12", 1, 10.1], ["2027-01", 2, 20.23], ["2027-03", 2, 1000]]);
  });

  /* ───────── painel ───────── */

  it("concluídas do mês no painel: as mesmas da lista, sem cancelada", async () => {
    const { dadosOperacional } = await import("@/lib/dashboard/dados");
    // prazos: p1, p2, p3, p4, p6, p7, p8 = 7; avaliadas: 11 + a sem nota + a não confirmada = 13; total 20
    const d = await dadosOperacional("e1", AGORA_CONFERENCIA);
    expect(d).toMatchObject({ concluidasMes: 20, abertas: 1, atrasadas: 0 });
  });

  /* ───────── planilhas ───────── */

  it("orçamentos: as parcelas da linha fecham com o total, na planilha e no backup", async () => {
    const ls = await planilha("orcamentos/exportar", "periodo=todos");
    const [a, b] = ["ORC-1", "ORC-2"].map((c) => ls.find((l) => l.Identificador === c)!);
    expect(ls).toHaveLength(2);
    expect(a).toMatchObject({ Nome: "'=2+2", "Serviços": "1000,10", Produtos: "200,05", Despesas: "50,00", Desconto: "100,15", ISS: "45,00", Total: "1195,00", "Criado em": "31/12/2026" });
    expect(b).toMatchObject({ "Serviços": "300,00", Produtos: "50,00", Desconto: "35,00", ISS: "0,00", Total: "315,00" });
    for (const l of ls) expect(cent(l["Serviços"]) + cent(l.Produtos) + cent(l.Despesas) - cent(l.Desconto) + cent(l.ISS), l.Identificador).toBe(cent(l.Total));

    const bk = (await doBackup("orcamentos", "e1")).find((l) => l.codigo === "ORC-1")!;
    expect(bk).toMatchObject({ total_servicos: "1000,10", total_produtos: "200,05", total_despesas: "50,00", desconto: "100,15", valor_iss: "45,00", total_geral: "1195,00" });
  });

  it("backup: o prazo é o dia gravado, na virada do ano também", async () => {
    expect((await doBackup("os", "e1")).find((l) => l.id_sistema === "p9")!.prazo_execucao).toBe("01/01/2027");
    // o prazo é dia civil; o agendamento é instante (23h30 de 31/12 em Brasília)
    expect((await doBackup("os_atividades", "e1")).find((l) => l.id_sistema === "a9")).toMatchObject({ prazo: "01/01/2027", data_agendada: "31/12/2026 23:30" });
  });

  it("despesas de campo: a planilha soma o mesmo que o card da tela, sem as da outra empresa", async () => {
    const { paginaDespesas } = await import("@/lib/execucao/despesas");
    const ls = await planilha("despesas-campo/exportar", "status=PENDENTE");
    expect(ls).toHaveLength(3);
    expect(ls.reduce((s, l) => s + cent(l.Valor), 0)).toBe(3033); // 10,10 + 20,20 + 0,03
    expect((await paginaDespesas("e1", { status: "PENDENTE" }, 1, 50)).situacoes).toMatchObject({ PENDENTE: { q: 3, v: 30.33 }, RECUSADA: { q: 1, v: 100 }, TODAS: { q: 4, v: 130.33 } });
    expect(ls.find((l) => l["Descrição"] === "'-5 graus")).toMatchObject({ Data: "31/12/2026", Valor: "20,20" });
  });

  it("estoque (.xlsx): saldo negativo continua número com vírgula e o técnico não baixa a planilha com custo", async () => {
    const { lerXlsx } = await import("@/lib/folha/planilha");
    const { GET } = await import("@/app/api/importacao/[entidade]/exportar/route");
    const baixar = async () => {
      const res = await GET(new Request("http://localhost/x"), { params: Promise.resolve({ entidade: "estoque" }) } as any);
      expect(res.status).toBe(200);
      return JSON.stringify(lerXlsx(Buffer.from(await res.arrayBuffer())));
    };
    logar("e2");
    try {
      const admin = await baixar();
      expect(admin).toContain('"-2,5"');
      expect(admin).toContain("custo_unitario");
      // O técnico (o único perfil com "ver estoque" que não vê custo) nem chega à planilha: usa o app, não o painel
      // (regra da master, mais protetora que esconder só a coluna). A planilha com o custo não sai para ele.
      sessao.atual.user = { ...sessao.atual.user, role: "TECNICO", permissoes: { estoque: { visualizar: true } } };
      const res = await GET(new Request("http://localhost/x"), { params: Promise.resolve({ entidade: "estoque" }) } as any);
      expect(res.status).toBe(403);
      expect(JSON.stringify(await res.json())).not.toContain("custo_unitario");
    } finally { logar("e1"); }
  });

  it("OS: a planilha traz as linhas da lista, com a conclusão no dia de Brasília", async () => {
    const { carregarListaOs } = await import("@/lib/os/lista-server");
    const ls = await planilha("ordens/export", "periodo=todos");
    expect(ls).toHaveLength((await carregarListaOs("e1", { periodo: "todos" }, AGORA_CONFERENCIA)).total);
    const p2 = await prisma.ordemServico.findUnique({ where: { id: "p2" }, select: { numero: true } });
    expect(ls.find((l) => l["Número"] === p2.numero)).toMatchObject({ "Data de conclusão": "10/12/2026", Prazo: "10/12/2026" });
  });

  it("nenhuma planilha corta em 5.000 linhas nem repete linha", async () => {
    logar("e3");
    try {
      const chaves: [string, string, string][] = [
        ["ordens/export", "periodo=todos&sort=status", "Número"], ["atividades/export", "periodo=todos", "Identificador"], ["orcamentos/exportar", "periodo=todos", "Identificador"],
      ];
      for (const [rota, query, coluna] of chaves) {
        const ls = await planilha(rota, query);
        expect(ls.length, rota).toBe(MUITAS);
        expect(new Set(ls.map((l) => l[coluna])).size, rota).toBe(MUITAS);
      }
      const ds = await planilha("despesas-campo/exportar", "status=PENDENTE");
      expect(ds).toHaveLength(MUITAS);
      expect(ds.reduce((s, l) => s + cent(l.Valor), 0)).toBe(50100); // 5.010 × 0,10 = 501,00
    } finally { logar("e1"); }
  });
});
