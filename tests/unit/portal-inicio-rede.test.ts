/**
 * O Início do portal numa rede com 40 locais: o orçamento e a confirmação dizem de qual local são, muitos orçamentos
 * viram uma linha só (que leva à aba Orçamentos), e o equipamento parado vem antes do que está em atenção.
 */
import { describe, expect, it } from "vitest";
import { ORCAMENTOS_NO_INICIO, itensAguardando, type DadosAguardando } from "@/lib/portal/inicio";
import { paradosPrimeiro } from "@/lib/ocorrencias/portal-server";

const vazio: DadosAguardando = { verValores: true, orcamentos: [], faturasAprovar: [], podeAprovarFaturas: false, faturasAbertas: [], confirmar: [], pedidosSemCompra: 0, contratosVencendo: [] };
const orc = (i: number, extra = {}) => ({ id: `o${i}`, codigo: `ORC-${i}`, nome: "Troca do compressor", proposta: false, total: 100, validade: `2026-12-${10 + i}`, href: `/orcamento/t${i}`, local: `Unidade ${i}`, ...extra });
const lista = (n: number, extra = {}) => Array.from({ length: n }, (_, i) => orc(i + 1, extra));

describe("Início do portal com muitos locais", () => {
  it("poucos orçamentos: uma linha por orçamento, com o local", () => {
    const itens = itensAguardando({ ...vazio, orcamentos: lista(ORCAMENTOS_NO_INICIO) });
    expect(itens).toHaveLength(ORCAMENTOS_NO_INICIO);
    expect(itens[0]).toMatchObject({ apoio: ["Troca do compressor", "Unidade 1", "Validade 11/12/2026"], acao: "Aprovar", href: "/orcamento/t1", externo: true });
  });

  it("muitos orçamentos: uma linha com a contagem, os locais, a primeira validade e a soma, que leva à aba", () => {
    const itens = itensAguardando({ ...vazio, orcamentos: lista(14) });
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ principal: "14 orçamentos para aprovar", apoio: ["14 locais", "Primeira validade 11/12/2026"], href: "/portal/orcamentos", externo: false, acao: "Ver" });
    expect(itens[0].valor?.replace(/\s/g, " ")).toBe("R$ 1.400,00");
  });

  it("sem ver valores, a soma não aparece; todos do mesmo local, não há contagem de locais", () => {
    const [i] = itensAguardando({ ...vazio, verValores: false, orcamentos: lista(5, { local: "Unidade Sul" }) });
    expect(i.valor).toBeNull();
    expect(i.apoio).toEqual(["Primeira validade 11/12/2026"]);
  });

  it("cliente de um local só (sem o nome do local): como antes", () => {
    expect(itensAguardando({ ...vazio, orcamentos: [orc(1, { local: null })] })[0].apoio).toEqual(["Troca do compressor", "Validade 11/12/2026"]);
  });

  it("o serviço para confirmar diz o local", () => {
    const [i] = itensAguardando({ ...vazio, confirmar: [{ osId: "1", numero: "OS-9", servico: "Preventiva", concluidaEm: "2026-12-02", href: "/c", local: "Unidade Sul" }] });
    expect(i.apoio).toEqual(["OS-9", "Unidade Sul", "Concluída 02/12/2026"]);
  });

  it("parados primeiro; entre iguais, a ordem que veio", () => {
    const v = (id: string, tipo: "PARADO" | "ATENCAO") => ({ id, tipo });
    expect(paradosPrimeiro([v("a", "ATENCAO"), v("b", "PARADO"), v("c", "ATENCAO"), v("d", "PARADO")]).map((x) => x.id)).toEqual(["b", "d", "a", "c"]);
  });
});
