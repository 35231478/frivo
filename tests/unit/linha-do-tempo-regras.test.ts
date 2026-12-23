/**
 * LINHA DO TEMPO — as regras puras: a situação (as 7 do Field, as mesmas cores do Mapa), onde fica a barra, a barra
 * do deslocamento, o eixo, as faixas de barras que se cruzam, o conflito de horário e a troca de técnico do arrastar.
 */
import { describe, expect, it } from "vitest";
import { COR_SITUACAO, ROTULO_SITUACAO, SITUACOES, estiloSituacao, situacaoDaAtividade } from "@/lib/operacao/situacao";
import {
  conflitosNoHorario, encaixar, faixaDeHoras, faixasDaLinha, horaDe, intervaloDaBarra, intervaloDoDeslocamento, minutosNoDia,
  somarDia, textoDoConflito, trocaDeTecnico, type BarraBase,
} from "@/lib/linha-do-tempo/regras";

const DIA = "2026-12-15";
/** 10:00 de Brasília do dia 15 (= 13:00Z) */
const AGORA = new Date("2026-12-15T13:00:00.000Z");
const br = (hhmm: string, dia = DIA) => new Date(`${dia}T${hhmm}:00.000-03:00`).toISOString();
const barra = (extra: Partial<BarraBase> = {}): BarraBase => ({
  inicio: br("09:00"), semHorario: false, duracaoMin: 90, iniciadaEm: null, concluidaEm: null, situacao: "AGENDADA", deslocamento: null, ...extra,
});

describe("situação da atividade (Linha do tempo e Mapa)", () => {
  const base = { status: "AGENDADA", temExecutor: true };
  it("as oito situações, cada uma com rótulo e cor própria", () => {
    expect(SITUACOES).toEqual(["PENDENTE", "AGENDADA", "EM_DESLOCAMENTO", "EM_ANDAMENTO", "PAUSADA", "IMPEDIDA", "CONCLUIDA", "CANCELADA"]);
    expect(new Set(SITUACOES.map((s) => COR_SITUACAO[s].fundo)).size).toBe(8);
    expect(ROTULO_SITUACAO.IMPEDIDA).toBe("Impedida");
    expect(estiloSituacao("PENDENTE").border).toContain("dashed");
    expect(estiloSituacao("AGENDADA").border).toContain("solid");
  });
  it("sem ninguém para executar é pendente; com executor, agendada", () => {
    expect(situacaoDaAtividade({ ...base, temExecutor: false }, AGORA)).toBe("PENDENTE");
    expect(situacaoDaAtividade(base, AGORA)).toBe("AGENDADA");
  });
  it("A caminho hoje é em deslocamento; com Cheguei, não; o A caminho de ontem não vale", () => {
    const caminho = { evento: "A_CAMINHO", registradoEm: br("08:30") };
    expect(situacaoDaAtividade({ ...base, avisosCliente: [caminho] }, AGORA)).toBe("EM_DESLOCAMENTO");
    expect(situacaoDaAtividade({ ...base, avisosCliente: [caminho, { evento: "CHEGOU", registradoEm: br("09:00") }] }, AGORA)).toBe("AGENDADA");
    expect(situacaoDaAtividade({ ...base, avisosCliente: [{ evento: "A_CAMINHO", registradoEm: br("08:30", "2026-12-14") }] }, AGORA)).toBe("AGENDADA");
  });
  it("em andamento com pausa de impedimento aberta é impedida; com a pausa comum (almoço), pausada", () => {
    const andando = { ...base, status: "EM_ANDAMENTO" };
    expect(situacaoDaAtividade(andando, AGORA)).toBe("EM_ANDAMENTO");
    expect(situacaoDaAtividade({ ...andando, pausasAbertas: [{ impedimento: true }] }, AGORA)).toBe("IMPEDIDA");
    expect(situacaoDaAtividade({ ...andando, pausasAbertas: [{ impedimento: false }] }, AGORA)).toBe("PAUSADA");
  });
  it("concluída e cancelada valem mesmo sem executor", () => {
    expect(situacaoDaAtividade({ status: "CONCLUIDA", temExecutor: false }, AGORA)).toBe("CONCLUIDA");
    expect(situacaoDaAtividade({ status: "CANCELADA", temExecutor: false }, AGORA)).toBe("CANCELADA");
  });
});

