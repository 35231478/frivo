/**
 * Decisão D14 (auditoria 05/12, O7) com o Prisma real num PostgreSQL real. Dados fictícios.
 *  - a lista /contratos (a página de verdade): contagem de ativos (Ativo e Em renovação; Suspenso fora), valor dos
 *    cards sobre o mesmo conjunto, card "Vencidos", destaque "Vencido" na linha e o filtro status=VENCIDO;
 *  - a rota da ação em massa ("selecionar todos que batem no filtro"): o mesmo filtro, com permissão e multiempresa;
 *  - o painel inicial (bloco Comercial): os mesmos números da lista;
 *  - ler a lista não muda o status de nenhum contrato (o fim da vigência não encerra nada).
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/decisoes-contratos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";
import { permissoesTotais } from "@/lib/permissoes";
import { hojeDiaCivil } from "@/lib/fuso";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

/** As props que a página entrega à lista (o elemento ContratosListaClient dentro do provedor da seleção). */
async function abrirLista(sp: Record<string, string> = {}) {
  const { default: Pagina } = await import("@/app/(dashboard)/contratos/page");
  const { ContratosListaClient } = await import("@/components/contratos/contratos-lista-client");
  const el: any = await Pagina({ searchParams: Promise.resolve(sp) });
  const filhos = [el.props.children].flat(3);
  const lista = filhos.find((f: any) => f?.type === ContratosListaClient);
  if (!lista) throw new Error("A página não entregou a lista de contratos");
  return lista.props as {
    contratos: { id: string; status: string; vencido: boolean; vencendo: boolean }[];
    total: number; somaMensalFiltrada: number; somaAnualFiltrada: number;
    resumo: { ativos: number; valorMensalTotal: number; valorAnualTotal: number; vencendo: number; vencidos: number };
  };
}

