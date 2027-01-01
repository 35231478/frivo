import { describe, expect, it } from "vitest";
import { proximaVisita } from "@/lib/equipamentos/atendimentos";
import { linhaDaVisita, resumoDoChecklist, type EquipamentoDaVisita } from "@/lib/os/ficha/atendimento";

/** Ficha da OS, parte 2: a linha de cada equipamento da visita (o desenho e o estado do app, o relato, o checklist) */

const item = (id: string, texto: string, tipoResposta: "OK_ATENCAO_NA" | "MEDICAO" | "TEXTO_LONGO" = "OK_ATENCAO_NA", unidade: string | null = null) =>
  ({ id, texto, tipoResposta, unidade });
const resp = (status: "OK" | "ATENCAO" | "NAO_SE_APLICA" | null, extra: { observacao?: string | null; valor?: number | null; unidade?: string | null } = {}) =>
  ({ status, observacao: extra.observacao ?? null, valor: extra.valor ?? null, unidade: extra.unidade ?? null });

function eq(over: Partial<EquipamentoDaVisita> = {}): EquipamentoDaVisita {
  return {
    vinculoId: "v1", feito: false, observacao: null, situacao: null, necessidade: null, completo: false,
    equipamento: {
      id: "e1", titulo: "Split Recepção", descricao: "Split Hi-Wall (parede) — 12000 BTU/h", tag: "7", local: "Recepção · Bloco A",
      marca: "Midea", setor: "Bloco A", ambiente: "Recepção", capacidade: "12000", tipo: { id: "t1", nome: "Split Hi-Wall (parede)" },
    },
    itens: [], respostas: {}, fotos: [],
    ...over,
  };
}

describe("o checklist resumido", () => {
  it("sem itens: null (não mostra checklist)", () => {
    expect(resumoDoChecklist({ itens: [], respostas: {} })).toBeNull();
  });

  it("tudo respondido sem atenção: 'n de m'; a medição com a unidade e a vírgula", () => {
    const c = resumoDoChecklist({
      itens: [item("i1", "Filtros limpos"), item("i2", "Pressão de sucção", "MEDICAO", "psi"), item("i3", "Dreno")],
      respostas: { i1: resp("OK"), i2: resp(null, { valor: 68.5 }) },
    })!;
    expect(c.texto).toBe("2 de 3");
    expect(c.itens.map((i) => i.resposta)).toEqual(["OK", "68,5 psi", null]);
  });

  it("um item em atenção: diz qual, pela observação do técnico (ou pelo texto do item)", () => {
    expect(resumoDoChecklist({
      itens: [item("i1", "Filtros limpos"), item("i2", "Dreno desobstruído")],
      respostas: { i1: resp("OK"), i2: resp("ATENCAO", { observacao: "Dreno obstruído." }) },
    })!.texto).toBe("1 em atenção: dreno obstruído");
    expect(resumoDoChecklist({
      itens: [item("i1", "Dreno desobstruído")],
      respostas: { i1: resp("ATENCAO") },
    })!.texto).toBe("1 em atenção: dreno desobstruído");
  });

  it("dois ou mais em atenção: só a conta (o detalhe abre num clique)", () => {
    const c = resumoDoChecklist({
      itens: [item("i1", "Filtros"), item("i2", "Dreno")],
      respostas: { i1: resp("ATENCAO"), i2: resp("ATENCAO") },
    })!;
    expect(c.texto).toBe("2 em atenção");
    expect(c.atencao).toEqual(["Filtros", "Dreno"]);
  });

  it("texto longo: a resposta é o texto, sem repetir como observação", () => {
    const c = resumoDoChecklist({ itens: [item("i1", "O que foi feito", "TEXTO_LONGO")], respostas: { i1: resp(null, { observacao: "Troquei o capacitor." }) } })!;
    expect(c.itens[0]).toMatchObject({ resposta: "Troquei o capacitor.", observacao: null });
    expect(c.texto).toBe("1 de 1");
  });
});

describe("a linha do equipamento na visita", () => {
  it("a sala em destaque e a linha curta do app; sem nada feito: A fazer; sem relato", () => {
    const l = linhaDaVisita(eq());
    expect(l.sala).toBe("Recepção");
    expect(l.linha).toContain("Midea");
    expect(l.linha).toContain("TAG 7");
    expect([l.estado, l.rotuloEstado]).toEqual(["a-fazer", "A fazer"]);
    expect(l.relato).toBeNull();
    expect(l.checklist).toBeNull();
  });

  it("atendido e completo: Feito; o relato leva quem marcou e quando", () => {
    const l = linhaDaVisita(eq({ feito: true, completo: true, observacao: "  Limpeza completa, sem vazamento. " }), { em: "2026-12-09T14:46:00Z", por: "Lucas Pereira" });
    expect(l.estado).toBe("feito");
    expect(l.relato).toEqual({ texto: "Limpeza completa, sem vazamento.", quem: "Lucas Pereira", quando: "2026-12-09T14:46:00Z" });
  });

  it("a situação marcada pelo técnico vale no chip (Parado, Atenção), com o que está acontecendo", () => {
    const parado = linhaDaVisita(eq({ situacao: "PARADO", necessidade: "Compressor travado", fotos: [{ id: "f1" }] }));
    expect([parado.estado, parado.rotuloEstado, parado.necessidade]).toEqual(["parado", "Parado", "Compressor travado"]);
    expect(linhaDaVisita(eq({ situacao: "COM_RESTRICAO", feito: true, completo: true })).estado).toBe("atencao");
  });

  it("mexido mas não concluído: Em andamento; não atendido com o motivo: Não atendido", () => {
    expect(linhaDaVisita(eq({ fotos: [{ id: "f1", momento: "ANTES" }] })).estado).toBe("andamento");
    expect(linhaDaVisita(eq({ observacao: "Sala trancada" })).estado).toBe("nao-atendido");
  });
});

describe("equipamento baixado com visita marcada", () => {
  const baixado = { ...eq().equipamento, ativo: false };
  it("a visita que ainda não o atendeu avisa; a já feita e a do ativo, não", () => {
    expect(linhaDaVisita(eq({ equipamento: baixado }), null, false).inativo).toBe(true);
    expect(linhaDaVisita(eq({ equipamento: baixado, feito: true }), null, false)).not.toHaveProperty("inativo");
    expect(linhaDaVisita(eq({ equipamento: { ...baixado, ativo: true } }), null, false)).not.toHaveProperty("inativo");
  });

  it("a ficha anuncia a visita mais próxima, e nenhuma quando está inativo", () => {
    const ev = [{ data: "2027-02-20T12:00:00Z", status: "AGENDADA" }, { data: "2027-01-20T12:00:00Z", status: "AGENDADA" }, { data: "2026-12-01T12:00:00Z", status: "AGENDADA" }, { data: "2027-01-10T12:00:00Z", status: "CANCELADA" }];
    const agora = Date.parse("2027-01-04T12:00:00Z");
    expect(proximaVisita(ev, true, agora)?.data).toBe("2027-01-20T12:00:00Z");
    expect(proximaVisita(ev, false, agora)).toBeUndefined();
  });
});
