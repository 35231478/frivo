/**
 * GER-05 (proposta 5.4 aprovada) com o Prisma real num PostgreSQL real. Dados fictícios.
 *  - a rota própria dos prazos de aviso (GET, PUT, validação, permissão) e a tela geral de Configurações, que não
 *    sobrescreve os campos;
 *  - cada empresa com os seus dias: a lista de equipamentos (filtro e resumo "Garantia vencendo"), a OS, o painel
 *    inicial (garantia e fora da faixa), os alertas da obra e a ficha do cliente (garantia da obra);
 *  - a empresa sem configuração fica com o padrão de fábrica (30 dias cada).
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/prazos-aviso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";
import { montarPermissoes } from "@/lib/permissoes";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { PRAZOS_AVISO_PADRAO } from "@/lib/prazos-aviso";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

/** As props que a página entrega à lista de equipamentos */
async function abrirListaEquipamentos(sp: Record<string, string> = {}) {
  const { default: Pagina } = await import("@/app/(dashboard)/equipamentos/page");
  const { EquipamentosListaClient } = await import("@/app/(dashboard)/equipamentos/equipamentos-lista-client");
  const el: any = await Pagina({ searchParams: Promise.resolve(sp) });
  const lista = [el.props.children].flat(3).find((f: any) => f?.type === EquipamentosListaClient);
  if (!lista) throw new Error("A página não entregou a lista de equipamentos");
  return lista.props as { itens: { id: string }[]; total: number; filtros: { avisoGarantiaDias?: number }; resumo: { vencendo: number } };
}