describe.skipIf(!URL_PG)("D14: contratos vencidos e ativos (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_dec_contratos");
  let prisma: any;
  const hoje = hojeDiaCivil();
  const ontem = hojeDiaCivil(new Date(), -1);
  const haUmAno = hojeDiaCivil(new Date(), -365);
  const em90 = hojeDiaCivil(new Date(), 90);

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Admin Dois", email: "a2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Vizinha", cpfCnpj: "99888777000166" },
    ] });
    const ct = (id: string, empresaId: string, status: string, dataFim: Date | null, valorMensal = 1000, periodicidade = "MENSAL") => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA",
      status, valorMensal, periodicidade, dataInicio: haUmAno, dataFim,
    });
    await prisma.contrato.createMany({ data: [
      ct("ct-ativo-vencido", "e1", "ATIVO", ontem, 1000),
      ct("ct-renov-vencido", "e1", "EM_RENOVACAO", ontem, 600),
      ct("ct-ativo-hoje", "e1", "ATIVO", hoje, 500),            // último dia: ainda vigente
      ct("ct-ativo-sem-fim", "e1", "ATIVO", null, 900, "TRIMESTRAL"), // R$ 900 por trimestre = R$ 300/mês
      ct("ct-ativo-futuro", "e1", "ATIVO", em90, 200),
      ct("ct-suspenso-vencido", "e1", "SUSPENSO", ontem, 7000),
      ct("ct-cancelado-vencido", "e1", "CANCELADO", ontem, 7000),
      ct("ct-encerrado-vencido", "e1", "ENCERRADO", ontem, 7000),
      ct("ct-aguardando-vencido", "e1", "AGUARDANDO_ASSINATURA", ontem, 7000),
      // a vizinha: um vencido que nunca pode aparecer para a e1
      ct("ct-b-vencido", "e2", "ATIVO", ontem, 4000),
    ] });
  }, 180_000);
  afterAll(() => banco.descer());

  it("cards: ativos = Ativo + Em renovação (Suspenso fora); valor mensal e anual só do que está cobrando", async () => {
    logarComo(sessao);
    const { resumo } = await abrirLista();
    expect(resumo.ativos).toBe(5); // 4 Ativo + 1 Em renovação
    // 500 + 300 (trimestral 900/3) + 200 = 1000 por mês; os dois vencidos (1000 + 600) não cobram mais e ficam à parte
    expect(resumo.valorMensalTotal).toBe(1000);
    expect(resumo.valorAnualTotal).toBe(12000);
  });

  it("total por ano da lista: dos valores cheios, e não do mês arredondado vezes 12", async () => {
    logarComo(sessao);
    await prisma.contrato.update({ where: { id: "ct-ativo-sem-fim" }, data: { valorMensal: 1000 } });
    const p = await abrirLista({ status: "ATIVO" });
    await prisma.contrato.update({ where: { id: "ct-ativo-sem-fim" }, data: { valorMensal: 900 } });
    // Ativos: 1.000 + 500 + 200 por mês, e 1.000 por trimestre: 2.033,33 por mês; 1.700 × 12 + 4.000 = 24.400,00 por ano (e não 24.399,96)
    expect([p.somaMensalFiltrada, p.somaAnualFiltrada]).toEqual([2033.33, 24400]);
    // No quadro, sem o vencido (1.000 por mês): 24.400 - 12.000
    expect(p.resumo.valorAnualTotal).toBe(12400);
  });

  it("card Vencidos: só Ativo e Em renovação com o fim antes de hoje; o último dia ainda não conta", async () => {
    logarComo(sessao);
    const { resumo, contratos } = await abrirLista({ cancelados: "1" });
    expect(resumo.vencidos).toBe(2);
    const vencidos = contratos.filter((c) => c.vencido).map((c) => c.id).sort();
    expect(vencidos).toEqual(["ct-ativo-vencido", "ct-renov-vencido"]);
    // Suspenso, Cancelado, Encerrado e Aguardando assinatura com fim passado: sem o destaque "Vencido"
    for (const id of ["ct-suspenso-vencido", "ct-cancelado-vencido", "ct-encerrado-vencido", "ct-aguardando-vencido", "ct-ativo-hoje"]) {
      expect(contratos.find((c) => c.id === id)?.vencido, id).toBe(false);
    }
    // o contrato vencido continua com o status que tinha (aparece como Ativo / Em renovação na base)
    expect(contratos.find((c) => c.id === "ct-ativo-vencido")?.status).toBe("ATIVO");
  });

  it("filtro status=VENCIDO da lista: os mesmos dois contratos, nunca os da vizinha", async () => {
    logarComo(sessao);
    const { contratos, total } = await abrirLista({ status: "VENCIDO" });
    expect(total).toBe(2);
    expect(contratos.map((c) => c.id).sort()).toEqual(["ct-ativo-vencido", "ct-renov-vencido"]);
    expect(contratos.every((c) => c.vencido)).toBe(true);
  });

  it("rota da ação em massa (ids do filtro Vencido): mesma regra, só a empresa da sessão", async () => {
    logarComo(sessao);
    const r = await chamarRota("acoes-massa", "POST", { entidade: "contratos", acao: "ids-do-filtro", filtro: "status=VENCIDO" });
    expect(r.status).toBe(200);
    expect(r.json.total).toBe(2);
    expect([...r.json.ids].sort()).toEqual(["ct-ativo-vencido", "ct-renov-vencido"]);

    logarComo(sessao, { id: "uB", empresaId: "e2" });
    const b = await chamarRota("acoes-massa", "POST", { entidade: "contratos", acao: "ids-do-filtro", filtro: "status=VENCIDO" });
    expect(b.status).toBe(200);
    expect(b.json.ids).toEqual(["ct-b-vencido"]);
  });

  it("sem Contratos › visualizar a rota recusa (403)", async () => {
    const p = permissoesTotais(); p.contratos.visualizar = false;
    logarComo(sessao, { permissoes: p, role: "OPERADOR" });
    const r = await chamarRota("acoes-massa", "POST", { entidade: "contratos", acao: "ids-do-filtro", filtro: "status=VENCIDO" });
    expect(r.status).toBe(403);
  });

  it("painel inicial (bloco Comercial): os mesmos números da lista, por empresa", async () => {
    const { dadosComercial } = await import("@/lib/dashboard/dados");
    const d1 = await dadosComercial("e1", { contratos: true, orcamentos: false });
    expect(d1.contratosAtivos).toBe(5);
    expect(d1.contratosVencidos).toBe(2);
    const d2 = await dadosComercial("e2", { contratos: true, orcamentos: false });
    expect(d2.contratosAtivos).toBe(1);
    expect(d2.contratosVencidos).toBe(1);
    // sem ver Contratos, o painel nem consulta
    const sem = await dadosComercial("e1", { contratos: false, orcamentos: false });
    expect(sem.contratosAtivos).toBeNull();
    expect(sem.contratosVencidos).toBeNull();
  });

  it("abrir a lista e o painel não muda o status de nenhum contrato", async () => {
    const antes = await prisma.contrato.findMany({ select: { id: true, status: true, dataFim: true, atualizadoEm: true }, orderBy: { id: "asc" } });
    logarComo(sessao);
    await abrirLista();
    await abrirLista({ status: "VENCIDO" });
    const { dadosComercial } = await import("@/lib/dashboard/dados");
    await dadosComercial("e1", { contratos: true, orcamentos: false });
    const depois = await prisma.contrato.findMany({ select: { id: true, status: true, dataFim: true, atualizadoEm: true }, orderBy: { id: "asc" } });
    expect(depois).toEqual(antes);
  });
});
