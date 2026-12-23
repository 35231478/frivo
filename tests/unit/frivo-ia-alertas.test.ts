/** Frivo IA: os alertas do painel (lib/ia/alertas): texto, ordem, contagem e o dispensar que só volta com registro novo */
import { describe, expect, it } from "vitest";
import {
  IDS_ALERTA, acompanharQueda, assinaturaDoAlerta, certificadoAvisa, contarAlertas, corpoDispensar, dispensadoCobre, lerDispensados,
  montarAlertas, rotuloDoIcone, textoContagem, type DadoAlerta,
} from "@/lib/ia/alertas";

const d = (x: Partial<DadoAlerta> & Pick<DadoAlerta, "id">): DadoAlerta => ({ quantidade: 1, botoes: [], ...x });

describe("texto e ordem", () => {
  it("o alerta diz a quantidade, o total e o que fazer; os vermelhos vêm antes", () => {
    const a = montarAlertas([
      d({ id: "contratosVencendo", quantidade: 1 }),
      d({ id: "receberVencidas", quantidade: 3, total: 1500 }),
    ], {});
    expect(a.map((x) => x.id)).toEqual(["receberVencidas", "contratosVencendo"]);
    expect(a[0].texto.replace(/\u00a0/g, " ")).toBe("3 contas a receber vencidas, R$ 1.500,00 no total. Dar baixa no que já entrou e cobrar o restante.");
    expect(a[1].texto).toBe("1 contrato chega ao fim da vigência em breve. Renovar ou encerrar.");
  });
  it("certificado: vencido é vermelho, vencendo é amarelo, longe do prazo não avisa", () => {
    expect(montarAlertas([d({ id: "certificadoDigital", dias: -2, validade: "17/12/2026" })], {})[0]).toMatchObject({ titulo: "Certificado digital vencido", tom: "atrasado", texto: "Venceu em 17/12/2026. Sem ele, a nota fiscal não é emitida." });
    expect(montarAlertas([d({ id: "certificadoDigital", dias: 1, validade: "20/12/2026" })], {})[0]).toMatchObject({ tom: "atencao", texto: expect.stringContaining("Vence em 20/12/2026.") });
    expect([certificadoAvisa(-1), certificadoAvisa(30), certificadoAvisa(31), certificadoAvisa(null)]).toEqual([true, true, false, false]);
  });
  it("todo alerta tem texto curto, no tom da casa (menos de 25 palavras por frase)", () => {
    const todos = montarAlertas(IDS_ALERTA.map((id) => d({ id, quantidade: 2, total: 10, dias: 3 })), {});
    expect(todos).toHaveLength(IDS_ALERTA.length);
    for (const a of todos) {
      expect(a.texto).not.toMatch(/você|!|por favor/i);
      for (const f of a.texto.split(/\. /)) expect(f.split(" ").length).toBeLessThanOrEqual(25);
    }
  });
  it("quantidade zero não vira alerta", () => expect(montarAlertas([d({ id: "receberVencidas", quantidade: 0 })], {})).toEqual([]));
});

describe("contagem do ícone", () => {
  it("conta alertas abertos, passa de 9 com 9+ e o rótulo lido em voz alta traz o número", () => {
    expect(contarAlertas([{ dispensado: false }, { dispensado: true }, { dispensado: false }])).toBe(2);
    expect([textoContagem(9), textoContagem(10)]).toEqual(["9", "9+"]);
    expect([rotuloDoIcone(0), rotuloDoIcone(1), rotuloDoIcone(2)]).toEqual(["Frivo IA", "Frivo IA, 1 alerta", "Frivo IA, 2 alertas"]);
  });
});

describe("dispensar", () => {
  it("continua dispensado com a mesma lista ou com menos registros; volta com mais ou com outro no topo", () => {
    expect(dispensadoCobre("3:b", "3:b")).toBe(true);
    expect(dispensadoCobre("3:b", "2:a")).toBe(true);
    expect(dispensadoCobre("3:b", "4:c")).toBe(false);
    expect(dispensadoCobre("3:b", "3:c")).toBe(false);
    expect(dispensadoCobre(undefined, "3:b")).toBe(false);
  });
  it("depois de resolver parte, o próximo registro novo já traz o alerta", () => {
    const de10 = { receberVencidas: "10:j" };
    const com3 = d({ id: "receberVencidas", quantidade: 3, recente: "c" });
    const caiu = acompanharQueda(de10, [com3])!;
    expect(caiu).toEqual({ receberVencidas: "3:c" });
    const com4 = d({ id: "receberVencidas", quantidade: 4, recente: "k" });
    expect(montarAlertas([com4], caiu)[0].dispensado).toBe(false);
  });
  it("resolvido por completo sai do guardado; consulta que falhou não mexe nele", () => {
    expect(acompanharQueda({ receberVencidas: "2:a" }, [])).toEqual({});
    expect(acompanharQueda({ receberVencidas: "2:a" }, [], ["pagarVencidas"])).toBeNull();
    expect(acompanharQueda({ receberVencidas: "2:a" }, [d({ id: "receberVencidas", quantidade: 2, recente: "a" })])).toBeNull();
  });
  it("o dispensado vai para o fim e o guardado estragado é ignorado", () => {
    const r = d({ id: "receberVencidas", quantidade: 1, recente: "a" }), c = d({ id: "contratosVencendo" });
    expect(montarAlertas([r, c], { receberVencidas: assinaturaDoAlerta(r) }).map((x) => x.id)).toEqual(["contratosVencendo", "receberVencidas"]);
    expect(lerDispensados({ receberVencidas: "x", outra: "1:a", pagarVencidas: "2:b" })).toEqual({ pagarVencidas: "2:b" });
    expect(lerDispensados([1])).toEqual({});
  });
  it("o corpo só aceita alerta que existe, assinatura no formato e nada a mais", () => {
    expect(corpoDispensar.safeParse({ id: "receberVencidas", assinatura: "2:a" }).success).toBe(true);
    expect(corpoDispensar.safeParse({ id: "receberVencidas", assinatura: null }).success).toBe(true);
    for (const ruim of [{ id: "outro", assinatura: null }, { id: "receberVencidas", assinatura: "a" }, { id: "receberVencidas", assinatura: null, usuarioId: "u" }]) expect(corpoDispensar.safeParse(ruim).success).toBe(false);
  });
});
