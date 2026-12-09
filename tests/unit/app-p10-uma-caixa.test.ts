/**
 * P-10 (varredura do app, g3-11): as regras puras da caixa única (lib/tecnico/situacao-equipamento › caixasDeTexto) e
 * o que falta na situação quando a caixa única mostra a observação já escrita.
 */
import { describe, expect, it } from "vitest";
import { caixasDeTexto, faltasDaSituacao } from "@/lib/tecnico/situacao-equipamento";
import type { RegrasSituacao } from "@/lib/tecnico/regras-situacao";
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";

type E = Pick<EquipamentoTela, "feito" | "observacao" | "situacao" | "necessidade">;
const e = (x: Partial<E> = {}): E => ({ feito: true, observacao: null, situacao: null, necessidade: null, ...x });
const OBRIGATORIA: RegrasSituacao = { situacao: "OBRIGATORIA", fotoProblema: "OPCIONAL" };
const OPCIONAL: RegrasSituacao = { situacao: "OPCIONAL", fotoProblema: "OPCIONAL" };
const DESLIGADA: RegrasSituacao = { situacao: "DESLIGADA", fotoProblema: "OPCIONAL" };
const SO_OBS = { oQueAcontece: null, observacao: true };

describe("caixasDeTexto: uma caixa só", () => {
  it("sem situação e em Normal: só a observação", () => {
    expect(caixasDeTexto(e(), false)).toEqual(SO_OBS);
    expect(caixasDeTexto(e({ situacao: "FUNCIONANDO" }), false)).toEqual(SO_OBS);
    expect(caixasDeTexto(e({ situacao: "FUNCIONANDO", observacao: "filtro trocado" }), false)).toEqual(SO_OBS);
    // Normal com o "O que está acontecendo" gravado antes: a caixa some (o texto fica guardado), como antes
    expect(caixasDeTexto(e({ situacao: "FUNCIONANDO", necessidade: "vazamento" }), false)).toEqual(SO_OBS);
  });

  it("Atenção e Parado: só o que está acontecendo, gravando em `necessidade`", () => {
    for (const situacao of ["COM_RESTRICAO", "PARADO"] as const) {
      expect(caixasDeTexto(e({ situacao }), false)).toEqual({ oQueAcontece: "necessidade", observacao: false });
      expect(caixasDeTexto(e({ situacao, necessidade: "compressor não parte" }), false)).toEqual({ oQueAcontece: "necessidade", observacao: false });
    }
  });

  it("g3-11: observação já escrita e o que está acontecendo vazio — a caixa única é a observação", () => {
    expect(caixasDeTexto(e({ situacao: "COM_RESTRICAO", observacao: "Dreno com pouca inclinação" }), false)).toEqual({ oQueAcontece: "observacao", observacao: false });
    expect(caixasDeTexto(e({ situacao: "PARADO", observacao: "Dreno com pouca inclinação", necessidade: "  " }), false)).toEqual({ oQueAcontece: "observacao", observacao: false });
  });

  it("nada se perde: as duas escritas aparecem as duas", () => {
    expect(caixasDeTexto(e({ situacao: "COM_RESTRICAO", observacao: "Dreno com pouca inclinação", necessidade: "refazer o caimento" }), false))
      .toEqual({ oQueAcontece: "necessidade", observacao: true });
  });

  it("o que já estava gravado sem situação (e na leitura) continua à vista, como antes", () => {
    expect(caixasDeTexto(e({ necessidade: "vazamento" }), false)).toEqual({ oQueAcontece: "necessidade", observacao: true });
    expect(caixasDeTexto(e({ situacao: "FUNCIONANDO", necessidade: "vazamento" }), true)).toEqual({ oQueAcontece: "necessidade", observacao: true });
  });

  it("não atendido (motivo) e empresa com a Situação desligada: só a observação, como antes", () => {
    expect(caixasDeTexto(e({ feito: false, observacao: "sala trancada", situacao: "PARADO" }), false)).toEqual(SO_OBS);
    expect(caixasDeTexto(e({ situacao: "PARADO", observacao: "vazamento" }), false, DESLIGADA)).toEqual(SO_OBS);
    expect(caixasDeTexto(e({ situacao: "PARADO" }), false, OPCIONAL)).toEqual({ oQueAcontece: "necessidade", observacao: false });
  });
});

describe("faltasDaSituacao com a caixa única", () => {
  const base = { fotos: [] } as unknown as Pick<EquipamentoTela, "fotos">;
  it("a observação já escrita conta como a descrição em Atenção/Parado", () => {
    expect(faltasDaSituacao({ ...base, ...e({ situacao: "COM_RESTRICAO", observacao: "Dreno com pouca inclinação" }) }, OBRIGATORIA, false)).toEqual([]);
    expect(faltasDaSituacao({ ...base, ...e({ situacao: "PARADO", observacao: "Dreno com pouca inclinação" }) }, OPCIONAL, false)).toEqual([]);
  });
  it("sem texto nenhum, continua faltando (a trava não afrouxa)", () => {
    expect(faltasDaSituacao({ ...base, ...e({ situacao: "COM_RESTRICAO" }) }, OBRIGATORIA, false)).toEqual(["descricao"]);
    expect(faltasDaSituacao({ ...base, ...e({ situacao: "PARADO", observacao: "   ", necessidade: " " }) }, OBRIGATORIA, false)).toEqual(["descricao"]);
  });
});
