/** Dias que o cliente indica ao aprovar pelo link: o que a aprovação aceita, o texto e até quando a OS mostra. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { diasDoClienteSchema, diasParaAgendar, problemaNoDia, textoDosDias } from "@/lib/orcamentos/dias-do-cliente";
import { msgDiasDoCliente, msgRespostaOrcamento } from "@/lib/push/tipos";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-01-12T02:30:00Z")); }); // 11/01, 23h30 em Brasília
afterEach(() => vi.useRealTimers());

describe("o que a aprovação aceita", () => {
  it("nada indicado é o de sempre", () => {
    expect(diasDoClienteSchema.parse({ nome: "Helena", cpf: "x" })).toEqual({ dias: [], periodo: null });
    expect(diasDoClienteSchema.parse({ dias: ["", ""], periodo: null })).toEqual({ dias: [], periodo: null });
  });
  it("em ordem e sem repetir; só o período também vale", () => {
    expect(diasDoClienteSchema.parse({ dias: ["2027-01-20", "2027-01-11", "2027-01-20"], periodo: "TARDE" })).toEqual({ dias: ["2027-01-11", "2027-01-20"], periodo: "TARDE" });
    expect(diasDoClienteSchema.parse({ periodo: "MANHA" })).toEqual({ dias: [], periodo: "MANHA" });
  });
  it("recusa dia passado, distante, inválido, o quarto dia e o período desconhecido", () => {
    for (const dias of [["2027-01-10"], ["2028-06-01"], ["2027-02-30"], ["amanhã"], ["2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"]])
      expect(diasDoClienteSchema.safeParse({ dias }).success, dias.join()).toBe(false);
    expect(diasDoClienteSchema.safeParse({ dias: [], periodo: "NOITE" }).success).toBe(false);
    expect(problemaNoDia("2027-01-10")).toBe("Este dia já passou. Escolha outro.");
  });
});

it("o texto", () => {
  expect(textoDosDias({ diasIndicados: ["2027-01-12", "2027-01-13"], periodoIndicado: "MANHA" })).toBe("12/01 (ter), 13/01 (qua), pela manhã");
  expect(textoDosDias({ diasIndicados: [], periodoIndicado: "TARDE" })).toBe("À tarde");
  expect(textoDosDias({ diasIndicados: null, periodoIndicado: null })).toBeNull();
});

it("a OS mostra só enquanto falta marcar a visita", () => {
  const origem = { status: "APROVADO", diasIndicados: ["2027-01-12"], periodoIndicado: null }, a = (dataAgendada: string | null, status = "AGENDADA") => ({ status, dataAgendada });
  const texto = "12/01 (ter)";
  expect(diasParaAgendar(origem, { status: "ABERTA", atividades: [a(null)] })).toBe(texto);
  expect(diasParaAgendar(origem, { status: "ABERTA", atividades: [] })).toBe(texto);
  expect(diasParaAgendar(origem, { status: "ABERTA", atividades: [a("2027-01-12", "CANCELADA"), a(null)] })).toBe(texto);
  expect(diasParaAgendar(origem, { status: "ABERTA", atividades: [a("2027-01-12")] })).toBeNull();
  expect(diasParaAgendar(origem, { status: "CANCELADA", atividades: [] })).toBeNull();
  expect(diasParaAgendar({ ...origem, status: "RASCUNHO" }, { status: "ABERTA", atividades: [] })).toBeNull();
  expect(diasParaAgendar(null, { status: "ABERTA", atividades: [] })).toBeNull();
});

it("os avisos", () => {
  expect(msgRespostaOrcamento({ id: "o", codigo: "ORC-9", cliente: "Clínica", aprovado: true, dias: "12/01 (ter)" }).corpo).toContain("Dias indicados: 12/01 (ter).");
  expect(msgRespostaOrcamento({ id: "o", codigo: "ORC-9", cliente: "Clínica", aprovado: true }).corpo).not.toContain("indicados");
  expect(msgDiasDoCliente({ osId: "x", numero: "OS-57", cliente: "Clínica", dias: "12/01 (ter)" })).toMatchObject({ titulo: "OS a agendar: OS-57", url: "/ordens/x" });
});
