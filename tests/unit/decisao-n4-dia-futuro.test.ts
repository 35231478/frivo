/**
 * N4 (decisão do Edione, app do técnico): "Cheguei" e "A caminho" NÃO existem para a OS de DIA FUTURO (o dia agendado
 * depois de hoje no fuso do Brasil). Hoje e os dias passados (atrasadas) seguem como sempre. As regras puras:
 *  - `ehDiaFuturo`: a virada do dia é a de Brasília (23h30 de sábado em Brasília já é domingo em UTC);
 *  - o rodapé da OS (`acaoPrincipalDaOs`): dia futuro = sem botão, o texto "Agendada para sex, 11 dez";
 *  - a faixa (`faixaDaOs`): o "Toque em Cheguei" não aparece no dia futuro;
 *  - a recusa do servidor diz a data (o teste com o banco real está em aviso-cliente-pg.test.ts).
 */
import { describe, expect, it } from "vitest";
import { ehDiaFuturo, msgDiaFuturo, textoAgendadaPara } from "@/lib/tecnico/aviso-cliente";
import { acaoPrincipalDaOs, faixaDaOs, type EntradaAcaoOs } from "@/lib/tecnico/acao-os";

const SABADO_MEIO_DIA = Date.parse("2026-12-05T15:00:00.000Z"); // sáb, 5 dez, 12:00 em Brasília
const SABADO_23H30 = Date.parse("2026-12-06T02:30:00.000Z"); // ainda sábado em Brasília (domingo em UTC)

describe("N4 — ehDiaFuturo (fuso do Brasil)", () => {
  it("amanhã e depois: futuro; hoje e os dias passados: não; sem dia: não", () => {
    expect(ehDiaFuturo("2026-12-06", SABADO_MEIO_DIA)).toBe(true);
    expect(ehDiaFuturo("2026-12-11", SABADO_MEIO_DIA)).toBe(true);
    expect(ehDiaFuturo("2026-12-05", SABADO_MEIO_DIA)).toBe(false);
    expect(ehDiaFuturo("2026-12-04", SABADO_MEIO_DIA)).toBe(false);
    expect(ehDiaFuturo(null, SABADO_MEIO_DIA)).toBe(false);
    expect(ehDiaFuturo(undefined, SABADO_MEIO_DIA)).toBe(false);
  });

  it("às 23h30 de sábado em Brasília, domingo ainda é futuro (o dia é o de Brasília, não o de UTC)", () => {
    expect(ehDiaFuturo("2026-12-06", SABADO_23H30)).toBe(true);
    expect(ehDiaFuturo("2026-12-05", SABADO_23H30)).toBe(false);
  });

  it("os textos: a data curta em minúsculas no rodapé; a recusa do servidor diz a data e o porquê", () => {
    expect(textoAgendadaPara("2026-12-11")).toBe("Agendada para sex, 11 dez");
    expect(msgDiaFuturo("2026-12-11")).toBe("Agendada para sex, 11 dez: “Cheguei” e “A caminho” só no dia dela.");
  });
});

describe("N4 — o rodapé e a faixa da OS aberta antes de chegar", () => {
  const base: EntradaAcaoOs = {
    previa: true, aCaminho: false, avisarCliente: true, aguardandoPedido: false, encerrada: false, naoConcluida: false,
    pausada: false, aConferir: 0, proximoEquipamento: null, podeConcluir: false,
  };
  it("dia futuro: sem 'Cheguei' nem 'A caminho' — a data no lugar (também com o pedido do cliente pendente)", () => {
    expect(acaoPrincipalDaOs({ ...base, diaFuturo: "2026-12-11" })).toEqual({ tipo: "agendada", dia: "2026-12-11" });
    expect(acaoPrincipalDaOs({ ...base, diaFuturo: "2026-12-11", aguardandoPedido: true })).toEqual({ tipo: "agendada", dia: "2026-12-11" });
  });
  it("hoje (ou atrasada): como sempre — 'Cheguei' com o 'A caminho' ao lado", () => {
    expect(acaoPrincipalDaOs({ ...base, diaFuturo: null })).toEqual({ tipo: "cheguei", aCaminho: true });
    expect(acaoPrincipalDaOs(base)).toEqual({ tipo: "cheguei", aCaminho: true });
  });
  it("depois de chegar (não é mais prévia) o dia não importa: segue a execução", () => {
    expect(acaoPrincipalDaOs({ ...base, previa: false, diaFuturo: "2026-12-11", proximoEquipamento: "eq1" })).toEqual({ tipo: "proximo", equipamentoId: "eq1" });
  });
  it("faixa: no dia futuro, sem o 'Toque em Cheguei'; o pedido pendente continua avisando", () => {
    const f = { previa: true, aguardandoPedido: false, naoConcluida: false, pausada: false, esquecida: false, encerrada: false, aEnviar: 0 };
    expect(faixaDaOs(f)).toBe("antes-de-chegar");
    expect(faixaDaOs({ ...f, diaFuturo: true })).toBeNull();
    expect(faixaDaOs({ ...f, diaFuturo: true, aguardandoPedido: true })).toBe("aguardando-pedido");
  });
});