describe.skipIf(!URL_PG)("GER-05: prazos de aviso da empresa (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_prazos_aviso");
  let prisma: any;
  const agora = new Date();
  const dia = (n: number) => hojeDiaCivil(agora, n);

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uVe", empresaId: "e1", nome: "Só vê", email: "v1@ficticio.test", senha: "x", role: "OPERADOR" },
      { id: "uB", empresaId: "e2", nome: "Admin Dois", email: "a2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    // e1 sem linha de configuração (o padrão de fábrica); e2 com os seus dias
    await prisma.configuracao.create({ data: { empresaId: "e2", garantiaEquipamentoAvisoDias: 60, foraDaFaixaDias: 7, garantiaObraAvisoDias: 90 } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Vizinha", cpfCnpj: "99888777000166" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Matriz" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" },
      { id: "t2", empresaId: "e2", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" },
    ] });
    const eq = (id: string, empresaId: string, fim: number) => ({
      id, empresaId, unidadeId: empresaId === "e1" ? "un1" : "un2", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: empresaId === "e1" ? "t1" : "t2",
      marca: "Marca Fictícia", modelo: "M1", nome: id, garantiaAte: dia(fim),
    });
    await prisma.equipamento.createMany({ data: [eq("g20", "e1", 20), eq("g45", "e1", 45), eq("h20", "e2", 20), eq("h45", "e2", 45)] });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "i2", empresaId: "e2", tipoEquipamentoId: "t2", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi", ordem: 1 },
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "os2", empresaId: "e2", numero: "OS-1", clienteId: "c2", unidadeId: "un2", criadoPorId: "uB", descricao: "Preventiva" },
    ] });
    await prisma.atividadeOs.create({ data: { id: "a2", empresaId: "e2", ordemServicoId: "os2", titulo: "Preventiva", dataAgendada: dia(0) } });
    await prisma.atividadeEquipamento.createMany({ data: [{ atividadeId: "a2", equipamentoId: "h20" }, { atividadeId: "a2", equipamentoId: "h45" }] });
    // Fora da faixa: uma de 3 dias (h20) e outra de 10 dias (h45); com 7 dias, só a primeira conta
    const resp = (id: string, equipamentoId: string, diasAtras: number) => ({
      id, empresaId: "e2", atividadeId: "a2", equipamentoId, itemId: "i2", textoItem: "Pressão de sucção", valor: 50, unidade: "psi",
      faixaMin: 115, faixaMax: 140, foraDaFaixa: true, respondidoEm: new Date(agora.getTime() - diasAtras * 86_400_000),
    });
    await prisma.checklistResposta.createMany({ data: [resp("r1", "h20", 3), resp("r2", "h45", 10)] });
    // Obras entregues há 12 meses menos 60 dias, garantia de 12 meses: o fim da garantia fica daqui a uns 60 dias
    const entrega = new Date(`${chaveDiaCivil(dia(60 - 365))}T12:00:00Z`);
    const obra = (id: string, empresaId: string) => ({
      id, empresaId, numero: id.toUpperCase(), titulo: `Obra ${id} (fictícia)`, clienteId: empresaId === "e1" ? "c1" : "c2",
      situacao: "ENTREGUE", dataInicio: dia(-500), dataFim: dia(-310), dataEntrega: entrega, garantiaMeses: 12,
    });
    await prisma.projeto.createMany({ data: [obra("ob1", "e1"), obra("ob2", "e2")] });
  }, 180_000);
  afterAll(() => banco.descer());

  describe("a rota própria e a tela geral de Configurações", () => {
    it("sem configuração: o padrão de fábrica; o PUT grava só o que veio e a PUT geral não sobrescreve", async () => {
      logarComo(sessao);
      expect((await chamarRota("configuracoes/prazos-aviso", "GET")).json).toEqual(PRAZOS_AVISO_PADRAO);
      const r = await chamarRota("configuracoes/prazos-aviso", "PUT", { garantiaEquipamento: 45 });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json).toEqual({ garantiaEquipamento: 45, foraDaFaixa: 30, garantiaObra: 30 });
      expect((await chamarRota("configuracoes/prazos-aviso", "PUT", { foraDaFaixa: 14, garantiaObra: 0 })).json)
        .toEqual({ garantiaEquipamento: 45, foraDaFaixa: 14, garantiaObra: 0 });

      const geral = await import("@/app/api/configuracoes/route");
      const lida = await (await geral.GET()).json();
      const req = new NextRequest("http://localhost/api/configuracoes", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...lida, garantiaEquipamentoAvisoDias: 1, foraDaFaixaDias: 2, garantiaObraAvisoDias: 3 }),
      });
      const rg = await geral.PUT(req);
      expect(rg.status, JSON.stringify(await rg.clone().json())).toBe(200);
      expect(await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { garantiaEquipamentoAvisoDias: true, foraDaFaixaDias: true, garantiaObraAvisoDias: true } }))
        .toEqual({ garantiaEquipamentoAvisoDias: 45, foraDaFaixaDias: 14, garantiaObraAvisoDias: 0 });
    });

    it("recusa o inválido sem gravar nada; só quem gerencia Configurações grava; cada empresa vê só os seus", async () => {
      logarComo(sessao);
      for (const ruim of [{}, { garantiaEquipamento: -1 }, { foraDaFaixa: 0 }, { garantiaObra: 366 }, { garantiaEquipamento: 2.5 },
        { garantiaEquipamento: "30" }, { garantiaEquipamento: 30, outro: 1 }, null]) {
        expect((await chamarRota("configuracoes/prazos-aviso", "PUT", ruim)).status, JSON.stringify(ruim)).toBe(400);
      }
      expect((await chamarRota("configuracoes/prazos-aviso", "GET")).json).toEqual({ garantiaEquipamento: 45, foraDaFaixa: 14, garantiaObra: 0 });
      logarComo(sessao, { id: "uVe", role: "OPERADOR", permissoes: montarPermissoes({ configuracoes: ["visualizar"] }) });
      expect((await chamarRota("configuracoes/prazos-aviso", "PUT", { garantiaEquipamento: 10 })).status).toBe(403);
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      expect((await chamarRota("configuracoes/prazos-aviso", "GET")).json).toEqual({ garantiaEquipamento: 60, foraDaFaixa: 7, garantiaObra: 90 });
      // volta a e1 ao padrão de fábrica para os próximos testes
      await prisma.configuracao.delete({ where: { empresaId: "e1" } });
    });
  });

  describe("cada empresa com os seus dias", () => {
    it("lista de equipamentos: o filtro Vencendo, o resumo e o rótulo com os dias da empresa", async () => {
      logarComo(sessao);
      const a = await abrirListaEquipamentos({ garantia: "vencendo" });
      expect(a.filtros.avisoGarantiaDias).toBe(30);
      expect(a.itens.map((i) => i.id)).toEqual(["g20"]);
      expect(a.resumo.vencendo).toBe(1);
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      const b = await abrirListaEquipamentos({ garantia: "vencendo" });
      expect(b.filtros.avisoGarantiaDias).toBe(60);
      expect(b.itens.map((i) => i.id).sort()).toEqual(["h20", "h45"]);
      expect(b.resumo.vencendo).toBe(2);
    });

    it("a OS (execução da atividade) devolve os dias de aviso da garantia da empresa", async () => {
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      const r = await chamarRota("ordens/[id]/atividades/[atividadeId]/execucao", "GET", undefined, { id: "os2", atividadeId: "a2" });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json.avisoGarantiaDias).toBe(60);
    });

    it("painel inicial: garantia vencendo e fora da faixa nos dias da empresa, e os dias voltam no dado", async () => {
      const { dadosEquipamentos } = await import("@/lib/dashboard/dados");
      const a = await dadosEquipamentos("e1", agora);
      expect(a).toMatchObject({ garantiaVencendo: 1, avisoGarantiaDias: 30, foraDaFaixaDias: 30 });
      expect(a.foraDaFaixa.equipamentos).toBe(0);
      const b = await dadosEquipamentos("e2", agora);
      expect(b).toMatchObject({ garantiaVencendo: 2, avisoGarantiaDias: 60, foraDaFaixaDias: 7 });
      expect(b.foraDaFaixa.equipamentos).toBe(1); // só a de 3 dias; a de 10 fica fora dos 7
      await prisma.configuracao.update({ where: { empresaId: "e2" }, data: { foraDaFaixaDias: 30 } });
      expect((await dadosEquipamentos("e2", agora)).foraDaFaixa.equipamentos).toBe(2);
      await prisma.configuracao.update({ where: { empresaId: "e2" }, data: { foraDaFaixaDias: 7 } });
    });

    it("lista de equipamentos com ?medicao=fora: o mesmo número do Painel, nos dias da empresa", async () => {
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      const b = await abrirListaEquipamentos({ medicao: "fora" });
      expect((b.filtros as { foraDaFaixaDias?: number }).foraDaFaixaDias).toBe(7);
      expect(b.itens.map((i) => i.id)).toEqual(["h20"]); // a de 10 dias fica fora dos 7, como no Painel
      await prisma.configuracao.update({ where: { empresaId: "e2" }, data: { foraDaFaixaDias: 30 } });
      expect((await abrirListaEquipamentos({ medicao: "fora" })).itens.map((i) => i.id).sort()).toEqual(["h20", "h45"]);
      await prisma.configuracao.update({ where: { empresaId: "e2" }, data: { foraDaFaixaDias: 7 } });
    });

    it("obra entregue: o alerta Garantia a vencer e a ficha do cliente com os dias da garantia da obra", async () => {
      const { alertasDasObras } = await import("@/lib/projetos/alertas-server");
      const { obrasEntreguesDoCliente } = await import("@/lib/projetos/entrega-server");
      const tipos = async (empresaId: string, id: string) => ((await alertasDasObras(empresaId, { verCusto: false }, agora)).get(id) ?? []).map((x) => x.tipo);
      expect(await tipos("e1", "ob1")).not.toContain("GARANTIA"); // 30 dias: a garantia que vence em ~60 ainda não avisa
      expect(await tipos("e2", "ob2")).toContain("GARANTIA"); // 90 dias: avisa
      expect((await obrasEntreguesDoCliente("e1", "c1", agora))[0].situacaoGarantia).toBe("vigente");
      expect((await obrasEntreguesDoCliente("e2", "c2", agora))[0].situacaoGarantia).toBe("vencendo");
    });
  });
});
