/**
 * A VISITA QUE ATRAVESSA A MEIA-NOITE, no aparelho: a chegada de ontem continua abrindo a OS, e a visita com gravação
 * ainda na fila não some quando a lista do novo dia chega antes de o "Cheguei" subir.
 */
import { describe, expect, it } from "vitest";
import { estadoDoCartao, podeEntrar } from "@/lib/tecnico/chegada";
import { chegadaVale } from "@/lib/tecnico/aviso-cliente";
import { comGravacaoNaFila } from "@/lib/tecnico/saiu-do-dia";

const ms = (dia: string, hora: string) => Date.parse(`${dia}T${hora}:00-03:00`);
const chegou = (dia: string, hora = "23:58") => ({ CHEGOU: { em: new Date(ms(dia, hora)).toISOString(), status: null } }) as any;

describe("virada do dia: a chegada de ontem", () => {
  it.each([["2026-12-22", "2026-12-23"], ["2027-02-28", "2027-03-01"], ["2026-12-31", "2027-01-01"]])("chegou em %s às 23:58 e abre em %s às 00:02: a OS abre, sem outro 'Cheguei'", (ontem, hoje) => {
    const agora = ms(hoje, "00:02");
    expect(podeEntrar("AGENDADA", chegou(ontem), agora, ontem)).toBe(true);
    expect(estadoDoCartao("AGENDADA", chegou(ontem), agora, ontem)).toBe("chegou");
    // reagendada para hoje depois da chegada de ontem: é outra visita, pede o "Cheguei" de hoje
    expect(podeEntrar("AGENDADA", chegou(ontem), agora, hoje)).toBe(false);
    // sem dia (a "não concluída" volta a Agendada sem data)
    expect(podeEntrar("AGENDADA", chegou(ontem), agora, null)).toBe(false);
  });
  it("a chegada de hoje vale sempre; a de um relógio adiantado, não", () => {
    const agora = ms("2027-01-01", "08:00");
    expect(chegadaVale(ms("2027-01-01", "07:00"), null, agora)).toBe(true);
    expect(chegadaVale(ms("2027-01-02", "07:00"), "2027-01-01", agora)).toBe(false);
  });
});

describe("virada do dia: a gravação que ainda não subiu", () => {
  const c = (atividadeId: string, dia: string, status = "AGENDADA") => ({ atividadeId, dia, status });
  const guardada = { dia: "2026-12-31", atividades: [c("a", "2026-12-31"), c("b", "2026-12-31")], anteriores: [c("velha", "2026-12-28", "EM_ANDAMENTO")] };
  const nova = { dia: "2027-01-01", atividades: [c("h", "2027-01-01")], anteriores: [] as unknown[] };
  const op = (atividadeId: string, estado = "pendente") => ({ atividadeId, estado });
  const ids = (l: any) => l.anteriores.map((x: any) => x.atividadeId);

  it("a visita de ontem com 'Cheguei' na fila continua, em Começadas antes; a sem gravação sai", () => {
    expect(ids(comGravacaoNaFila(nova, guardada, [op("a")]))).toEqual(["a"]);
    expect(ids(comGravacaoNaFila(nova, guardada, [op("a", "enviada")]))).toEqual([]);
    expect(comGravacaoNaFila(nova, guardada, [])).toBe(nova);
  });
  it("não repete a que o servidor já trouxe nem segura a que saiu do dia de hoje", () => {
    expect(ids(comGravacaoNaFila({ ...nova, anteriores: [c("a", "2026-12-31", "EM_ANDAMENTO")] }, guardada, [op("a")]))).toEqual(["a"]);
    expect(ids(comGravacaoNaFila(nova, { ...nova, atividades: [c("x", "2027-01-01")] }, [op("x")]))).toEqual([]);
  });
  it("sem lista guardada ou com resposta sem dia (usuário sem técnico), nada muda", () => {
    expect(comGravacaoNaFila(nova, null, [op("a")])).toBe(nova);
    const semDia = { dia: null, atividades: [], anteriores: [] };
    expect(comGravacaoNaFila(semDia, guardada, [op("a")])).toBe(semDia);
  });
});
