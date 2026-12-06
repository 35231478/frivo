/**
 * Revisão do relatório ao cliente (REL-4453): as regras puras que a página e o PDF usam do mesmo jeito.
 *  - R7 o checklist igual em todos (separarChecklistComum); R9 a observação que só repete a situação;
 *  - R4 o QR sem "QR QR-"; R10 o tipo sem o complemento entre parênteses; R2 o tempo em serviço com as pausas;
 *  - R8 o limite por equipamento (padrão: todas) e a divisão justa; R11 a foto geral só marcada;
 *  - R5 o serviço uma vez e a equipe; R6 a numeração igual na tabela e nos blocos.
 */
import { describe, expect, it } from "vitest";
import { separarChecklistComum, rotuloComum, textoItensComuns } from "@/lib/relatorio-os/checklist-comum";
import { soRepeteSituacao } from "@/lib/relatorio-os/situacao";
import { encontradoNoEquipamento, textoQr } from "@/lib/relatorio-os/resumo-equipamentos";
import { semComplementoDoTipo, type BlocoEquipamento, type FotoRelatorio } from "@/lib/relatorio-os/dados";
import { textoTempoEmServico } from "@/lib/relatorio-os/horas";
import { fotoNoRelatorio, limitarFotosPorEquipamento, limiteFotosValido } from "@/lib/relatorio-os/fotos";
import { montarConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";

type ItemTipo = BlocoEquipamento["checklistTipo"][number]["itens"][number];
const item = (texto: string, x: Partial<ItemTipo> = {}): ItemTipo => ({ texto, status: "OK", observacao: null, medicao: null, audio: false, ...x });
const bloco = (id: string, itens: ItemTipo[], x: Partial<BlocoEquipamento> = {}): BlocoEquipamento => ({
  id, local: { principal: `Sala ${id}`, complemento: null, unidade: null }, titulo: `Split ${id}`, descricao: "Split Hi-Wall", fabricante: "LG", tag: null, numeroSerie: null,
  checklist: [], observacoes: [], fotos: [], resumoChecklist: { ok: itens.length, atencao: 0, naoSeAplica: 0, medicoes: 0 },
  checklistTipo: [{ atividade: "Higienização", itens }], ...x,
});
const PADRAO = () => [item("Produto aplicado na evaporadora e bandeja"), item("Dreno livre")];

describe("R7: o checklist igual em todos sai uma vez", () => {
  it("todos iguais: a linha 'Em todos os N' e os blocos sem checklist", () => {
    const { comum, blocos } = separarChecklistComum([bloco("1", PADRAO()), bloco("2", PADRAO()), bloco("3", PADRAO())]);
    expect(rotuloComum(comum!)).toBe("Em todos os 3");
    expect(textoItensComuns(comum!)).toBe("Produto aplicado na evaporadora e bandeja OK · Dreno livre OK");
    expect(blocos.every((b) => b.checklistTipo.length === 0)).toBe(true);
  });

  it("a exceção fica no bloco: outro resultado, com observação ou medição, ou item que nem todos têm", () => {
    const { comum, blocos } = separarChecklistComum([
      bloco("1", PADRAO()),
      bloco("2", [item("Produto aplicado na evaporadora e bandeja"), item("Dreno livre", { status: "ATENCAO", observacao: "entupido" })]),
      bloco("3", [...PADRAO(), item("Tensão", { status: null, medicao: { valor: 220, unidade: "V", faixa: null, fora: false } })]),
    ]);
    expect(comum!.itens.map((i) => i.texto)).toEqual(["Produto aplicado na evaporadora e bandeja"]);
    expect(blocos.map((b) => b.checklistTipo.flatMap((g) => g.itens.map((i) => i.texto)))).toEqual([["Dreno livre"], ["Dreno livre"], ["Dreno livre", "Tensão"]]);
  });

  it("um equipamento só, ou nada em comum: como veio", () => {
    expect(separarChecklistComum([bloco("1", PADRAO())]).comum).toBeNull();
    const dois = [bloco("1", [item("A")]), bloco("2", [item("B")])];
    expect(separarChecklistComum(dois)).toEqual({ comum: null, blocos: dois });
  });

  it("o texto do item é comparado sem acento, caixa e pontuação", () => {
    const { comum } = separarChecklistComum([bloco("1", [item("Dreno livre.")]), bloco("2", [item("dreno LIVRE")])]);
    expect(comum!.itens).toEqual([{ texto: "Dreno livre.", resultado: "OK" }]);
  });
});

describe("R9: a observação que só repete a situação", () => {
  it("some no Normal; a que diz outra coisa fica; noutra situação também fica", () => {
    expect(soRepeteSituacao("Em funcionamento", "FUNCIONANDO")).toBe(true);
    expect(soRepeteSituacao("em funcionamento.", "FUNCIONANDO")).toBe(true);
    expect(soRepeteSituacao("Em funcionamento, mas com ruído", "FUNCIONANDO")).toBe(false);
    expect(soRepeteSituacao("Em funcionamento", null)).toBe(false);
    const b = bloco("1", [], { observacoes: ["Em funcionamento"] });
    expect(encontradoNoEquipamento(b, "FUNCIONANDO")).toEqual([]);
    expect(encontradoNoEquipamento({ ...b, observacoes: ["Filtro trocado"] }, "FUNCIONANDO")).toEqual(["Filtro trocado"]);
  });
});

describe("R4, R10 e R2", () => {
  it("o QR sem repetir a sigla", () => {
    expect(textoQr("QR-1525")).toBe("QR-1525");
    expect(textoQr("qr 77")).toBe("qr 77");
    expect(textoQr("1525")).toBe("QR 1525");
  });
  it("o tipo do equipamento sem o complemento entre parênteses", () => {
    expect(semComplementoDoTipo("Split Hi-Wall (parede)")).toBe("Split Hi-Wall");
    expect(semComplementoDoTipo("Cassete (4 vias) 36.000")).toBe("Cassete 36.000");
    expect(semComplementoDoTipo("(parede)")).toBe("(parede)");
  });
  it("o tempo em serviço diz as pausas", () => {
    expect(textoTempoEmServico({ duracaoMin: 343, pausasMin: 98 })).toBe("5 h 43 min (pausas 1 h 38 min)");
    expect(textoTempoEmServico({ duracaoMin: 150, pausasMin: 0 })).toBe("2 h 30 min");
    expect(textoTempoEmServico({ duracaoMin: null, pausasMin: null })).toBeNull();
  });
});

describe("R8 e R11: as fotos", () => {
  const f = (momento: FotoRelatorio["momento"], i: number): FotoRelatorio => ({ url: `u${momento}${i}`, legenda: "", momento });
  const fotos = [f("ANTES", 1), f("ANTES", 2), f("ANTES", 3), f("DEPOIS", 1), f("DEPOIS", 2), f(null, 1)];

  it("sem limite (o padrão), todas; com limite, primeiro uma de antes e uma de depois, na ordem original", () => {
    expect(limitarFotosPorEquipamento(fotos, null)).toBe(fotos);
    expect(limitarFotosPorEquipamento(fotos, 0)).toBe(fotos);
    expect(limitarFotosPorEquipamento(fotos, 20)).toBe(fotos);
    expect(limitarFotosPorEquipamento(fotos, 2).map((x) => x.url)).toEqual(["uANTES1", "uDEPOIS1"]);
    expect(limitarFotosPorEquipamento(fotos, 4)).toHaveLength(4);
    expect(limiteFotosValido(null)).toBe(true);
    expect(limiteFotosValido(4)).toBe(true);
    expect(limiteFotosValido(3)).toBe(false);
    expect(limiteFotosValido("4")).toBe(false);
  });

  it("a foto de equipamento entra; a geral só marcada; a escolha do escritório vale", () => {
    expect(fotoNoRelatorio({ equipamentoId: "q1" })).toBe(true);
    expect(fotoNoRelatorio({ equipamentoId: null })).toBe(false);
    expect(fotoNoRelatorio({ equipamentoId: null, noRelatorio: true })).toBe(true);
    expect(fotoNoRelatorio({ equipamentoId: "q1", noRelatorio: false })).toBe(false);
  });
});

describe("R5 e R6 no conteúdo", () => {
  const conteudo = (titulo: string, limite: number | null = null) => montarConteudoAtividade({
    tipoOs: { nome: "Higienização Química", modeloRelatorio: "HIGIENIZACAO", relatorioFotosPorEquipamento: limite },
    atividade: { titulo, tecnico: { nome: "Rafael" }, tecnicosEquipe: [{ tecnico: { nome: "Diego" } }], equipe: { nome: "Norte" } },
    cliente: { cpfCnpj: "33.333.333/0001-33" }, unidade: null,
    blocos: [bloco("1", PADRAO(), { situacao: "FUNCIONANDO" }), bloco("2", PADRAO(), { situacao: "PARADO" })],
  });

  it("o serviço uma vez (o título só quando diz outra coisa) e a equipe com os nomes", () => {
    const c = conteudo("Higienização química");
    expect(c.execucao.servico).toBe("Higienização Química");
    expect(c.execucao.equipe).toContain("Norte");
    expect(c.execucao.equipe).toContain("Rafael");
    expect(c.execucao.equipe).toContain("Diego");
    expect(conteudo("Ala sul").execucao.servico).toBe("Higienização Química · Ala sul");
  });

  it("o número de cada equipamento é a posição na tabela, e os blocos vêm na mesma ordem", () => {
    const c = conteudo("x");
    expect(c.linhas.map((l) => l.id)).toEqual(["2", "1"]);
    expect(c.numeros).toEqual({ 2: 1, 1: 2 });
    expect(c.blocos.map((b) => b.id)).toEqual(["2", "1"]);
    expect(c.checklistComum!.total).toBe(2);
    expect(c.contagem).toBe("2 equipamentos higienizados · 1 parado");
  });
});
