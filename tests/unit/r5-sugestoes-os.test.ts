/**
 * R5: o orçamento que nasce da OS já vem com os itens do catálogo que o que foi visto nela pede, e com o nome feito do
 * contexto (lib/orcamentos/sugestoes-os). Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { capacidadeBtu, nomeDoOrcamentoDaOs, sugerirItensDaOs, type EquipamentoDaOs, type ItemDoCatalogo, type TrechoDaOs } from "@/lib/orcamentos/sugestoes-os";

const item = (id: string, nome: string, valorPadrao = 100): ItemDoCatalogo => ({ id, nome, valorPadrao });
const SERVICOS = [
  item("s-bandeja", "Troca de bandeja de condensado", 220),
  item("s-mangueira", "Troca de mangueira de dreno", 90),
  item("s-desobs", "Desobstrução de dreno", 120),
  item("s-hig", "Higienização"),
  item("s-corretiva", "Manutenção Corretiva"),
  item("s-recarga", "Recarga de Gás"),
  item("s-filtro", "Limpeza de Filtro"),
  item("s-capacitor", "Troca de capacitor"),
];
const PRODUTOS = [
  item("p-bandeja-18", "Bandeja de condensado split 18000 BTU", 160),
  item("p-bandeja-9", "Bandeja de condensado split 9000 BTU", 120),
  item("p-mangueira", "Mangueira de dreno 1/2 pol", 15),
  item("p-capacitor", "Capacitor 35uF"),
  item("p-r22", "Gás R22"),
  item("p-r410", "Gás R410A"),
  item("p-filtro", "Filtro de Ar"),
];
const EQUIPS = [
  { id: "e-recepcao", titulo: "Split recepção", capacidadeBtu: 12000 },
  { id: "e-reuniao", titulo: "Split sala de reunião", capacidadeBtu: 18000 },
  { id: "e-diretoria", titulo: "Split diretoria", capacidadeBtu: 9000 },
];
const sugerir = (trechos: TrechoDaOs[], equipamentos: readonly EquipamentoDaOs[] = EQUIPS) => sugerirItensDaOs({ trechos, equipamentos, servicos: SERVICOS, produtos: PRODUTOS });
const ids = (r: ReturnType<typeof sugerir>) => r.itens.map((i) => i.catalogoId);

describe("itens que o que foi visto na OS pede", () => {
  it("o ponto do número não corta a frase, e \"mão de obra\" não puxa outro serviço", () => {
    const r = sugerirItensDaOs({
      trechos: [{ fonte: "PEDIDO", texto: "Trocar o compressor scroll de 48.000 BTU/h e mão de obra. Limpar o dreno" }], equipamentos: EQUIPS.slice(0, 1),
      servicos: [item("s-compressor", "Troca de compressor"), item("s-eletrica", "Mão de obra de elétrica"), item("s-dreno", "Limpeza de dreno")], produtos: [],
    });
    expect(r.itens.map((i) => [i.catalogoId, i.motivo])).toEqual([
      ["s-compressor", "Pedido do técnico: “Trocar o compressor scroll de 48.000 BTU/h e mão de obra”"],
      ["s-dreno", "Pedido do técnico: “Limpar o dreno”"],
    ]);
  });

  it("o pedido do técnico: a troca da bandeja e do dreno, a peça da capacidade do equipamento citado", () => {
    const r = sugerir([{ fonte: "PEDIDO", texto: "Bandeja do split da sala de reunião trincada; trocar bandeja e dreno." }]);
    expect(ids(r)).toEqual(["s-bandeja", "s-mangueira", "p-bandeja-18", "p-mangueira"]);
    expect(r.itens.every((i) => i.quantidade === 1)).toBe(true);
    expect(r.itens[0]).toMatchObject({ tipo: "SERVICO", nome: "Troca de bandeja de condensado", valorUnitario: 220, motivo: "Pedido do técnico: “Bandeja do split da sala de reunião trincada”" });
    expect(r.equipamentosCitados).toEqual(["e-reuniao"]);
  });

  it("ação escrita que o serviço não faz não entra; o genérico (Manutenção Corretiva) nunca entra sozinho", () => {
    const r = sugerir([{ fonte: "PEDIDO", texto: "Trocar o dreno do split da diretoria" }]);
    expect(ids(r)).toEqual(["s-mangueira", "p-mangueira"]);
    expect(ids(sugerir([{ fonte: "PEDIDO", texto: "Dreno da diretoria entupido" }]))).toEqual(["s-desobs"]);
    expect(ids(sugerir([{ fonte: "PEDIDO", texto: "Ver o equipamento, está com problema" }]))).toEqual([]);
  });

  it("peça com capacidade só para o equipamento de capacidade conhecida e igual; sem saber, nenhuma", () => {
    expect(ids(sugerir([{ fonte: "PEDIDO", texto: "Bandeja do split diretoria quebrada" }]))).toEqual(["s-bandeja", "p-bandeja-9"]);
    const semCapacidade = EQUIPS.map((e) => ({ ...e, capacidadeBtu: null }));
    expect(ids(sugerir([{ fonte: "PEDIDO", texto: "Bandeja do split diretoria quebrada" }], semCapacidade))).toEqual(["s-bandeja"]);
  });

  it("o que já foi feito (checklist e relato) não sugere; o defeito achado, sim; a quantidade conta os equipamentos", () => {
    const r = sugerir([
      { fonte: "ATENCAO", texto: "Dreno: Lodo na bandeja, dreno lavado com água sob pressão", equipamentoId: "e-reuniao" },
      { fonte: "RELATO", texto: "Higienização completa dos três splits. Dreno da sala de reunião com acúmulo de lodo, desobstruído." },
      { fonte: "ATENCAO", texto: "Capacitor: estufado e queimado", equipamentoId: "e-recepcao" },
      { fonte: "ATENCAO", texto: "Capacitor: queimado", equipamentoId: "e-diretoria" },
    ]);
    expect(ids(r)).toEqual(["s-capacitor", "p-capacitor"]);
    expect(r.itens.map((i) => i.quantidade)).toEqual([2, 2]);
    expect(r.itens[0].motivo).toBe("Checklist em atenção: “Capacitor: estufado e queimado”");
  });

  it("serviço só com a ação (Higienização) só quando o técnico a pediu; gás sem dizer qual não escolhe a peça", () => {
    expect(ids(sugerir([{ fonte: "RELATO", texto: "Feita a higienização dos splits" }]))).toEqual([]);
    expect(ids(sugerir([{ fonte: "PEDIDO", texto: "Fazer higienização dos splits do térreo" }]))).toEqual(["s-hig"]);
    expect(ids(sugerir([{ fonte: "PEDIDO", texto: "Fazer recarga de gás, vazando" }]))).toEqual(["s-recarga"]);
    expect(ids(sugerir([{ fonte: "PEDIDO", texto: "Fazer recarga de gás R410A" }]))).toEqual(["s-recarga", "p-r410"]);
  });

  it("o pedido do técnico vem antes do checklist; no máximo 8", () => {
    const r = sugerir([
      { fonte: "ATENCAO", texto: "Filtro: rasgado, trocar", equipamentoId: "e-recepcao" },
      { fonte: "PEDIDO", texto: "Trocar capacitor da recepção" },
    ]);
    expect(ids(r)).toEqual(["s-capacitor", "p-capacitor", "p-filtro"]);
    const muitos = Array.from({ length: 12 }, (_, i) => item(`x${i}`, `Peça especial ${["alfa", "beta", "gama", "delta", "eta", "teta", "iota", "kapa", "lambda", "mi", "ni", "csi"][i]}`));
    const texto = "Trocar peça alfa, beta, gama, delta, eta, teta, iota, kapa, lambda, mi, ni e csi";
    expect(sugerirItensDaOs({ trechos: [{ fonte: "PEDIDO", texto }], equipamentos: [], servicos: [], produtos: muitos }).itens.length).toBeLessThanOrEqual(8);
  });

  it("a capacidade do equipamento pelo campo ou pelo modelo", () => {
    expect([capacidadeBtu("18.000 BTU"), capacidadeBtu("Dual Inverter 18"), capacidadeBtu("FTKP 12"), capacidadeBtu("12k"), capacidadeBtu("Modelo X"), capacidadeBtu(null)])
      .toEqual([18000, 18000, 12000, 12000, null, null]);
  });
});

describe("o nome do orçamento que nasce da OS", () => {
  it("o 1º item, +N, o equipamento e o cliente; sem item, o número da OS; o tipo da OS não entra", () => {
    expect(nomeDoOrcamentoDaOs({ itens: [{ nome: "Troca de bandeja de condensado" }, { nome: "Mangueira" }], equipamentos: ["Split sala de reunião"], cliente: "Bom Preço", numeroOs: "OS-1" }))
      .toBe("Troca de bandeja de condensado +1 · Split sala de reunião — Bom Preço");
    expect(nomeDoOrcamentoDaOs({ itens: [{ nome: "Troca de capacitor" }], equipamentos: ["A", "B"], cliente: "Bom Preço", numeroOs: "OS-1" }))
      .toBe("Troca de capacitor · 2 equipamentos — Bom Preço");
    expect(nomeDoOrcamentoDaOs({ itens: [], equipamentos: [], cliente: "Bom Preço", numeroOs: "OS-2024-0002" })).toBe("Orçamento da OS-2024-0002 — Bom Preço");
    expect(nomeDoOrcamentoDaOs({ itens: [{ nome: "x".repeat(200) }], equipamentos: [], cliente: null, numeroOs: "OS-1" }).length).toBeLessThanOrEqual(120);
  });
});
