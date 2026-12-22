/**
 * Auditoria (histórico): toda ação sensível fica com quem, quando, antes e depois. PostgreSQL real e as rotas de verdade.
 *  - O que não tinha registro (perfil, usuário, preço, comissão, folha, fatura, repetição, exclusão, exportação) agora
 *    aparece no Financeiro › Histórico; sem mudança, nada é gravado.
 *  - Cada assunto só para quem tem a permissão dele; nada de uma empresa aparece na outra; senha e custo nunca entram.
 *  - O orçamento guarda na linha do tempo dele o cancelar, o reabrir (também em massa, sem repetir) e o valor.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/auditoria-trilha-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PRESETS, pode, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import {
  diferencaDeItensDaTabela, diferencaDePermissoes, diferencas, grupoDoTipo, lerTrilha, mudou, textoDaTrilha, tiposVisiveis,
} from "@/lib/auditoria/trilha";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const plano = (s: string) => s.replace(/\u00a0/g, " ");

describe("o texto da trilha", () => {
  it("campo com antes e depois; igual não conta", () => {
    expect(plano(mudou("Valor", 10, 12.5, "moeda")!)).toBe("Valor: R$ 10,00 → R$ 12,50");
    expect(mudou("Valor", "10.00", 10, "moeda")).toBeNull();
    expect(mudou("Nome", null, "")).toBeNull();
    expect(mudou("Obs", "a".repeat(90) + "1", "a".repeat(90) + "2")).toBe("Obs alterado");
    expect(diferencas([{ key: "x", label: "Ativo", formato: "simnao" }], { x: true }, { x: false })).toEqual(["Ativo: Sim → Não"]);
  });
  it("grava e lê de volta; a lista grande tem limite", () => {
    const t = textoDaTrilha("Alterou o produto", "Gás\nR410A", ["a: 1 → 2", "", "b: 1 → 2"]);
    expect(lerTrilha("TRILHA_PRECO", t)).toEqual({ acao: "Alterou o produto “Gás R410A”", mudancas: ["a: 1 → 2", "b: 1 → 2"] });
    expect(textoDaTrilha("X", null, Array.from({ length: 70 }, (_, i) => `c${i}`)).split("\n").at(-1)).toBe("e mais 10");
  });
  it("permissões com o nome da tela e itens da tabela de preços", () => {
    const m = diferencaDePermissoes({ ordens: { excluir: true } }, { ordens: { excluir: false }, financeiro: { folha: true } });
    expect(m).toHaveLength(2);
    expect(m.some((x) => x.endsWith("ligada → desligada")) && m.some((x) => x.endsWith("desligada → ligada"))).toBe(true);
    const item = (id: string, valorFixo: number) => ({ produtoId: id, tipoPreco: "VALOR_FIXO", valorFixo, produto: { nome: id } });
    expect(diferencaDeItensDaTabela([item("A", 10), item("B", 5)], [item("A", 12), item("C", 7)]).map(plano)).toEqual([
      "A: R$ 10,00 → R$ 12,00", "C: incluído, R$ 7,00", "B: retirado, era R$ 5,00",
    ]);
  });
  it("cada grupo pede a permissão dele; evento de fora da trilha não entra", () => {
    const de = (p: Permissoes, role = "OPERADOR") => tiposVisiveis((m, a) => pode(p, m, a, role));
    expect(de(permissoesTotais())).toEqual(expect.arrayContaining(["TRILHA_ACESSO", "TRILHA_FOLHA", "PRECO_TABELA_FATURA"]));
    expect(de({ financeiro: { visualizar: true, fluxoCaixa: true } } as Permissoes)).toEqual(["TRILHA_DESPESA"]);
    expect(grupoDoTipo("DADOS_ALTERADOS")).toBeNull();
    expect(grupoDoTipo("TRILHA_INVENTADO")).toBeNull();
  });
});

const banco = bancoDeTeste("teste_auditoria_trilha");
const como = (empresaId = "e1", permissoes: unknown = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana Fictícia", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const texto = await res.text();
  let json: any = null; try { json = JSON.parse(texto); } catch { /* arquivo */ }
  return { status: res.status, json, texto };
}

