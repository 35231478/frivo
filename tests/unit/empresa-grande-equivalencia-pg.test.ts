/**
 * Velocidade com empresa grande (12/2026), PostgreSQL real: as contas novas dão EXATAMENTE os mesmos números das
 * antigas. Cada teste roda o caminho antigo (que continua no código, ou reescrito aqui como era) e o novo sobre a
 * mesma base, com dados sorteados (semente fixa) para cair nos cantos:
 *  - saldo das contas: a soma por conta e dia no banco (movimentosSomadosPorDia) contra somar movimento a movimento
 *    (fontesDoRealizado + movimentosRealizados), com estorno, juros, desconto, tarifa, recebida antiga, pagamento sem
 *    conta, transferência excluída, conta cancelada e excluída, horário perto da meia-noite de Brasília e conta com e
 *    sem data de saldo inicial;
 *  - extrato: o saldo anterior somado no banco contra o histórico inteiro, linha a linha (saldo corrido e totais);
 *  - filas de conferência e A faturar: um "OU" de vários "existe" virou uma consulta por ramo (idsAteOTeto); mesma
 *    lista, mesma ordem e mesmo teto de leitura (com empates de data e OS sem data passando do teto);
 *  - A faturar do mês: os itens, as travas (pedido do cliente, material a conferir), o "já faturada", a montagem da
 *    fatura e as retenções de milhares de OS em lote (ou com memória de leituras) contra uma OS por vez.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/empresa-grande-equivalencia-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_empresa_grande_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-20T15:00:00Z");
const H = 3_600_000;
vi.setConfig({ testTimeout: 120_000 });

/** Sorteio com semente fixa: a mesma base em toda rodada */
function sorteio(semente: number) {
  let s = semente >>> 0;
  const r = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 2 ** 32);
  return { r, int: (n: number) => Math.floor(r() * n), um: <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)] };
}

