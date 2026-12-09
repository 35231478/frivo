/**
 * Ficha da OS, parte 5 — a etapa A conferir antes de faturar: as regras puras (lib/os/conferencia).
 */
import { describe, expect, it } from "vitest";
import {
  ETAPA_CONFERIR_PADRAO, comQuemEsta, entraPorCobrar, etapaDaEmpresa, faturarEsperaConferencia, passosDaTrilha,
  situacaoConferir, temAlgoACobrar,
} from "@/lib/os/conferencia";

describe("a configuração da empresa", () => {
  it("padrão de fábrica: ligada, todas com algo a cobrar, Faturar espera (o mesmo do banco)", () => {
    expect(ETAPA_CONFERIR_PADRAO).toEqual({ ligada: true, quais: "TODAS", faturarEspera: true });
    expect(etapaDaEmpresa(null)).toEqual(ETAPA_CONFERIR_PADRAO);
    expect(etapaDaEmpresa({})).toEqual(ETAPA_CONFERIR_PADRAO);
  });
  it("lê o que a empresa escolheu; valor estranho em 'quais' cai no padrão", () => {
    expect(etapaDaEmpresa({ conferirMateriais: false, conferenciaQuais: "DESTAQUE", faturarEsperaConferencia: false }))
      .toEqual({ ligada: false, quais: "DESTAQUE", faturarEspera: false });
    expect(etapaDaEmpresa({ conferenciaQuais: "QUALQUER" }).quais).toBe("TODAS");
  });
  it("sem o módulo Financeiro: só as com destaque entram e não há Faturar para esperar", () => {
    expect(etapaDaEmpresa({ conferenciaQuais: "TODAS", faturarEsperaConferencia: true }, false)).toEqual({ ligada: true, quais: "DESTAQUE", faturarEspera: false });
  });
});

describe("quem entra no modo TODAS", () => {
  const desde = "2026-12-01T00:00:00Z";
  it("algo a cobrar: itens, material do campo ou adicional para cobrar", () => {
    expect(temAlgoACobrar({ itens: 0, materiais: 0, adicionaisACobrar: 0 })).toBe(false);
    expect(temAlgoACobrar({ itens: 2, materiais: 0, adicionaisACobrar: 0 })).toBe(true);
    expect(temAlgoACobrar({ itens: 0, materiais: 1, adicionaisACobrar: 0 })).toBe(true);
    expect(temAlgoACobrar({ itens: 0, materiais: 0, adicionaisACobrar: 1 })).toBe(true);
  });
  it("só as concluídas a partir de 'desde': a fila não nasce cheia com as antigas", () => {
    const etapa = { quais: "TODAS" as const };
    expect(entraPorCobrar({ concluidaEm: "2026-12-02T10:00:00Z", temACobrar: true }, etapa, desde)).toBe(true);
    expect(entraPorCobrar({ concluidaEm: "2026-12-01T00:00:00Z", temACobrar: true }, etapa, desde)).toBe(true);
    expect(entraPorCobrar({ concluidaEm: "2026-11-30T23:59:59Z", temACobrar: true }, etapa, desde)).toBe(false);
    expect(entraPorCobrar({ concluidaEm: null, temACobrar: true }, etapa, desde)).toBe(false);
  });
  it("nada a cobrar, ou modo só com destaque: não entra por este caminho", () => {
    expect(entraPorCobrar({ concluidaEm: "2026-12-02T10:00:00Z", temACobrar: false }, { quais: "TODAS" }, desde)).toBe(false);
    expect(entraPorCobrar({ concluidaEm: "2026-12-02T10:00:00Z", temACobrar: true }, { quais: "DESTAQUE" }, desde)).toBe(false);
  });
});

