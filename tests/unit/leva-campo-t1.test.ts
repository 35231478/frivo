/**
 * Leva "teste de campo 05/12" — T1 (telas e navegação do app do técnico): as regras puras de cada item.
 */
import { describe, expect, it } from "vitest";
import { localizacaoNoTopo } from "@/lib/tecnico/localizacao-topo";

describe("T1 (3): localização vira ícone no topo; a faixa só volta com problema", () => {
  it("rastreamento desligado (ou a empresa desligou): nem ícone nem faixa", () => {
    expect(localizacaoNoTopo(null)).toEqual({ icone: false, faixa: null });
    expect(localizacaoNoTopo({ desligado: true, leitura: "sem-permissao" })).toEqual({ icone: false, faixa: null });
  });
  it("lendo normalmente (ou ainda sem a primeira leitura): só o ícone, sem faixa", () => {
    expect(localizacaoNoTopo({ desligado: false, leitura: "ok" })).toEqual({ icone: true, faixa: null });
    expect(localizacaoNoTopo({ desligado: false, leitura: "nunca" })).toEqual({ icone: true, faixa: null });
  });
  it("permissão negada ou GPS sem posição: a faixa volta", () => {
    expect(localizacaoNoTopo({ desligado: false, leitura: "sem-permissao" })).toEqual({ icone: true, faixa: "bloqueada" });
    expect(localizacaoNoTopo({ desligado: false, leitura: "sem-gps" })).toEqual({ icone: true, faixa: "sem-gps" });
  });
});