describe.skipIf(!URL_PG)("empresa grande: os números de antes e de depois são os mesmos (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const [{ s }] = await prisma.$queryRawUnsafe("select current_schema() as s");
    if (s !== SCHEMA) throw new Error(`Prisma fora do schema de teste (${s})`);

    const { r, int, um } = sorteio(20261222);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "11.222.333/0001-81", email: "e2@ficticio.test" },
      // e3: todas as contas com data de saldo inicial (o realizado começa na mais antiga)
      { id: "e3", nome: "Terceira (fictícia)", cnpj: "22.333.444/0001-05", email: "e3@ficticio.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ua@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: ["e1", "e2", "e3"].flatMap((e) => [1, 2, 3].map((i) => ({ id: `${e}c${i}`, empresaId: e, nome: `Cliente ${i}`, cpfCnpj: `${e}${i}` }))) });
    await prisma.contaBancaria.createMany({ data: [
      { id: "e1inter", empresaId: "e1", nome: "Inter", saldoInicial: 1000.1, saldoInicialEm: new Date("2025-03-01T00:00:00Z") },
      { id: "e1itau", empresaId: "e1", nome: "Itaú", saldoInicial: -250.35, saldoInicialEm: null },
      { id: "e1caixa", empresaId: "e1", nome: "Caixa", saldoInicial: 0, saldoInicialEm: new Date("2026-06-15T13:20:00Z"), ativo: false },
      { id: "e2bb", empresaId: "e2", nome: "BB", saldoInicial: 50, saldoInicialEm: null },
      { id: "e3a", empresaId: "e3", nome: "A", saldoInicial: 300, saldoInicialEm: new Date("2025-01-10T00:00:00Z") },
      { id: "e3b", empresaId: "e3", nome: "B", saldoInicial: 10, saldoInicialEm: new Date("2026-02-01T00:00:00Z") },
    ] });
    const contasDe: Record<string, string[]> = { e1: ["e1inter", "e1itau", "e1caixa"], e2: ["e2bb"], e3: ["e3a", "e3b"] };

    // Um dia entre 2025-01 e 2027-01: metade à meia-noite UTC (só o dia), metade com horário — inclusive de 00:00 a
    // 02:59 UTC, que ainda é o dia anterior em Brasília
    const quando = () => {
      const base = Date.UTC(2025, 0, 1) + int(730) * 24 * H;
      return r() < 0.5 ? new Date(base) : new Date(base + (r() < 0.4 ? int(3 * 60) * 60_000 : int(24 * 60) * 60_000));
    };
    const dinheiro = (max: number) => Math.round(r() * max * 100) / 100;

    for (const e of ["e1", "e2", "e3"]) {
      const receber: any[] = [], recebimentos: any[] = [], pagar: any[] = [], pagamentos: any[] = [], transf: any[] = [];
      for (let i = 0; i < 160; i++) {
        const id = `${e}cr${i}`, sorte = r();
        const status = sorte < 0.08 ? "CANCELADO" : sorte < 0.25 ? "RECEBIDO" : "A_RECEBER";
        const antiga = status === "RECEBIDO" && r() < 0.5; // recebida antiga: sem recebimento gravado
        receber.push({
          id, empresaId: e, clienteId: `${e}c${1 + int(3)}`, numero: `CR-${i}`, descricao: "Manutenção", valor: dinheiro(900) + 1, status,
          valorRecebido: antiga ? 0 : dinheiro(500), dataRecebimento: status === "RECEBIDO" ? (r() < 0.9 ? quando() : null) : null,
          excluidaEm: r() < 0.05 ? quando() : null,
        });
        if (antiga) continue;
        for (let k = int(3); k > 0; k--) recebimentos.push({
          empresaId: e, contaReceberId: id, contaBancariaId: r() < 0.12 ? null : um(contasDe[e]), data: quando(),
          valor: dinheiro(400) + 0.01, jurosMulta: r() < 0.3 ? dinheiro(30) : 0, desconto: r() < 0.2 ? dinheiro(20) : 0,
          tarifa: r() < 0.3 ? dinheiro(5) : 0, estornadoEm: r() < 0.08 ? quando() : null,
        });
      }
      for (let i = 0; i < 120; i++) {
        const id = `${e}cp${i}`, cancelada = r() < 0.08;
        pagar.push({ id, empresaId: e, numero: `CP-${i}`, fornecedor: "Fornecedor", descricao: "Gás", valorTotal: dinheiro(700) + 1, saldoRestante: 0, status: cancelada ? "CANCELADO" : "PAGO_TOTAL" });
        for (let k = 1 + int(2); k > 0; k--) pagamentos.push({
          contaPagarId: id, valor: dinheiro(350) + 0.01, dataPagamento: quando(), contaBancariaId: r() < 0.15 ? null : um(contasDe[e]),
          estornadoEm: r() < 0.06 ? quando() : null,
        });
      }
      if (contasDe[e].length > 1) for (let i = 0; i < 25; i++) {
        const [o, d] = [...contasDe[e]].sort(() => r() - 0.5);
        transf.push({ empresaId: e, contaOrigemId: o, contaDestinoId: d, data: new Date(Date.UTC(2025, 0, 1) + int(730) * 24 * H), valor: dinheiro(300) + 1, descricao: "Transferência", excluidaEm: r() < 0.15 ? quando() : null });
      }
      await prisma.contaReceber.createMany({ data: receber });
      await prisma.contaReceberRecebimento.createMany({ data: recebimentos });
      await prisma.contaPagar.createMany({ data: pagar });
      await prisma.pagamentoContaPagar.createMany({ data: pagamentos });
      if (transf.length) await prisma.transferenciaConta.createMany({ data: transf });
    }

    // OS para as filas: 1.300 concluídas na e1 (passa do teto de leitura de 1.000), com datas repetidas (empates no
    // teto) e algumas sem data de conclusão
    const datas = Array.from({ length: 40 }, (_, i) => new Date(AGORA.getTime() - (i + 1) * 9 * H));
    const os = Array.from({ length: 1300 }, (_, i) => ({
      id: `os${String(i).padStart(4, "0")}`, empresaId: "e1", numero: `OS-${i}`, clienteId: "e1c1", criadoPorId: "uA", descricao: "Teste",
      status: r() < 0.9 ? "CONCLUIDA" : "ABERTA", dataConclusao: r() < 0.03 ? null : um(datas),
      materiaisConferidosEm: r() < 0.4 ? AGORA : null,
    }));
    await prisma.ordemServico.createMany({ data: os });
    await prisma.atividadeOs.createMany({ data: os.map((o) => ({ id: `a-${o.id}`, empresaId: "e1", ordemServicoId: o.id, titulo: "Atividade", status: "CONCLUIDA" })) });
    const itens: any[] = [], materiais: any[] = [], adicionais: any[] = [];
    for (const o of os) {
      if (r() < 0.35) for (let k = 1 + int(3); k > 0; k--) itens.push({
        ordemServicoId: o.id, descricao: "Limpeza", quantidade: 1, valorUnitario: 100, valorTotal: dinheiro(500), executado: r() < 0.7, ordem: int(3),
      });
      if (r() < 0.3) materiais.push({ empresaId: "e1", ordemServicoId: o.id, atividadeId: `a-${o.id}`, descricao: "Fita", unidade: "un", quantidade: 1, clientId: `m-${o.id}`, criadoPorId: "uA", removidoEm: r() < 0.2 ? AGORA : null });
      if (r() < 0.15) for (let k = 1 + int(2); k > 0; k--) adicionais.push({
        empresaId: "e1", ordemServicoId: o.id, atividadeId: `a-${o.id}`, descricao: "Sensor", statusCobranca: um(["COBRAR", "COBRAR", "NAO_COBRAR", "A_AVALIAR"]),
        valor: r() < 0.15 ? null : dinheiro(200), criadoEm: um(datas.slice(0, 3)),
      });
    }
    await prisma.osItemOrcamento.createMany({ data: itens });
    await prisma.atividadeMaterial.createMany({ data: materiais });
    await prisma.servicoAdicional.createMany({ data: adicionais });

    // Para as travas e o "já faturada" do A faturar: cliente que exige pedido antes da nota (parte das OS liberada sem
    // pedido), item a conferir no campo, medição viva e cancelada (item da OS, documento integrado, orçamento de
    // origem faturado) e contrato que cobra o material de campo à parte (o item de material não entra na OS)
    await prisma.cliente.update({ where: { id: "e1c1" }, data: { exigePcAntesNf: true } });
    await prisma.ordemServico.updateMany({ where: { id: { in: os.filter(() => r() < 0.3).map((o) => o.id) } }, data: { pedidoLiberadoEm: AGORA } });
    const comItem = [...new Set(itens.map((i) => i.ordemServicoId))];
    for (const id of comItem.filter(() => r() < 0.1)) await prisma.osItemOrcamento.updateMany({ where: { ordemServicoId: id }, data: { conferirCampo: true } });
    await prisma.medicao.createMany({ data: [
      { id: "mViva", empresaId: "e1", clienteId: "e1c1", numero: "2026-0001", tokenPublico: "tk-viva", avulsa: true, status: "AGUARDANDO_APROVACAO" },
      { id: "mCanc", empresaId: "e1", clienteId: "e1c1", numero: "2026-0002", tokenPublico: "tk-canc", avulsa: true, status: "CANCELADA" },
    ] });
    const sorteadas = (n: number) => [...os].sort(() => r() - 0.5).slice(0, n);
    await prisma.medicaoItem.createMany({ data: sorteadas(80).map((o) => ({ medicaoId: r() < 0.6 ? "mViva" : "mCanc", ordemServicoId: o.id, descricao: o.numero, valorUnitario: 10, valorTotal: 10 })) });
    await prisma.relatorioOs.createMany({ data: sorteadas(25).map((o, i) => ({
      empresaId: "e1", ordemServicoId: o.id, numero: `REL-${i}`, mesReferencia: 12, anoReferencia: 2026, tokenPublico: `tk-rel-${i}`,
      escopo: r() < 0.8 ? "MEDICAO_COMPLETA" : "GERAL", medicaoId: r() < 0.6 ? "mViva" : "mCanc",
    })) });
    const deOrcamento = sorteadas(30);
    await prisma.orcamento.createMany({ data: deOrcamento.map((o, i) => ({ id: `orc${i}`, empresaId: "e1", clienteId: "e1c1", codigo: `ORC-${i}`, nome: "Serviço", status: "APROVADO", criadoPorId: "uA", tokenPublico: `tk-orc-${i}` })) });
    for (const [i, o] of deOrcamento.entries()) await prisma.ordemServico.update({ where: { id: o.id }, data: { orcamentoOrigemId: `orc${i}` } });
    await prisma.medicaoItem.createMany({ data: deOrcamento.filter(() => r() < 0.5).map((o, i) => ({ medicaoId: r() < 0.6 ? "mViva" : "mCanc", orcamentoId: `orc${deOrcamento.indexOf(o)}`, descricao: `orc ${i}`, valorUnitario: 10, valorTotal: 10 })) });
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", clienteId: "e1c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2025-01-01"), dataFim: new Date("2027-12-31"), materiaisCampo: "A_PARTE" } });
    await prisma.ordemServico.updateMany({ where: { id: { in: sorteadas(200).map((o) => o.id) } }, data: { contratoId: "k1" } });
    // item de material de campo: aponta para o material lançado na OS
    for (const m of materiais.filter(() => r() < 0.6)) {
      const lancado = await prisma.atividadeMaterial.findFirst({ where: { clientId: m.clientId }, select: { id: true } });
      await prisma.osItemOrcamento.create({ data: { ordemServicoId: m.ordemServicoId, descricao: "Fita (material)", quantidade: 1, valorUnitario: 5, valorTotal: 5, executado: true, materialCampoId: lancado!.id, tipo: "PRODUTO" } });
    }
    // Pacote G (#1390 com #1391): OS gerada de orçamento com desconto cobra o preço aprovado, também no lote. Metade
    // com o contrato que cobra o material de campo à parte e um material igual ao produto do orçamento: tirado o
    // material, o preço aprovado do grupo é refeito com o que sobrou (como na leitura de uma OS só)
    for (let i = 0; i < 12; i++) {
      const o = { id: `osg${i}` };
      await prisma.orcamento.create({ data: {
        id: `orcg${i}`, empresaId: "e1", clienteId: "e1c1", codigo: `ORC-G${i}`, nome: "Instalação", status: "APROVADO", criadoPorId: "uA", tokenPublico: `tk-orcg-${i}`,
        descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 7, tipoDescontoProdutos: "VALOR",
      } });
      await prisma.ordemServico.create({ data: { id: o.id, empresaId: "e1", numero: `OS-G${i}`, clienteId: "e1c1", criadoPorId: "uA", descricao: "Teste", status: "CONCLUIDA", dataConclusao: datas[0], orcamentoOrigemId: `orcg${i}` } });
      await prisma.atividadeOs.create({ data: { id: `a-${o.id}`, empresaId: "e1", ordemServicoId: o.id, titulo: "Atividade", status: "CONCLUIDA" } });
      const s = await prisma.orcamentoServico.create({ data: { orcamentoId: `orcg${i}`, descricao: "Instalação", quantidade: 2, valorUnitario: 333.33, valorTotal: 666.66 } });
      await prisma.orcamentoProduto.createMany({ data: [
        { orcamentoId: `orcg${i}`, descricao: "Suporte", quantidade: 3, valorUnitario: 85, valorTotal: 255 },
        { orcamentoId: `orcg${i}`, descricao: "Tubo", quantidade: 7, valorUnitario: 11.11, valorTotal: 77.77 },
      ] });
      await prisma.osItemOrcamento.createMany({ data: [
        { ordemServicoId: o.id, descricao: "Instalação", quantidade: 2, valorUnitario: 333.33, valorTotal: 666.66, executado: true, orcamentoServicoId: s.id, tipo: "SERVICO", ordem: 0 },
        { ordemServicoId: o.id, descricao: "Suporte", quantidade: 3, valorUnitario: 85, valorTotal: 255, executado: true, tipo: "PRODUTO", ordem: 1 },
        { ordemServicoId: o.id, descricao: "Tubo", quantidade: 7, valorUnitario: 11.11, valorTotal: 77.77, executado: true, tipo: "PRODUTO", ordem: 2 },
      ] });
      if (i % 2 === 0) {
        // R$ 0,23 de material: repartir o aprovado com ele e depois tirá-lo daria o Tubo a 76,14 (o certo é 76,13)
        await prisma.ordemServico.update({ where: { id: o.id }, data: { contratoId: "k1" } });
        const m = await prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: o.id, atividadeId: `a-${o.id}`, descricao: "Suporte", unidade: "un", quantidade: 1, clientId: `mg-${o.id}`, criadoPorId: "uA" } });
        await prisma.osItemOrcamento.create({ data: { ordemServicoId: o.id, descricao: "Suporte", quantidade: 1, valorUnitario: 0.23, valorTotal: 0.23, executado: true, materialCampoId: m.id, tipo: "PRODUTO", ordem: 3 } });
      }
    }
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("saldo das contas: somado no banco = somado movimento a movimento (o caminho antigo)", async () => {
    const { saldosDaEmpresa, fontesDoRealizado } = await import("@/lib/financeiro/movimentos-server");
    const { movimentosRealizados, saldosNoDia, somaSaldos } = await import("@/lib/financeiro/movimentos");
    const { chaveDiaCivil } = await import("@/lib/fuso");
    const { hojeBR, lerPeriodo } = await import("@/lib/periodo");
    // o corpo de saldosDaEmpresa antes da mudança
    const antigo = async (empresaId: string, agora: Date) => {
      const contas = await prisma.contaBancaria.findMany({ where: { empresaId }, select: { id: true, ativo: true, saldoInicial: true, saldoInicialEm: true } });
      const hoje = hojeBR(agora);
      const datas = contas.map((c: any) => (c.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : null));
      const desde = contas.length && datas.every(Boolean) ? (datas as string[]).sort()[0] : undefined;
      const periodo = lerPeriodo({ de: desde, ate: hoje }, agora);
      const s = saldosNoDia(contas, movimentosRealizados(await fontesDoRealizado(empresaId, periodo, prisma), periodo.dias), hoje);
      const ativas = somaSaldos(contas.filter((c: any) => c.ativo).map((c: any) => s.porConta.get(c.id) ?? 0));
      return { porConta: s.porConta, emBranco: s.emBranco, ativas, total: somaSaldos([ativas, s.emBranco]) };
    };
    const comoTexto = (x: { porConta: Map<string, number>; emBranco: number; ativas: number; total: number }) =>
      JSON.stringify({ ...x, porConta: [...x.porConta].sort() });
    let conferidos = 0;
    for (const e of ["e1", "e2", "e3"]) for (const agora of [AGORA, new Date("2025-07-01T02:30:00Z"), new Date("2026-02-01T03:00:00Z"), new Date("2024-12-31T12:00:00Z")]) {
      const [a, b] = [await antigo(e, agora), await saldosDaEmpresa(e, agora)];
      expect(comoTexto(b), `${e} em ${agora.toISOString()}`).toBe(comoTexto(a));
      conferidos++;
    }
    expect(conferidos).toBe(12);
    // a base tem movimento de verdade: o saldo não é zero por acaso
    expect((await saldosDaEmpresa("e1", AGORA)).total).not.toBe(0);
  });

  it("extrato: o saldo anterior somado no banco = o histórico inteiro, linha a linha", async () => {
    const { fontesDoRealizado, movimentosSomadosPorDia } = await import("@/lib/financeiro/movimentos-server");
    const { movimentosRealizados } = await import("@/lib/financeiro/movimentos");
    const { montarExtrato, CONTA_EM_BRANCO } = await import("@/lib/financeiro/extrato");
    const { chaveDiaCivil } = await import("@/lib/fuso");
    const { diaMais, lerPeriodo } = await import("@/lib/periodo");
    let conferidos = 0;
    for (const e of ["e1", "e2", "e3"]) {
      const contas = await prisma.contaBancaria.findMany({ where: { empresaId: e }, select: { id: true, nome: true, ativo: true, saldoInicial: true, saldoInicialEm: true }, orderBy: { id: "asc" } });
      const datas = contas.map((c: any) => (c.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : null));
      const desde: string | undefined = datas.every(Boolean) ? (datas as string[]).sort()[0] : undefined;
      const escolhas = [new Set([...contas.map((c: any) => c.id), CONTA_EM_BRANCO]), new Set([contas[0].id]), new Set([CONTA_EM_BRANCO])];
      for (const [de, ate] of [["2026-12-01", "2026-12-31"], ["2025-03-01", "2025-03-31"], ["2026-01-01", "2026-12-31"], ["2025-07-02", "2025-07-02"], ["2026-02-01", "2026-02-28"]]) {
        if (desde && de < desde) continue; // o caminho novo só vale com o período a partir do saldo inicial (o extrato confere)
        // antigo: o realizado inteiro, do começo do saldo ao fim do período
        const tudo = lerPeriodo({ de: desde, ate }, AGORA);
        const realizadosTudo = movimentosRealizados(await fontesDoRealizado(e, tudo, prisma), tudo.dias);
        // novo: o detalhe só do período, e o de antes somado por conta e dia
        const periodo = lerPeriodo({ de, ate }, AGORA);
        const realizadosPeriodo = movimentosRealizados(await fontesDoRealizado(e, periodo, prisma), periodo.dias);
        const anteriores = await movimentosSomadosPorDia(e, { de: desde ?? null, ate: diaMais(de, -1) }, prisma);
        for (const escolhidas of escolhas) {
          const a = montarExtrato({ contas, realizados: realizadosTudo, abertos: [], dias: { de, ate }, escolhidas });
          const b = montarExtrato({ contas, realizados: realizadosPeriodo, abertos: [], dias: { de, ate }, escolhidas, anteriores });
          expect(JSON.stringify(b), `${e} ${de}..${ate} ${[...escolhidas]}`).toBe(JSON.stringify(a));
          conferidos++;
        }
      }
    }
    expect(conferidos).toBeGreaterThanOrEqual(30);
  });

  it("filas de conferência e A faturar: uma consulta por ramo = o OU antigo (mesma lista, mesma ordem, mesmo teto)", async () => {
    const { idsAteOTeto, ALGO_A_COBRAR, LIMITE_LEITURA_FILA } = await import("@/lib/materiais/conferencia-server");
    const bases = [
      { empresaId: "e1", status: "CONCLUIDA" },
      { empresaId: "e1", status: "CONCLUIDA", materiaisConferidosEm: null },
      { empresaId: "e1", status: "CONCLUIDA", materiaisConferidosEm: { not: null } },
      { empresaId: "e1", dataConclusao: { gte: new Date(AGORA.getTime() - 100 * H) } },
      { empresaId: "e2" },
    ];
    const ramos = [
      ALGO_A_COBRAR,
      [{ materiaisCampo: { some: { removidoEm: null } } }, { itensOrcamento: { some: { executado: true } } }],
      [{ servicosAdicionais: { some: { statusCobranca: "COBRAR" } } }],
      // quase todas as OS (toda OS tem atividade): passa do teto, com várias OS na mesma data bem no corte
      [{ atividades: { some: { status: "CONCLUIDA" } } }, { itensOrcamento: { some: {} } }],
    ];
    let comTeto = 0;
    for (const base of bases) for (const r of ramos) for (const dir of ["asc", "desc"] as const) {
      const orderBy = [{ dataConclusao: dir }, { id: "asc" }];
      const antigo = await prisma.ordemServico.findMany({ where: { AND: [base, { OR: r }] }, orderBy, take: LIMITE_LEITURA_FILA, select: { id: true } });
      const ids = await idsAteOTeto(base as any, r as any, dir);
      const novo = ids.length ? await prisma.ordemServico.findMany({ where: { id: { in: ids } }, orderBy, take: LIMITE_LEITURA_FILA, select: { id: true } }) : [];
      expect(novo.map((o: any) => o.id), `${JSON.stringify(base)} ${dir}`).toEqual(antigo.map((o: any) => o.id));
      if (antigo.length === LIMITE_LEITURA_FILA) comTeto++;
    }
    expect(comTeto).toBeGreaterThan(0); // pelo menos um caso passou do teto (o corte com empate foi exercitado)
  });

  it("A faturar do mês: travas, 'já faturada', montagem da fatura e retenções em lote = uma OS por vez", async () => {
    const { travaFaturarOs, travasFaturarOs } = await import("@/lib/pedido-cliente/server");
    const { travaFaturarCampoDaOs, travasFaturarCampoDasOs } = await import("@/lib/os/material-campo-cobranca-server");
    const { osJaFaturada, osJaFaturadasEmLote, itensFaturaveisDasOs } = await import("@/lib/faturamento-os");
    const { montarFatura } = await import("@/lib/faturamento/medicao-contrato-server");
    const { retencoesHerdadas, lembrarRegimeDoCliente } = await import("@/lib/financeiro/retencoes-server");
    const ids = (await prisma.ordemServico.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((o: any) => o.id);
    const [travas, campo, faturadas] = await Promise.all([travasFaturarOs("e1", ids), travasFaturarCampoDasOs(ids), osJaFaturadasEmLote(ids)]);
    const vistos = { trava: 0, campo: 0, faturada: 0 };
    for (const id of ids) {
      const t = await travaFaturarOs("e1", id), c = await travaFaturarCampoDaOs(id), f = !!(await osJaFaturada(id));
      expect(travas.get(id) ?? null, id).toBe(t);
      expect(campo.get(id), id).toBe(c);
      expect(faturadas.has(id), id).toBe(f);
      vistos.trava += t ? 1 : 0; vistos.campo += c ? 1 : 0; vistos.faturada += f ? 1 : 0;
    }
    // os três caminhos aconteceram de verdade (não é igual por estar tudo vazio)
    expect(vistos.trava).toBeGreaterThan(50); expect(vistos.campo).toBeGreaterThan(10); expect(vistos.faturada).toBeGreaterThan(30);

    // A montagem da fatura com as leituras em lote (como o A faturar faz) = lendo OS por OS
    const cliente = await prisma.cliente.findUnique({ where: { id: "e1c1" } });
    const oss = await prisma.ordemServico.findMany({ where: { id: { in: ids }, empresaId: "e1", status: "CONCLUIDA" }, select: { id: true, numero: true, clienteId: true, contrato: { select: { materiaisCampo: true } } } });
    const pre = { os: new Map(oss.map((o: any) => [o.id, o])), jaFaturadas: faturadas, itens: await itensFaturaveisDasOs(ids) } as any;
    const comoTexto = (m: any) => JSON.stringify({ ...m, contratoDaLinha: [...m.contratoDaLinha], descontoPorGrupo: [...m.descontoPorGrupo] });
    const memo = new Map();
    lembrarRegimeDoCliente(memo, "e1", cliente);
    let linhas = 0;
    for (let i = 0; i < ids.length; i += 300) {
      const entrada = { empresaId: "e1", cliente, contratos: [], ano: 2026, mes: 12, selecao: { osIds: ids.slice(i, i + 300), orcamentoIds: [] } };
      const [a, b] = [await montarFatura(entrada), await montarFatura(entrada, pre)];
      expect(comoTexto(b)).toBe(comoTexto(a));
      linhas += a.itens.length;
      // as retenções de cada OS com a memória de leituras = lendo tudo a cada vez
      for (const grupo of [...new Set(a.itens.map((x: any) => x.grupo))].slice(0, 40)) {
        const ls = a.itens.filter((x: any) => x.grupo === grupo).map((x: any) => ({ ...x, contratoId: null }));
        const bruto = ls.reduce((s: number, x: any) => s + x.valorTotal, 0);
        const sem = await retencoesHerdadas("e1", { valorTotal: bruto, valorLiquido: bruto, linhas: ls }, { clienteId: "e1c1", contratoId: null });
        const com = await retencoesHerdadas("e1", { valorTotal: bruto, valorLiquido: bruto, linhas: ls }, { clienteId: "e1c1", contratoId: null }, memo);
        expect(JSON.stringify(com), String(grupo)).toBe(JSON.stringify(sem));
      }
    }
    expect(linhas).toBeGreaterThan(200);
  });

  it("A faturar do mês: os itens de muitas OS em lote = uma OS por vez", async () => {
    const { itensFaturaveisDaOs, itensFaturaveisDasOs } = await import("@/lib/faturamento-os");
    const ids = (await prisma.ordemServico.findMany({ where: { empresaId: "e1" }, select: { id: true }, orderBy: { id: "asc" } })).map((o: any) => o.id);
    const lote = await itensFaturaveisDasOs([...ids, ids[0]]); // id repetido não duplica nada
    expect(lote.size).toBe(ids.length);
    let comAlgo = 0, comPrecoAprovado = 0;
    for (const id of ids) {
      const um = await itensFaturaveisDaOs(id);
      const { itens, adicionais, executados } = lote.get(id)!;
      expect(JSON.stringify({ itens, adicionais }), id).toBe(JSON.stringify(um));
      if (um.itens.length || um.adicionais.length) comAlgo++;
      if (JSON.stringify(itens) !== JSON.stringify(executados)) comPrecoAprovado++;
    }
    expect(comAlgo).toBeGreaterThan(100);
    expect(comPrecoAprovado).toBe(12); // as OS dos orçamentos com desconto (o preço mudou de verdade)
  });
});
