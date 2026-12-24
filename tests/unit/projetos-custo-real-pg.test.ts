/**
 * Projetos / obras (O-3, PR B) — o custo real da obra com Prisma real, PostgreSQL real e as rotas reais (a conta a pagar
 * com o campo Obra, a reserva e a devolução das sobras). O ponto central: NADA CONTA DUAS VEZES — o que passou pelo
 * estoque conta quando sai para a OS da obra (pelo custo médio da hora), e a nota ligada à obra só conta o que não
 * entrou no estoque. Contas feitas à mão nos comentários. Dados fictícios.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-custo-real-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_custo_real_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

const ROTAS = {
  projetos: "projetos", contas: "contas-pagar", conta: "contas-pagar/[id]", reserva: "projetos/[id]/materiais/reserva", sobras: "projetos/[id]/materiais/sobras",
  materiais: "projetos/[id]/materiais",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const init: RequestInit = { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) };
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, init as never), { params: Promise.resolve({ id: op.id ?? "" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Projetos O-3, PR B — o custo real da obra (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, E1: string, os1: string, os2: string, os3: string, osFora: string;
  const agora = Date.now();
  const h = (n: number) => new Date(agora + n * 3_600_000);

  const mover = async (produtoId: string, operacao: string, valor: number, extra: Record<string, unknown> = {}, data?: Date) => {
    const { movimentar } = await import("@/lib/estoque/servidor");
    const r = await movimentar({ empresaId: "e1", produtoId, operacao: operacao as never, valor, usuarioId: "uA", ...extra } as never);
    if (data) await prisma.movimentacaoEstoque.update({ where: { id: r.movimentacao!.id }, data: { data } });
  };
  const nota = (numero: string, status: string, itens: any[]) => prisma.notaCompra.create({ data: {
    empresaId: "e1", fornecedorId: "f1", chaveAcesso: `3527010000000000000055001${numero.padStart(9, "0")}1000000011`, numero, serie: "1", dataEmissao: new Date(), valorTotal: 1,
    status, xml: "<nfe/>", emitenteNome: "Distribuidora Frio Sul (fictícia)", emitenteCnpj: "11111111000191", itens: { create: itens },
  } });
  const custo = async (porPessoa = true) => {
    const { custoRealDasObras } = await import("@/lib/projetos/custo-real-server");
    return (await custoRealDasObras("e1", [obra], porPessoa)).get(obra)!;
  };
  const grupos = (c: any) => Object.fromEntries(c.grupos.map((g: any) => [g.grupo, g.valor]));
  const novaOs = async (numero: string, etapaId: string | null, ligada = true) => {
    const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: `OS ${numero} (fictícia)`, status: "AGENDADA" } });
    if (ligada) await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: obra, etapaId, ordemServicoId: o.id, origem: "VINCULADA" } });
    return o.id as string;
  };
  const atividade = (osId: string, d: Record<string, unknown>) => prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: osId, titulo: "Execução (fictícia)", ...d } });
  const despesa = (osId: string, valor: number, categoria: string, status: string, clientId: string) =>
    prisma.despesaCampo.create({ data: { empresaId: "e1", tecnicoId: "rita", usuarioId: "uA", ordemServicoId: osId, categoria, valor, data: new Date("2027-01-04T00:00:00Z"), pagamento: "EMPRESA", status, clientId } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e2", nome: "B (fictício)", cpfCnpj: "11222333000262" }] });
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Distribuidora Frio Sul (fictícia)" }] });
    // Rita: PJ, R$ 4.400,00 por mês, 220 h → R$ 20,00 por hora (sem encargos no PJ). Bruno: sem salário (sem custo)
    await prisma.tecnico.createMany({ data: [
      { id: "rita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "00000000191", telefone: "62999990001", salario: 4400 },
      { id: "bruno", empresaId: "e1", nome: "Bruno Lima (fictício)", cpf: "00000000272", telefone: "62999990002" },
    ] });
    await prisma.colaboradorFolha.create({ data: { empresaId: "e1", colaboradorId: "rita", regime: "PJ", horasMes: 220 } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  beforeEach(async () => {
    await prisma.contaPagar.deleteMany({});
    await prisma.despesaCampo.deleteMany({});
    await prisma.notaCompra.deleteMany({});
    await prisma.movimentacaoEstoque.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.produto.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    await prisma.produto.createMany({ data: [
      { id: "tubo", empresaId: "e1", codigo: 10, nome: "Tubo de cobre 1/4 (fictício)", unidade: "m" },
      { id: "gas", empresaId: "e1", codigo: 12, nome: "Gás R-410A (fictício)", unidade: "kg", controlaEstoque: false },
      { id: "fita", empresaId: "e1", codigo: 13, nome: "Fita aluminizada (fictícia)", unidade: "rl" },
    ] });
    obra = (await chamar("projetos", "POST", { corpo: { titulo: "Sede (fictícia)", clienteId: "c1" } })).json.id;
    E1 = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 1, nome: "Rede frigorígena" } })).id;
    const cap = await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId: obra, planilha: "CUSTO", ordem: 1, nome: "Rede", grupo: "MATERIAL" } });
    await prisma.projetoItem.create({ data: { empresaId: "e1", projetoId: obra, capituloId: cap.id, planilha: "CUSTO", ordem: 1, descricao: "Tubo", unidade: "m", quantidade: 50, valorUnitario: 12, produtoId: "tubo", etapaId: E1 } });
    os1 = await novaOs("OS-901", E1); os2 = await novaOs("OS-902", null); os3 = await novaOs("OS-903", E1); osFora = await novaOs("OS-999", null, false);
  });

  /** O cenário inteiro, montado pelas rotas e pelo núcleo do Estoque, como em produção */
  async function cenario() {
    // N1 (ligada à obra, 30 m a R$ 12,00) entrou no estoque há 10 dias; N2 (sem obra, 20 m a R$ 15,00) há 2 dias
    const n1 = await nota("1", "LANCADA", [{ numeroItem: 1, codigoFornecedor: "TB", descricaoFornecedor: "TUBO COBRE 1/4", unidade: "m", quantidade: 30, valorUnitario: 12, valorTotal: 360, produtoId: "tubo", projetoId: obra }]);
    await mover("tubo", "ENTRADA", 30, { custoUnitario: 12, origem: "COMPRA", refId: n1.id }, h(-240));
    const n2 = await nota("2", "LANCADA", [{ numeroItem: 1, codigoFornecedor: "TB", descricaoFornecedor: "TUBO COBRE 1/4", unidade: "m", quantidade: 20, valorUnitario: 15, valorTotal: 300, produtoId: "tubo" }]);
    await mover("tubo", "ENTRADA", 20, { custoUnitario: 15, origem: "COMPRA", refId: n2.id }, h(-48));
    // N3 (ligada): frete (sem produto) R$ 300,00 e gás (não controla estoque, não entra) R$ 640,00; N4 ligada mas só importada
    await nota("3", "LANCADA", [
      { numeroItem: 1, codigoFornecedor: "FRT", descricaoFornecedor: "FRETE", unidade: "vb", quantidade: 1, valorUnitario: 300, valorTotal: 300, projetoId: obra },
      { numeroItem: 2, codigoFornecedor: "G410", descricaoFornecedor: "GAS R410A", unidade: "kg", quantidade: 8, valorUnitario: 80, valorTotal: 640, produtoId: "gas", projetoId: obra },
    ]);
    await nota("4", "IMPORTADA", [{ numeroItem: 1, codigoFornecedor: "X", descricaoFornecedor: "NAO LANCADA", unidade: "un", quantidade: 1, valorUnitario: 999, valorTotal: 999, projetoId: obra }]);
    // Reserva de 25 m na OS-901 (a separação) e o consumo de 18 m: a saída de 18 m é AGORA, pelo custo médio de agora: (30 × 12,00 + 20 × 15,00) ÷ 50 = R$ 13,20
    expect((await chamar("reserva", "POST", { id: obra, corpo: { produtoId: "tubo", ordemServicoId: os1, quantidade: 25 } })).status).toBe(200);
    const mat = await prisma.osMaterial.findFirst({ where: { ordemServicoId: os1 } });
    const { consumirMateriais } = await import("@/lib/estoque/consumo-server");
    await consumirMateriais("e1", os1, "uA", [{ id: mat.id, quantidade: 18 }]);
    // Uma compra DEPOIS da saída (R$ 18,00) não muda o custo do que já saiu
    await mover("tubo", "ENTRADA", 10, { custoUnitario: 18, origem: "COMPRA" }, h(1));
    // OS-902 (sem etapa): saída direta de 2 m e o estorno de 0,5 m → 1,5 m. OS fora da obra: 5 m (não conta)
    await mover("tubo", "SAIDA", 2, { origem: "OS", refId: os2 });
    await mover("tubo", "ESTORNO_SAIDA", 0.5, { origem: "OS", refId: os2 });
    await mover("tubo", "SAIDA", 5, { origem: "OS", refId: osFora });
    // Horas: A1 08:00–17:00 (Brasília) com 1 h de pausa = 8 h, Rita e Bruno; A2 de um dia às 18:00 do outro = 34 h → 20 h (2 × 10), Rita
    const a1 = await atividade(os1, { status: "CONCLUIDA", tecnicoId: "rita", iniciadaEm: new Date("2027-01-04T11:00:00Z"), concluidaEm: new Date("2027-01-04T20:00:00Z") });
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: a1.id, inicio: new Date("2027-01-04T15:00:00Z"), fim: new Date("2027-01-04T16:00:00Z"), motivo: "Almoço (fictício)", clientId: "p1" } });
    await prisma.atividadeTecnico.create({ data: { atividadeId: a1.id, tecnicoId: "bruno" } });
    await atividade(os2, { status: "CONCLUIDA", tecnicoId: "rita", iniciadaEm: new Date("2027-01-05T11:00:00Z"), concluidaEm: new Date("2027-01-06T21:00:00Z") });
    await atividade(os2, { status: "CANCELADA", tecnicoId: "rita", iniciadaEm: new Date("2027-01-07T11:00:00Z"), concluidaEm: new Date("2027-01-07T20:00:00Z") });
    await atividade(os2, { status: "EM_ANDAMENTO", tecnicoId: "rita", iniciadaEm: new Date("2027-01-08T11:00:00Z") });
    await atividade(osFora, { status: "CONCLUIDA", tecnicoId: "rita", iniciadaEm: new Date("2027-01-09T11:00:00Z"), concluidaEm: new Date("2027-01-09T20:00:00Z") });
    // Despesas de campo: aprovadas da obra (combustível 85,40; material comprado em campo 42,00); pendente, recusada e de fora não
    await despesa(os1, 85.4, "COMBUSTIVEL", "APROVADA", "d1");
    await despesa(os2, 42, "MATERIAL", "APROVADA", "d2");
    await despesa(os1, 100, "PEDAGIO", "PENDENTE", "d3");
    await despesa(os2, 50, "ALIMENTACAO", "RECUSADA", "d4");
    await despesa(osFora, 70, "COMBUSTIVEL", "APROVADA", "d5");
    // Contas a pagar: a do içamento com a obra (pela rota); uma cancelada; uma da nota com a obra gravada à força (não conta)
    const cp = await chamar("contas", "POST", { corpo: { fornecedorId: "f1", descricao: "Içamento das condensadoras (fictício)", valorTotal: 4800, projetoId: obra } });
    expect(cp.status, JSON.stringify(cp.json)).toBe(201);
    const cancelada = await chamar("contas", "POST", { corpo: { fornecedorId: "f1", descricao: "Andaime (fictício)", valorTotal: 900, projetoId: obra } });
    // D12 (05/12): cancelar pede o motivo
    expect((await chamar("conta", "DELETE", { id: cancelada.json.id, corpo: { motivo: "Lançada em duplicidade" } })).status).toBe(200);
    await prisma.contaPagar.create({ data: { empresaId: "e1", numero: "CP-NF-1", fornecedor: "Frio Sul", descricao: "NF 1", valorTotal: 360, saldoRestante: 360, status: "PENDENTE", notaCompraId: n1.id, projetoId: obra } });
    return { cp: cp.json };
  }

  it("o custo real por grupo, sem contar duas vezes (as contas à mão)", async () => {
    await cenario();
    const c = await custo(true);
    // MATERIAL:
    //   estoque: OS-901 18 m × R$ 13,20 (o custo médio na hora da saída; a compra de R$ 18,00 veio depois) = 237,60
    //            OS-902 (2 − 0,5) = 1,5 m × 13,20 = 19,80 → 257,40 (a OS de fora, 5 m, não conta)
    //   notas fora do estoque: frete 300,00 + gás 640,00 = 940,00 (a N1 de 360,00 ENTROU no estoque: conta só o que saiu;
    //            a N4 só importada não conta)
    //   compra em campo: 42,00 → 257,40 + 940,00 + 42,00 = 1.239,40
    // MÃO DE OBRA: Rita 8 h + 20 h = 28 h × R$ 20,00 = 560,00; Bruno 8 h sem custo (0); cancelada, em andamento e de fora não
    // DESPESAS INDIRETAS: combustível 85,40. TERCEIROS: içamento 4.800,00 (a cancelada e a da nota não)
    // TOTAL: 1.239,40 + 560,00 + 4.800,00 + 85,40 = 6.684,80
    expect(grupos(c)).toEqual({ MATERIAL: 1239.4, MAO_DE_OBRA: 560, TERCEIROS: 4800, INDIRETOS: 85.4, IMPOSTOS: 0 });
    expect(c.total).toBe(6684.8);
    expect(c.material).toMatchObject({ estoque: 257.4, notas: 940, despesas: 42, semCusto: 0 });
    expect(c.material.itens.map((i: any) => [i.produtoId, i.quantidade, i.valor])).toEqual([["tubo", 19.5, 257.4]]);
    expect(c.maoDeObra).toMatchObject({ horas: 36, valor: 560, horasSemCusto: 8 });
    expect(c.maoDeObra.pessoas!.map((p: any) => [p.nome, p.horas, p.custoHora, p.valor])).toEqual([["Rita Campos (fictícia)", 28, 20, 560], ["Bruno Lima (fictício)", 8, null, 0]]);
    expect(c.contas.itens.map((x: any) => x.descricao)).toEqual(["Içamento das condensadoras (fictício)"]);
    // Sem Custo de pessoal: o total do grupo, sem ninguém
    const sem = await custo(false);
    expect([sem.maoDeObra.pessoas, sem.maoDeObra.valor]).toEqual([null, 560]);
  });

  it("devolver as sobras não muda o custo (a devolução não é saída) e volta o saldo, com a trilha da obra", async () => {
    await cenario();
    // OS-903: 4 m separados sem consumo informado (o fim da etapa)
    expect((await chamar("reserva", "POST", { id: obra, corpo: { produtoId: "tubo", ordemServicoId: os3, quantidade: 4 } })).status).toBe(200);
    const saldoAntes = Number((await prisma.produto.findUnique({ where: { id: "tubo" } })).saldo);
    const m = (await chamar("materiais", "GET", { id: obra })).json;
    // As sobras: OS-901 25 − 18 = 7 m (consumo informado); OS-903 4 m (só separado)
    expect(m.sobras.map((s: any) => [s.osNumero, s.quantidade]).sort()).toEqual([["OS-901", 7], ["OS-903", 4]]);
    const r = await chamar("sobras", "POST", { id: obra, corpo: { materiais: m.sobras.map((s: any) => s.materialId) } });
    expect([r.status, r.json.devolvidos]).toEqual([200, 2]);
    // O saldo volta 7 + 4 = 11; os dois materiais ficam Devolvidos; a OS-903 ganhou o consumo zero antes
    expect(Number((await prisma.produto.findUnique({ where: { id: "tubo" } })).saldo)).toBe(saldoAntes + 11);
    expect((await prisma.osMaterial.findMany({ where: { ordemServicoId: { in: [os1, os3] } }, orderBy: { ordemServicoId: "asc" } })).map((x: any) => [x.estadoSeparacao, Number(x.quantidadeConsumida), Number(x.quantidadeDevolvida)]).sort())
      .toEqual([["DEVOLVIDO", 0, 4], ["DEVOLVIDO", 18, 7]]);
    expect((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "SOBRA_DEVOLVIDA" } })).detalhes).toBe("7 m de Tubo de cobre 1/4 (fictício) (OS OS-901); 4 m de Tubo de cobre 1/4 (fictício) (OS OS-903)");
    expect((await chamar("materiais", "GET", { id: obra })).json.sobras).toEqual([]);
    expect(grupos(await custo()).MATERIAL).toBe(1239.4);
    // Material que não é sobra desta obra: recusado, nada muda
    const x = await chamar("sobras", "POST", { id: obra, corpo: { materiais: ["outro"] } });
    expect([x.status, x.json.campos?.materiais]).toEqual([409, "Há material que não é sobra desta obra. Recarregue a página."]);
  });

  it("a conta a pagar com o campo Obra: a trilha; a obra de outra empresa e a conta da nota são recusadas no campo", async () => {
    const { cp } = await cenario();
    expect(cp.projetoId).toBe(obra);
    const trilha = await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao: { in: ["CONTA_LIGADA", "CONTA_DESLIGADA"] } }, orderBy: { criadoEm: "asc" } });
    expect(trilha.map((t: any) => t.detalhes)).toEqual([`${cp.numero} — Içamento das condensadoras (fictício): R$ 4.800,00`, expect.stringContaining("Andaime (fictício): R$ 900,00")]);
    // Tirar a obra: a trilha registra; o custo de terceiros vai a zero
    expect((await chamar("conta", "PUT", { id: cp.id, corpo: { projetoId: null } })).status).toBe(200);
    expect((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "CONTA_DESLIGADA", detalhes: { contains: "Içamento" } } }))).toBeTruthy();
    expect(grupos(await custo()).TERCEIROS).toBe(0);
    // Obra de outra empresa
    const obraB = await prisma.projeto.create({ data: { empresaId: "e2", numero: "OBR-1", titulo: "B (fictícia)", clienteId: "c2" } });
    const r = await chamar("contas", "POST", { corpo: { fornecedorId: "f1", descricao: "X", valorTotal: 10, projetoId: obraB.id } });
    expect([r.status, r.json.campos]).toEqual([404, { projetoId: "Obra não encontrada. Atualize a página." }]);
    // A conta da nota de compra não leva obra (a nota já conta)
    const daNota = await prisma.contaPagar.findFirst({ where: { numero: "CP-NF-1" } });
    await prisma.contaPagar.update({ where: { id: daNota.id }, data: { projetoId: null } });
    const n = await chamar("conta", "PUT", { id: daNota.id, corpo: { projetoId: obra } });
    expect([n.status, n.json.campos]).toEqual([400, { projetoId: "Esta conta já entra no custo da obra pela compra, pela despesa de campo ou pelas horas." }]);
    // Obra inativa: escolha nova recusada
    await prisma.projeto.update({ where: { id: obra }, data: { ativo: false } });
    const i = await chamar("contas", "POST", { corpo: { fornecedorId: "f1", descricao: "Y", valorTotal: 10, projetoId: obra } });
    expect([i.status, i.json.campos?.projetoId]).toEqual([409, "A obra está inativa. Reative para alterar."]);
  });

  it("o material usado fora da planilha aparece como Não previsto na aba Materiais (o digitado em campo também)", async () => {
    const at = await atividade(os2, { status: "CONCLUIDA" });
    await prisma.atividadeMaterial.createMany({ data: [
      { empresaId: "e1", ordemServicoId: os2, atividadeId: at.id, produtoId: "fita", descricao: "Fita", unidade: "rl", quantidade: 2, clientId: "m1" },
      { empresaId: "e1", ordemServicoId: os1, atividadeId: at.id, produtoId: null, descricao: "Abraçadeira nylon", unidade: "un", quantidade: 6, clientId: "m2" },
    ] });
    const m = (await chamar("materiais", "GET", { id: obra })).json;
    expect(m.linhas.map((l: any) => [l.produtoId, l.naoPrevisto, l.previsto, l.usado])).toEqual([
      ["tubo", false, 50, 0], ["fita", true, 0, 2], ["texto:abraçadeira nylon", true, 0, 6],
    ]);
    expect(m.linhas[2].etapas.map((e: any) => e.nome)).toEqual(["Rede frigorígena"]);
  });

  it("a compra da obra recebida SEM NOTA: sai do a caminho, conta no custo (fora do estoque) com o frete, e a conta dela não conta de novo", async () => {
    const pedido = await prisma.pedidoCompraInterno.create({ data: {
      empresaId: "e1", numero: "PC-901", status: "COTANDO", projetoId: obra, fornecedorId: "f1", solicitanteId: "uA", dataCompra: new Date("2027-01-12T00:00:00Z"),
      itens: { create: [
        { descricao: "Gás R-410A (fictício)", quantidade: 10, unidade: "kg", produtoId: "gas", valorEstimado: 50 },
        { descricao: "Tubo de cobre 1/4 (fictício)", quantidade: 20, unidade: "m", produtoId: "tubo", valorEstimado: 12 },
      ] },
    }, include: { itens: true } });
    const item = (produtoId: string) => pedido.itens.find((i: any) => i.produtoId === produtoId).id as string;
    const { receberPedido } = await import("@/lib/compras/recebimento-server");
    // Chegam 4 kg de gás a R$ 50,00 (não controla estoque) e 20 m de tubo a R$ 10,00 (entra no estoque), com R$ 40,00 de frete:
    // metade do frete para cada (200,00 e 200,00) → gás 220,00; tubo 220,00
    const r = await receberPedido({ empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, corpo: {
      itens: [{ pedidoItemId: item("gas"), quantidade: 4, valorUnitario: 50 }, { pedidoItemId: item("tubo"), quantidade: 20, valorUnitario: 10 }],
      frete: 40, parcelas: 1, intervalo: 30, primeiroVencimento: "2027-02-10",
    } as never });
    expect(r.contas.map((c) => c.valor)).toEqual([440]);
    let c = await custo();
    expect(grupos(c)).toEqual({ MATERIAL: 220, MAO_DE_OBRA: 0, TERCEIROS: 0, INDIRETOS: 0, IMPOSTOS: 0 });
    expect(c.material).toMatchObject({ estoque: 0, notas: 220 });

    // A conta da compra não leva a obra (contaria de novo), nem a que já tinha a obra gravada conta
    const conta = await prisma.contaPagar.findFirst({ where: { recebimentoCompraId: r.recebimentoId } });
    const recusa = await chamar("conta", "PUT", { id: conta.id, corpo: { projetoId: obra } });
    expect([recusa.status, Object.keys(recusa.json.campos)]).toEqual([400, ["projetoId"]]);
    await prisma.contaPagar.update({ where: { id: conta.id }, data: { projetoId: obra } });
    expect((await custo()).total).toBe(220);

    // Materiais: o gás tem 6 kg a caminho e 4 recebidos; o tubo, nada a caminho e 20 recebidos
    const { movimentosDaObra } = await import("@/lib/projetos/materiais-server");
    const mov = Object.fromEntries((await movimentosDaObra(prisma, "e1", obra)).movimentos.map((m: any) => [m.produtoId, [m.comprado, m.recebido]]));
    expect(mov).toEqual({ gas: [6, 4], tubo: [0, 20] });

    // A Margem da obra leva o mesmo custo, no dia da compra
    const { fontesDaMargem } = await import("@/lib/financeiro/margem-server");
    const mes = async (de: string, ate: string) => (await fontesDaMargem("e1", { de, ate })).lancamentos.filter((l) => l.obra === obra).map((l) => [l.tipo, l.valor, l.dia]);
    expect(await mes("2027-01-01", "2027-01-31")).toEqual([["material", 220, "2027-01-12"]]);
    expect(await mes("2027-02-01", "2027-02-28")).toEqual([]);

    // Com nota é igual: o gás da NF entra no razão (como em produção), ninguém dá baixa dele, e ele conta pela nota
    const n = await nota("9", "LANCADA", [{ numeroItem: 1, codigoFornecedor: "G", descricaoFornecedor: "GAS", unidade: "kg", quantidade: 2, valorUnitario: 50, valorTotal: 100, produtoId: "gas", projetoId: obra }]);
    await mover("gas", "ENTRADA", 2, { custoUnitario: 50, origem: "COMPRA", refId: n.id });
    expect((await custo()).material.notas).toBe(320);
    // Saiu gás para uma OS da obra: aí ele conta pela saída, e não pelas duas; médio (4 × 55 + 2 × 50) ÷ 6 = 53,33
    await mover("gas", "SAIDA", 1, { origem: "OS", refId: os1 });
    expect((await custo()).material).toMatchObject({ estoque: 53.33, notas: 0 });
    await prisma.movimentacaoEstoque.deleteMany({ where: { origem: "OS" } });
    await prisma.notaCompra.deleteMany({ where: { id: n.id } });

    // Devolvido 1 kg: 3 kg × 55,00 = 165,00, e ele volta a faltar
    await prisma.pedidoCompraRecebimentoItem.updateMany({ where: { pedidoItemId: item("gas") }, data: { quantidadeDevolvida: 1 } });
    c = await custo();
    expect(c.total).toBe(165);
  });

  it("multiempresa: o custo de uma obra não vê nada de outra empresa", async () => {
    await cenario();
    const { custoRealDasObras } = await import("@/lib/projetos/custo-real-server");
    expect((await custoRealDasObras("e2", [obra], true)).get(obra)!.total).toBe(0);
  });
});
