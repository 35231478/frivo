/** O expediente do colaborador para a localização (lib/colaborador/expediente): a regra pura e o app */
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { JORNADA_PADRAO, comFeriados } from "@/lib/atendimento/prazo";
import { dentroNoAparelho, emServico, expedienteAgora, situacaoDoExpediente, type QuemTrabalha, type VisitaEmServico } from "@/lib/colaborador/expediente";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { Rastreio } from "@/lib/tecnico/offline/rastreio";

const SEM = { datas: new Set<string>(), todoAno: new Set<string>() };
const EMPRESA = comFeriados(JORNADA_PADRAO, SEM);
const at = (dia: string, hora: string) => new Date(`2026-11-${dia}T${hora}:00-03:00`); // 11/11/2026 é quarta-feira
const UTIL = ["SEG", "TER", "QUA", "QUI", "SEX"];
const quem = (x: Partial<QuemTrabalha> = {}): QuemTrabalha => ({ statusColaborador: "ATIVO", jornadaFaixas: [{ dias: UTIL, entrada: "07:30", saida: "17:30", intervaloInicio: "12:00", intervaloFim: "13:00" }], ...x });
const s = (p: QuemTrabalha, d: Date, e = EMPRESA) => { const r = situacaoDoExpediente(p, e, d); return r.motivo ?? r.estado; };

describe("pela jornada", () => {
  it("dentro, no intervalo e fora, com o horário no motivo; a saída já é fora", () => {
    const p = quem();
    expect(["07:29", "07:30", "11:59", "12:00", "13:00", "17:29", "17:30"].map((h) => s(p, at("11", h)))).toEqual([
      "expediente das 07:30 às 17:30", "DENTRO", "DENTRO", "INTERVALO", "DENTRO", "DENTRO", "expediente das 07:30 às 17:30"]);
    expect(s(p, at("14", "10:00"))).toBe("não trabalha no dia"); // sábado
  });
  it("a faixa que passa da meia-noite vale na madrugada seguinte, inclusive com o dia seguinte de folga", () => {
    const p = quem({ jornadaFaixas: [{ dias: ["SEX"], entrada: "22:00", saida: "06:00", intervaloInicio: "02:00", intervaloFim: "03:00" }] });
    expect([at("13", "21:59"), at("13", "22:00"), at("14", "02:30"), at("14", "05:59"), at("14", "06:00")].map((d) => s(p, d))).toEqual([
      "expediente das 22:00 às 06:00", "DENTRO", "INTERVALO", "DENTRO", "não trabalha no dia"]);
  });
  it("sem jornada, ou com escala: o horário comercial da empresa", () => {
    for (const p of [quem({ jornadaFaixas: null }), quem({ jornadaFaixas: null, jornadaDias: UTIL }), quem({ jornadaEscala: "12x36, das 07:00 às 19:00" })]) {
      expect([s(p, at("11", "08:00")), s(p, at("11", "18:00")), s(p, at("14", "10:00"))]).toEqual(["DENTRO", "expediente das 08:00 às 18:00", "não trabalha no dia"]);
    }
  });
  it("férias, afastado e feriado (nacional ou da empresa) são fora", () => {
    expect([s(quem({ statusColaborador: "FERIAS" }), at("11", "10:00")), s(quem({ statusColaborador: "AFASTADO" }), at("11", "10:00"))]).toEqual(["férias", "afastado"]);
    expect(s(quem(), at("20", "10:00"))).toBe("feriado"); // 20/11
    expect(s(quem(), at("11", "10:00"), comFeriados(JORNADA_PADRAO, { datas: new Set(["2026-11-11"]), todoAno: new Set() }))).toBe("feriado");
    expect(s(quem({ jornadaFaixas: null }), at("20", "10:00"))).toBe("feriado");
  });
});

describe("em serviço fora da jornada", () => {
  const v = (x: Partial<VisitaEmServico>): VisitaEmServico => ({ iniciadaEm: null, concluidaEm: null, pausada: false, ultimoToqueEm: null, ...x });
  const as20 = at("11", "20:00");
  it("a visita em andamento conta; pausada, concluída ou esquecida, não", () => {
    expect(emServico([v({ iniciadaEm: at("11", "16:00") })], as20)).toBe(true);
    expect(emServico([v({ iniciadaEm: at("11", "16:00"), pausada: true })], as20)).toBe(false);
    expect(emServico([v({ iniciadaEm: at("11", "16:00"), concluidaEm: at("11", "19:00") })], as20)).toBe(false);
    expect(emServico([v({ iniciadaEm: at("11", "07:59") })], as20)).toBe(false); // mais de 12 h
    // A leitura das 18:30, de quem ficou sem sinal, chega depois da conclusão das 19:00: na hora dela, estava em serviço
    expect(emServico([v({ iniciadaEm: at("11", "16:00"), concluidaEm: at("11", "19:00") })], at("11", "18:30"))).toBe(true);
  });
  it("o deslocamento recente conta; o de muito antes ou de depois, não", () => {
    expect([at("11", "19:30"), at("11", "15:59"), at("11", "20:01")].map((d) => emServico([v({ ultimoToqueEm: d })], as20))).toEqual([true, false, false]);
  });
  it("nas férias, nem a visita em andamento mostra", () => {
    const vis = [v({ iniciadaEm: at("11", "19:00") })];
    expect(expedienteAgora(quem(), EMPRESA, vis, as20).estado).toBe("DENTRO");
    expect(expedienteAgora(quem({ statusColaborador: "FERIAS" }), EMPRESA, vis, as20)).toEqual({ estado: "FORA", motivo: "férias" });
  });
});

describe("no aparelho", () => {
  let banco: BancoTecnico, relogio: number, lidas: number, envios: any[];
  const exp = { quem: quem(), comercial: [...JORNADA_PADRAO], feriados: ["2026-11-20"] };
  const novo = () => new Rastreio(banco, {
    fetch: (async (_u: string, i: RequestInit) => { envios.push(JSON.parse(String(i.body))); return new Response(JSON.stringify({ rastreio: true, gravada: true })); }) as unknown as typeof fetch,
    online: () => true, agora: () => relogio, ler: async () => { lidas++; return { lat: -16, lng: -48, precisao: 10 }; }, bateria: async () => null, visivel: () => true,
    dentro: (t) => dentroNoAparelho(exp, new Date(t)),
  });
  beforeEach(async () => { (globalThis as any).indexedDB = new IDBFactory(); banco = await BancoTecnico.abrir("uT"); lidas = 0; envios = []; });
  afterEach(() => banco.fechar());

  it("fora do expediente o GPS não é nem ligado; iniciar uma visita lê; de volta ao expediente, volta a ler", async () => {
    const r = novo();
    relogio = at("11", "19:00").getTime();
    expect([await r.capturar("ABRIU_APP"), await r.capturar("PERIODICO"), lidas, r.atual.fora]).toEqual([false, false, 0, true]);
    expect([await r.capturar("INICIO"), lidas]).toEqual([true, 1]);
    relogio = at("12", "08:00").getTime();
    expect([await r.capturar("PERIODICO"), lidas, r.atual.fora]).toEqual([true, 2, false]);
    await r.enviar();
  });
  it("o feriado vai com a página; a página guardada de antes deixa o servidor decidir", () => {
    expect(dentroNoAparelho(exp, at("20", "10:00"))).toBe(false);
    expect(dentroNoAparelho(null, at("15", "23:00"))).toBe(true);
  });
});