describe("a barra no dia", () => {
  it("não começou: do horário agendado até + a duração (sem duração, 60 min)", () => {
    expect(intervaloDaBarra(barra(), DIA, AGORA)).toEqual({ ini: 540, fim: 630 });
    expect(intervaloDaBarra(barra({ duracaoMin: null }), DIA, AGORA)).toEqual({ ini: 540, fim: 600 });
  });
  it("visita sem horário não começada não tem barra (vai para a faixa Sem horário)", () => {
    expect(intervaloDaBarra(barra({ semHorario: true }), DIA, AGORA)).toBeNull();
    expect(intervaloDaBarra(barra({ inicio: null }), DIA, AGORA)).toBeNull();
  });
  it("começou: do início real até a conclusão; em andamento, até agora", () => {
    expect(intervaloDaBarra(barra({ iniciadaEm: br("09:10"), concluidaEm: br("11:40"), situacao: "CONCLUIDA" }), DIA, AGORA)).toEqual({ ini: 550, fim: 700 });
    expect(intervaloDaBarra(barra({ iniciadaEm: br("08:00"), situacao: "EM_ANDAMENTO" }), DIA, AGORA)).toEqual({ ini: 480, fim: 600 });
    expect(intervaloDaBarra(barra({ iniciadaEm: br("08:00"), situacao: "IMPEDIDA" }), DIA, AGORA)?.fim).toBe(600);
  });
  it("começou ontem e segue: a barra começa na meia-noite do dia", () => {
    expect(intervaloDaBarra(barra({ iniciadaEm: br("22:00", "2026-12-14"), situacao: "EM_ANDAMENTO" }), DIA, AGORA)).toEqual({ ini: 0, fim: 600 });
  });
  it("o deslocamento: do A caminho ao Cheguei; ainda a caminho, até agora; sem A caminho, nada", () => {
    expect(intervaloDoDeslocamento(barra({ deslocamento: { de: br("08:00"), ate: br("08:50") } }), DIA, AGORA)).toEqual({ ini: 480, fim: 530 });
    expect(intervaloDoDeslocamento(barra({ deslocamento: { de: br("09:30"), ate: null } }), DIA, AGORA)).toEqual({ ini: 570, fim: 600 });
    expect(intervaloDoDeslocamento(barra(), DIA, AGORA)).toBeNull();
  });
  it("minutos no dia: antes do dia é 0, depois é 1440", () => {
    expect(minutosNoDia(br("07:15"), DIA)).toBe(435);
    expect(minutosNoDia(br("07:15", "2026-12-14"), DIA)).toBe(0);
    expect(minutosNoDia(br("07:15", "2026-12-16"), DIA)).toBe(1440);
  });
});

describe("o eixo e as faixas", () => {
  it("6h às 18h por padrão; cresce para caber a atividade e o agora", () => {
    expect(faixaDeHoras([], "2026-12-20", AGORA)).toEqual({ de: 6, ate: 18 });
    expect(faixaDeHoras([{ ini: 5 * 60 + 30, fim: 19 * 60 + 10 }], "2026-12-20", AGORA)).toEqual({ de: 5, ate: 20 });
    expect(faixaDeHoras([], DIA, new Date("2026-12-16T01:30:00.000Z"))).toEqual({ de: 6, ate: 23 }); // 22:30 de Brasília
  });
  it("barras que se cruzam descem para outra faixa; as que não se cruzam reaproveitam", () => {
    const { faixa, total } = faixasDaLinha([{ id: "a", ini: 540, fim: 600 }, { id: "b", ini: 570, fim: 630 }, { id: "c", ini: 600, fim: 660 }]);
    expect(total).toBe(2);
    expect([faixa.get("a"), faixa.get("b"), faixa.get("c")]).toEqual([0, 1, 0]);
    expect(faixasDaLinha([]).total).toBe(1);
  });
  it("arrastar anda de 15 em 15 min, dentro do dia", () => {
    expect(encaixar(547)).toBe(540);
    expect(encaixar(553)).toBe(555);
    expect(encaixar(548)).toBe(555);
    expect(encaixar(-20)).toBe(0);
    expect(encaixar(1500)).toBe(1425);
    expect(horaDe(545)).toBe("09:05");
  });
  it("dia anterior e seguinte, virando mês e ano", () => {
    expect(somarDia("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDia("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("conflito de horário", () => {
  const outras = [{ id: "x", inicioMin: 600, duracaoMin: 60, rotulo: "OS-0200" }, { id: "y", inicioMin: 840, duracaoMin: null, rotulo: "OS-0201" }];
  it("cruzar outra visita é conflito; encostar não", () => {
    expect(conflitosNoHorario(outras, 630, 30).map((c) => c.id)).toEqual(["x"]);
    expect(conflitosNoHorario(outras, 540, 60)).toEqual([]); // termina às 10:00, quando a outra começa
    expect(conflitosNoHorario(outras, 660, 60)).toEqual([]); // começa quando a outra termina
  });
  it("sem duração conta 60 min, dos dois lados", () => {
    expect(conflitosNoHorario(outras, 870, null).map((c) => c.id)).toEqual(["y"]);
    expect(conflitosNoHorario(outras, 560, null).map((c) => c.id)).toEqual(["x"]);
  });
  it("o texto da confirmação", () => {
    expect(textoDoConflito(outras[0])).toBe("OS-0200 às 10:00");
  });
});

describe("troca de técnico ao arrastar para outra linha", () => {
  it("o responsável sai e o novo vira o responsável; os demais da equipe ficam", () => {
    expect(trocaDeTecnico({ tecnicoIds: ["ana", "bia"], responsavelId: "ana" }, "ana", "caio")).toEqual({ tecnicoIds: ["caio", "bia"], responsavelId: "caio" });
  });
  it("trocar um membro mantém o responsável", () => {
    expect(trocaDeTecnico({ tecnicoIds: ["ana", "bia"], responsavelId: "ana" }, "bia", "caio")).toEqual({ tecnicoIds: ["ana", "caio"], responsavelId: "ana" });
  });
  it("para alguém que já está na atividade: não repete", () => {
    expect(trocaDeTecnico({ tecnicoIds: ["ana", "bia"], responsavelId: "ana" }, "ana", "bia")).toEqual({ tecnicoIds: ["bia"], responsavelId: "bia" });
  });
  it("da linha Sem técnico: o novo é o único", () => {
    expect(trocaDeTecnico({ tecnicoIds: [], responsavelId: null }, null, "caio")).toEqual({ tecnicoIds: ["caio"], responsavelId: "caio" });
  });
});
