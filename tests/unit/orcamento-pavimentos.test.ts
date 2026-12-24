/**
 * Pavimento e ambiente nos itens: a regra pura (lib/orcamentos/grupos), a conta que se grava, a OS e o documento.
 * Sem pavimento nenhum, tudo sai como antes. Dados fictícios.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { agruparItens, copiarPavimento, emOrdem, grupoDaLinha, linhasComFaixas, linhasNaTela, moverLinha, passoDaLinha, posicoesValidas, proximoAmbiente, proximoPavimento } from "@/lib/orcamentos/grupos";
import { montarValoresOrcamento } from "@/lib/orcamento-helpers";
import { orcamentoSchema, type OrcamentoInput } from "@/lib/validations";
import { itensParaOs } from "@/lib/orcamentos/gerar-os";
import { mudancasDoOrcamento } from "@/lib/orcamentos/historico-campos";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const l = (nome: string, valor: number, pavimento?: string, ambiente?: string, ordem?: number) => ({ nome, valor, pavimento, ambiente, ordem });
const v = (x: { valor: number }) => x.valor;

describe("a regra dos grupos", () => {
  it("agrupa na ordem da primeira linha, soma ao centavo e deixa o que não tem pavimento no fim", () => {
    const g = agruparItens([l("a", 10.1), l("b", 20.2, "Térreo", "Recepção"), l("c", 0.3, "Térreo"), l("d", 5, "Cobertura"), l("e", 1.15, " terreo ", "recepcao")], v);
    expect(g.map((p) => [p.pavimento, p.subtotal])).toEqual([["Térreo", 21.65], ["Cobertura", 5], [null, 10.1]]);
    // A linha sem ambiente vem antes dos ambientes: não parece ser do último
    expect(g[0].ambientes.map((a) => [a.ambiente, a.subtotal, a.itens.map((i) => i.nome)])).toEqual([[null, 0.3, ["c"]], ["Recepção", 21.35, ["b", "e"]]]);
  });
  it("sem pavimento, as linhas saem como vieram e sem título", () => {
    const itens = [l("a", 1), l("b", 2, undefined, "Sala solta")];
    expect(linhasComFaixas(itens, v)).toEqual(itens.map((item) => ({ item, faixas: [] })));
    expect(grupoDaLinha(itens[1])).toEqual({ pavimento: null, ambiente: null });
  });
  it("o título traz o subtotal; o que sobra vira Outros itens", () => {
    const f = linhasComFaixas([l("a", 10, "Térreo", "Loja 1"), l("b", 5)], v).map((x) => x.faixas.map((t) => [t.nivel, t.nome, t.subtotal]));
    expect(f).toEqual([[["pavimento", "Térreo", 10], ["ambiente", "Loja 1", 10]], [["pavimento", "Outros itens", 5]]]);
  });
  it("serviços e produtos na posição da tela; o orçamento antigo (posição repetida) continua serviços e depois produtos", () => {
    expect(emOrdem([l("s0", 1, "A", undefined, 1)], [l("p0", 1, "A", undefined, 0), l("novo", 1)]).map((x) => x.nome)).toEqual(["p0", "s0", "novo"]);
    expect(emOrdem([l("s0", 1, undefined, undefined, 0)], [l("p0", 1, undefined, undefined, 0)]).map((x) => x.nome)).toEqual(["s0", "p0"]);
    expect(linhasNaTela([l("s0", 1, undefined, undefined, 9)], [l("p0", 1, undefined, undefined, 1)]).map((x) => x.nome)).toEqual(["s0", "p0"]);
  });
  it("nomes sugeridos e posições", () => {
    expect([proximoPavimento([]), proximoPavimento(["Térreo"]), proximoPavimento(["Térreo", "1º Pavimento"]), proximoAmbiente(["Ambiente 1"])]).toEqual(["Térreo", "1º pavimento", "2º pavimento", "Ambiente 2"]);
    expect([posicoesValidas([{ ordem: 0 }, { ordem: 0 }]), posicoesValidas([{ ordem: 1 }, {}]), posicoesValidas([]), posicoesValidas([{ ordem: 3 }, { ordem: 1 }])]).toEqual([false, false, false, true]);
  });
});

const dados = (x: Record<string, unknown>) => orcamentoSchema.parse({ clienteId: "c1", nome: "Obra fictícia", servicos: [], produtos: [], ...x }) as OrcamentoInput;
const linha = (descricao: string, valorUnitario: number, resto: Record<string, unknown> = {}) => ({ descricao, quantidade: 1, valorUnitario, ...resto });

describe("o que se grava", () => {
  it("leva pavimento, ambiente e a posição; a peça do material fica no grupo do serviço, depois de todas", () => {
    const material = { produtoId: null, descricao: "Suporte", unidade: "un", comportamento: "VENDA_A_PARTE", quantidade: 1, quantidadePadrao: 1, valorVendaUnit: 90, origem: "SOLTO" };
    const r = montarValoresOrcamento(dados({
      servicos: [linha("Instalação", 500, { pavimento: " Térreo ", ambiente: "Loja 1", ordem: 1, materiais: [material] })],
      produtos: [linha("Split", 3000, { pavimento: "Térreo", ordem: 0 }), linha("Duto", 100, { ambiente: "Loja 9", ordem: 2 })],
    }), 0, null);
    expect(r.servicos[0]).toMatchObject({ pavimento: "Térreo", ambiente: "Loja 1", ordem: 1 });
    expect(r.produtos.map((p) => [p.pavimento, p.ambiente, p.ordem])).toEqual([["Térreo", null, 0], [null, null, 2]]);
    expect(r.pecas[0]).toMatchObject({ pavimento: "Térreo", ambiente: "Loja 1", ordem: 3 });
    expect(r.totais.totalGeral).toBe(3690);
  });
  it("sem posição (ou repetida), cada lista numera a partir do zero, como sempre", () => {
    const r = montarValoresOrcamento(dados({ servicos: [linha("A", 1), linha("B", 1)], produtos: [linha("C", 1)] }), 0, null);
    expect([...r.servicos, ...r.produtos].map((x) => [x.ordem, x.pavimento])).toEqual([[0, null], [1, null], [0, null]]);
  });
  it("nome longo demais é recusado com o campo", () => {
    const r = orcamentoSchema.safeParse({ clienteId: "c1", nome: "X", servicos: [linha("A", 1, { pavimento: "x".repeat(61) })], produtos: [] });
    expect(r.success ? "" : r.error.issues[0].message).toBe("Pavimento com até 60 caracteres.");
  });
});

describe("a OS e o histórico", () => {
  const s = { id: "s1", descricao: "Instalação", quantidade: 1, valorUnitario: 500, valorTotal: 500, ordem: 1, pavimento: "Cobertura", ambiente: null };
  const p = { descricao: "Split", quantidade: 1, valorUnitario: 3000, valorTotal: 3000, ordem: 0, pavimento: "Térreo", ambiente: "Loja 1" };
  it("a OS recebe os itens no pavimento deles e na mesma ordem", () => {
    expect(itensParaOs([s], [p]).map((i) => [i.descricao, i.pavimento, i.ambiente])).toEqual([["Split", "Térreo", "Loja 1"], ["Instalação", "Cobertura", null]]);
    expect(itensParaOs([{ ...s, pavimento: null }], [{ ...p, pavimento: null }]).map((i) => i.descricao)).toEqual(["Instalação", "Split"]);
  });
  it("o histórico mostra a troca de pavimento", () => {
    const item = (pavimento: string | null) => ({ campos: [], itens: [{ grupo: "Produto" as const, descricao: "Split", valor: "1 × R$ 3.000,00", pavimento }] });
    expect(mudancasDoOrcamento(item("Térreo · Loja 1"), item("Cobertura"))).toEqual([{ campo: "Pavimento: Split", antes: "Térreo · Loja 1", depois: "Cobertura" }]);
  });
});

describe("o documento do cliente", () => {
  const doc = async (agrupado: boolean) => {
    const { OrcamentoDocumento } = await import("@/components/orcamento/orcamento-documento");
    const g = (pavimento: string, ambiente: string | null, ordem: number) => (agrupado ? { pavimento, ambiente, ordem } : { ordem });
    const orcamento = {
      codigo: "ORC-2026-0001", nome: "Climatização", status: "ENVIADO", criadoEm: new Date("2026-12-01T12:00:00Z"), totalServicos: 1000, totalProdutos: 3000, totalGeral: 3950,
      issAliquota: 5, descontoProdutos: 100, tipoDescontoProdutos: "VALOR",
      servicos: [{ descricao: "Instalação térreo", quantidade: 1, valorUnitario: 600, valorTotal: 600, ...g("Térreo", "Loja 1", 1) }, { descricao: "Instalação cobertura", quantidade: 1, valorUnitario: 400, valorTotal: 400, ...g("Cobertura", null, 3) }],
      produtos: [{ descricao: "Split 12.000", quantidade: 1, valorUnitario: 1200, valorTotal: 1200, ...g("Térreo", "Loja 1", 0) }, { descricao: "Split 18.000", quantidade: 1, valorUnitario: 1800, valorTotal: 1800, ...g("Cobertura", null, 2) }],
    };
    const div = renderToStaticMarkup(createElement(OrcamentoDocumento as any, { orcamento, empresa: { nome: "Clima Fictício", cnpj: "12345678000190" }, cliente: { nome: "Cliente Fictício", cpfCnpj: null } }));
    return div;
  };
  const tira = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ");
  it("com pavimento: uma tabela, os títulos com o subtotal (ISS embutido) e o total igual", async () => {
    const h = await doc(true), t = tira(h);
    expect([...h.matchAll(/data-faixa-grupo="(\w+)"/g)].map((m) => m[1])).toEqual(["pavimento", "ambiente", "pavimento"]);
    // 1.200,00 + 600,00 com 5% = 1.830,00; 1.800,00 + 420,00 = 2.220,00
    expect([...h.matchAll(/data-subtotal-faixa="true">([^<]+)</g)].map((m) => m[1])).toEqual(["1.830,00", "1.830,00", "2.220,00"]);
    expect(t).toMatch(/Térreo .*Loja 1 .*Split 12\.000.*Instalação térreo.*Cobertura .*Split 18\.000.*Instalação cobertura/);
    expect(t).toMatch(/Serviços R\$ 1\.050,00 Produtos R\$ 3\.000,00 Subtotal itens R\$ 4\.050,00 Desconto itens − R\$ 100,00/);
    expect(h).not.toContain('data-grupo-documento="serviços"');
    expect(t).toContain("R$ 3.950,00");
  });
  it("sem pavimento: as tabelas de sempre, sem título de grupo", async () => {
    const h = await doc(false);
    expect(h).not.toContain("data-faixa-grupo");
    expect(h).toContain('data-grupo-documento="serviços"');
    expect(h).toContain('data-grupo-documento="produtos"');
    expect(tira(h)).toContain("R$ 3.950,00");
  });
});

describe("mudar a ordem e copiar um pavimento", () => {
  type L = { id: string; grupo: "SERVICO" | "PRODUTO"; pavimento?: string | null; ambiente?: string | null; derivada?: object; materiais?: { id: string }[] };
  const i = (id: string, pavimento?: string, ambiente?: string, extra: Partial<L> = {}): L => ({ id, grupo: "SERVICO", pavimento, ambiente, ...extra });
  const produto = (id: string, extra: Partial<L> = {}): L => ({ id, grupo: "PRODUTO", ...extra });
  const ver = (l: L[] | null) => l?.map((x) => [x.id, x.pavimento, x.ambiente].filter(Boolean).join(" ")) ?? null;

  it("sem pavimento: serviço entre serviços, produto entre produtos; a peça dos materiais não anda", () => {
    const lista = [i("a"), i("b"), produto("x"), produto("y"), produto("p", { derivada: {} })];
    expect(ver(moverLinha(lista, "b", { id: "a", depois: false }))).toEqual(["b", "a", "x", "y", "p"]);
    expect(ver(moverLinha(lista, "x", { id: "y", depois: true }))).toEqual(["a", "b", "y", "x", "p"]);
    expect(moverLinha(lista, "a", { id: "x", depois: false })).toBeNull();
    expect(moverLinha(lista, "p", { id: "x", depois: false })).toBeNull();
    expect(passoDaLinha(lista, "b", 1)).toBeNull();
    expect(passoDaLinha(lista, "a", -1)).toBeNull();
    expect(ver(passoDaLinha(lista, "b", -1))).toEqual(["b", "a", "x", "y"]);
  });

  it("com pavimento: a linha fica no grupo do lugar em que cai", () => {
    const lista = [i("a", "Térreo", "Loja"), i("b", "Térreo", "Copa"), produto("x", { pavimento: "Cobertura" })];
    expect(ver(moverLinha(lista, "x", { id: "a", depois: true }))).toEqual(["a Térreo Loja", "x Térreo Loja", "b Térreo Copa"]);
    expect(ver(moverLinha(lista, "a", { grupo: { pavimento: "Cobertura", ambiente: null } }))).toEqual(["b Térreo Copa", "a Cobertura", "x Cobertura"]);
    expect(ver(moverLinha(lista, "x", { grupo: { pavimento: "Térreo", ambiente: "Copa" } }))).toEqual(["a Térreo Loja", "x Térreo Copa", "b Térreo Copa"]);
    expect(ver(moverLinha(lista, "a", { grupo: { pavimento: "Subsolo", ambiente: null } }))).toEqual(["b Térreo Copa", "x Cobertura", "a Subsolo"]);
  });

  it("pelas setas: troca dentro do grupo e, na ponta, passa para o vizinho", () => {
    const lista = [i("a", "Térreo"), i("b", "Térreo"), i("c", "Cobertura")];
    expect(ver(passoDaLinha(lista, "a", 1))).toEqual(["b Térreo", "a Térreo", "c Cobertura"]);
    expect(ver(passoDaLinha(lista, "b", 1))).toEqual(["a Térreo", "b Cobertura", "c Cobertura"]);
    expect(ver(passoDaLinha(lista, "c", -1))).toEqual(["a Térreo", "b Térreo", "c Térreo"]);
  });

  it("copia os itens com ambiente e materiais, com números novos, e deixa a peça de fora", () => {
    let k = 0;
    const lista = [i("a", "Térreo", "Loja", { materiais: [{ id: "m1" }] }), produto("p", { pavimento: "Térreo", ambiente: "Loja", derivada: {} }), i("c", "Cobertura")];
    const copia = copiarPavimento(lista, " terreo", " 1º  pavimento ", () => `n${k++}`);
    expect(copia).toEqual([{ id: "n0", grupo: "SERVICO", pavimento: "1º pavimento", ambiente: "Loja", ordem: undefined, materiais: [{ id: "n1" }] }]);
    expect(lista[0].materiais).toEqual([{ id: "m1" }]);
  });
});
