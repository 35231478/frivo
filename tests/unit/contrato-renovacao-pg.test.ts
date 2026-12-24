/**
 * Proposta 5.4 (CT-03, CT-07, CT-08) com o Prisma real num PostgreSQL real. Dados fictícios.
 *  - os dias de aviso da empresa (padrão de fábrica 60) valem na lista, no filtro Vencendo, no painel inicial e em
 *    Pendências; cada empresa com o seu número;
 *  - a rota Renovar: fim novo, "Em renovação" volta a "Ativo", histórico, previsões da vigência nova, o reajuste que
 *    já chegou junto, trava do fim esperado, quem não se renova, outra empresa e permissão;
 *  - a rota própria dos dias de aviso; a tela geral de Configurações não sobrescreve o campo.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contrato-renovacao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { escopoDoSino } from "@/lib/alertas/sino";
import { itemPendencia, painelDePendencias } from "@/lib/alertas/pendencias";
import { CONTRATO_AVISO_DIAS_PADRAO, fimSugerido } from "@/lib/contratos/renovacao";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

/** As props que a página entrega à lista (o elemento ContratosListaClient dentro do provedor da seleção) */
async function abrirLista(sp: Record<string, string> = {}) {
  const { default: Pagina } = await import("@/app/(dashboard)/contratos/page");
  const { ContratosListaClient } = await import("@/components/contratos/contratos-lista-client");
  const el: any = await Pagina({ searchParams: Promise.resolve(sp) });
  const lista = [el.props.children].flat(3).find((f: any) => f?.type === ContratosListaClient);
  if (!lista) throw new Error("A página não entregou a lista de contratos");
  return lista.props as { contratos: { id: string; vencendo: boolean }[]; total: number; resumo: { vencendo: number; diasAviso: number } };
}

