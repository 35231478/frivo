import { describe, expect, it } from "vitest";
import { linhaDoTempoDoChamado, marcosDoHistorico, type DadosLinhaDoTempo } from "@/lib/portal/linha-do-tempo";
import { listaEspecialidades, tecnicosDaOs } from "@/lib/atividade-equipe";

const base: DadosLinhaDoTempo = {
  natureza: "chamado", origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", criadoEm: "2026-12-01T12:00:00Z",
  aceitoEm: null, agendadoPara: null, reagendado: false, tecnicoAgendado: null, aCaminho: null, iniciadoEm: null,
  concluidoEm: null, tecnicos: [], aceite: null, canceladoEm: null,
};
const resumo = (d: Partial<DadosLinhaDoTempo>) => linhaDoTempoDoChamado({ ...base, ...d }).map((m) => `${m.etapa}:${m.situacao}`);

describe("Portal rodada 3 (PR 2): a linha do tempo do chamado", () => {
  it("chamado do cliente recém-aberto: aberto é o passo atual; o resto vem apagado, sem data", () => {
    const marcos = linhaDoTempoDoChamado(base);
    expect(marcos.map((m) => `${m.etapa}:${m.situacao}`)).toEqual([
      "aberto:atual", "aceito:proximo", "agendado:proximo", "a-caminho:proximo", "execucao:proximo", "concluido:proximo",
    ]);
    expect(marcos[0]).toMatchObject({ rotulo: "Chamado aberto", quando: "2026-12-01T12:00:00Z", tom: "a-fazer" });
    expect(marcos.slice(1).every((m) => m.quando === null && m.quem === null && m.tom === null)).toBe(true);
  });

  it("aceito e agendado: a data da visita com o técnico; reagendado muda o rótulo", () => {
    const d = { status: "AGENDADA", aceitoEm: "2026-12-01T13:00:00Z", agendadoPara: "2026-12-03T17:00:00Z", tecnicoAgendado: "João Silva" };
    const marcos = linhaDoTempoDoChamado({ ...base, ...d });
    expect(marcos.map((m) => `${m.etapa}:${m.situacao}`).slice(0, 4)).toEqual(["aberto:feito", "aceito:feito", "agendado:atual", "a-caminho:proximo"]);
    expect(marcos[1]).toMatchObject({ rotulo: "Chamado aceito", quando: "2026-12-01T13:00:00Z" });
    expect(marcos[2]).toMatchObject({ rotulo: "Agendado", prefixo: "Visita", quando: "2026-12-03T17:00:00Z", quem: "João Silva" });
    expect(linhaDoTempoDoChamado({ ...base, ...d, reagendado: true })[2].rotulo).toBe("Reagendado");
    // com hora marcada, data e hora; sem horário (o 12:00 do cronograma), só a data
    expect(marcos[2].soData).toBe(false);
    expect(linhaDoTempoDoChamado({ ...base, ...d, agendadoSemHorario: true })[2].soData).toBe(true);
    expect(marcos.every((m) => m.etapa === "agendado" || !m.soData)).toBe(true);
  });

  it("técnico a caminho tem a cor de deslocamento; em execução, a de andamento, com os técnicos", () => {
    const caminho = linhaDoTempoDoChamado({ ...base, status: "AGENDADA", aceitoEm: "x", agendadoPara: "y", aCaminho: { quando: "2026-12-03T16:40:00Z", tecnico: "João Silva" } });
    expect(caminho[3]).toMatchObject({ etapa: "a-caminho", situacao: "atual", tom: "deslocamento", quem: "João Silva" });
    const exec = linhaDoTempoDoChamado({ ...base, status: "EM_ANDAMENTO", aceitoEm: "x", agendadoPara: "y", iniciadoEm: "2026-12-03T17:05:00Z", tecnicos: ["João Silva", "Ana Lima"] });
    // sem o toque "A caminho" a etapa some (não deixa buraco)
    expect(exec.map((m) => m.etapa)).toEqual(["aberto", "aceito", "agendado", "execucao", "concluido"]);
    expect(exec[3]).toMatchObject({ situacao: "atual", tom: "andamento", quem: "João Silva, Ana Lima" });
  });

  it("concluído com aceite pendente: o passo atual é a confirmação, em âmbar; confirmado: quem e quando", () => {
    const d = { status: "CONCLUIDA", aceitoEm: "x", agendadoPara: "y", iniciadoEm: "z", concluidoEm: "2026-12-03T19:00:00Z", tecnicos: ["João Silva"] };
    const pendente = linhaDoTempoDoChamado({ ...base, ...d, aceite: { situacao: "PENDENTE", nome: null, confirmadoEm: null } });
    expect(pendente.map((m) => `${m.etapa}:${m.situacao}`).slice(-2)).toEqual(["concluido:feito", "confirmacao:atual"]);
    expect(pendente[pendente.length - 1]).toMatchObject({ rotulo: "Aguardando confirmação", tom: "andamento", quando: null });

    const confirmado = linhaDoTempoDoChamado({ ...base, ...d, aceite: { situacao: "CONFIRMADO", nome: "Paula Andrade", confirmadoEm: "2026-12-04T10:00:00Z" } });
    expect(confirmado[confirmado.length - 1]).toMatchObject({ etapa: "confirmacao", rotulo: "Confirmado pelo cliente", situacao: "atual", tom: "concluida", quem: "Paula Andrade" });
    // sem aceite na OS: termina no concluído
    expect(resumo({ ...d, aceite: null }).slice(-1)).toEqual(["concluido:atual"]);
  });

  it("a visita que passou sem início: 'A reagendar' em âmbar, com a data, como nas listas", () => {
    const marcos = linhaDoTempoDoChamado({ ...base, natureza: "visita", origem: "RECORRENTE", status: "AGENDADA", agendadoPara: "2026-11-28T15:00:00Z", tecnicoAgendado: "Rafael Moura", visitaPassou: true });
    expect(marcos[1]).toMatchObject({ etapa: "agendado", situacao: "atual", rotulo: "A reagendar", tom: "andamento", prefixo: "Visita", quem: "Rafael Moura" });
    expect(marcos.slice(2).every((m) => m.situacao === "proximo")).toBe(true);
    // passou, mas o técnico já está a caminho: o passo atual é o deslocamento
    expect(linhaDoTempoDoChamado({ ...base, status: "AGENDADA", agendadoPara: "x", visitaPassou: true, aCaminho: { quando: "y", tecnico: null } }).find((m) => m.situacao === "atual")?.etapa).toBe("a-caminho");
  });

  it("visita programada e OS do escritório não passam pelo aceite do chamado", () => {
    const visita = linhaDoTempoDoChamado({ ...base, natureza: "visita", origem: "RECORRENTE", status: "AGENDADA", agendadoPara: "2026-12-10T12:00:00Z" });
    expect(visita[0].rotulo).toBe("Visita programada");
    // a criação da OS da visita é o dia em que o cronograma a gerou: a etapa fica sem data
    expect(visita[0].quando).toBeNull();
    expect(linhaDoTempoDoChamado(base)[0].quando).toBe(base.criadoEm);
    expect(visita.map((m) => m.etapa)).not.toContain("aceito");
    expect(resumo({ origem: "MANUAL", status: "AGENDADA", agendadoPara: "y" })[0]).toBe("aberto:feito");
    expect(resumo({ origem: "MANUAL", status: "AGENDADA", agendadoPara: "y" })).not.toContain("aceito:proximo");
  });

  it("chamado aceito antes do histórico existir: o aceito aparece feito, sem data", () => {
    const marcos = linhaDoTempoDoChamado({ ...base, status: "AGENDADA", agendadoPara: "y" });
    expect(marcos[1]).toMatchObject({ etapa: "aceito", situacao: "feito", quando: null });
  });

  it("cancelado: o que aconteceu e o cancelamento por último; nada por vir", () => {
    const marcos = linhaDoTempoDoChamado({ ...base, status: "CANCELADA", canceladoEm: "2026-12-02T10:00:00Z" });
    expect(marcos.map((m) => `${m.etapa}:${m.situacao}`)).toEqual(["aberto:feito", "cancelado:atual"]);
    expect(marcos[1]).toMatchObject({ rotulo: "Cancelado", tom: "cancelada", quando: "2026-12-02T10:00:00Z" });
  });

  it("nunca a cor de atrasada, e os rótulos sem '·' nem travessão", () => {
    const todos = [
      linhaDoTempoDoChamado(base),
      linhaDoTempoDoChamado({ ...base, status: "CONCLUIDA", agendadoPara: "y", aCaminho: { quando: "z", tecnico: "T" }, iniciadoEm: "z", aceite: { situacao: "PENDENTE", nome: null, confirmadoEm: null } }),
    ].flat();
    for (const m of todos) {
      expect(m.tom).not.toBe("atrasada");
      expect(m.rotulo).not.toMatch(/[·—–]/);
    }
  });
});

