/**
 * App do técnico — o equipamento em etapas (Antes › Checklist e medições › Depois). Regras puras:
 * lib/tecnico/etapas-equipamento.
 */
import { describe, expect, it } from "vitest";
import { ETAPAS_EQUIPAMENTO, etapaInicial, etapasFeitas, proximaEtapa, type QuadroEquipamento } from "@/lib/tecnico/etapas-equipamento";

const q = (extra: Partial<QuadroEquipamento>): QuadroEquipamento => ({ fotosAntes: 0, fotosDepois: 0, respondidos: 0, completo: false, ...extra });

describe("etapas do equipamento", () => {
  it("a ordem: Antes › Checklist e medições › Depois", () => {
    expect(ETAPAS_EQUIPAMENTO.map((e) => e.rotulo)).toEqual(["Antes", "Checklist e medições", "Depois"]);
    expect([proximaEtapa("antes"), proximaEtapa("checklist"), proximaEtapa("depois")]).toEqual(["checklist", "depois", null]);
  });
  it("onde abre: nada feito → Antes; começado → Checklist; completo → Depois", () => {
    expect(etapaInicial(q({}))).toBe("antes");
    expect(etapaInicial(q({ fotosAntes: 1 }))).toBe("checklist");
    expect(etapaInicial(q({ respondidos: 2 }))).toBe("checklist");
    expect(etapaInicial(q({ completo: true }))).toBe("depois");
    // sem checklist e sem nada pedido, o equipamento já nasce completo: vai direto para as fotos depois
    expect(etapaInicial(q({ completo: true, respondidos: 0 }))).toBe("depois");
  });
  it("o visto de cada etapa: Antes e Depois com foto; Checklist quando nada falta", () => {
    // T2 (13): + a etapa "Fotos" da vistoria (fotos gerais do equipamento)
    // A1: + a etapa "Fotos" do antes e depois automático (feita com as duas: antes E depois)
    expect(etapasFeitas(q({}))).toEqual({ antes: false, checklist: false, depois: false, fotos: false, antesDepois: false });
    expect(etapasFeitas(q({ fotosAntes: 2, completo: true, fotosDepois: 1 }))).toEqual({ antes: true, checklist: true, depois: true, fotos: false, antesDepois: true });
    expect(etapasFeitas(q({ fotosAntes: 2 })).antesDepois).toBe(false);
    expect(etapasFeitas(q({ respondidos: 5 })).checklist).toBe(false);
  });
});
