/**
 * Contratos item 4 (a lista, como no CA e no Field) com o Prisma real num PostgreSQL real. Dados fictícios.
 *  - os cartões do alto: quantidade e soma (equivalente por mês) de Encerrados, Vencidos, Próximos do término, Ativos
 *    e Todos (sem os cancelados), só da empresa de quem está logado;
 *  - o Próximo vencimento: a próxima cobrança em aberto de hoje em diante, com as vencidas à parte, igual na lista e no contrato;
 *  - "hoje" sai do servidor (o Restam e o progresso não dependem do relógio do navegador).
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contratos-lista-item4-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

type Cartao = { q: number; v: number };
async function abrirLista(sp: Record<string, string> = {}) {
  const { default: Pagina } = await import("@/app/(dashboard)/contratos/page");
  const { ContratosListaClient } = await import("@/components/contratos/contratos-lista-client");
  const el: any = await Pagina({ searchParams: Promise.resolve(sp) });
  const lista = [el.props.children].flat(3).find((f: any) => f?.type === ContratosListaClient);
  if (!lista) throw new Error("A página não entregou a lista de contratos");
  return lista.props as {
    contratos: { id: string; vencimentos: import("@/lib/contratos/proximo-vencimento").VencimentosDoContrato }[];
    resumo: { cartoes: Record<"encerrados" | "vencidos" | "vencendo" | "ativos" | "todos", Cartao> };
    hoje: string;
  } & { total: number; somaMensalFiltrada: number; resumo: { valorMensalTotal: number; valorAnualTotal: number; porComecar: Cartao } };
}

describe.skipIf(!URL_PG)("Contratos item 4: cartões e próximo vencimento (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_contratos_item4");
  let prisma: any;
  const dia = (d: number) => hojeDiaCivil(new Date(), d);

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Vizinha", cpfCnpj: "99888777000166" },
    ] });
    const ct = (id: string, empresaId: string, status: string, dataFim: Date | null, valorMensal: number, periodicidade = "MENSAL") => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA",
      status, valorMensal, periodicidade, dataInicio: dia(-300), dataFim,
    });
    await prisma.contrato.createMany({ data: [
      ct("ct-ativo", "e1", "ATIVO", dia(200), 1000),
      ct("ct-trimestral", "e1", "ATIVO", null, 900, "TRIMESTRAL"), // R$ 300/mês
      ct("ct-vencendo", "e1", "ATIVO", dia(20), 400),
      ct("ct-vencido", "e1", "ATIVO", dia(-1), 250),
      ct("ct-encerrado", "e1", "ENCERRADO", dia(-30), 700),
      ct("ct-suspenso", "e1", "SUSPENSO", dia(100), 50),
      ct("ct-cancelado", "e1", "CANCELADO", dia(100), 9000),
      ct("ct-vizinha", "e2", "ATIVO", dia(20), 5000),
      { ...ct("ct-futuro", "e1", "ATIVO", null, 600), dataInicio: dia(120) }, // só começa depois deste mês
    ] });
    // ct-ativo: uma recebida (antiga), uma cancelada (mais antiga ainda), uma atrasada e uma prevista
    const cr = (id: string, contratoId: string, status: string, venc: Date, valor: number, empresaId = "e1") => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", contratoId, numero: id.toUpperCase(), descricao: "Mensalidade",
      valor, status, dataVencimento: venc,
    });
    await prisma.contaReceber.createMany({ data: [
      cr("cr-cancelada", "ct-ativo", "CANCELADO", dia(-90), 1000),
      cr("cr-recebida", "ct-ativo", "RECEBIDO", dia(-60), 1000),
      cr("cr-atrasada", "ct-ativo", "ATRASADO", dia(-5), 1000),
      cr("cr-prevista", "ct-ativo", "PREVISTO", dia(25), 1000),
      cr("cr-tri", "ct-trimestral", "PREVISTO", dia(40), 900),
      cr("cr-tri-receber", "ct-trimestral", "A_RECEBER", dia(10), 900),
    ] });
  }, 180_000);
  afterAll(() => banco.descer());

  it("cartões: quantidade e soma por mês de cada situação, sem os cancelados e sem a vizinha", async () => {
    logarComo(sessao);
    const { resumo, hoje } = await abrirLista();
    expect(hoje).toBe(chaveDiaCivil(dia(0)));
    expect(resumo.cartoes).toEqual({
      encerrados: { q: 1, v: 700 },
      vencidos: { q: 1, v: 250 },
      vencendo: { q: 1, v: 400 },
      ativos: { q: 5, v: 1700 }, // 1000 + 300 + 400: o vencido (250) e o que ainda vai começar (600) não cobram neste mês
      todos: { q: 7, v: 3300 }, // os 5 ativos (2550) + encerrado 700 + suspenso 50
    });
    expect(resumo).toMatchObject({ valorMensalTotal: 1700, valorAnualTotal: 20400, porComecar: { q: 1, v: 600 } });
    // os cartões são da empresa inteira: um filtro não mexe neles
    const { resumo: comFiltro } = await abrirLista({ status: "ENCERRADO" });
    expect(comFiltro.cartoes).toEqual(resumo.cartoes);
  });

  it("próximo vencimento: a próxima de hoje em diante, com as vencidas à parte; a parcela da fatura parcelada conta; igual no contrato aberto", async () => {
    logarComo(sessao);
    const { vencimentosDosContratos } = await import("@/lib/contratos/proximo-vencimento-server");
    const ler = async () => { const { contratos } = await abrirLista(); return (id: string) => contratos.find((c) => c.id === id)!.vencimentos; };
    let v = await ler();
    expect(v("ct-ativo")).toEqual({ proximo: { id: "cr-prevista", data: chaveDiaCivil(dia(25)), valor: 1000 }, vencidas: { quantidade: 1, desde: chaveDiaCivil(dia(-5)), valor: 1000 } });
    expect(v("ct-trimestral")).toEqual({ proximo: { id: "cr-tri-receber", data: chaveDiaCivil(dia(10)), valor: 900 }, vencidas: null });
    expect(v("ct-vencendo")).toEqual({ proximo: null, vencidas: null });
    // A fatura parcelada: quem vence são as parcelas dela (a primeira já venceu); a previsão antiga nunca faturada não é vencida
    await prisma.contaReceber.createMany({ data: [
      { id: "cr-mae", empresaId: "e1", clienteId: "c1", contratoId: "ct-vencendo", numero: "MAE", descricao: "Fatura", valor: 400, status: "PARCELADO", dataVencimento: dia(-3) },
      { id: "cr-velha", empresaId: "e1", clienteId: "c1", contratoId: "ct-vencendo", numero: "VELHA", descricao: "Mensalidade", valor: 400, status: "PREVISTO", dataVencimento: dia(-40) },
    ] });
    await prisma.contaReceber.createMany({ data: [-3, 0, 27].map((d, i) => ({
      id: `cr-p${i + 1}`, empresaId: "e1", clienteId: "c1", lancamentoId: "cr-mae", parcelaNumero: i + 1, parcelaTotal: 3, numero: `MAE-${i + 1}`, descricao: "Fatura", valor: 133.33, status: "A_RECEBER", dataVencimento: dia(d),
    })) });
    v = await ler();
    expect(v("ct-vencendo")).toEqual({ proximo: { id: "cr-p2", data: chaveDiaCivil(dia(0)), valor: 133.33 }, vencidas: { quantidade: 1, desde: chaveDiaCivil(dia(-3)), valor: 133.33 } });
    for (const id of ["ct-ativo", "ct-trimestral", "ct-vencendo", "ct-vencido"]) expect((await vencimentosDosContratos("e1", [id])).get(id), id).toEqual(v(id));
    // outra empresa não lê
    expect((await vencimentosDosContratos("e2", ["ct-ativo"])).size).toBe(0);
  });

  it("abre em Ativos; Todos traz as outras; os filtros do Conta Azul acham os contratos certos, só da empresa", async () => {
    logarComo(sessao);
    await prisma.servico.create({ data: { id: "sv1", empresaId: "e1", nome: "Manutenção mensal" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco Fictício" } });
    await prisma.contratoItem.create({ data: { contratoId: "ct-ativo", servicoId: "sv1", descricao: "Manutenção", quantidade: 1, valorUnitario: 1000 } });
    await prisma.contrato.update({ where: { id: "ct-ativo" }, data: { formaPagamento: "PIX", contaBancariaId: "cb1", reajusteMesAniversario: 5 } });
    const reaj = (contratoId: string, data: string, x: object = {}) => ({ empresaId: "e1", contratoId, data: new Date(data), indice: "IPCA", percentual: 5, valorAnterior: 380, valorNovo: 400, situacao: "APLICADO", ...x });
    await prisma.reajusteContrato.createMany({ data: [
      reaj("ct-vencendo", "2025-02-28T23:30:00-03:00"), // 28/02 em Brasília, já março em UTC
      reaj("ct-vencendo", "2025-04-10T12:00:00Z", { desfeitoEm: new Date("2025-04-11T12:00:00Z") }), // desfeito não conta
      reaj("ct-vencido", "2025-02-10T12:00:00Z"), reaj("ct-vencido", "2025-06-10T12:00:00Z"), // o último é o de junho
    ] });
    const ids = async (sp: Record<string, string> = {}) => (await abrirLista(sp)).contratos.map((c) => c.id).sort();
    expect(await ids()).toEqual(["ct-ativo", "ct-futuro", "ct-trimestral", "ct-vencendo", "ct-vencido"]);
    expect(await ids({ status: "TODOS" })).toEqual(["ct-ativo", "ct-encerrado", "ct-futuro", "ct-suspenso", "ct-trimestral", "ct-vencendo", "ct-vencido"]);
    expect(await ids({ servicoId: "sv1" })).toEqual(["ct-ativo"]);
    expect(await ids({ formaPagamento: "PIX", contaBancariaId: "cb1" })).toEqual(["ct-ativo"]);
    expect(await ids({ ultimoReajuste: "2025-02" })).toEqual(["ct-vencendo"]);
    expect(await ids({ ultimoReajuste: "2025-06" })).toEqual(["ct-vencido"]);
    expect(await ids({ aniversario: "5" })).toContain("ct-ativo");
    const mesInicio = String(dia(-300).getUTCMonth() + 1);
    expect(await ids({ aniversario: mesInicio })).toEqual(["ct-trimestral", "ct-vencendo", "ct-vencido"].concat(mesInicio === "5" ? ["ct-ativo"] : []).sort());
  });

  it("cifrão: só o reajuste aplicado há pouco e não desfeito", async () => {
    logarComo(sessao);
    await prisma.reajusteContrato.create({ data: { empresaId: "e1", contratoId: "ct-ativo", data: new Date(Date.now() - 5 * 86_400_000), indice: "IPCA", percentual: 4.5, valorAnterior: 950, valorNovo: 1000, situacao: "APLICADO" } });
    const { contratos } = await abrirLista();
    expect((contratos as any[]).filter((c) => c.reajusteRecente).map((c) => [c.id, c.reajusteRecente.de, c.reajusteRecente.para, c.reajusteRecente.percentual])).toEqual([["ct-ativo", 950, 1000, 4.5]]);
  });

  it("filtro Serviço (361): acha pelo serviço da nota ou por qualquer item, e as opções são os serviços dos contratos da empresa, também o inativo", async () => {
    logarComo(sessao);
    await prisma.servico.createMany({ data: [
      { id: "sv-nota", empresaId: "e1", nome: "Só na nota" },
      { id: "sv-segundo", empresaId: "e1", nome: "Segundo item", ativo: false },
      { id: "sv-solto", empresaId: "e1", nome: "Sem contrato" },
      { id: "sv-vizinha", empresaId: "e2", nome: "Da vizinha" },
    ] });
    await prisma.contrato.update({ where: { id: "ct-vencendo" }, data: { servicoId: "sv-nota" } });
    await prisma.contrato.update({ where: { id: "ct-vizinha" }, data: { servicoId: "sv-vizinha" } });
    await prisma.contratoItem.createMany({ data: [
      { contratoId: "ct-trimestral", servicoId: "sv-nota", descricao: "Primeiro", quantidade: 1, valorUnitario: 600, ordem: 0 },
      { contratoId: "ct-trimestral", servicoId: "sv-segundo", descricao: "Segundo", quantidade: 1, valorUnitario: 300, ordem: 1 },
    ] });
    const lista = async (servicoId: string) => { const r: any = await abrirLista({ servicoId }); return { ids: r.contratos.map((c: any) => c.id).sort(), total: r.total }; };
    expect(await lista("sv-nota")).toEqual({ ids: ["ct-trimestral", "ct-vencendo"], total: 2 });
    expect(await lista("sv-segundo")).toEqual({ ids: ["ct-trimestral"], total: 1 });
    expect(await lista("sv-solto")).toEqual({ ids: [], total: 0 });
    expect(await lista("sv-vizinha")).toEqual({ ids: [], total: 0 });
    const opcoes = ((await abrirLista()) as any).opcoesServicos.map((o: any) => o.value);
    expect(opcoes).toEqual(expect.arrayContaining(["sv-nota", "sv-segundo"]));
    expect(opcoes).not.toContain("sv-solto");
    expect(opcoes).not.toContain("sv-vizinha");
  });

  it("Atualizar contratos: a vigência dos escolhidos, só da empresa; mais de 100 é recusado", async () => {
    logarComo(sessao);
    const { GET } = await import("@/app/api/contratos/renovacao/route");
    const { NextRequest } = await import("next/server");
    const ler = (ids: string[]) => GET(new NextRequest(`http://x/api/contratos/renovacao?ids=${ids.join(",")}`));
    const r = await (await ler(["ct-ativo", "ct-trimestral", "ct-encerrado", "ct-vizinha"])).json();
    expect(r.map((v: any) => [v.contratoId, !!v.fim, v.renovavel]).sort()).toEqual([["ct-ativo", true, true], ["ct-encerrado", true, false], ["ct-trimestral", false, false]]);
    expect((await ler(Array.from({ length: 101 }, (_, i) => `x${i}`))).status).toBe(400);
  });

  it("a soma da lista em Ativos é a do quadro; o vencido segue na lista, e no filtro Vencido a soma é a dele", async () => {
    logarComo(sessao);
    const ativos = await abrirLista();
    expect([ativos.total, ativos.somaMensalFiltrada]).toEqual([5, 1700]);
    expect(ativos.contratos.map((c) => c.id)).toContain("ct-vencido");
    const vencidos = await abrirLista({ status: "VENCIDO" });
    expect([vencidos.total, vencidos.somaMensalFiltrada]).toEqual([1, 250]);
    expect((await abrirLista({ busca: "ct-ven" })).somaMensalFiltrada).toBe(400);
  });
});