describe("o portão de Faturar e Gerar medição", () => {
  const DESDE = "2026-12-01T12:00:00Z";
  const DEPOIS = "2026-12-05T15:00:00Z";
  it("a OS a conferir espera, com a etapa ligada e 'Faturar espera' ligado", () => {
    expect(faturarEsperaConferencia(ETAPA_CONFERIR_PADRAO, "A_CONFERIR", DEPOIS, DESDE)).toBe(true);
    expect(faturarEsperaConferencia(ETAPA_CONFERIR_PADRAO, "CONFERIDA", DEPOIS, DESDE)).toBe(false);
    expect(faturarEsperaConferencia(ETAPA_CONFERIR_PADRAO, "NAO_SE_APLICA", DEPOIS, DESDE)).toBe(false);
  });
  it("fatura e confere depois, ou etapa desligada: não espera", () => {
    expect(faturarEsperaConferencia({ ...ETAPA_CONFERIR_PADRAO, faturarEspera: false }, "A_CONFERIR", DEPOIS, DESDE)).toBe(false);
    expect(faturarEsperaConferencia({ ...ETAPA_CONFERIR_PADRAO, ligada: false }, "A_CONFERIR", DEPOIS, DESDE)).toBe(false);
  });
  it("a OS concluída antes de a etapa valer (a fila antiga do A17) segue na fila, mas fatura como antes", () => {
    expect(faturarEsperaConferencia(ETAPA_CONFERIR_PADRAO, "A_CONFERIR", "2026-11-20T15:00:00Z", DESDE)).toBe(false);
    expect(faturarEsperaConferencia(ETAPA_CONFERIR_PADRAO, "A_CONFERIR", DESDE, DESDE)).toBe(true);
    expect(faturarEsperaConferencia(ETAPA_CONFERIR_PADRAO, "A_CONFERIR", null, DESDE)).toBe(false);
  });
  it("a situação vem da fila do servidor", () => {
    expect([situacaoConferir("pendente"), situacaoConferir("conferida"), situacaoConferir(null)]).toEqual(["A_CONFERIR", "CONFERIDA", "NAO_SE_APLICA"]);
  });
});

describe("com quem está (para quem não pode fazer a ação)", () => {
  it("uma pessoa: o nome; mais de uma: o administrativo; ninguém: diz o que falta", () => {
    expect(comQuemEsta(["Carla Menezes"], "conferir")).toBe("Com Carla Menezes para conferir");
    expect(comQuemEsta(["Carla Menezes", " Carla Menezes "], "conferir")).toBe("Com Carla Menezes para conferir");
    expect(comQuemEsta(["Carla Menezes", "Rui Lopes"], "faturar")).toBe("Com o administrativo para faturar");
    expect(comQuemEsta([], "conferir")).toBe("Ninguém tem a permissão Conferir materiais");
  });
});

describe("a trilha com o passo Conferida", () => {
  const etapas = (p: ReturnType<typeof passosDaTrilha>) => p?.map((x) => `${x.etapa}:${x.estado}`);
  it("OS em execução com a etapa ligada: 6 passos (ainda não se sabe se vai passar pela conferência)", () => {
    expect(etapas(passosDaTrilha("EM_ANDAMENTO", true, "NAO_SE_APLICA"))).toEqual([
      "ABERTA:feito", "AGENDADA:feito", "EM_ANDAMENTO:atual", "CONCLUIDA:futuro", "CONFERIDA:futuro", "FATURADA:futuro",
    ]);
  });
  it("concluída a conferir: o atual é Concluída; conferida: o atual é Conferida", () => {
    expect(etapas(passosDaTrilha("CONCLUIDA", true, "A_CONFERIR"))?.slice(3)).toEqual(["CONCLUIDA:atual", "CONFERIDA:futuro", "FATURADA:futuro"]);
    expect(etapas(passosDaTrilha("CONCLUIDA", true, "CONFERIDA"))?.slice(3)).toEqual(["CONCLUIDA:feito", "CONFERIDA:atual", "FATURADA:futuro"]);
  });
  it("concluída sem nada a cobrar, ou etapa desligada: os 5 passos de sempre", () => {
    expect(passosDaTrilha("CONCLUIDA", true, "NAO_SE_APLICA")?.map((x) => x.etapa)).toEqual(["ABERTA", "AGENDADA", "EM_ANDAMENTO", "CONCLUIDA", "FATURADA"]);
    expect(passosDaTrilha("EM_ANDAMENTO", false, "NAO_SE_APLICA")).toHaveLength(5);
  });
  it("faturada: todos feitos; cancelada: sem trilha", () => {
    expect(passosDaTrilha("FATURADA", true, "CONFERIDA")?.every((x) => x.estado === "feito")).toBe(true);
    expect(passosDaTrilha("FATURADA", true, "CONFERIDA")).toHaveLength(6);
    expect(passosDaTrilha("CANCELADA", true, "NAO_SE_APLICA")).toBeNull();
  });
});

