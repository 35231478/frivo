/**
 * QA-57: responsável do veículo × veículo padrão do colaborador (lib/veiculos/responsavel-padrao.ts).
 */
import { describe, expect, it } from "vitest";
import { listaDaSugestao, sugestaoResponsavelComoPadrao, usoComoPadrao } from "@/lib/veiculos/responsavel-padrao";

const V = (id: string, placa: string, responsavelId: string | null, status = "ATIVO") => ({ id, placa, status, responsavelId });
const C = (id: string, nome: string, veiculoId: string | null = null, ativo = true) => ({ id, nome, veiculoId, ativo });

describe("Usar o responsável como veículo padrão", () => {
  it("só quem não tem padrão e responde por exatamente um veículo em uso; em ordem de nome", () => {
    const s = sugestaoResponsavelComoPadrao(
      [V("v1", "AAA1A11", "rafa"), V("v2", "BBB2B22", "ana"), V("v3", "CCC3C33", "lu"), V("v4", "DDD4D44", "lu"), V("v5", "EEE5E55", "gil", "INATIVO"),
        V("v6", "FFF6F66", "duda", "MANUTENCAO"), V("v7", "GGG7G77", "teo"), V("v8", "HHH8H88", null), V("v9", "III9I99", "ina")],
      [C("rafa", "Rafael"), C("ana", "Ana"), C("lu", "Lucas"), C("gil", "Gil"), C("duda", "Duda"), C("teo", "Teo", "v1"), C("ina", "Inês", null, false), C("sem", "Sem veículo")],
    );
    expect(s.aplicar).toEqual([
      { tecnicoId: "ana", nome: "Ana", veiculoId: "v2", placa: "BBB2B22" },
      { tecnicoId: "duda", nome: "Duda", veiculoId: "v6", placa: "FFF6F66" }, // em manutenção continua sendo o veículo dele
      { tecnicoId: "rafa", nome: "Rafael", veiculoId: "v1", placa: "AAA1A11" },
    ]);
    // Dois veículos: a escolha é no cadastro do colaborador
    expect(s.variosVeiculos).toEqual([{ tecnicoId: "lu", nome: "Lucas", placas: ["CCC3C33", "DDD4D44"] }]);
    expect(listaDaSugestao(s.aplicar)).toBe("Ana (BBB2B22), Duda (FFF6F66), Rafael (AAA1A11)");
  });

  it("sem responsáveis, nada a sugerir", () => {
    expect(sugestaoResponsavelComoPadrao([V("v1", "AAA1A11", null)], [C("a", "Ana")])).toEqual({ aplicar: [], variosVeiculos: [] });
  });
});

describe("rodízio: na ficha do veículo, quem o usa como padrão", () => {
  const bruno = { id: "b", nome: "Bruno" }, jonas = { id: "j", nome: "Jonas" };
  it("avisa quando o responsável escolhido não usa este veículo como padrão", () => {
    expect(usoComoPadrao([bruno], jonas)).toEqual({ aviso: true, texto: "Veículo padrão de Bruno. Para o checklist e as OS novas, altere o veículo padrão no cadastro de Jonas." });
    expect(usoComoPadrao([], jonas)).toMatchObject({ aviso: true, texto: expect.stringContaining("Ninguém usa este veículo como padrão") });
  });
  it("com o responsável entre eles, ou sem responsável, só informa; sem ninguém, nada", () => {
    expect(usoComoPadrao([bruno, jonas], jonas)).toEqual({ aviso: false, texto: "Veículo padrão de Bruno e Jonas." });
    expect(usoComoPadrao([bruno], null)).toEqual({ aviso: false, texto: "Veículo padrão de Bruno." });
    expect(usoComoPadrao([], null)).toBeNull();
  });
});
