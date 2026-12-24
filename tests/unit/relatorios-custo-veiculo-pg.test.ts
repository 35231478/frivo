/**
 * RELATÓRIOS DO OPERACIONAL › Veículos: o custo por veículo no mês (PostgreSQL real; o schema é descartável). Dados
 * fictícios. O que se prova:
 *  - a soma do bloco é a das contas a pagar da frota no mês, centavo por centavo, e cada número é o total da lista dele;
 *  - a despesa de campo entra no veículo da atividade, do checklist do dia (na troca, o de antes da despesa) ou no padrão;
 *  - o que não tem conta fica fora da soma e aparece à parte; a conta cancelada não conta;
 *  - sem ver o Financeiro o bloco não aparece nem a lista abre, e a outra empresa não entra.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/relatorios-custo-veiculo-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { contextoRelatorio, type UsuarioRelatorio } from "@/lib/relatorios-operacional/contexto";
import type { RecorteLista } from "@/lib/relatorios-operacional/abas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_custo_veiculo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-31T13:00:00Z");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const usuario = (extra: Partial<UsuarioRelatorio> = {}): UsuarioRelatorio => ({ id: "uA", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null, ...extra });
const DEZEMBRO = { mes: "2026-12" };
const hora = (d: string, h = "12:00") => new Date(`2026-12-${d}T${h}:00-03:00`);
const civil = (d: string, mes = "12") => new Date(`2026-${mes}-${d}T00:00:00Z`);
const cent = (v: number) => Math.round(v * 100);

describe.skipIf(!URL_PG)("Relatórios › Veículos: o custo por veículo (PostgreSQL real)", () => {
  let prisma: any;
  let custo: typeof import("@/lib/relatorios-operacional/veiculos-custo-server");
  let servidor: typeof import("@/lib/relatorios-operacional/servidor");
  let vei: typeof import("@/lib/relatorios-operacional/veiculos-server");
  const ctx = (sp: Record<string, string> = DEZEMBRO, u = usuario()) => contextoRelatorio(u, sp, AGORA);
  const recorte = (extra: Partial<RecorteLista> = {}): RecorteLista => ({ lista: "vei-custos", em: null, nota: null, colab: null, tipo: null, ...extra });
  const lista = async (extra: Partial<RecorteLista> = {}, c = ctx()): Promise<any> => servidor.listaDoNumero(c, recorte(extra), null);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    custo = await import("@/lib/relatorios-operacional/veiculos-custo-server");
    servidor = await import("@/lib/relatorios-operacional/servidor");
    vei = await import("@/lib/relatorios-operacional/veiculos-server");

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" }, { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" }] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "ua@ficticio.test", senha: "x" }, { id: "uZ", empresaId: "e2", nome: "Zeca", email: "uz@ficticio.test", senha: "x" }] });
    await prisma.veiculo.createMany({ data: [
      { id: "v1", empresaId: "e1", placa: "FIC1A01", marca: "Fiat", modelo: "Fiorino" }, { id: "v2", empresaId: "e1", placa: "FIC1A02", modelo: "Strada" }, { id: "v3", empresaId: "e1", placa: "FIC1A03", modelo: "Kangoo" },
      { id: "vZ", empresaId: "e2", placa: "FIC1A01", modelo: "Outro" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tJ", empresaId: "e1", nome: "João Fictício", cpf: "1", telefone: "1", veiculoId: "v1" }, { id: "tC", empresaId: "e1", nome: "Carlos Fictício", cpf: "2", telefone: "1" }, { id: "tZ", empresaId: "e2", nome: "Zeca Outra", cpf: "3", telefone: "1", veiculoId: "vZ" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "1" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", criadoPorId: "uA", descricao: "Serviço" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita", tecnicoId: "tJ", veiculoId: "v2", dataAgendada: hora("10") } });
    await prisma.checklistTemplate.createMany({ data: [{ id: "ck1", empresaId: "e1", nome: "Diário" }] });
    // No dia 15, o Carlos começou no v2 e trocou para o v3 às 13 h
    const check = (id: string, colaboradorId: string, veiculoId: string, criadoEm: Date, extra = {}) => prisma.checklistPreenchido.create({ data: { id, empresaId: "e1", templateId: "ck1", colaboradorId, veiculoId, criadoEm, ...extra } });
    await check("k1", "tC", "v2", hora("15", "07:00")); await check("k2", "tC", "v3", hora("15", "13:00")); await check("k3", "tC", "v1", hora("15", "08:00"), { inativadoEm: hora("15", "09:00") });

    let n = 0;
    const conta = (id: string, valorTotal: number, comp: Date | null, extra: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: `CP-${++n}`, fornecedor: "Fornecedor", descricao: "Conta", valorTotal, saldoRestante: valorTotal, dataVencimento: civil("28"), dataCompetencia: comp, status: "PENDENTE", ...extra } });
    // Documentos: o seguro renovado aponta para a conta nova; a parcela de antes só tem a placa na descrição
    await conta("cSeg", 300.1, civil("05")); await conta("cSegAntes", 290.05, civil("03"), { descricao: "Seguro · veículo FIC1A01 (venc. 05/12/2026)" }); await conta("cMulta", 195.23, null, { descricao: "Multa · veículo FIC1A02" });
    await conta("cDocNov", 999, civil("30", "11")); await conta("cDocCanc", 777, civil("08"), { status: "CANCELADO" });
    await conta("cPlacaZ", 55, civil("08"), { descricao: "IPVA · veículo ZZZ9Z99" }); // não é da frota
    for (const [id, veiculoId, contaPagarId] of [["d1", "v1", "cSeg"], ["d2", "v2", "cMulta"], ["d3", "v1", "cDocNov"], ["d4", "v1", "cDocCanc"]]) await prisma.veiculoDocumento.create({ data: { id, veiculoId, tipo: "SEGURO", nome: "Seguro", contaPagarId } });
    // Manutenções: uma com conta, uma sem e uma com a conta cancelada
    await conta("cOleo", 420.7, civil("12")); await conta("cManCanc", 80, civil("12"), { status: "CANCELADO" });
    for (const [id, veiculoId, valor, contaPagarId] of [["m1", "v3", 420.7, "cOleo"], ["m2", "v3", 60, null], ["m3", "v1", 80, "cManCanc"]] as const) await prisma.veiculoManutencao.create({ data: { id, veiculoId, descricao: "Troca", custo: valor, dataRealizacao: civil("12"), contaPagarId } });
    // Despesas de campo: o reembolso junta duas; as do cartão têm a conta própria
    await conta("cReemb", 150, civil("20"), { descricao: "Reembolso" }); await conta("cC1", 200.33, civil("10")); await conta("cC2", 90, civil("15")); await conta("cC3", 40, civil("15")); await conta("cC4", 12.5, civil("16")); await conta("cAlmoco", 33, civil("16"));
    const desp = (id: string, tecnicoId: string, categoria: string, valor: number, d: string, extra: Record<string, unknown> = {}) => prisma.despesaCampo.create({ data: { id, empresaId: "e1", tecnicoId, usuarioId: "uA", categoria, valor, data: civil(d), pagamento: "EMPRESA", status: "APROVADA", clientId: id, ...extra } });
    await desp("g1", "tJ", "COMBUSTIVEL", 100, "18", { pagamento: "PROPRIO", reembolsoContaId: "cReemb" }); // sem checklist: o padrão dele, v1
    await desp("g2", "tJ", "ALIMENTACAO", 50, "18", { pagamento: "PROPRIO", reembolsoContaId: "cReemb" }); // não é do veículo
    await desp("g3", "tJ", "COMBUSTIVEL", 200.33, "10", { contaPagarId: "cC1", atividadeId: "a1", ordemServicoId: "os1" }); // o da atividade, v2
    await desp("g4", "tC", "COMBUSTIVEL", 90, "15", { contaPagarId: "cC2", lancadaEm: hora("15", "10:00") }); // antes da troca, v2
    await desp("g5", "tC", "PEDAGIO", 40, "15", { contaPagarId: "cC3", lancadaEm: hora("15", "16:00") }); // depois da troca, v3
    await desp("g6", "tC", "ESTACIONAMENTO", 12.5, "16", { contaPagarId: "cC4" }); // sem checklist e sem padrão
    await desp("g7", "tC", "ALIMENTACAO", 33, "16", { contaPagarId: "cAlmoco" });
    await desp("g8", "tC", "COMBUSTIVEL", 71.4, "17", { status: "PENDENTE" }); await desp("g9", "tC", "COMBUSTIVEL", 500, "17", { status: "RECUSADA" });
    await prisma.contaPagar.create({ data: { id: "cZ", empresaId: "e2", numero: "CP-1", fornecedor: "x", descricao: "Seguro · veículo FIC1A01", valorTotal: 1000, saldoRestante: 1000, dataVencimento: civil("10"), dataCompetencia: civil("10"), status: "PENDENTE" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("cada veículo com a sua conta, e o total é o das contas a pagar da frota", async () => {
    const p = (await custo.painelCustos(ctx(), new Map([["v1", 1000], ["v2", null]])))!;
    expect(p.veiculos.map((v) => [v.placa, v.modelo, v.grupos, v.total, v.porKm])).toEqual([
      ["FIC1A01", "Fiat Fiorino", { combustivel: 100, pedagio: 0, manutencao: 0, documentos: 590.15 }, 690.15, 0.69],
      ["FIC1A02", "Strada", { combustivel: 290.33, pedagio: 0, manutencao: 0, documentos: 195.23 }, 485.56, null],
      ["FIC1A03", "Kangoo", { combustivel: 0, pedagio: 40, manutencao: 420.7, documentos: 0 }, 460.7, null],
      ["Sem veículo", "", { combustivel: 0, pedagio: 12.5, manutencao: 0, documentos: 0 }, 12.5, null],
    ]);
    // Refeito por fora: as contas inteiras da frota, e do reembolso só o combustível
    const contas = await prisma.contaPagar.findMany({ where: { id: { in: ["cSeg", "cSegAntes", "cMulta", "cOleo", "cC1", "cC2", "cC3", "cC4"] } } });
    expect(cent(p.total)).toBe(contas.reduce((s: number, c: any) => s + cent(Number(c.valorTotal)), 0) + cent(100));
    expect(cent(p.total)).toBe(p.veiculos.reduce((s, v) => s + cent(v.total), 0));
    expect([p.aprovar, p.semConta]).toEqual([{ quantas: 1, valor: 71.4 }, { quantas: 2, valor: 140 }]);
  });

  it("o veículo gravado na despesa vale mais que o da atividade, o do checklist e o padrão", async () => {
    const placas = async () => Object.fromEntries((await lista()).linhas.map((l: any) => [l.id, l.placa]));
    expect(await placas()).toMatchObject({ g1: "FIC1A01", g3: "FIC1A02", g4: "FIC1A02" });
    const gravar = (veiculoId: string | null) => prisma.despesaCampo.updateMany({ where: { id: { in: ["g1", "g3", "g4"] } }, data: { veiculoId } });
    await gravar("v3");
    try { expect(await placas()).toMatchObject({ g1: "FIC1A03", g3: "FIC1A03", g4: "FIC1A03" }); } finally { await gravar(null); }
  });

  it("todo valor é o total da lista que ele abre", async () => {
    const p = (await custo.painelCustos(ctx(), null))!;
    const todos = await lista();
    expect(todos.valor).toBe(p.total);
    expect(new Set(todos.linhas.map((l: any) => l.id)).size).toBe(todos.total);
    for (const v of p.veiculos) {
      const doVeiculo = await lista({ veiculo: v.id ?? "sem" });
      expect([doVeiculo.valor, doVeiculo.linhas.every((l: any) => l.placa === v.placa)], v.placa).toEqual([v.total, true]);
      for (const [cat, valor] of Object.entries(v.grupos)) expect((await lista({ veiculo: v.id ?? "sem", cat })).valor, `${v.placa} ${cat}`).toBe(valor);
    }
    const paginada: any = await servidor.listaDoNumero(ctx(), recorte(), { pagina: 1, porPagina: 2 });
    expect([paginada.linhas.length, paginada.total, paginada.valor]).toEqual([2, todos.total, p.total]);
  });

  it("o veículo gravado na despesa vale mais que o da atividade; por aprovar, aparece no filtro do veículo", async () => {
    await prisma.despesaCampo.update({ where: { id: "g3" }, data: { veiculoId: "v3" } }); await prisma.despesaCampo.update({ where: { id: "g8" }, data: { veiculoId: "v3" } });
    const p = (await custo.painelCustos(ctx({ ...DEZEMBRO, veiculoId: "v3" }), null))!;
    expect([p.grupos.combustivel, p.aprovar, p.veiculos[0].consumo]).toEqual([200.33, { quantas: 1, valor: 71.4 }, null]);
    expect((await custo.painelCustos(ctx({ ...DEZEMBRO, veiculoId: "v2" }), null))!.aprovar.quantas).toBe(0);
    await prisma.despesaCampo.updateMany({ where: { id: { in: ["g3", "g8"] } }, data: { veiculoId: null } });
  });

  it("km por litro: só entre dois abastecimentos aprovados com litros e hodômetro, na tela, na lista e na planilha", async () => {
    await prisma.veiculo.createMany({ data: ["v4", "v5"].map((id, i) => ({ id, empresaId: "e1", placa: `FIC2B0${i}`, modelo: "Strada" })) });
    const ler = async (v: string, d: string, km: number, mes = "12") => { const criadoEm = new Date(`2026-${mes}-${d}T07:00:00-03:00`), id = `h-${v}-${mes}${d}`;
      await prisma.checklistPreenchido.create({ data: { id, empresaId: "e1", templateId: "ck1", colaboradorId: "tC", veiculoId: v, criadoEm } });
      await prisma.veiculoHodometro.create({ data: { empresaId: "e1", veiculoId: v, checklistId: id, dia: civil(d, mes), quilometragem: km, lidoEm: criadoEm } }); };
    const abastecer = async (v: string, d: string, litros: number | null, extra: Record<string, unknown> = {}, mes = "12") => { const id = `ab-${v}-${mes}${d}-${litros}`;
      await prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: id, fornecedor: "Posto", descricao: "Combustível", valorTotal: 100, saldoRestante: 100, dataVencimento: civil(d, mes), dataCompetencia: civil(d, mes), status: "PENDENTE" } });
      await prisma.despesaCampo.create({ data: { id, empresaId: "e1", tecnicoId: "tC", usuarioId: "uA", categoria: "COMBUSTIVEL", valor: 100, data: civil(d, mes), pagamento: "EMPRESA", status: "APROVADA", clientId: id, veiculoId: v, litros, contaPagarId: id, ...extra } }); };
    // v4: o de novembro abre o primeiro trecho. 1.000 → 1.400 km com 40 L (um deles espera aprovação) e 1.400 → 1.700 com 25 L. O recusado não conta
    await ler("v4", "28", 1000, "11"); await ler("v4", "05", 1400); await ler("v4", "10", 1700); await ler("v4", "12", 1750);
    await abastecer("v4", "28", 30, {}, "11"); await abastecer("v4", "05", 15); await abastecer("v4", "05", 25, { status: "PENDENTE", contaPagarId: null }); await abastecer("v4", "10", 25); await abastecer("v4", "11", 9, { status: "RECUSADA" });
    // v5: um só com tudo, um sem litros, um sem hodômetro
    await ler("v5", "02", 500); await ler("v5", "05", 800); await abastecer("v5", "02", 20); await abastecer("v5", "05", null); await abastecer("v5", "09", 30);
    // O que espera aprovação interrompe os dois trechos: o número só sai depois da decisão
    expect((await custo.painelCustos(ctx(), null))!.veiculos.find((v) => v.id === "v4")!.consumo).toBeNull();
    await prisma.despesaCampo.update({ where: { id: "ab-v4-1205-25" }, data: { status: "APROVADA", contaPagarId: "ab-v4-1205-25" } });
    const p = (await custo.painelCustos(ctx(), null))!, de = (id: string) => p.veiculos.find((v) => v.id === id)!.consumo;
    expect(de("v4")).toEqual({ kmPorLitro: 10.8, km: 700, litros: 65, trechos: 2 });
    expect(de("v5")).toBeNull();
    const l = await lista({ veiculo: "v5", cat: "combustivel" });
    expect(l.linhas.map((x: any) => [x.dia, x.litros, x.hodometro])).toEqual([["2026-12-09", 30, null], ["2026-12-05", null, 800], ["2026-12-02", 20, 500]]);
    expect((await lista({ veiculo: "v5" })).linhas[0]).not.toHaveProperty("litros");
    const { secoesVeiculos } = await import("@/lib/relatorios-operacional/tabelas");
    const s = secoesVeiculos(await vei.painelVeiculosDaTela(ctx(), true)).find((x) => x.titulo === "Custo por veículo")!;
    expect([s.colunas.at(-1)!.titulo, s.linhas.find((x) => x.celulas[0] === "FIC2B00")!.celulas.at(-1), s.linhas.find((x) => x.celulas[0] === "FIC2B01")!.celulas.at(-1)]).toEqual(["Km por litro", 10.8, ""]);
    expect(s.linhas.every((x) => x.celulas.length === s.colunas.length)).toBe(true);
  });

  it("os filtros: o veículo, o mês e o colaborador; a outra empresa só vê o que é dela", async () => {
    expect((await custo.painelCustos(ctx({ ...DEZEMBRO, veiculoId: "v3" }), null))!.veiculos.map((v) => [v.placa, v.total])).toEqual([["FIC1A03", 460.7]]);
    expect((await custo.painelCustos(ctx({ mes: "2026-11", veiculoId: "v1" }), null))!.total).toBe(999);
    expect(await custo.painelCustos(ctx({ ...DEZEMBRO, tecnicoId: "tC" }), null)).toBeNull();
    const outra = (await custo.painelCustos(ctx(DEZEMBRO, usuario({ empresaId: "e2" })), null))!;
    expect(outra.veiculos.map((v) => [v.id, v.total])).toEqual([["vZ", 1000]]);
    expect((await lista({ veiculo: "vZ" })).total).toBe(0);
  });

  it("só para quem vê o Financeiro, na tela, na lista e no Exportar", async () => {
    expect((await vei.painelVeiculosDaTela(ctx(), true)).custos!.total).toBeGreaterThan(0);
    expect((await vei.painelVeiculosDaTela(ctx(), false)).custos).toBeNull();
    const { GET } = await import("@/app/api/relatorios/operacional/route");
    const csv = async (q: string) => { const r = await GET(new NextRequest(`http://localhost/api/relatorios/operacional?mes=2026-12&formato=csv&${q}`)); return [r.status, Buffer.from(await r.arrayBuffer()).toString("utf8")] as const; };
    const logar = (extra: Record<string, string[]>) => { sessao.atual = { user: { id: "uA", name: "Ana", email: "ua@ficticio.test", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ relatorios: ["visualizar", "exportar"], veiculos: ["visualizar"], ...extra } as any) } }; };
    logar({ financeiro: ["visualizar"] });
    const [, aba] = await csv("aba=veiculos");
    expect(aba).toContain("Custo por veículo");
    expect(aba).toContain("Fora do custo, sem conta a pagar");
    expect((await csv("aba=veiculos&lista=vei-custos&veiculo=v3"))[1]).toContain("420,7");
    logar({});
    expect((await csv("aba=veiculos"))[1]).not.toContain("Custo por veículo");
    expect((await csv("aba=veiculos&lista=vei-custos"))[0]).toBe(403);
  });
});
