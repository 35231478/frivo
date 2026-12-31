/** "OS do que já foi feito": o que a pessoa mudou à mão não se perde numa nova leitura, e a hora das fotos só vale inteira */
import { describe, expect, it } from "vitest";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { CARTAO_VAZIO, errosDoCartao, horaDasFotos, manterEditados, operacoesDoCartao, type CartaoJaFeita } from "@/lib/os/ja-feita/cartao";

const chaves = { dia: chaveDiaBR, hora: horaBR };
const foto = (tiradaEm: string | null) => ({ tiradaEm });

describe("manterEditados", () => {
  const antes: CartaoJaFeita = { ...CARTAO_VAZIO, clienteId: "c1", unidadeId: "l1", dia: "2026-12-10", inicio: "08:00", materiais: [{ descricao: "Filtro", quantidade: 1, unidade: "un", trecho: "um filtro" }, { descricao: "Gás R-410A", quantidade: 2, unidade: "un" }], nomes: { c1: "Padaria" } };
  const novo: CartaoJaFeita = { ...CARTAO_VAZIO, clienteId: "c2", dia: "2026-12-14", inicio: "14:00", fim: "15:00", materiais: [{ descricao: "Capacitor", quantidade: 1, unidade: "un", trecho: "um capacitor" }], nomes: { c2: "Mercado" } };
  it("o digitado fica e o resto vem da leitura nova", () => {
    const c = manterEditados(novo, antes, ["cliente", "dia"]);
    expect(c).toMatchObject({ clienteId: "c1", unidadeId: "l1", dia: "2026-12-10", inicio: "14:00", fim: "15:00", nomes: { c1: "Padaria", c2: "Mercado" } });
    expect(c.materiais.map((m) => m.descricao)).toEqual(["Capacitor", "Gás R-410A"]);
  });
  it("sem nada mudado à mão, vale a leitura nova", () => expect(manterEditados(novo, antes, [])).toMatchObject({ clienteId: "c2", dia: "2026-12-14" }));
});

describe("horaDasFotos", () => {
  it("da primeira à última, no horário de Brasília", () => {
    expect(horaDasFotos([foto("2026-12-14T18:30:00Z"), foto("2026-12-14T17:00:00Z")], chaves)).toEqual({ dia: "2026-12-14", inicio: "14:00", fim: "15:30" });
  });
  it("sem foto, com foto sem data ou de dias diferentes, não há sugestão", () => {
    expect(horaDasFotos([], chaves)).toBeNull();
    expect(horaDasFotos([foto("2026-12-14T17:00:00Z"), foto(null)], chaves)).toBeNull();
    expect(horaDasFotos([foto("2026-12-14T17:00:00Z"), foto("2026-12-13T17:00:00Z")], chaves)).toBeNull();
  });
});

it("cartão vazio aponta cada campo que falta", () => {
  expect(Object.keys(errosDoCartao(CARTAO_VAZIO, new Date("2026-12-15T13:00:00Z"))).sort()).toEqual(["cliente", "dia", "executor", "fim", "inicio", "servico", "tipo"]);
});

it("a foto marcada vai para o equipamento, de antes ou de depois; a do equipamento tirado da OS volta a ser geral", () => {
  const c = { ...CARTAO_VAZIO, dia: "2026-12-14", inicio: "14:00", fim: "15:00", equipamentos: [{ id: "a", nome: "A", detalhe: "" }, { id: "b", nome: "B", detalhe: "" }] };
  const f = (clientId: string, de?: { equipamentoId: string; momento: "ANTES" | "DEPOIS" }) => ({ clientId, dataUrl: "x", tiradaEm: null, de });
  const ops = operacoesDoCartao(c, {}, [f("1", { equipamentoId: "b", momento: "ANTES" }), f("2"), f("3", { equipamentoId: "z", momento: "DEPOIS" })], () => "id", "2026-12-15T13:00:00Z");
  expect(ops.filter((o) => /^foto/.test(o.tipo)).map((o: any) => [o.tipo, o.equipamentoId ?? null, o.dados.momento ?? null])).toEqual([["foto", "b", "ANTES"], ["fotoOs", null, null], ["fotoOs", null, null]]);
  expect(ops.at(-1)!.tipo).toBe("concluir");
});
