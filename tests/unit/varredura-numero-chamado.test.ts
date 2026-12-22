/**
 * VO-37 (varredura de 22/12): a OS aberta por um chamado (portal, QR, WhatsApp) leva o número do chamado
 * (`chamadoNumero`). A lista de OS acha por ele; Atividades (que até mostra esse número na coluna) e o filtro
 * "Número" da Agenda não achavam: a busca dava zero.
 */
import { describe, expect, it } from "vitest";
import { cardCasa, FILTROS_VAZIOS } from "@/lib/calendario/filtros";
import { whereAtividades } from "@/lib/atividades/lista";

const card = { clienteId: "c1", tipoOsId: null, numero: "OS-1256", chamadoNumero: "CH-900", unidadeId: null, tecnicoId: null, status: "AGENDADA", prioridade: "MEDIA" };

describe("Agenda: o filtro Número acha pelo número do chamado (VO-37)", () => {
  it("acha pelo chamado e continua achando pelo número da OS", () => {
    expect(cardCasa(card, { ...FILTROS_VAZIOS, numero: "ch-900" })).toBe(true);
    expect(cardCasa(card, { ...FILTROS_VAZIOS, numero: "1256" })).toBe(true);
    expect(cardCasa(card, { ...FILTROS_VAZIOS, numero: "CH-901" })).toBe(false);
  });

  it("OS sem chamado: só o número dela", () => {
    expect(cardCasa({ ...card, chamadoNumero: null }, { ...FILTROS_VAZIOS, numero: "CH-900" })).toBe(false);
  });
});

describe("Atividades: a busca pelo número acha o chamado (VO-37)", () => {
  it("procura no número da OS e no do chamado", () => {
    const w = whereAtividades("emp", { numero: "CH-900" }, new Date("2026-12-22T15:00:00Z")) as any;
    expect(w.ordemServico.AND).toEqual([{ OR: [{ numero: { contains: "CH-900", mode: "insensitive" } }, { chamadoNumero: { contains: "CH-900", mode: "insensitive" } }] }]);
  });
});
