/**
 * Formulários, modelo único: a OS concluída não muda quando o checklist é editado depois (texto, item novo, item tirado).
 * lib/formularios/checklist-novo.ts › itensNaConclusao, usado pela execução e pelo app do técnico.
 */
import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { itensNaConclusao, type ItemChecklist } from "@/lib/formularios/checklist-novo";

const ONTEM = new Date("2026-12-21T12:00:00Z");
const item = (id: string, ordem: number, d: Partial<ItemChecklist> = {}): ItemChecklist => ({
  id, tipoEquipamentoId: "te1", modeloId: null, texto: `Item ${id}`, tipoResposta: "OK_ATENCAO_NA", formatoResposta: null,
  pedirFoto: false, pedirObservacao: false, unidade: null, grandeza: null, valorMin: null, valorMax: null,
  ordem, ativo: true, criadoEm: new Date("2026-12-01T00:00:00Z"), ...d,
});
const resposta = (it: ItemChecklist, textoItem: string) => ({ itemId: it.id, textoItem, item: it });

describe("itensNaConclusao", () => {
  it("atividade em andamento: os itens atuais, sem mudança", () => {
    const itens = [item("a", 1), item("b", 2)];
    expect(itensNaConclusao(itens, [], null)).toEqual(itens);
  });

  it("concluída: texto da resposta; item novo sem resposta não entra; o item tirado não volta como ativo", () => {
    const renomeado = item("a", 1, { texto: "Filtro de ar limpo" });
    const tirado = item("b", 2, { ativo: false });
    const novo = item("c", 3, { criadoEm: new Date("2026-12-22T10:00:00Z") });
    const antigoSemResposta = item("d", 4);
    const r = itensNaConclusao([renomeado, novo, antigoSemResposta], [resposta(renomeado, "Filtro limpo"), resposta(tirado, "Dreno limpo")], ONTEM);
    // o tirado e respondido fica com a execução ("antigos": no fim, sem exigir), não nesta lista
    expect(r.map((i) => [i.id, i.texto, i.ativo])).toEqual([["a", "Filtro limpo", true], ["d", "Item d", true]]);
  });

  it("o mesmo item respondido em dois equipamentos aparece uma vez; a medição mantém a faixa", () => {
    const m = item("m", 1, { tipoResposta: "MEDICAO", unidade: "psi", valorMin: new Prisma.Decimal(100), valorMax: new Prisma.Decimal(140) });
    const r = itensNaConclusao([m], [resposta(m, "Pressão"), resposta(m, "Pressão")], ONTEM);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ texto: "Pressão", unidade: "psi" });
    expect(r[0].valorMax?.toString()).toBe("140");
  });
});