/* ───────── Na tela da OS: o que falta, a próxima ação e a frase ───────── */

import { centralDaOs, type OsCentralEntrada, type Pendencia } from "@/lib/os/central";
import { proximaAcao, type Capacidades, type EntradaProximaAcao } from "@/lib/os/ficha/proxima-acao";
import { fraseDaSituacao, fraseEmTexto, type EntradaSituacao } from "@/lib/os/ficha/situacao";
import { situacaoPrazo } from "@/lib/os/prazos";

describe("o que falta da OS concluída com a etapa ligada", () => {
  const AGORA = new Date("2026-10-30T15:00:00Z");
  const concluida = (conferencia: OsCentralEntrada["conferencia"]): OsCentralEntrada => ({
    status: "CONCLUIDA", statusManual: false, previsaoConclusao: null, medicoes: [], itensOrcamento: [], orcamentos: [],
    servicosAdicionais: [], prazosSla: [], conferencia,
    atividades: [{ status: "CONCLUIDA", dataAgendada: "2026-10-20T12:00:00Z", concluidaEm: "2026-10-20T15:00:00Z" } as unknown as OsCentralEntrada["atividades"][number]],
  });
  const chaves = (c: OsCentralEntrada["conferencia"]) => centralDaOs(concluida(c), AGORA).falta.map((p) => p.chave);

  it("a conferir e Faturar espera: Conferir no lugar de Faturar (o servidor recusa faturar antes)", () => {
    expect(chaves({ situacao: "A_CONFERIR", espera: true })).toEqual(["conferir"]);
    const p = centralDaOs(concluida({ situacao: "A_CONFERIR", espera: true }), AGORA).falta[0];
    expect(p).toMatchObject({ texto: "Conferir o material e os valores antes de faturar", aba: "materiais", nivel: "acao" });
  });
  it("a conferir sem esperar: as duas pendências, conferir antes", () => {
    expect(chaves({ situacao: "A_CONFERIR", espera: false })).toEqual(["conferir", "faturar"]);
  });
  it("conferida, fora da conferência ou empresa sem a etapa: só Faturar, como antes", () => {
    expect(chaves({ situacao: "CONFERIDA", espera: true })).toEqual(["faturar"]);
    expect(chaves({ situacao: "NAO_SE_APLICA", espera: true })).toEqual(["faturar"]);
    expect(chaves(null)).toEqual(["faturar"]);
    expect(chaves(undefined)).toEqual(["faturar"]);
  });
});

