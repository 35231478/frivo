/**
 * DA VISTORIA AO ORÇAMENTO — as regras puras: as medidas do app (ler, escrever, validar), a linha de instalação que cada
 * ambiente pede no catálogo, a junção com o que o texto pediu, a quantidade escrita e a fila do aparelho.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contarAmbientes, detalheDaMedida, lerMedidas, lerNumero, textoDoPedido, type MedidaAmbiente } from "@/lib/tecnico/medidas";
import { OBS_ORCAMENTO_MAX, detalheHistoricoOrcamento, orcamentoNaTela, precisaOrcamentoSchema } from "@/lib/tecnico/precisa-orcamento";
import { descricaoDaVistoria, faixaDoServico, itensDasMedidas, juntarItens, pedeInstalacao, servicoDaMedida } from "@/lib/orcamentos/vistoria";
import { sugerirItensDaOs } from "@/lib/orcamentos/sugestoes-os";
import { OBS_TECNICO_MAX } from "@/lib/orcamentos/pendencia";
import { aplicarMetros } from "@/lib/orcamentos/metros-linha";

const m = (o: Partial<MedidaAmbiente> = {}): MedidaAmbiente => ({ ambiente: "Showroom", area: 40, btu: 24000, metros: 8, aparelhos: 1, ...o });
const s = (id: string, nome: string, valorPadrao = 100) => ({ id, nome, valorPadrao });

describe("as medidas", () => {
  it("o texto do ambiente: só o que foi medido, com 'cada' em mais de um aparelho", () => {
    expect(detalheDaMedida(m())).toBe("40 m², 1 aparelho de 24.000 BTU/h, 8 m de tubulação");
    expect(detalheDaMedida(m({ area: 18.5, btu: 12000, metros: 5, aparelhos: 2 }))).toBe("18,5 m², 2 aparelhos de 12.000 BTU/h, 5 m de tubulação cada");
    expect(detalheDaMedida(m({ area: null, btu: null, metros: null }))).toBe("1 aparelho");
    expect([0, 1, 2].map(contarAmbientes)).toEqual(["Nenhum ambiente medido", "1 ambiente medido", "2 ambientes medidos"]);
  });
  it("o número do celular: vírgula, milhar, vazio e o que não é número", () => {
    expect([lerNumero("7,5"), lerNumero("7.5"), lerNumero("1.200"), lerNumero("1.200,5"), lerNumero(" ")]).toEqual([7.5, 7.5, 1200, 1200.5, null]);
    expect([lerNumero("8m"), lerNumero("-3"), lerNumero(",")].every((n) => Number.isNaN(n as number))).toBe(true);
  });
  it("o que está gravado errado fica de fora, sem derrubar", () => {
    expect(lerMedidas([m(), { ambiente: "" }, null, m({ ambiente: "Sala", metros: -1 })])).toEqual([m()]);
    expect(lerMedidas(null)).toEqual([]);
    expect(lerMedidas("x")).toEqual([]);
  });
  it("o pedido como o escritório lê: a observação e um ambiente por linha", () => {
    expect(textoDoPedido(" 2 pontos elétricos ", [m()])).toBe("2 pontos elétricos\nShowroom: 40 m², 1 aparelho de 24.000 BTU/h, 8 m de tubulação");
    expect(textoDoPedido(null, null)).toBeNull();
  });
});

describe("a gravação do app", () => {
  it("aceita as medidas, recusa a inválida e continua aceitando a gravação sem elas (aparelho com a versão anterior)", () => {
    expect(precisaOrcamentoSchema.safeParse({ marcado: true, observacao: null, medidas: [m()] }).success).toBe(true);
    expect(precisaOrcamentoSchema.safeParse({ marcado: true, medidas: [m({ aparelhos: 0 })] }).success).toBe(false);
    expect(precisaOrcamentoSchema.safeParse({ marcado: true, observacao: "x" }).success).toBe(true);
  });
  it("a observação do app tem o mesmo limite do escritório (antes, 280)", () => {
    expect(OBS_ORCAMENTO_MAX).toBe(OBS_TECNICO_MAX);
  });
  it("a tela com a fila: a última lista vale; sem medidas na gravação, ficam as do servidor; desmarcar limpa", () => {
    const servidor = { precisa: true, observacao: "a", medidas: [m()], aoConcluir: true };
    expect(orcamentoNaTela(servidor, [{ tipo: "precisaOrcamento", dados: { marcado: true, observacao: "b", medidas: [m(), m({ ambiente: "Sala" })] } }]).medidas).toHaveLength(2);
    expect(orcamentoNaTela(servidor, [{ tipo: "precisaOrcamento", dados: { marcado: true, observacao: "b" } }]).medidas).toEqual([m()]);
    expect(orcamentoNaTela(servidor, [{ tipo: "precisaOrcamento", dados: { marcado: false } }]).medidas).toEqual([]);
  });
  it("o histórico da OS diz o que foi medido", () => {
    expect(detalheHistoricoOrcamento("Vistoria", { marcado: true, observacao: null, medidas: [m()] })).toContain("Medidas: Showroom: 40 m²");
  });
});

describe("o serviço de cada ambiente", () => {
  const catalogo = [s("s12", "Instalação de split até 12.000 BTU/h"), s("s24", "Instalação de split até 24.000 BTU/h"), s("limpa", "Limpeza de split até 24.000 BTU/h"), s("des", "Desinstalação de split até 24.000 BTU/h")];
  it("a capacidade no nome: teto, faixa, exata e nenhuma", () => {
    expect(faixaDoServico("Instalação até 24.000 BTU/h")).toEqual({ min: 0, max: 24000 });
    expect(faixaDoServico("Instalação 9.000 a 12.000 BTU")).toEqual({ min: 9000, max: 12000 });
    expect(faixaDoServico("Instalação split 18000")).toEqual({ min: 18000, max: 18000 });
    expect(faixaDoServico("Instalação acima de 30.000 BTU")).toEqual({ min: 30000, max: Infinity });
    expect(faixaDoServico("Instalação de split")).toBeNull();
  });
  it("o de menor capacidade que atende; nunca limpeza nem desinstalação; acima de todos, nenhum", () => {
    expect(servicoDaMedida(m({ btu: 9000 }), catalogo)?.id).toBe("s12");
    expect(servicoDaMedida(m({ btu: 18000 }), catalogo)?.id).toBe("s24");
    expect(servicoDaMedida(m({ btu: 36000 }), catalogo)).toBeNull();
  });
  it("na dúvida não adivinha: dois com o mesmo teto, ou sem capacidade medida com mais de um", () => {
    expect(servicoDaMedida(m(), [s("a", "Instalação de split até 24.000 BTU/h"), s("b", "Instalação de cassete até 24.000 BTU/h")])).toBeNull();
    expect(servicoDaMedida(m({ btu: null }), catalogo)).toBeNull();
    expect(servicoDaMedida(m({ btu: null }), [catalogo[1], catalogo[2]])?.id).toBe("s24");
  });
  it("uma linha por ambiente, com aparelhos, metros e o ambiente na observação", () => {
    const itens = itensDasMedidas({ medidas: [m(), m({ ambiente: "Escritório", area: 18, btu: 12000, metros: 5, aparelhos: 2 })], servicos: catalogo, instalacao: true });
    expect(itens.map((i) => [i.catalogoId, i.quantidade, i.metros])).toEqual([["s24", 1, 8], ["s12", 2, 5]]);
    expect(itens[1].observacao).toBe("Escritório: 18 m², 2 aparelhos de 12.000 BTU/h, 5 m de tubulação cada");
  });
  it("sem sinal de instalação (sem metros e sem 'instalar'), a medida não vira serviço", () => {
    expect(itensDasMedidas({ medidas: [m({ metros: null })], servicos: catalogo, instalacao: false })).toEqual([]);
    expect(pedeInstalacao("Vistoria para instalar ar-condicionado")).toBe(true);
    expect(pedeInstalacao("Desinstalação do aparelho", null, "limpeza")).toBe(false);
  });
});

describe("juntar com o que o texto pediu", () => {
  const item = (id: string, nome: string, tipo: "SERVICO" | "PRODUTO" = "SERVICO") => ({ tipo, catalogoId: id, nome, quantidade: 1, valorUnitario: 1, motivo: "" });
  it("não repete o serviço, nem outra instalação; os demais seguem, uma vez", () => {
    const r = juntarItens([item("s24", "Instalação de split até 24.000 BTU/h")], [item("s24", "Instalação de split até 24.000 BTU/h"), item("s12", "Instalação de split até 12.000 BTU/h"), item("pe", "Ponto elétrico dedicado"), item("pe", "Ponto elétrico dedicado")]);
    expect(r.map((i) => i.catalogoId)).toEqual(["s24", "pe"]);
  });
  it("sem medida, o texto vale inteiro", () => {
    expect(juntarItens([], [item("s12", "Instalação de split até 12.000 BTU/h")])).toHaveLength(1);
  });
});

describe("a quantidade que o técnico escreveu", () => {
  const servicos = [s("pe", "Ponto elétrico dedicado", 350), s("lq", "Limpeza química", 320)];
  const qtd = (texto: string, fonte: "PEDIDO" | "RELATO" = "PEDIDO") => sugerirItensDaOs({ trechos: [{ fonte, texto }], equipamentos: [], servicos, produtos: [] }).itens.map((i) => [i.catalogoId, i.quantidade]);
  it("em algarismo ou por extenso, colada no objeto", () => {
    expect(qtd("Precisa de 2 pontos elétricos dedicados")).toEqual([["pe", 2]]);
    expect(qtd("precisa de dois pontos elétricos", "RELATO")).toEqual([["pe", 2]]);
  });
  it("sem número, uma; a medida de outra coisa não conta", () => {
    expect(qtd("Precisa de ponto elétrico")).toEqual([["pe", 1]]);
    expect(qtd("Ponto elétrico a 8 m do quadro")).toEqual([["pe", 1]]);
  });
});

describe("a descrição e os metros", () => {
  it("os ambientes e os equipamentos, um por linha (segue para a OS gerada)", () => {
    expect(descricaoDaVistoria("OS-1275", [m()], [])).toBe("Ambientes medidos na OS-1275:\n- Showroom: 40 m², 1 aparelho de 24.000 BTU/h, 8 m de tubulação");
    expect(descricaoDaVistoria("OS-1", [m()], [{ titulo: "Split", detalhe: null }])).toContain("\n\nEquipamentos da OS-1:\n- Split");
    expect(descricaoDaVistoria("OS-1", [], [])).toBeNull();
  });
  it("os metros medidos recalculam o material do kit (tubo por metro, suporte não)", () => {
    const r = aplicarMetros([{ quantidade: 3, quantidadePadrao: 3, escalaComprimento: true, quantidadePorMetro: 1 }, { quantidade: 1, quantidadePadrao: 1 }], 8);
    expect(r.map((x) => x.quantidade)).toEqual([8, 1]);
  });
});

describe("SQL de produção", () => {
  it("só uma coluna nova que aceita vazio, com IF NOT EXISTS, sem mexer em dado", () => {
    const sql = readFileSync("prisma/sql/2027-07-05_vistoria_medidas.sql", "utf8").split("\n").filter((l) => !l.startsWith("--")).join("\n");
    expect(sql.match(/ALTER TABLE/g)).toHaveLength(1);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "medidas_orcamento" JSONB;/);
    expect(sql).not.toMatch(/\b(DROP|UPDATE|DELETE|INSERT|NOT NULL|DEFAULT|RENAME)\b/);
  });
});
