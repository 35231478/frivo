/**
 * VARREDURA DE PERMISSÃO — o que o formulário manda por id (categoria, centro de custo, conta, vendedor, licitação) é
 * conferido no servidor: de outra empresa, recusa e nada nasce. E escolher outro vendedor pede "Trocar vendedor".
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const a = (m: string) => daEmpresa("a", m), b = (m: string) => daEmpresa("b", m);
const banco = bancoComDuasEmpresas("teste_varr_refs");
const tem = (f: string) => existsSync(path.resolve(__dirname, "../..", f));
const orcamentos = () => banco.prisma.orcamento.count({ where: { empresaId: b("Empresa") } });
const venda = (mais: object = {}) => pedir("orcamentos", "POST", { corpo: { clienteId: b("Cliente"), tipo: "COMUM", servicos: [{ descricao: "Serviço", quantidade: 1, valorUnitario: 100 }], ...mais } });

describe.skipIf(!URL_PG || !tem("lib/orcamentos/venda-server.ts"))("varredura: Nova venda", () => {
  beforeAll(() => banco.subir(), 180_000);
  afterAll(() => banco.descer());

  it("categoria, centro de custo, conta e vendedor de outra empresa: recusa, e nenhum orçamento nasce", async () => {
    entrar(sessao, "b", "administrador");
    const antes = await orcamentos();
    for (const mais of [{ categoriaId: a("CategoriaFinanceira") }, { centroCustoId: a("CentroCusto") }, { contaBancariaId: a("ContaBancaria") }, { vendedorId: a("Usuario") }, { clienteId: a("Cliente") }]) {
      const r = await venda(mais);
      expect([Object.keys(mais)[0], [400, 404].includes(r.status)], r.texto).toEqual([Object.keys(mais)[0], true]);
      expect(r.texto).not.toContain("CANARIO_A");
    }
    expect(await orcamentos()).toBe(antes);
  });
  it("editar o próprio orçamento com a conta de outra empresa: recusa e não muda", async () => {
    entrar(sessao, "b", "administrador");
    await banco.prisma.orcamento.update({ where: { id: b("Orcamento") }, data: { status: "RASCUNHO" } });
    const r = await pedir("orcamentos/[id]", "PUT", { params: { id: b("Orcamento") }, corpo: { clienteId: b("Cliente"), tipo: "COMUM", servicos: [{ descricao: "Serviço", quantidade: 1, valorUnitario: 100 }], contaBancariaId: a("ContaBancaria") } });
    expect([400, 404], r.texto).toContain(r.status);
    expect((await banco.prisma.orcamento.findUnique({ where: { id: b("Orcamento") } })).contaBancariaId).not.toBe(a("ContaBancaria"));
  });
  it("sem 'Trocar vendedor', escolher outro vendedor é recusado; a venda no próprio nome segue", async () => {
    const outro = await banco.prisma.usuario.findFirst({ where: { empresaId: b("Empresa"), ativo: true, id: { not: `${b("Usuario")}` } }, select: { id: true } });
    entrar(sessao, "b", "financeiro", { orcamentos: { visualizar: true, criar: true, editar: true, trocarVendedor: false } });
    const antes = await orcamentos();
    if (outro && outro.id !== sessao.atual.user.id) expect((await venda({ vendedorId: outro.id })).status).toBe(403);
    expect(await orcamentos()).toBe(antes);
    const r = await venda();
    expect(r.status, r.texto).toBe(201);
    expect(await orcamentos()).toBe(antes + 1);
  });
});

describe.skipIf(!URL_PG || !tem("lib/licitacoes/contrato-server.ts"))("varredura: contrato pela licitação", () => {
  // O bloco de cima derruba o banco dele: este sobe o próprio
  beforeAll(() => banco.subir(), 180_000);
  it("a licitação de outra empresa não preenche nem se liga ao contrato", async () => {
    const LIB = "@/lib/licitacoes/contrato-server";
    const { contratoDaLicitacaoNaTela, licitacaoParaLigar, ligarContratoNaLicitacao } = await import(/* @vite-ignore */ LIB);
    const l = await banco.prisma.licitacao.update({ where: { id: a("Licitacao") }, data: { etapa: "GANHA", contratoId: null, clienteId: a("Cliente") } });
    const deB = { empresaId: b("Empresa"), permissoes: {}, role: "ADMIN" };
    expect(await contratoDaLicitacaoNaTela(deB, l.id)).toBeNull();
    await expect(licitacaoParaLigar(deB, l.id, a("Cliente"))).rejects.toThrow();
    await ligarContratoNaLicitacao(b("Empresa"), l.id, b("Contrato"));
    expect((await banco.prisma.licitacao.findUnique({ where: { id: l.id } })).contratoId).toBeNull();
    // Sem Licitações, o contrato nasce sem a ligação
    expect(await licitacaoParaLigar({ empresaId: a("Empresa"), permissoes: { contratos: { criar: true } }, role: "TECNICO" }, l.id, a("Cliente"))).toBeNull();
    await banco.descer();
  });
});
