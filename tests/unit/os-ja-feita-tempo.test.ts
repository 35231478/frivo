/** A OS do que já foi feito com item obrigatório sem resposta: fica em andamento, e o serviço já terminou (regras puras) */
import { expect, it } from "vitest";
import { inicioAoVivo } from "@/lib/os/andamento-ao-vivo";
import { marcaDeConclusao } from "@/lib/os/conclusao-atividade";
import { entradaDaSituacao, fraseDaSituacao, fraseEmTexto } from "@/lib/os/ficha/situacao";
import { horarioAgora } from "@/lib/operacao/candidatos";
import { horariosDaEquipe } from "@/lib/operacao/horarios-equipe";

const AGORA = new Date("2026-12-31T13:25:00Z"), INICIO = "2026-12-30T17:00:00.000Z", FIM = "2026-12-30T18:30:00.000Z";
const feita = { status: "EM_ANDAMENTO", dataAgendada: INICIO, iniciadaEm: INICIO, concluidaEm: FIM, tecnico: { nome: "Rafael Moura" }, pausas: [] };
const correndo = { ...feita, dataAgendada: "2026-12-31T12:00:00.000Z", iniciadaEm: "2026-12-31T12:25:00.000Z", concluidaEm: null, tecnico: { nome: "Ana Prado" } };
const frase = (atividades: (typeof feita | typeof correndo)[]) => fraseEmTexto(fraseDaSituacao(entradaDaSituacao({ criadoEm: INICIO, status: "EM_ANDAMENTO", atividades, aoVivoDesde: inicioAoVivo(atividades) }, {
  estagio: "EM_ANDAMENTO", manual: false, rotuloManual: "", prazo: { situacao: "SEM_PRAZO", diasAtraso: 0, diasRestantes: 0 } as never, diaPrazo: null, aceite: "NAO_SE_APLICA", pagamento: null as never,
  verFinanceiro: false, temFinanceiro: false, atividades: { total: atividades.length, concluidas: 0 },
}), AGORA));

it("a frase da OS diz que falta concluir e quando terminou; com outra visita correndo, conta só ela", () => {
  expect(frase([feita])).toBe("Falta concluir · término em qua, 30/12 às 15:30");
  expect(frase([feita, correndo])).toBe("Em execução há 1 h · Ana Prado · 0 de 2 visitas concluídas");
  expect(frase([correndo])).toBe("Em execução há 1 h · Ana Prado");
});

it("concluir mantém o término informado; voltar para agendada tira", () => {
  const fim = new Date(FIM);
  expect(marcaDeConclusao("EM_ANDAMENTO", "CONCLUIDA", AGORA, fim)).toEqual({});
  expect(marcaDeConclusao("EM_ANDAMENTO", "CONCLUIDA", AGORA)).toEqual({ concluidaEm: AGORA });
  expect(marcaDeConclusao("EM_ANDAMENTO", "AGENDADA", AGORA, fim)).toEqual({ concluidaEm: null });
  expect(marcaDeConclusao("AGENDADA", "AGENDADA", AGORA, fim)).toEqual({});
});

it("quem fez não está em atendimento", () => {
  const a = { osId: "os1", numero: "OS-1", cliente: "Clínica", tecnicoIds: ["t1"], iniciadaEm: "2026-12-31T11:00:00.000Z", concluidaEm: "2026-12-31T12:00:00.000Z", deslocamento: null, situacao: "EM_ANDAMENTO", desde: null } as never;
  expect(horarioAgora([a], "t1", "outra", AGORA)).toEqual({ horario: "Livre no resto do dia", livre: true });
  const [p] = horariosDaEquipe([{ id: "t1", nome: "Rafael Moura" } as never], [a], "2026-12-31");
  expect(p).toMatchObject({ comecou: "08:00", terminou: "09:00", agora: null });
});
