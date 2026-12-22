/**
 * Varredura de acesso 22/12 (docs/varredura/acesso-22-12.md), parte 2: financeiro, colaboradores, configurações e a IA.
 *
 *   PG_TESTE_URL="postgresql://…/frivo_qa" npx vitest run tests/unit/seg-varredura2-cadastros-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import type { Permissoes } from "@/lib/permissoes";
import { escopoDoSino } from "@/lib/alertas/sino";
import { URL_PG, bancoDeTeste, chamarRota, desligar, ligar, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const banco = bancoDeTeste("teste_varr2_cad");
const como = (permissoes: object, id = "uG") => logarComo(sessao, { id, role: "GERENTE", permissoes: permissoes as Permissoes });
const V = { visualizar: true };
const RH = { equipes: { visualizar: true, criar: true, editar: true, gerenciar: true, excluir: true } };
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF").toString("base64")}`;

describe.skipIf(!URL_PG)("Varredura de acesso 22/12: financeiro e cadastros (PostgreSQL real)", () => {
  let p: any;
  beforeAll(async () => {
    p = await banco.subir();
    for (const e of ["e1", "e2"]) {
      await p.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: e, email: `${e}@clima.ficticio`, pixChave: "pix-ficticio", bancoConta: "0001-2" } });
      await p.categoriaFinanceira.create({ data: { id: `cat-${e}`, empresaId: e, nome: `Categoria ${e}`, tipo: "DESPESA" } });
      await p.centroCusto.create({ data: { id: `cc-${e}`, empresaId: e, nome: `Centro ${e}` } });
      await p.fornecedor.create({ data: { id: `f-${e}`, empresaId: e, nome: `Fornecedor ${e}` } });
      await p.tecnico.create({ data: { id: `t-${e}`, empresaId: e, nome: `Téo ${e}`, cpf: e, telefone: "1", email: `teo@${e}.ficticio` } });
      await p.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: `Cliente ${e}`, cpfCnpj: e, telefone: "1" } });
    }
    await p.perfilAcesso.create({ data: { id: "pMaior", empresaId: "e1", nome: "Maior", permissoes: { ...RH, financeiro: { visualizar: true, fluxoCaixa: true } } } });
    const senha = await bcrypt.hash("Senha-ficticia-1", 4);
    await p.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "admin@clima.ficticio", senha, role: "ADMIN" } });
    await p.usuario.create({ data: { id: "uG", empresaId: "e1", nome: "Gestor", email: "gestor@clima.ficticio", senha, role: "GERENTE" } });
    await p.usuario.create({ data: { id: "uT", empresaId: "e1", nome: "Téo", email: "teo@e1.ficticio", senha, role: "TECNICO", perfilAcessoId: "pMaior" } });
    await p.contaPagar.create({ data: { id: "cp1", empresaId: "e1", numero: "CP-1", fornecedor: "Téo", descricao: "Reembolso", valorTotal: 50, saldoRestante: 50, dataVencimento: new Date("2026-12-30"), pagamentoDestino: { tipo: "PIX", chave: "chave-pix-do-teo" } } });
    await p.colaboradorDocumento.createMany({ data: [
      { id: "d-adv", colaboradorId: "t-e1", tipo: "disciplinar", categoria: "disciplinar", nome: "Advertência", arquivoUrl: PDF },
      { id: "d-cnh", colaboradorId: "t-e1", tipo: "cnh", categoria: null, nome: "CNH", arquivoUrl: PDF },
    ] });
  }, 240_000);
  afterAll(() => banco.descer());

  it("tornar recorrente: categoria, centro, fornecedor e colaborador de outra empresa não entram", async () => {
    logarComo(sessao);
    const base = { ocorrencias: 3 };
    for (const campo of [{ categoriaId: "cat-e2" }, { centroCustoId: "cc-e2" }, { fornecedorId: "f-e2" }, { tecnicoId: "t-e2" }]) {
      const r = await chamarRota("contas-pagar/[id]/tornar-recorrente", "POST", { ...base, ...campo }, { id: "cp1" });
      expect(r.status, JSON.stringify([campo, r.json])).toBeGreaterThanOrEqual(400);
      expect(JSON.stringify(r.json)).not.toContain("e2");
    }
    expect(await p.contaPagarRecorrencia.count()).toBe(0);
    // O controle: os cadastros da própria empresa entram (sem ele, o teste passaria com qualquer corpo inválido)
    const ok = await chamarRota("contas-pagar/[id]/tornar-recorrente", "POST", { ...base, categoriaId: "cat-e1", fornecedorId: "f-e1" }, { id: "cp1" });
    expect(ok.status, JSON.stringify(ok.json)).toBe(201);
  });

  it("contas a pagar: o destino do pagamento só vai para quem paga", async () => {
    como({ financeiro: V });
    expect(JSON.stringify((await chamarRota("contas-pagar", "GET")).json)).not.toContain("chave-pix");
    const r = await chamarRota("contas-pagar/[id]", "GET", undefined, { id: "cp1" });
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.json)).not.toContain("chave-pix");
    como({ financeiro: { visualizar: true, fluxoCaixa: true } });
    expect(JSON.stringify((await chamarRota("contas-pagar/[id]", "GET", undefined, { id: "cp1" })).json)).toContain("chave-pix");
  });

  it("contas a receber: a edição não vira perda nem reabre a conta encerrada", async () => {
    await p.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "c-e1", numero: "CR-1", descricao: "Fatura", valor: 100, dataVencimento: new Date("2026-12-30"), status: "A_RECEBER" } });
    const outras = ((await import("@prisma/client")).Prisma.dmmf.datamodel.enums.find((e) => e.name === "StatusContaReceber")!.values.map((v) => v.name)).filter((s) => !["RECEBIDO", "CANCELADO", "A_RECEBER", "ATRASADO"].includes(s));
    como({ financeiro: { visualizar: true, contasReceber: true } });
    for (const status of outras) expect((await chamarRota("contas-receber/[id]", "PUT", { status }, { id: "cr1" })).status).toBeGreaterThanOrEqual(400);
    expect((await p.contaReceber.findUnique({ where: { id: "cr1" } })).status).toBe("A_RECEBER");
    await p.contaReceber.update({ where: { id: "cr1" }, data: { status: "CANCELADO" } });
    expect((await chamarRota("contas-receber/[id]", "PUT", { status: "A_RECEBER" }, { id: "cr1" })).status).toBe(409);
  });

  it("exportações do financeiro recusam com o módulo desligado", async () => {
    como({ financeiro: { visualizar: true, contasReceber: true } });
    await desligar(p, "e1", "financeiro");
    for (const rota of ["contas-pagar/exportar", "contas-receber/exportar", "financeiro/relatorios/relacao-contas"])
      expect([rota, (await chamarRota(rota, "GET")).status]).toEqual([rota, 403]);
    await ligar(p, "e1", "financeiro");
    expect((await chamarRota("contas-pagar/exportar", "GET")).status).toBe(200);
  });

  it("documento disciplinar: sem a permissão, não lista, não baixa, não exclui e não anexa", async () => {
    como(RH);
    const lista = await chamarRota("tecnicos/[id]/documentos", "GET", undefined, { id: "t-e1" });
    expect(lista.json.documentos.map((d: any) => d.id)).toEqual(["d-cnh"]);
    const id = { id: "t-e1", docId: "d-adv" };
    expect((await chamarRota("tecnicos/[id]/documentos/[docId]", "GET", undefined, id)).status).toBe(404);
    expect((await chamarRota("tecnicos/[id]/documentos/[docId]", "PATCH", { nome: "x" }, id)).status).toBe(404);
    expect((await chamarRota("tecnicos/[id]/documentos/[docId]", "DELETE", undefined, id)).status).toBe(404);
    expect((await chamarRota("tecnicos/[id]/documentos", "POST", { categoria: "disciplinar", arquivoUrl: PDF }, { id: "t-e1" })).status).toBe(403);
    como({ ...RH, documentos: { visualizar: true, disciplinar: true } });
    expect((await chamarRota("tecnicos/[id]/documentos", "GET", undefined, { id: "t-e1" })).json.documentos).toHaveLength(2);
    expect((await chamarRota("tecnicos/[id]/documentos/[docId]", "GET", undefined, id)).status).toBe(200);
  });

  it("acesso ao app: quem tem menos permissão não bloqueia nem reativa um login maior", async () => {
    como({ configuracoes: { visualizar: true, gerenciar: true } });
    expect((await chamarRota("tecnicos/[id]/acesso", "PUT", { acessoAtivo: false }, { id: "t-e1" })).status).toBe(403);
    expect((await p.usuario.findUnique({ where: { id: "uT" } })).ativo).toBe(true);
    logarComo(sessao);
    expect((await chamarRota("tecnicos/[id]/acesso", "PUT", { acessoAtivo: false }, { id: "t-e1" })).status).toBe(200);
    expect((await chamarRota("tecnicos/[id]/acesso", "PUT", { acessoAtivo: true }, { id: "t-e1" })).status).toBe(200);
  });

  it("perfil: o próprio login não assume o e-mail da ficha de um colaborador", async () => {
    await p.tecnico.create({ data: { id: "t-ana", empresaId: "e1", nome: "Ana", cpf: "9", telefone: "1", email: "ana@e1.ficticio" } });
    como({ ordens: V });
    const troca = (email: string) => chamarRota("perfil", "PATCH", { email, confirmacaoEmail: email, senhaAtual: "Senha-ficticia-1" });
    expect((await troca("ana@e1.ficticio")).status).toBe(409);
    expect((await troca("gestor.novo@clima.ficticio")).status).toBe(200);
  });

  it("configurações e empresa: sem gerenciar, só o que as telas usam", async () => {
    como({ clientes: V });
    const c = await chamarRota("configuracoes", "GET");
    expect(c.status).toBe(200);
    expect(Object.keys(c.json).filter((k) => k !== "id" && !k.startsWith("cliente"))).toEqual([]);
    expect(c.json).toHaveProperty("clienteExigirDocumento");
    const e = await chamarRota("empresa", "GET");
    expect(e.json.nome).toBe("Empresa e1");
    expect(JSON.stringify(e.json)).not.toMatch(/pix-ficticio|0001-2|plano/);
    logarComo(sessao);
    expect((await chamarRota("configuracoes", "GET")).json).toHaveProperty("osExigirFoto");
    expect((await chamarRota("empresa", "GET")).json.pixChave).toBe("pix-ficticio");
  });

  it("Frivo IA: permissão de módulo desligado não vale", async () => {
    const { podeCtx } = await import("@/lib/ia/base");
    const { modulosDesligados } = await import("@/lib/modulos/servidor");
    const ctx = async () => ({ empresaId: "e1", usuarioId: "uAdmin", role: "ADMIN", permissoes: null, desligados: await modulosDesligados("e1") }) as any;
    expect(podeCtx(await ctx(), "contratos")).toBe(true);
    await desligar(p, "e1", "contratos");
    expect(podeCtx(await ctx(), "contratos")).toBe(false);
    await ligar(p, "e1", "contratos");
  });
});

describe("Varredura de acesso 22/12: o aviso só aparece para quem abre o destino", () => {
  const e = (permissoes: object) => escopoDoSino({ permissoes: permissoes as Permissoes, role: "GERENTE", restrito: false } as any);
  it("colaborador sem notificação, nota sem obra e certificado do banco", () => {
    expect(e({ equipes: V }).semNotificacoes).toBe(false);
    expect(e(RH).semNotificacoes).toBe(true);
    expect(e({ projetos: { verCusto: true } }).notasSemObra).toBe(false);
    expect(e({ projetos: { verCusto: true }, estoque: V }).notasSemObra).toBe(true);
    expect(e({ financeiro: { contasReceber: true } }).certificadoBanco).toBe(false);
    expect(e({ configuracoes: { gerenciar: true } }).certificadoBanco).toBe(true);
  });
});