describe("a próxima ação com a etapa A conferir", () => {
  const p = (chave: string, aba = "resumo"): Pendencia => ({ chave, texto: chave, aba, nivel: "acao" });
  const entrada = (falta: Pendencia[]): EntradaProximaAcao => ({ estagio: "CONCLUIDA", falta, adicionaisAAvaliar: 0, contrato: false, nadaACobrar: false });
  const ADMINISTRATIVO: Capacidades = { editar: false, concluir: false, faturar: true, cobrar: true, conferir: true };
  const FINANCEIRO: Capacidades = { editar: false, concluir: false, faturar: true, cobrar: true };
  const ENCARREGADO: Capacidades = { editar: true, concluir: true, faturar: false, cobrar: false };

  it("quem confere: Conferir materiais abre o painel Conferir", () => {
    const r = proximaAcao(entrada([p("conferir", "materiais")]), ADMINISTRATIVO);
    // parte 5c: o destino é o painel Conferir no topo do atendimento; sem concluir, o rótulo fica "Conferir materiais"
    expect(r.acao).toEqual({ tipo: "conferir", rotulo: "Conferir materiais", destino: { tipo: "conferir" }, pendencia: "conferir" });
    expect(r.aguardando).toBeNull();
    expect(r.tambem).toEqual([]);
  });
  it("quem confere, fatura e conclui: 'Conferir e faturar'; com contrato ou nada a cobrar, 'Conferir materiais'", () => {
    const TUDO: Capacidades = { editar: true, concluir: true, faturar: true, cobrar: true, conferir: true };
    expect(proximaAcao(entrada([p("conferir", "materiais")]), TUDO).acao).toMatchObject({ rotulo: "Conferir e faturar", destino: { tipo: "conferir" } });
    expect(proximaAcao({ ...entrada([p("conferir", "materiais")]), contrato: true }, TUDO).acao?.rotulo).toBe("Conferir materiais");
    expect(proximaAcao({ ...entrada([p("conferir", "materiais")]), nadaACobrar: true }, TUDO).acao?.rotulo).toBe("Conferir materiais");
  });
  it("quem fatura mas não confere: sem botão; o topo diz com quem está e a pendência sai do Também falta", () => {
    const r = proximaAcao(entrada([p("conferir", "materiais")]), FINANCEIRO);
    expect(r.acao).toBeNull();
    expect(r.aguardando).toBe("conferir");
    expect(r.tambem).toEqual([]);
  });
  it("Faturar espera: mesmo com 'faturar' na lista (sem espera), conferir vem antes para quem confere", () => {
    expect(proximaAcao(entrada([p("faturar", "financeiro"), p("conferir", "materiais")]), ADMINISTRATIVO).acao?.tipo).toBe("conferir");
    // sem espera, quem só fatura segue com Faturar e a conferência fica no Também falta
    const r = proximaAcao(entrada([p("conferir", "materiais"), p("faturar", "financeiro")]), FINANCEIRO);
    expect(r.acao?.tipo).toBe("faturar");
    expect(r.aguardando).toBeNull();
    expect(r.tambem.map((x) => x.chave)).toEqual(["conferir"]);
  });
  it("quem opera e não confere: segue a ação dele (a confirmação do cliente) e a conferência fica no Também falta", () => {
    const r = proximaAcao(entrada([p("conferir", "materiais"), p("aceite")]), ENCARREGADO);
    expect(r.acao?.tipo).toBe("pedir-aceite");
    expect(r.aguardando).toBeNull();
    expect(r.tambem.map((x) => x.chave)).toEqual(["conferir"]);
  });
});

describe("a frase da OS concluída com a etapa", () => {
  const AGORA = new Date("2026-12-09T15:00:00Z");
  const e = (extra: Partial<EntradaSituacao>): EntradaSituacao => ({
    estagio: "CONCLUIDA", criadaEm: "2026-12-01T13:00:00Z", prazo: { ...situacaoPrazo(null, false, AGORA), dia: null },
    atividades: { total: 1, concluidas: 1 }, aceite: "NAO_SE_APLICA", faltaFaturar: true, concluidaEm: "2026-12-09T13:00:00Z", ...extra,
  });
  const frase = (x: Partial<EntradaSituacao>) => fraseEmTexto(fraseDaSituacao(e(x), AGORA));
  it("a conferir: 'falta conferir' (e não 'falta faturar')", () => {
    expect(frase({ conferencia: "A_CONFERIR" })).toBe("Concluída em qua, 09/12 · falta conferir");
  });
  it("conferida: 'conferida · falta faturar'; sem a etapa, como antes", () => {
    expect(frase({ conferencia: "CONFERIDA" })).toBe("Concluída em qua, 09/12 · conferida · falta faturar");
    expect(frase({ conferencia: "NAO_SE_APLICA" })).toBe("Concluída em qua, 09/12 · falta faturar");
    expect(frase({})).toBe("Concluída em qua, 09/12 · falta faturar");
  });
});