describe("os técnicos em Detalhes: o nome numa linha, as especialidades na de apoio", () => {
  it("sem repetir, responsável primeiro, sem 'especialista em' nem travessão; desligado na empresa, só o nome", () => {
    const atividades = [
      { tecnico: { nome: "Rafael Moura", especialidades: ["Split", "VRF", "PMOC"] }, tecnicosEquipe: [{ tecnico: { nome: "Diego Santana", especialidades: [] } }] },
      { tecnico: { nome: "Rafael Moura", especialidades: ["Split"] }, tecnicosEquipe: [] },
    ];
    expect(tecnicosDaOs(atividades, true)).toEqual([{ nome: "Rafael Moura", especialidades: "Split, VRF e PMOC" }, { nome: "Diego Santana", especialidades: null }]);
    expect(tecnicosDaOs(atividades, false)).toEqual([{ nome: "Rafael Moura", especialidades: null }, { nome: "Diego Santana", especialidades: null }]);
    expect(listaEspecialidades(["VRF", " VRF ", ""])).toBe("VRF");
    expect(listaEspecialidades([])).toBeNull();
  });
});

describe("os marcos que saem do histórico da OS", () => {
  it("aceito, reagendado e cancelado pelos textos gravados; o resto do histórico não conta", () => {
    expect(marcosDoHistorico([])).toEqual({ aceitoEm: null, reagendado: false, canceladoEm: null });
    const h = marcosDoHistorico([
      { acao: "Solicitação aceita", criadoEm: "a" },
      { acao: "OS reagendada pela obra", criadoEm: "b" },
      { acao: "OS inativada (cancelada) (em massa)", criadoEm: "c" },
    ]);
    expect(h).toEqual({ aceitoEm: "a", reagendado: true, canceladoEm: "c" });
    expect(marcosDoHistorico([{ acao: "Solicitação recusada", criadoEm: "d" }]).canceladoEm).toBe("d");
  });
});