describe.skipIf(!URL_PG)("a trilha das ações sensíveis (PostgreSQL real)", () => {
  let prisma: any;
  let historicoDaEmpresa: typeof import("@/lib/financeiro/historico-server").historicoDaEmpresa;
  const TODOS = tiposVisiveis(() => true);
  const trilha = async (empresaId = "e1", tipos = TODOS) =>
    (await historicoDaEmpresa(empresaId, {}, false, tipos)).filter((l) => l.fonte === "trilha").map((l) => ({ usuario: l.usuario, quando: l.quando, acao: l.acao, mudancas: (l.mudancas ?? []).map(plano) }));
  /** A única linha gravada desde a limpeza, já conferida em quem e quando */
  const unica = async () => {
    const ls = await trilha();
    expect(ls.map((l) => l.acao)).toHaveLength(1);
    expect(ls[0].usuario).toBe("Ana Fictícia");
    expect(Date.now() - new Date(ls[0].quando).getTime()).toBeLessThan(60_000);
    return ls[0];
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    ({ historicoDaEmpresa } = await import("@/lib/financeiro/historico-server"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e@x.com" }, { id: "e2", nome: "Outra Fictícia", cnpj: "2", email: "o@x.com" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pf1", empresaId: "e1", nome: "Atendimento", tipo: "PERSONALIZADO", permissoes: PRESETS.ADMINISTRATIVO },
      { id: "pf2", empresaId: "e1", nome: "Leitura", tipo: "PERSONALIZADO", permissoes: { ordens: { visualizar: true } } },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Fictícia", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Beto Fictício", email: "beto@x.com", senha: "x", role: "ADMIN" },
      { id: "uC", empresaId: "e1", nome: "Caio Fictício", email: "caio@x.com", senha: "x", role: "OPERADOR", perfilAcessoId: "pf1" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11.111.111/0001-11" }] });
    await prisma.produto.createMany({ data: [{ id: "p1", empresaId: "e1", nome: "Gás R410A", codigo: 1, valorPadrao: 100, margemVenda: 41 }] });
    await prisma.tecnico.createMany({ data: [{ id: "t1", empresaId: "e1", nome: "Téo Fictício", cpf: "000.000.000-00", telefone: "1", salario: 2000 }] });
  }, 240_000);
  afterAll(() => banco.descer());
  beforeEach(async () => { como(); if (prisma) await prisma.empresaEvento.deleteMany({}); });

  it("perfil de acesso: mudar uma permissão diz qual, com o antes e o depois; salvar igual não grava", async () => {
    const permissoes = structuredClone(PRESETS.ADMINISTRATIVO) as any;
    permissoes.financeiro = { ...permissoes.financeiro, folha: !permissoes.financeiro?.folha };
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", { permissoes }, { entidade: "perfis-acesso", id: "pf1" })).status).toBe(200);
    const l = await unica();
    expect(l.acao).toBe("Alterou o perfil de acesso “Atendimento”");
    expect(l.mudancas).toEqual([expect.stringMatching(/: (des)?ligada → (des)?ligada$/)]);
    await prisma.empresaEvento.deleteMany({});
    await chamar("cadastros/[entidade]/[id]", "PATCH", { permissoes }, { entidade: "perfis-acesso", id: "pf1" });
    expect(await trilha()).toEqual([]);
  });

  it("usuário: a troca de perfil e o inativar", async () => {
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", { perfilAcessoId: "pf2" }, { entidade: "usuarios", id: "uC" })).status).toBe(200);
    const l = await unica();
    expect(l).toMatchObject({ acao: "Alterou o usuário “Caio Fictício”", mudancas: ["Perfil de acesso: Atendimento → Leitura"] });
    await prisma.empresaEvento.deleteMany({});
    const { definirAtivoCadastro } = await import("@/lib/acoes-massa/regras");
    const ctx = { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana", role: "ADMIN", permissoes: permissoesTotais() } as any;
    expect((await definirAtivoCadastro("usuarios", "uC", false, ctx)).ok).toBe(true);
    expect(await unica()).toMatchObject({ acao: "Inativou o usuário “Caio Fictício”", mudancas: ["Situação: Ativo → Inativo"] });
  });

  it("preço: pelo cadastro e pelo estoque; o custo nunca vai com o valor", async () => {
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", { valorPadrao: 120 }, { entidade: "produtos", id: "p1" })).status).toBe(200);
    const l = await unica();
    expect(l.acao).toBe("Alterou o produto “Gás R410A”");
    expect(l.mudancas).toContain("Valor padrão: R$ 100,00 → R$ 120,00");
    expect(JSON.stringify(l)).not.toMatch(/argem/);
    expect((await prisma.empresaEvento.findMany())[0].tipo).toBe("TRILHA_PRECO");
    await prisma.empresaEvento.deleteMany({});
    const r = await chamar("estoque/[produtoId]/preco", "PUT", { modo: "preco", preco: 150 }, { produtoId: "p1" });
    if (r.status === 200) expect((await unica()).mudancas).toEqual(["Valor padrão: R$ 120,00 → R$ 150,00"]);
    else throw new Error(`${r.status} ${r.texto}`);
  });

  it("cadastro criado e excluído ficam com o nome, mesmo depois de sumir", async () => {
    const c = await chamar("cadastros/[entidade]", "POST", { nome: "Produto passageiro", valorPadrao: 9 }, { entidade: "produtos" });
    expect(c.status).toBe(201);
    const { excluirSemUso } = await import("@/lib/cadastros/excluir-sem-uso");
    expect((await excluirSemUso("produtos", c.json.id, "e1", "uA")).ok).toBe(true);
    expect((await trilha()).map((l) => l.acao)).toEqual(["Excluiu o produto “Produto passageiro”", "Criou o produto “Produto passageiro”"]);
  });

  it("comissão: a regra e o teto", async () => {
    const { salvarRegra } = await import("@/lib/comissoes/servidor");
    const { normalizarRegra } = await import("@/lib/comissoes/regras");
    const regra = (valor: number) => normalizarRegra({ quemTipo: "TODOS", papel: "VENDEDOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor } as any);
    const r = await salvarRegra("e1", regra(5), { criadoPorId: "uA" });
    expect(r.ok).toBe(true);
    await prisma.empresaEvento.deleteMany({});
    await salvarRegra("e1", regra(8), { id: (r as any).id, usuarioId: "uA" });
    expect((await unica()).mudancas).toEqual([expect.stringMatching(/^Regra: .*5% da venda → .*8% da venda$/)]);
    await prisma.empresaEvento.deleteMany({});
    const { salvarTeto, excluirTeto } = await import("@/lib/comissoes/executor-server");
    const t = await salvarTeto("e1", { quemTipo: "PESSOA", usuarioId: "uA", valor: 500 }, undefined, "uA");
    await salvarTeto("e1", { quemTipo: "PESSOA", usuarioId: "uA", valor: 700 }, (t as any).id, "uA");
    await excluirTeto("e1", (t as any).id, "uA");
    expect((await trilha()).map((l) => l.mudancas)).toEqual([["Valor: R$ 700,00"], ["Valor: R$ 500,00 → R$ 700,00"], ["Valor: R$ 500,00"]]);
  });

  it("folha: o salário com o antes e o depois, só para quem tem a permissão Folha", async () => {
    const r = await chamar("folha/colaboradores/[id]", "PUT", { regime: "CLT", salario: 2500, adicionalTipo: "NENHUM", descontaVt: true }, { id: "t1" });
    expect(r.status, r.texto).toBe(200);
    const l = await unica();
    expect(l.acao).toBe("Alterou os dados de folha de “Téo Fictício”");
    expect(l.mudancas).toContain("Salário: R$ 2.000,00 → R$ 2.500,00");
    const semFolha = { financeiro: { visualizar: true, fluxoCaixa: true, medicoes: true } } as Permissoes;
    expect(await trilha("e1", tiposVisiveis((m, a) => pode(semFolha, m, a, "OPERADOR")))).toEqual([]);
  });

  it("fatura em rascunho excluída: quem, qual e quanto", async () => {
    await prisma.medicao.create({ data: { id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-21", avulsa: true, status: "RASCUNHO", tokenPublico: "m".repeat(32), valorTotal: 300, valorLiquido: 300 } as any });
    const r = await chamar("medicoes/[id]", "DELETE", undefined, { id: "m1" });
    expect(r.status, r.texto).toBe(200);
    const l = await unica();
    expect(l.acao).toMatch(/^Excluiu a Fatura 21$/);
    expect(l.mudancas).toEqual(["Cliente: Colégio Fictício", "Valor: R$ 300,00"]);
  });

  it("repetição de despesa: mudar o valor, pausar e encerrar; a de folha vai para o grupo da folha", async () => {
    const base = { empresaId: "e1", favorecidoNome: "Imobiliária", valor: 1000, diaVencimento: 10, passoMeses: 1, inicioAno: 2030, inicioMes: 1, ocorrencias: 3 };
    await prisma.contaPagarRecorrencia.createMany({ data: [{ ...base, id: "r1", descricao: "Aluguel" }, { ...base, id: "r2", descricao: "Salário", tecnicoId: "t1" }] });
    const R = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
    await R.atualizarRecorrencia("e1", "r1", { valor: 1100 }, "uA");
    await R.pausarRecorrencia("e1", "r1", "uA");
    await R.encerrarRecorrencia("e1", "r1", "Mudança de endereço", "uA");
    await R.pausarRecorrencia("e1", "r2", "uA");
    const ls = await trilha("e1", ["TRILHA_DESPESA"]);
    expect(ls.map((l) => l.acao)).toEqual(["Encerrou a despesa recorrente “Aluguel”", "Pausou a despesa recorrente “Aluguel”", "Alterou a despesa recorrente “Aluguel”"]);
    expect(ls[2].mudancas).toEqual(["Valor: R$ 1.000,00 → R$ 1.100,00"]);
    expect(ls[0].mudancas).toContain("Motivo: Mudança de endereço");
    expect((await trilha("e1", ["TRILHA_FOLHA"])).map((l) => l.acao)).toEqual(["Pausou a despesa recorrente “Salário”"]);
  });

  it("exportação em massa: o que saiu e quantas linhas; a recusada não grava", async () => {
    const r = await chamar("ordens/export", "GET");
    expect(r.status, r.texto).toBe(200);
    expect(await unica()).toMatchObject({ acao: "Exportou “Ordens de serviço”", mudancas: ["0 registros", "Formato: CSV"] });
    await prisma.empresaEvento.deleteMany({});
    como("e1", { ordens: {} }, "OPERADOR");
    expect((await chamar("ordens/export", "GET")).status).toBe(403);
    expect(await trilha()).toEqual([]);
  });

  it("orçamento: cancelar e reabrir (também em massa) uma vez cada, e a mudança do total", async () => {
    await prisma.orcamento.create({ data: { id: "o1", empresaId: "e1", clienteId: "c1", criadoPorId: "uA", codigo: "ORC-1", nome: "Split", status: "RASCUNHO", totalGeral: 100, tokenPublico: "o".repeat(32) } as any });
    const { cancelarOrcamento, reativarOrcamento } = await import("@/lib/acoes-massa/regras");
    const ctx = { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana" } as any;
    await cancelarOrcamento("o1", ctx); await cancelarOrcamento("o1", ctx);
    await reativarOrcamento("o1", ctx);
    const { registrarMudancaDeTotal } = await import("@/lib/orcamentos/ciclo-server");
    await registrarMudancaDeTotal({ empresaId: "e1", orcamentoId: "o1", usuarioId: "uA", antes: 100, depois: "100.00" });
    await registrarMudancaDeTotal({ empresaId: "e1", orcamentoId: "o1", usuarioId: "uA", antes: 100, depois: 90 });
    const ev = await prisma.orcamentoEvento.findMany({ where: { orcamentoId: "o1" }, orderBy: { criadoEm: "asc" } });
    expect(ev.map((e: any) => [e.tipo, plano(e.detalhe), e.usuarioId])).toEqual([
      ["STATUS", "Cancelado", "uA"], ["STATUS", "Reaberto", "uA"], ["VALOR", "Total: R$ 100,00 → R$ 90,00", "uA"],
    ]);
  });

  it("item da OS: editar e excluir ficam no histórico da OS; conta bancária excluída, na trilha", async () => {
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", clienteId: "c1", numero: "OS-1", descricao: "Manutenção", criadoPorId: "uA" } as any });
    await prisma.osItemOrcamento.create({ data: { id: "it1", ordemServicoId: "os1", tipo: "PRODUTO", produtoId: "p1", descricao: "Gás R410A", quantidade: 2, valorUnitario: 50, valorTotal: 100 } as any });
    const p = await chamar("ordens/[id]/orcamento/[itemId]", "PUT", { descricao: "Gás R410A", quantidade: 3, valorUnitario: 50 }, { id: "os1", itemId: "it1" });
    expect(p.status, p.texto).toBe(200);
    expect((await chamar("ordens/[id]/orcamento/[itemId]", "DELETE", undefined, { id: "os1", itemId: "it1" })).status).toBe(200);
    const h = await prisma.osHistorico.findMany({ where: { ordemServicoId: "os1" }, orderBy: { criadoEm: "asc" } });
    expect(h.map((x: any) => [x.acao, plano(x.detalhes), x.usuarioId])).toEqual([
      ["Item da OS editado", "Gás R410A — quantidade: 2 → 3; total: R$ 100,00 → R$ 150,00", "uA"], ["Item da OS excluído", "Gás R410A: R$ 150,00", "uA"],
    ]);
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco errado" } });
    expect((await chamar("contas-bancarias/[id]", "DELETE", undefined, { id: "cb1" })).status).toBe(200);
    expect((await unica()).acao).toBe("Excluiu a conta bancária “Banco errado”");
  });

  it("contrato: a vigência e o cliente com o antes e o depois; salvar igual não grava", async () => {
    await prisma.cliente.create({ data: { id: "c9", empresaId: "e1", nome: "Clínica Fictícia", cpfCnpj: "22.222.222/0001-22" } });
    const corpo = {
      numero: "CT-1", clienteId: "c1", tipo: "LOCACAO", status: "ATIVO", dataInicio: "2030-01-01", dataFim: "2030-12-31", diaVencimento: 28,
      itens: [{ descricao: "Locação de condicionadores", quantidade: 1, valorUnitario: 1000 }],
    };
    const c = await chamar("contratos", "POST", corpo);
    expect(c.status, c.texto).toBe(201);
    const historico = async () => (await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: c.json.id }, orderBy: { createdAt: "asc" } })).map((h: any) => [h.motivo, h.usuarioId]);
    const antes = (await historico()).length;
    expect((await chamar("contratos/[id]", "PUT", corpo, { id: c.json.id })).status).toBe(200);
    expect(await historico()).toHaveLength(antes);
    const r = await chamar("contratos/[id]", "PUT", { ...corpo, clienteId: "c9", dataFim: "2031-12-31" }, { id: c.json.id });
    expect(r.status, r.texto).toBe(200);
    expect((await historico()).at(-1)).toEqual(["Fim da vigência: 31/12/2030 → 31/12/2031; Cliente: Colégio Fictício → Clínica Fictícia", "uA"]);
  });

  it("uma empresa não vê a trilha da outra, nem pelo id do usuário", async () => {
    const { registrarTrilha } = await import("@/lib/auditoria/trilha-server");
    await registrarTrilha({ empresaId: "e2", usuarioId: "uB", grupo: "PRECO", acao: "Alterou o produto", nome: "Da outra" });
    await registrarTrilha({ empresaId: "e1", usuarioId: "uB", grupo: "PRECO", acao: "Alterou o produto", nome: "Daqui" });
    expect((await trilha("e1")).map((l) => [l.acao, l.usuario])).toEqual([["Alterou o produto “Daqui”", "Suporte do Frivo"]]);
    expect((await trilha("e2")).map((l) => l.usuario)).toEqual(["Beto Fictício"]);
  });

  it("a trilha que falha fora da transação não derruba a ação já feita", async () => {
    const { registrarTrilha } = await import("@/lib/auditoria/trilha-server");
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(registrarTrilha({ empresaId: "nao-existe", usuarioId: null, grupo: "PRECO", acao: "X" })).resolves.toBeUndefined();
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });
});