describe.skipIf(!URL_PG)("Proposta 5.4: renovação e dias de aviso do contrato (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_renovacao");
  let prisma: any;
  const agora = new Date();
  const dia = (n: number) => hojeDiaCivil(agora, n);
  const chave = (n: number) => chaveDiaCivil(dia(n));
  const mesHoje = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", month: "numeric" }).format(agora));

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
    // e1 sem configuração própria dos dias (o padrão de fábrica); e2 com 30
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2", contratoAvisoDias: 30 }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Vizinha", cpfCnpj: "99888777000166" },
    ] });
    const ct = (id: string, empresaId: string, status: string, fim: number | null, extra: Record<string, unknown> = {}) => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA",
      status, valorMensal: 1000, periodicidade: "MENSAL", dataInicio: dia(-400), dataFim: fim == null ? null : dia(fim), ...extra,
    });
    await prisma.contrato.createMany({ data: [
      ct("ct-renova", "e1", "ATIVO", 10),
      ct("ct-reaj", "e1", "ATIVO", 20, { reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 5, reajusteMesAniversario: mesHoje }),
      ct("ct-45", "e1", "ATIVO", 45),
      ct("ct-longe", "e1", "ATIVO", 90),
      ct("ct-emrenov", "e1", "EM_RENOVACAO", -3),
      ct("ct-indet", "e1", "ATIVO", null),
      ct("ct-susp", "e1", "SUSPENSO", 10),
      ct("ct-aguard", "e1", "AGUARDANDO_ASSINATURA", 10),
      ct("ct-b", "e2", "ATIVO", 10),
      ct("ct-b45", "e2", "ATIVO", 45),
    ] });
  }, 180_000);
  afterAll(() => banco.descer());

  describe("dias de aviso da empresa", () => {
    it("lista, filtro Vencendo, painel inicial e Pendências contam o mesmo número com os dias da empresa", async () => {
      logarComo(sessao);
      const { resumo } = await abrirLista();
      expect(resumo.diasAviso).toBe(CONTRATO_AVISO_DIAS_PADRAO);
      expect(resumo.vencendo).toBe(3); // 10, 20 e 45 dias; 90 fora; Suspenso e Aguardando fora
      const filtrada = await abrirLista({ status: "VENCENDO" });
      expect(filtrada.contratos.map((c) => c.id).sort()).toEqual(["ct-45", "ct-reaj", "ct-renova"]);
      expect(filtrada.contratos.every((c) => c.vencendo)).toBe(true);

      const { dadosComercial } = await import("@/lib/dashboard/dados");
      const painel = await dadosComercial("e1", { contratos: true, orcamentos: false }, agora);
      expect(painel).toMatchObject({ contratosVencendo: 3, contratoAvisoDias: 60 });

      const { contarSino } = await import("@/lib/alertas/sino-server");
      const escopo = escopoDoSino({ permissoes: permissoesTotais(), role: "ADMIN", restrito: false });
      const d = await contarSino({ empresaId: "e1", usuarioId: "uAdmin", escopo, filtroTecnico: {}, agora, painel: true });
      expect(d.foraDoNumero).toMatchObject({ contratosVencendo: 3, contratoVencendoId: null });
      expect(itemPendencia("contratosVencendo", d)).toMatchObject({ rotulo: "Contratos vencendo", valor: 3, href: "/contratos?status=VENCENDO" });
      // o que já venceu continua no painel, em item próprio: um só abre a ficha; mais, o filtro Vencido da lista
      expect(itemPendencia("contratosVencidos", d)).toMatchObject({ rotulo: "Contratos vencidos", valor: 1, tom: "atrasado", href: "/contratos/ct-emrenov" });
      await prisma.contrato.update({ where: { id: "ct-renova" }, data: { dataFim: dia(-1) } });
      const virou = await contarSino({ empresaId: "e1", usuarioId: "uAdmin", escopo, filtroTecnico: {}, agora, painel: true });
      expect([itemPendencia("contratosVencendo", virou).valor, itemPendencia("contratosVencidos", virou).valor, itemPendencia("contratosVencidos", virou).href]).toEqual([2, 2, "/contratos?status=VENCIDO"]);
      expect((await abrirLista({ status: "VENCIDO" })).contratos.map((c) => c.id).sort()).toEqual(["ct-emrenov", "ct-renova"]);
      await prisma.contrato.update({ where: { id: "ct-renova" }, data: { dataFim: dia(10) } });
      // o sino (sem o painel) não conta: o número do sino não muda
      const sino = await contarSino({ empresaId: "e1", usuarioId: "uAdmin", escopo, filtroTecnico: {}, agora });
      expect(sino.foraDoNumero?.contratosVencendo).toBeUndefined();
      // quem não decide contrato não vê o item
      const semEditar = escopoDoSino({ permissoes: montarPermissoes({ contratos: ["visualizar"] }), role: "OPERADOR", restrito: false });
      expect(painelDePendencias(d, semEditar).flatMap((a) => a.itens.map((i) => i.id))).not.toContain("contratosVencendo");
    });

    it("cada empresa com o seu número; um só contrato: o item abre a ficha dele", async () => {
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      const { resumo } = await abrirLista();
      expect(resumo).toMatchObject({ diasAviso: 30, vencendo: 1 });
      const { contarContratosVencendo } = await import("@/lib/contratos/renovacao-server");
      const d = await contarContratosVencendo("e2", agora);
      expect(d).toEqual({ contratosVencendo: 1, contratoVencendoId: "ct-b" });
      expect(itemPendencia("contratosVencendo", { foraDoNumero: d } as any).href).toBe("/contratos/ct-b");
      // nenhum vencendo: nada entra no painel
      await prisma.configuracao.update({ where: { empresaId: "e2" }, data: { contratoAvisoDias: 0 } });
      expect(await contarContratosVencendo("e2", agora)).toEqual({});
      await prisma.configuracao.update({ where: { empresaId: "e2" }, data: { contratoAvisoDias: 30 } });
    });

    it("rota própria grava e valida; a tela geral de Configurações devolve tudo e não sobrescreve", async () => {
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      const geral = await import("@/app/api/configuracoes/route");
      expect((await chamarRota("configuracoes/contratos", "GET")).json).toEqual({ avisoDias: 30 });
      const lida = await (await geral.GET()).json();
      expect(lida.contratoAvisoDias).toBe(30);
      const req = new NextRequest("http://localhost/api/configuracoes", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...lida, contratoAvisoDias: 5 }),
      });
      const r = await geral.PUT(req);
      expect(r.status, JSON.stringify(await r.clone().json())).toBe(200);
      expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" } })).contratoAvisoDias).toBe(30);

      expect((await chamarRota("configuracoes/contratos", "PUT", { avisoDias: 45 })).status).toBe(200);
      expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" } })).contratoAvisoDias).toBe(45);
      for (const ruim of [{ avisoDias: -1 }, { avisoDias: 366 }, { avisoDias: 2.5 }, { avisoDias: "30" }, { avisoDias: 30, outro: 1 }, null]) {
        expect((await chamarRota("configuracoes/contratos", "PUT", ruim)).status, JSON.stringify(ruim)).toBe(400);
      }
      expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" } })).contratoAvisoDias).toBe(45);
      // só quem gerencia Configurações grava
      logarComo(sessao, { id: "uVe", role: "OPERADOR", permissoes: montarPermissoes({ contratos: ["visualizar"] }) });
      expect((await chamarRota("configuracoes/contratos", "GET")).json).toEqual({ avisoDias: 60 });
      expect((await chamarRota("configuracoes/contratos", "PUT", { avisoDias: 10 })).status).toBe(403);
      await prisma.configuracao.update({ where: { empresaId: "e2" }, data: { contratoAvisoDias: 30 } });
    });
  });

  describe("Renovar", () => {
    it("grava o fim novo, o valor total da vigência nova, o histórico e as previsões; nada além disso muda", async () => {
      logarComo(sessao);
      const fimAtual = chave(10);
      const fimNovo = fimSugerido(fimAtual);
      const antesCR = await prisma.contaReceber.count({ where: { contratoId: "ct-renova" } });
      const r = await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo, fimEsperado: fimAtual }, { id: "ct-renova" });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json).toMatchObject({ ok: true, fimAnterior: fimAtual, fimNovo, statusAnterior: "ATIVO", reajuste: null });
      const c = await prisma.contrato.findUnique({ where: { id: "ct-renova" } });
      expect(chaveDiaCivil(c.dataFim)).toBe(fimNovo);
      expect(c.status).toBe("ATIVO");
      expect(Number(c.valorMensal)).toBe(1000);
      expect(Number(c.valorTotal)).toBeGreaterThan(12000);
      const h = await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: "ct-renova" } });
      expect(h).toHaveLength(1);
      expect(h[0]).toMatchObject({ statusAnterior: "ATIVO", statusNovo: "ATIVO", usuarioId: "uAdmin" });
      expect(h[0].motivo).toMatch(/^Renovação: vigência de \d\d\/\d\d\/\d{4} para \d\d\/\d\d\/\d{4}$/);
      const criadas = await prisma.contaReceber.count({ where: { contratoId: "ct-renova" } }) - antesCR;
      expect(criadas).toBe(r.json.previsoesCriadas);
      expect(criadas).toBeGreaterThanOrEqual(12);
    });

    it("a mesma tela de novo (fim esperado antigo): 409 e nada muda; fim novo antes do atual: 400", async () => {
      logarComo(sessao);
      const antes = await prisma.contrato.findUnique({ where: { id: "ct-renova" } });
      const r = await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: fimSugerido(chave(400)), fimEsperado: chave(10) }, { id: "ct-renova" });
      expect(r.status).toBe(409);
      expect(r.json.erro).toContain("fim da vigência mudou");
      const atual = chaveDiaCivil(antes.dataFim);
      const r2 = await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: chave(5), fimEsperado: atual }, { id: "ct-renova" });
      expect(r2.status).toBe(400);
      expect(r2.json.erro).toContain("precisa ser depois");
      expect(chaveDiaCivil((await prisma.contrato.findUnique({ where: { id: "ct-renova" } })).dataFim)).toBe(atual);
      expect(await prisma.contratoHistoricoStatus.count({ where: { contratoId: "ct-renova" } })).toBe(1);
    });

    it("\"Em renovação\" vencido volta a \"Ativo\" com o fim novo", async () => {
      logarComo(sessao);
      const r = await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: fimSugerido(chave(-3)), fimEsperado: chave(-3) }, { id: "ct-emrenov" });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect((await prisma.contrato.findUnique({ where: { id: "ct-emrenov" } })).status).toBe("ATIVO");
      const [h] = await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: "ct-emrenov" } });
      expect(h).toMatchObject({ statusAnterior: "EM_RENOVACAO", statusNovo: "ATIVO" });
    });

    it("o reajuste cujo aniversário já chegou vai junto quando marcado (valor novo, decisão gravada, histórico)", async () => {
      logarComo(sessao);
      const { hojeReajuste } = await import("@/lib/contratos/reajuste-server");
      const ano = hojeReajuste(agora).ano;
      const r = await chamarRota("contratos/[id]/renovacao", "POST", {
        fimNovo: fimSugerido(chave(20)), fimEsperado: chave(20), reajuste: { ano, valorEsperado: 1000 },
      }, { id: "ct-reaj" });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json.reajuste.texto).toContain("Reajuste de 5% aplicado");
      expect(Number((await prisma.contrato.findUnique({ where: { id: "ct-reaj" } })).valorMensal)).toBe(1050);
      expect(await prisma.reajusteContrato.count({ where: { contratoId: "ct-reaj", anoReferencia: ano, situacao: "APLICADO" } })).toBe(1);
      const [h] = await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: "ct-reaj" } });
      expect(h.motivo).toContain(". Reajuste de 5% aplicado");
    });

    it("o reajuste que não passa (já decidido) não desfaz a renovação: o erro volta junto", async () => {
      logarComo(sessao);
      const { hojeReajuste } = await import("@/lib/contratos/reajuste-server");
      const fim = chaveDiaCivil((await prisma.contrato.findUnique({ where: { id: "ct-reaj" } })).dataFim);
      const r = await chamarRota("contratos/[id]/renovacao", "POST", {
        fimNovo: fimSugerido(fim), fimEsperado: fim, reajuste: { ano: hojeReajuste(agora).ano, valorEsperado: 1050 },
      }, { id: "ct-reaj" });
      expect(r.status).toBe(200);
      expect(r.json.reajuste.erro).toBeTruthy();
      expect(chaveDiaCivil((await prisma.contrato.findUnique({ where: { id: "ct-reaj" } })).dataFim)).toBe(fimSugerido(fim));
      expect(Number((await prisma.contrato.findUnique({ where: { id: "ct-reaj" } })).valorMensal)).toBe(1050);
    });

    it("prazo indeterminado, Suspenso e Aguardando assinatura não se renovam (409)", async () => {
      logarComo(sessao);
      expect((await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: chave(400), fimEsperado: chave(10) }, { id: "ct-indet" })).status).toBe(409);
      for (const id of ["ct-susp", "ct-aguard"]) {
        const r = await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: chave(400), fimEsperado: chave(10) }, { id });
        expect(r.status, id).toBe(409);
        expect(chaveDiaCivil((await prisma.contrato.findUnique({ where: { id } })).dataFim)).toBe(chave(10));
      }
    });

    it("contrato de outra empresa: 404; sem Contratos › Editar: 403; corpo inválido: 400", async () => {
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      const fim = chaveDiaCivil((await prisma.contrato.findUnique({ where: { id: "ct-45" } })).dataFim);
      expect((await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: fimSugerido(fim), fimEsperado: fim }, { id: "ct-45" })).status).toBe(404);
      logarComo(sessao, { id: "uVe", role: "OPERADOR", permissoes: montarPermissoes({ contratos: ["visualizar"] }) });
      expect((await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: fimSugerido(fim), fimEsperado: fim }, { id: "ct-45" })).status).toBe(403);
      logarComo(sessao);
      expect((await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: "31/12/2030", fimEsperado: fim }, { id: "ct-45" })).status).toBe(400);
      expect(chaveDiaCivil((await prisma.contrato.findUnique({ where: { id: "ct-45" } })).dataFim)).toBe(fim);
    });
  });
});
