import { describe, expect, it } from "vitest";
import { conferirHorarios, horariosForaDoPrevisto, textoContador } from "@/lib/os/ficha/editar-atividade";
import { filtrarPorSituacao } from "@/lib/os/ficha/geral-field";

const agora = new Date("2026-12-10T18:00:00Z");
const base = { iniciadaAntes: new Date("2026-12-10T11:00:00Z"), concluidaAntes: new Date("2026-12-10T15:00:00Z") };

describe("Editar atividade igual ao Field (parte 2): início e conclusão (Ajuste se necessário)", () => {
  it("acerta o início e a conclusão da concluída", () => {
    const r = conferirHorarios({ ...base, status: "CONCLUIDA", iniciadaEm: "2026-12-10T10:30:00Z", concluidaEm: "2026-12-10T14:45:00Z" }, agora);
    expect(r).toEqual({ ok: true, iniciadaEm: new Date("2026-12-10T10:30:00Z"), concluidaEm: new Date("2026-12-10T14:45:00Z") });
  });
  it("mexer só num dos dois compara com o outro gravado", () => {
    expect(conferirHorarios({ ...base, status: "CONCLUIDA", concluidaEm: "2026-12-10T10:00:00Z" }, agora))
      .toEqual({ ok: false, erro: "A conclusão não pode ser antes do início. Confira as datas." });
    expect(conferirHorarios({ ...base, status: "CONCLUIDA", iniciadaEm: "2026-12-10T09:00:00Z" }, agora)).toEqual({ ok: true, iniciadaEm: new Date("2026-12-10T09:00:00Z") });
  });
  it("só a iniciada tem início; só a concluída tem conclusão; nada no futuro; data ruim barra", () => {
    expect(conferirHorarios({ ...base, status: "AGENDADA", iniciadaEm: "2026-12-10T09:00:00Z" }, agora).ok).toBe(false);
    expect(conferirHorarios({ ...base, status: "EM_ANDAMENTO", concluidaEm: "2026-12-10T16:00:00Z", concluidaAntes: null }, agora).ok).toBe(false);
    // O que já foi feito e falta concluir já tem o término informado: ele pode ser corrigido
    expect(conferirHorarios({ ...base, status: "EM_ANDAMENTO", concluidaEm: "2026-12-10T16:00:00Z" }, agora)).toEqual({ ok: true, concluidaEm: new Date("2026-12-10T16:00:00Z") });
    expect(conferirHorarios({ ...base, status: "EM_ANDAMENTO", iniciadaEm: "2026-12-10T19:00:00Z", concluidaAntes: null }, agora))
      .toEqual({ ok: false, erro: "O início e a conclusão não podem ficar no futuro. Confira a data e a hora." });
    expect(conferirHorarios({ ...base, status: "CONCLUIDA", iniciadaEm: "ontem" }, agora)).toEqual({ ok: false, erro: "Data de início inválida. Confira o campo." });
    // limpar (null) é aceito
    expect(conferirHorarios({ ...base, status: "AGENDADA", iniciadaEm: null }, agora)).toEqual({ ok: true, iniciadaEm: null });
  });
  it("linha 71: só o horário que foge do previsto pede ajuste", () => {
    const d = (h: string) => `2026-12-10T${h}:00Z`;
    // começou 20 min depois e durou o estimado: nada
    expect(horariosForaDoPrevisto({ dataAgendada: d("11:00"), duracaoMin: "60", iniciadaEm: d("11:20"), concluidaEm: d("12:30") })).toEqual({ inicio: false, conclusao: false });
    // começou 3 horas depois: só o início
    expect(horariosForaDoPrevisto({ dataAgendada: d("11:00"), duracaoMin: 60, iniciadaEm: d("14:00"), concluidaEm: d("15:00") })).toEqual({ inicio: true, conclusao: false });
    // ficou 5 horas num serviço de 1: só a conclusão
    expect(horariosForaDoPrevisto({ dataAgendada: d("11:00"), duracaoMin: 60, iniciadaEm: d("11:00"), concluidaEm: d("16:00") })).toEqual({ inicio: false, conclusao: true });
    // sem duração, só quando passou de um dia; sem horário, nada
    expect(horariosForaDoPrevisto({ dataAgendada: d("11:00"), duracaoMin: "", iniciadaEm: d("11:00"), concluidaEm: "2026-12-11T12:00:00Z" }).conclusao).toBe(true);
    expect(horariosForaDoPrevisto({ dataAgendada: null, iniciadaEm: "", concluidaEm: null })).toEqual({ inicio: false, conclusao: false });
  });
  it("o contador do Field", () => {
    expect(textoContador("abc", 10000)).toBe("3 / 10000");
    expect(textoContador(null, 10000)).toBe("0 / 10000");
  });
});

describe("Arquivar (parte 2): a arquivada só aparece no filtro Arquivadas", () => {
  const l = [{ status: "CONCLUIDA", arquivadaEm: "2026-12-10T12:00:00Z" }, { status: "CONCLUIDA", arquivadaEm: null }, { status: "AGENDADA" }];
  it("fora das outras situações; dentro de Arquivadas", () => {
    expect(filtrarPorSituacao(l, "")).toHaveLength(2);
    expect(filtrarPorSituacao(l, "CONCLUIDA")).toHaveLength(1);
    expect(filtrarPorSituacao(l, "ARQUIVADAS")).toEqual([l[0]]);
  });
});
