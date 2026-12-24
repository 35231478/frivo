/** Cada tipo de serviço: no VRF e no multi-split, a interna e a externa respondem só os itens delas (regra pura e app sem sinal). */
import { describe, expect, it } from "vitest";
import { itensDoLado, ladoDoItem, ladosDasUnidades } from "@/lib/checklist/lado-unidade";
import { TIPOS_PADRAO } from "@/lib/checklist/padrao";

const VRF = TIPOS_PADRAO.find((t) => t.chave === "VRF")!.itens.map((i, n) => ({ id: `i${n}`, ...i }));
const textos = (l: { texto: string }[]) => l.map((i) => i.texto);

describe("checklist da unidade interna e da externa", () => {
  it("a evaporadora do VRF não responde compressor, pressões nem serpentina condensadora", () => {
    const t = textos(itensDoLado(VRF, "INTERNA"));
    expect(t).toEqual(expect.arrayContaining(["Limpeza dos filtros de ar", "Limpeza da serpentina evaporadora", "Temperatura de insuflamento", "Temperatura de retorno"]));
    for (const fora of ["Limpeza da serpentina condensadora", "Pressão de sucção", "Pressão de descarga", "Pressões por circuito", "Corrente do compressor", "Erros e alarmes no controlador central"]) expect(t).not.toContain(fora);
  });
  it("a condensadora do VRF não responde filtro, evaporadora, bandeja nem insuflamento", () => {
    const t = textos(itensDoLado(VRF, "EXTERNA"));
    expect(t).toEqual(expect.arrayContaining(["Limpeza da serpentina condensadora", "Pressão de sucção", "Corrente do compressor", "Pressões por circuito"]));
    for (const fora of ["Limpeza dos filtros de ar", "Limpeza da serpentina evaporadora", "Dreno e bandeja: limpeza e verificação de vazamento de água", "Temperatura de insuflamento", "Temperatura de retorno"]) expect(t).not.toContain(fora);
  });
  it("todo item fica em pelo menos uma das duas; sem lado, a lista inteira", () => {
    const juntos = new Set([...textos(itensDoLado(VRF, "INTERNA")), ...textos(itensDoLado(VRF, "EXTERNA"))]);
    expect(textos(VRF).filter((t) => !juntos.has(t))).toEqual([]);
    expect(itensDoLado(VRF, null)).toHaveLength(VRF.length);
  });
  it("o item escrito pela empresa, ou que fala das duas unidades, fica nas duas", () => {
    expect(ladoDoItem({ texto: "Placa de identificação legível" })).toBeNull();
    expect(ladoDoItem({ texto: "Fixação da unidade interna e da unidade externa" })).toBeNull();
    expect(ladoDoItem({ texto: "Comunicação entre as unidades internas e externas" })).toBeNull();
  });
  it("o que já foi respondido não some", () => {
    const pressao = VRF.find((i) => i.texto === "Pressão de sucção")!;
    expect(itensDoLado(VRF, "INTERNA", (id) => id === pressao.id)).toContainEqual(pressao);
  });
  it("os lados pelas ligações: 1 para 1 não divide a interna; duas ou mais internas, sim", () => {
    const um = ladosDasUnidades([{ id: "ext", ligadaAId: null }, { id: "a", ligadaAId: "ext" }]);
    expect(um.get("a")).toBeUndefined();
    const vrf = ladosDasUnidades([{ id: "a", ligadaAId: "ext" }, { id: "b", ligadaAId: "ext" }, { id: "solta", ligadaAId: null }]);
    expect(Object.fromEntries(vrf)).toEqual({ a: "INTERNA", b: "INTERNA", ext: "EXTERNA" });
  });
});
