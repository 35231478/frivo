/** D-62 — o teste de pressão e vácuo: a medida pelo texto da pergunta e o último valor de cada equipamento. Dados fictícios. */
import { describe, expect, it } from "vitest";
import { familiaDoTipo } from "@/lib/formularios/da-atividade";
import { BIBLIOTECA } from "@/lib/formularios/biblioteca";
import { medidaDaPergunta, medidasPresentes, testesPorEquipamento } from "@/lib/projetos/teste-pressao";

describe("as medidas do teste", () => {
  it.each([
    ["Pressão do teste de estanqueidade", "PRESSAO"], ["Pressão do teste hidrostático", "PRESSAO"], ["Duração do teste de estanqueidade", "DURACAO"],
    ["Vácuo com a bomba ligada", "VACUO"], ["Vácuo após 5 minutos com a bomba desligada", "VACUO_DESLIGADA"], ["VACUO ATINGIDO", "VACUO"],
    ["Pressão de sucção", null], ["Pressão de descarga", null], ["Tempo de espera com a bomba desligada", null], ["Tensão entre fases", null],
  ])("%s: %s", (pergunta, medida) => { expect(medidaDaPergunta(pergunta)).toBe(medida); });

  it("todo formulário de teste da biblioteca traz ao menos a pressão", () => {
    for (const m of BIBLIOTECA.filter((x) => x.servico === "teste")) expect(m.perguntas.filter((p) => p.tipo === "NUMERO").map((p) => medidaDaPergunta(p.label)), m.id).toContain("PRESSAO");
  });

  it("vale o último valor de cada medida, com a unidade e o dia mais recente", () => {
    const r = (pergunta: string, resposta: string | null, dia: string, unidade = "psi") => ({ equipamentoId: "e1", pergunta, resposta, dia, unidade });
    const t = testesPorEquipamento([
      r("Pressão do teste de estanqueidade", "550", "2027-01-12"), r("Pressão do teste de estanqueidade", "500", "2027-01-10"), r("Vácuo com a bomba ligada", "320,5", "2027-01-11", "µmHg"),
      r("Pressão de sucção", "120", "2027-02-01"), r("Vácuo com a bomba desligada", " ", "2027-02-01", "µmHg"),
    ]);
    expect(t.get("e1")).toEqual({ dia: "2027-01-12", medidas: { PRESSAO: "550 psi", VACUO: "320,5 µmHg" } });
    expect(medidasPresentes([...t.values()])).toEqual(["PRESSAO", "VACUO"]);
  });
});

describe("o equipamento da biblioteca pelo nome do tipo", () => {
  it.each([["VRF condensadora", "vrf"], ["Cassete 4 vias", "cassete"], ["K7", "cassete"], ["Split piso-teto", "piso-teto"], ["Splitão", "splitao"], ["Chiller a ar", "chiller"], ["Câmara fria", "camara-fria"], ["Ar-condicionado Split Hi-wall", "split"], ["Outro", "split"]])("%s: %s", (nome, id) => {
    expect(familiaDoTipo(nome)).toBe(id);
  });
});
