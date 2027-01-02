/**
 * A PRIMEIRA PREVENTIVA DEPOIS DA OBRA (Pacote BR), com PostgreSQL real e as rotas de verdade: o orçamento aprovado vira
 * obra, a OS sai depois dela e se liga a ela, a entrega avisa da OS ainda aberta, o equipamento da OS entra na obra e, com a
 * obra entregue, o plano sugere a primeira preventiva um período depois da entrega. Dados fictícios.
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/obra-entregue-primeira-preventiva-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";
import { chaveHojeBR } from "@/lib/fuso";
import { primeiraPreventiva } from "@/lib/pmoc-cronograma";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const banco = bancoDeTeste("teste_obra_preventiva");
const iso = (d: Date) => d.toISOString().slice(0, 10);

describe.skipIf(!URL_PG)("da obra à primeira preventiva (PostgreSQL real)", () => {
  let prisma: any, obra: any, os: any;
  const rota = async (caminho: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) => {
    const mod: any = await import(/* @vite-ignore */ `@/app/api/${caminho}/route`);
    const r: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, ...(corpo !== undefined && { body: JSON.stringify(corpo) }) }), { params: Promise.resolve(params) });
    return { status: r.status, json: await r.json().catch(() => null) as any };
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    logarComo(sessao);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Loja Fictícia", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Preventiva" } });
    await prisma.equipamento.createMany({ data: ["novo", "antigo"].map((id) => ({ id, empresaId: "e1", unidadeId: "u1", nome: id, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Gélida", modelo: "G1" })) });
    await prisma.orcamento.create({ data: { id: "o1", empresaId: "e1", clienteId: "c1", unidadeId: "u1", codigo: "ORC-1", nome: "Instalação", criadoPorId: "uAdmin", status: "APROVADO", tokenPublico: "tk-1", totalGeral: 900, totalServicos: 900,
      servicos: { create: [{ descricao: "Instalação de split", quantidade: 1, valorUnitario: 900, valorTotal: 900, equipamentoIds: ["novo"] }] } } });
  }, 180_000);
  afterAll(() => banco.descer());

  it("a OS gerada depois da obra se liga a ela e leva o equipamento da linha", async () => {
    const r = await rota("projetos", "POST", {}, { titulo: "Instalação da loja (fictícia)", clienteId: "c1", unidadeId: "u1", valorFechado: 900, orcamentoId: "o1" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    obra = await prisma.projeto.findUnique({ where: { id: r.json.id } });
    expect([obra.situacao, r.json.os]).toEqual(["APROVADO", undefined]);
    const [{ gerarOsDoOrcamento }, { resolverTecnicos }] = await Promise.all([import("@/lib/orcamentos/gerar-os-server"), import("@/lib/atividade-tecnicos")]);
    const tecnicos = await resolverTecnicos("e1", { tecnicoIds: [], responsavelId: null, equipeId: null }, null, { exigir: false });
    const g: any = await gerarOsDoOrcamento({ empresaId: "e1", usuarioId: "uAdmin", orcamentoId: "o1", execucao: { titulo: "Instalação", tipoOsId: null, prazoExecucaoDias: null, dataAgendada: null, semHorario: false, duracaoMin: null, tecnicos: tecnicos as any, veiculoId: null } });
    expect([g.tipo, g.os.obra]).toEqual(["criada", obra.numero]);
    os = g.os;
    expect((await prisma.atividadeEquipamento.findMany({ where: { atividade: { ordemServicoId: os.id } } })).map((e: any) => e.equipamentoId)).toEqual(["novo"]);
  });

  it("a entrega avisa da OS aberta, recebe o equipamento dela e conclui mesmo assim", async () => {
    await prisma.projeto.update({ where: { id: obra.id }, data: { situacao: "EM_EXECUCAO" } });
    const e = await rota("projetos/[id]/entrega", "GET", { id: obra.id });
    expect(e.json.osAbertas).toMatchObject({ total: 1, lista: [{ id: os.id, numero: os.numero }] });
    expect(e.json.doCampo.map((x: any) => x.id)).toEqual(["novo"]);
    expect((await rota("projetos/[id]/entrega/equipamentos", "POST", { id: obra.id }, { vincular: ["novo"], linhas: [] })).status).toBe(201);
    expect((await rota("projetos/[id]/entrega/entregar", "POST", { id: obra.id }, { garantiaMeses: 12 })).status).toBe(200);
    obra = await prisma.projeto.findUnique({ where: { id: obra.id } });
    expect([obra.situacao, iso(obra.dataEntrega)]).toEqual(["ENTREGUE", chaveHojeBR()]);
  });

  it("o plano do equipamento entregue sugere a primeira preventiva um período depois; com um aparelho antigo junto, não", async () => {
    const plano = (nome: string, ids: string[]) => prisma.pmoc.create({ data: { empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome, status: "RASCUNHO", rtNome: "Eng. Fictícia", rtCrea: "SP-1", artNumero: "1",
      dataInicio: new Date(`${chaveHojeBR()}T00:00:00Z`), dataExpiracao: new Date(`${chaveHojeBR(364)}T00:00:00Z`), equipamentos: { create: ids.map((equipamentoId) => ({ equipamentoId })) } } });
    const daObra = await plano("Plano da obra", ["novo"]), misto = await plano("Plano misto", ["novo", "antigo"]);
    const entrega = (await rota("pmocs/[id]/cronograma", "GET", { id: daObra.id })).json.entrega;
    expect(entrega).toEqual({ dia: iso(obra.dataEntrega), obra: obra.numero });
    expect((await rota("pmocs/[id]/cronograma", "GET", { id: misto.id })).json.entrega).toBeNull();

    // Trimestral: a visita sai três meses depois da entrega, e não no dia seguinte a ela
    const s = primeiraPreventiva(entrega, 3, chaveHojeBR())!;
    const [a, m, d] = entrega.dia.split("-").map(Number), esperado = new Date(Date.UTC(a, m - 1 + 3, Math.min(d, 28)));
    expect(s).toEqual({ dataInicio: iso(esperado), diaExecucao: Math.min(d, 28) });
    const item = await rota("pmocs/[id]/cronograma", "POST", { id: daObra.id }, { tipoOsId: "to1", intervaloMeses: 3, fimSemana: "MANTER", ...s });
    expect(item.status, JSON.stringify(item.json)).toBe(201);
    const pub = await rota("pmocs/[id]", "PUT", { id: daObra.id }, { nome: "Plano da obra", clienteId: "c1", unidadeId: "u1", dataInicio: chaveHojeBR(), dataExpiracao: chaveHojeBR(364), rtNome: "Eng. Fictícia", rtCrea: "SP-1", artNumero: "1", status: "PUBLICADO" });
    expect(pub.status, JSON.stringify(pub.json)).toBe(200);
    const visitas = await prisma.atividadeOs.findMany({ where: { ordemServico: { pmocExecucoes: { some: { pmocId: daObra.id } } } }, orderBy: { dataAgendada: "asc" }, select: { dataAgendada: true } });
    expect(visitas.length).toBeGreaterThan(0);
    expect(iso(visitas[0].dataAgendada)).toBe(s.dataInicio);
  });
});
