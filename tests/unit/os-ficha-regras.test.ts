/**
 * Ficha da OS (redesenho, parte 1) — as regras puras do cabeçalho novo:
 *  - a frase da situação (uma vez, no topo): cada momento da OS, o atraso à parte, o ajuste manual, a cancelada;
 *  - a trilha mínima (5 traços);
 *  - a próxima ação, que depende do momento E da permissão de quem olha; o resto vai para "Também falta".
 */
import { describe, expect, it } from "vitest";
import { diaCivilCurto, diaCurto, entradaDaSituacao, fraseDaSituacao, fraseEmTexto, trilhaMinima, type EntradaSituacao } from "@/lib/os/ficha/situacao";
import { proximaAcao, type Capacidades, type EntradaProximaAcao } from "@/lib/os/ficha/proxima-acao";
import { situacaoPrazo } from "@/lib/os/prazos";
import type { Pendencia } from "@/lib/os/central";

// qua, 09/12/2026 12:00 em Brasília
const AGORA = new Date("2026-12-09T15:00:00Z");
const semPrazo = { ...situacaoPrazo(null, false, AGORA), dia: null };
const base = (extra: Partial<EntradaSituacao> = {}): EntradaSituacao => ({
  estagio: "ABERTA", criadaEm: "2026-12-09T13:00:00Z", prazo: semPrazo, atividades: { total: 0, concluidas: 0 },
  aceite: "NAO_SE_APLICA", faltaFaturar: false, ...extra,
});
const frase = (e: EntradaSituacao) => fraseEmTexto(fraseDaSituacao(e, AGORA));

describe("datas curtas no relógio de Brasília", () => {
  it("dia da semana e dia/mês; o dia civil não volta para a véspera", () => {
    expect(diaCurto("2026-12-09T11:30:00Z")).toBe("qua, 09/12");
    expect(diaCurto("2026-12-10T02:00:00Z")).toBe("qua, 09/12"); // 23h de quarta em Brasília
    expect(diaCivilCurto("2026-12-11T00:00:00.000Z")).toBe("sex, 11/12");
  });
});

describe("a frase da situação", () => {
  it("aberta: há quanto tempo, sem visita marcada e o prazo", () => {
    const prazo = { ...situacaoPrazo("2026-12-11T00:00:00.000Z", false, AGORA), dia: "2026-12-11T00:00:00.000Z" };
    const s = fraseDaSituacao(base({ prazo }), AGORA);
    expect([s.tom, s.principal, s.detalhes, s.atraso]).toEqual(["previsto", "Aberta há 2 h, sem visita marcada", ["prazo sex, 11/12"], null]);
    expect(frase(base({ prazo: { ...situacaoPrazo("2026-12-09T00:00:00.000Z", false, AGORA), dia: "2026-12-09T00:00:00.000Z" } }))).toBe("Aberta há 2 h, sem visita marcada · prazo hoje");
  });

  it("sem relógio (a página ainda no servidor): a frase sai sem o 'há quanto tempo'", () => {
    expect(fraseEmTexto(fraseDaSituacao(base(), null))).toBe("Aberta, sem visita marcada");
    expect(fraseEmTexto(fraseDaSituacao(base({ estagio: "EM_ANDAMENTO", aoVivo: { desde: AGORA, quem: "Rafael Souza" } }), null))).toBe("Em execução · Rafael Souza");
  });

  it("agendada: dia, hora e quem; a caminho no lugar quando o técnico saiu", () => {
    expect(frase(base({ estagio: "AGENDADA", proximaVisita: { quando: "2026-12-10T11:30:00Z", quem: "Rafael Souza" } }))).toBe("Agendada para qui, 10/12 às 08:30 · Rafael Souza");
    expect(frase(base({ estagio: "AGENDADA", aCaminho: { desde: "2026-12-09T11:05:00Z", quem: "Rafael Souza" } }))).toBe("Rafael Souza a caminho · saiu às 08:05");
    expect(frase(base({ estagio: "AGENDADA" }))).toBe("Agendada");
  });

  it("a hora marcada passou e ninguém começou: a frase diz há quanto tempo, em vermelho", () => {
    const visita = (quando: string, extra = {}) => base({ estagio: "AGENDADA", proximaVisita: { quando, quem: "Rafael Souza", parada: true, ...extra } });
    const antes = (min: number) => new Date(new Date(AGORA).getTime() - min * 60_000).toISOString();
    const s = fraseDaSituacao(visita(antes(40)), AGORA);
    expect([s.atraso, s.tom]).toEqual(["não iniciada há 40 min", "atrasado"]);
    expect(fraseDaSituacao(visita(antes(95)), AGORA).atraso).toBe("não iniciada há 1 h 35 min");
    expect(fraseDaSituacao(visita(antes(2 * 1440 + 5)), AGORA).atraso).toBe("não iniciada há 2 dias");
    // ainda não passou, só o dia marcado, já começou, a caminho ou a página no servidor: sem atraso
    for (const e of [visita(antes(-10)), visita(antes(40), { semHorario: true }), visita(antes(40), { parada: false }), { ...visita(antes(40)), aCaminho: { desde: antes(5), quem: "Rafael Souza" } }])
      expect(fraseDaSituacao(e, AGORA).atraso).toBeNull();
    expect(fraseDaSituacao(visita(antes(40)), null).atraso).toBeNull();
    // o prazo da OS vencido continua dizendo o atraso do prazo; o status ajustado à mão não repete os fatos
    const prazo = { ...situacaoPrazo("2026-12-07T00:00:00.000Z", false, AGORA), dia: "2026-12-07T00:00:00.000Z" };
    expect(fraseDaSituacao({ ...visita(antes(40)), prazo }, AGORA).atraso).toMatch(/^atrasad/);
    expect(fraseDaSituacao({ ...visita(antes(40)), manual: { rotulo: "Aguardando peça", por: null } }, AGORA).atraso).toBeNull();
  });

  it("marcada só para o dia: a frase não inventa a hora", () => {
    expect(frase(base({ estagio: "AGENDADA", proximaVisita: { quando: "2026-12-10T15:00:00Z", quem: null, semHorario: true } }))).toBe("Agendada para qui, 10/12");
  });

  it("em execução: ao vivo com o tempo e quem; pausada com o motivo; várias visitas dizem quantas", () => {
    const s = fraseDaSituacao(base({ estagio: "EM_ANDAMENTO", aoVivo: { desde: "2026-12-09T13:48:00Z", quem: "Rafael Souza" }, atividades: { total: 1, concluidas: 0 } }), AGORA);
    expect([s.tom, fraseEmTexto(s)]).toEqual(["vivo", "Em execução há 1h12 · Rafael Souza"]);
    expect(frase(base({ estagio: "EM_ANDAMENTO", pausa: { desde: "2026-12-09T14:20:00Z", motivo: "aguardando peça" } }))).toBe("Pausada há 40 min · aguardando peça");
    expect(frase(base({ estagio: "EM_ANDAMENTO", atividades: { total: 3, concluidas: 1 } }))).toBe("Em execução · 1 de 3 visitas concluídas");
  });

  it("concluída: quando, a confirmação do cliente e se falta faturar", () => {
    expect(frase(base({ estagio: "CONCLUIDA", concluidaEm: "2026-12-09T14:46:00Z", aceite: "AGUARDANDO", faltaFaturar: true }))).toBe("Concluída em qua, 09/12 · aguardando o cliente confirmar · falta faturar");
    expect(frase(base({ estagio: "CONCLUIDA", concluidaEm: "2026-12-09T14:46:00Z", aceite: "CONFIRMADO", faltaFaturar: true }))).toBe("Concluída em qua, 09/12 · cliente confirmou · falta faturar");
    expect(frase(base({ estagio: "CONCLUIDA", concluidaEm: "2026-12-09T14:46:00Z", aceite: "CONFIRMADO", comRessalva: true, faltaFaturar: false }))).toBe("Concluída em qua, 09/12 · cliente confirmou, com ressalva");
    expect(fraseDaSituacao(base({ estagio: "CONCLUIDA" }), AGORA).tom).toBe("ok");
  });

  it("faturada: o pagamento só para quem vê o financeiro; vencida pinta de vermelho", () => {
    expect(frase(base({ estagio: "FATURADA", faturadaEm: "2026-12-10T13:00:00Z", pagamento: "PAGO" }))).toBe("Faturada em 10/12 · pago");
    const vencida = fraseDaSituacao(base({ estagio: "FATURADA", faturadaEm: "2026-12-10T13:00:00Z", pagamento: "VENCIDO" }), AGORA);
    expect([vencida.tom, fraseEmTexto(vencida)]).toEqual(["atrasado", "Faturada em 10/12 · cobrança vencida"]);
    expect(frase(base({ estagio: "FATURADA", faturadaEm: "2026-12-10T13:00:00Z", pagamento: null }))).toBe("Faturada em 10/12");
  });

  it("atrasada: o atraso vem à parte, em vermelho", () => {
    const prazo = { ...situacaoPrazo("2026-12-07T00:00:00.000Z", false, AGORA), dia: "2026-12-07T00:00:00.000Z" };
    const s = fraseDaSituacao(base({ estagio: "AGENDADA", prazo, proximaVisita: { quando: "2026-12-10T11:30:00Z", quem: null } }), AGORA);
    expect([s.tom, s.atraso, s.detalhes]).toEqual(["atrasado", "atrasada 2 dias", []]);
  });

  it("ajuste manual: o status escolhido abre a frase e quem ajustou fica no fim", () => {
    expect(frase(base({ estagio: "EM_ANDAMENTO", manual: { rotulo: "Aguardando Peça", por: "Carla Souza" } }))).toBe("Aguardando Peça · ajustado à mão por Carla Souza");
    // vale mais que o ao vivo: sem o ponto que pulsa
    const s = fraseDaSituacao(base({ estagio: "EM_ANDAMENTO", aoVivo: { desde: AGORA, quem: null }, manual: { rotulo: "Aguardando Peça", por: null } }), AGORA);
    expect([s.tom, fraseEmTexto(s)]).toEqual(["atencao", "Aguardando Peça · ajustado à mão"]);
  });

  it("cancelada: quando, por quem e o motivo", () => {
    const s = fraseDaSituacao(base({ estagio: "CANCELADA", cancelada: { em: "2026-12-10T13:00:00Z", por: "Juliana Rocha", motivo: "cliente desistiu" } }), AGORA);
    expect([s.tom, fraseEmTexto(s)]).toEqual(["atrasado", "Cancelada em 10/12 por Juliana Rocha · cliente desistiu"]);
    expect(frase(base({ estagio: "CANCELADA" }))).toBe("Cancelada");
  });
});

describe("a entrada da frase a partir da OS", () => {
  const ctx = (extra: Record<string, unknown> = {}) => ({
    estagio: "AGENDADA" as const, manual: false, rotuloManual: "", prazo: situacaoPrazo(null, false, AGORA), diaPrazo: null,
    aceite: "NAO_SE_APLICA" as const, pagamento: "PAGO" as const, verFinanceiro: true, temFinanceiro: true, atividades: { total: 2, concluidas: 0 }, ...extra,
  });
  it("a próxima visita é a mais cedo ainda aberta; o a caminho de hoje sem Cheguei; a pausa aberta", () => {
    const e = entradaDaSituacao({
      criadoEm: "2026-12-08T12:00:00Z", status: "AGENDADA",
      atividades: [
        { status: "AGENDADA", dataAgendada: "2026-12-12T11:00:00Z", tecnico: { nome: "Bia Reis" } },
        { status: "AGENDADA", dataAgendada: "2026-12-10T11:30:00Z", tecnico: { nome: "Rafael Souza" }, avisosCliente: [{ evento: "A_CAMINHO", registradoEm: "2026-12-09T11:05:00Z" }] },
        { status: "CONCLUIDA", dataAgendada: "2026-12-01T11:00:00Z", tecnico: { nome: "Antigo" } },
        { status: "EM_ANDAMENTO", tecnico: { nome: "Lucas" }, pausas: [{ motivo: "Aguardando peça", inicio: "2026-12-09T14:20:00Z", fim: null }] },
      ],
    }, ctx());
    expect(e.proximaVisita).toEqual({ quando: "2026-12-10T11:30:00Z", quem: "Rafael Souza", semHorario: false, parada: true });
    expect(e.aCaminho).toEqual({ desde: "2026-12-09T11:05:00Z", quem: "Rafael Souza" });
    expect(e.pausa).toEqual({ desde: "2026-12-09T14:20:00Z", motivo: "aguardando peça" });
  });
  it("concluída: a última conclusão; falta faturar sem fatura nem 'nada a cobrar'; pagamento só para quem vê o financeiro", () => {
    const os = { criadoEm: "2026-12-08T12:00:00Z", status: "CONCLUIDA", atividades: [
      { status: "CONCLUIDA", concluidaEm: "2026-12-09T14:00:00Z" }, { status: "CONCLUIDA", concluidaEm: "2026-12-09T14:46:00Z" },
    ] };
    const e = entradaDaSituacao(os, ctx({ estagio: "CONCLUIDA" }));
    expect([new Date(e.concluidaEm!).toISOString(), e.faltaFaturar, e.pagamento]).toEqual(["2026-12-09T14:46:00.000Z", true, "PAGO"]);
    expect(entradaDaSituacao({ ...os, nadaACobrar: true }, ctx({ estagio: "CONCLUIDA" })).faltaFaturar).toBe(false);
    expect(entradaDaSituacao(os, ctx({ estagio: "CONCLUIDA", temFinanceiro: false })).faltaFaturar).toBe(false);
    expect(entradaDaSituacao(os, ctx({ estagio: "CONCLUIDA", verFinanceiro: false })).pagamento).toBeNull();
  });
  it("cancelada e ajuste manual leem o histórico", () => {
    const historico = [
      { acao: "OS cancelada", detalhes: "cliente desistiu", criadoEm: "2026-12-10T13:00:00Z", usuario: { nome: "Juliana Rocha" } },
      { acao: "Status ajustado manualmente", detalhes: "x", criadoEm: "2026-12-09T13:00:00Z", usuario: { nome: "Carla Souza" } },
    ];
    expect(entradaDaSituacao({ criadoEm: AGORA, status: "CANCELADA", atividades: [], historico }, ctx({ estagio: "CANCELADA" })).cancelada)
      .toEqual({ em: "2026-12-10T13:00:00Z", por: "Juliana Rocha", motivo: "cliente desistiu" });
    expect(entradaDaSituacao({ criadoEm: AGORA, status: "PAUSADA", atividades: [], historico }, ctx({ estagio: "EM_ANDAMENTO", manual: true, rotuloManual: "Pausada" })).manual)
      .toEqual({ rotulo: "Pausada", por: "Carla Souza" });
  });
});

describe("a trilha mínima", () => {
  it("5 traços; o atual marcado; faturada com todos feitos; cancelada sem trilha", () => {
    expect(trilhaMinima("EM_ANDAMENTO")!.map((x) => x.estado)).toEqual(["feito", "feito", "atual", "futuro", "futuro"]);
    expect(trilhaMinima("FATURADA")!.map((x) => x.estado)).toEqual(["feito", "feito", "feito", "feito", "feito"]);
    expect(trilhaMinima("CANCELADA")).toBeNull();
  });
});

describe("a próxima ação: o momento E a permissão de quem olha", () => {
  const p = (chave: string, aba = "resumo", nivel: Pendencia["nivel"] = "acao"): Pendencia => ({ chave, texto: chave, aba, nivel });
  const TODAS: Capacidades = { editar: true, concluir: true, faturar: true, cobrar: true };
  const ENCARREGADO: Capacidades = { editar: true, concluir: true, faturar: false, cobrar: false };
  const AUXILIAR: Capacidades = { editar: false, concluir: false, faturar: true, cobrar: true };
  const SO_VE: Capacidades = { editar: false, concluir: false, faturar: false, cobrar: false };
  const entrada = (extra: Partial<EntradaProximaAcao>): EntradaProximaAcao => ({ estagio: "ABERTA", falta: [], adicionaisAAvaliar: 0, contrato: false, nadaACobrar: false, ...extra });
  const rotulo = (e: EntradaProximaAcao, c: Capacidades) => proximaAcao(e, c).acao?.rotulo ?? null;

  it("aberta: Agendar visita para quem opera; o auxiliar e quem só vê não têm botão", () => {
    const e = entrada({ falta: [p("sem-atividade", "atividades"), p("os-atrasada", "resumo", "alerta")] });
    expect(proximaAcao(e, ENCARREGADO)).toEqual({ acao: { tipo: "agendar", rotulo: "Agendar visita", destino: { tipo: "painel", nova: true }, pendencia: "sem-atividade" }, tambem: [], aguardando: null });
    // a atividade já existe e só falta a data: o destino diz para abrir a atividade, não só rolar até ela
    expect(proximaAcao(entrada({ falta: [p("sem-data", "atividades")] }), ENCARREGADO).acao?.destino).toEqual({ tipo: "painel", agendar: true });
    expect(rotulo(e, AUXILIAR)).toBeNull();
    // o atraso já está na frase: não repete em "Também falta"
    expect(proximaAcao(e, SO_VE).tambem.map((x) => x.chave)).toEqual(["sem-atividade"]);
  });

  it("visita sem quem execute e adicional a decidir (com a contagem)", () => {
    expect(rotulo(entrada({ estagio: "AGENDADA", falta: [p("sem-executor", "atividades", "alerta")] }), ENCARREGADO)).toBe("Definir quem executa");
    // abre a visita sem responsável, não só rola até o painel
    expect(proximaAcao(entrada({ estagio: "AGENDADA", falta: [p("sem-executor", "atividades", "alerta")] }), ENCARREGADO).acao?.destino).toEqual({ tipo: "painel", executor: true });
    expect(rotulo(entrada({ estagio: "EM_ANDAMENTO", falta: [p("adicional")], adicionaisAAvaliar: 2 }), ENCARREGADO)).toBe("Decidir 2 adicionais");
    expect(rotulo(entrada({ estagio: "EM_ANDAMENTO", falta: [p("adicional")], adicionaisAAvaliar: 1 }), ENCARREGADO)).toBe("Decidir 1 adicional");
  });

  it("em execução sem nada a decidir: Acompanhar para quem opera, nada para o auxiliar", () => {
    const e = entrada({ estagio: "EM_ANDAMENTO", falta: [p("atividade-atrasada", "atividades", "alerta")] });
    expect(proximaAcao(e, ENCARREGADO)).toEqual({ acao: { tipo: "acompanhar", rotulo: "Acompanhar", destino: { tipo: "painel" }, pendencia: null }, tambem: [p("atividade-atrasada", "atividades", "alerta")], aguardando: null });
    expect(rotulo(e, AUXILIAR)).toBeNull();
  });

  it("consumo de material só vira botão quando trava a conclusão", () => {
    expect(rotulo(entrada({ estagio: "EM_ANDAMENTO", falta: [p("consumo-material", "materiais", "alerta")] }), { ...SO_VE, concluir: true })).toBe("Informar o consumo");
    expect(proximaAcao(entrada({ estagio: "EM_ANDAMENTO", falta: [p("consumo-material", "materiais", "acao")] }), ENCARREGADO).acao?.tipo).toBe("acompanhar");
  });

  it("concluída: quem fatura vê Faturar (sem esperar a confirmação do cliente); quem opera vê Pedir a confirmação", () => {
    const e = entrada({ estagio: "CONCLUIDA", falta: [p("faturar", "financeiro"), p("aceite")] });
    const aux = proximaAcao(e, AUXILIAR);
    expect([aux.acao?.tipo, aux.tambem.map((x) => x.chave)]).toEqual(["faturar", ["aceite"]]);
    const enc = proximaAcao(e, ENCARREGADO);
    expect([enc.acao?.rotulo, enc.tambem.map((x) => x.chave)]).toEqual(["Pedir a confirmação do cliente", ["faturar"]]);
    expect(rotulo(e, TODAS)).toBe("Faturar");
  });

  it("concluída de contrato: Gerar medição; nada a cobrar: sem faturar; itens não marcados: quem opera marca", () => {
    expect(rotulo(entrada({ estagio: "CONCLUIDA", contrato: true, falta: [p("faturar", "financeiro")] }), AUXILIAR)).toBe("Faturar");
    expect(rotulo(entrada({ estagio: "CONCLUIDA", nadaACobrar: true, falta: [p("faturar", "financeiro")] }), TODAS)).toBeNull();
    const marcar = entrada({ estagio: "CONCLUIDA", falta: [p("faturar", "comercial")] });
    expect([rotulo(marcar, ENCARREGADO), rotulo(marcar, AUXILIAR)]).toEqual(["Marcar os itens executados", null]);
  });

  it("a sobra que trava o faturamento vem antes da confirmação do cliente; só para quem pode devolver", () => {
    const e = entrada({ estagio: "CONCLUIDA", falta: [p("devolucao-material", "materiais", "alerta"), p("aceite")] });
    expect(rotulo(e, ENCARREGADO)).toBe("Devolver a sobra");
    expect(rotulo(e, AUXILIAR)).toBeNull();
  });

  it("faturada com cobrança vencida: Cobrar o cliente, só para quem cuida das contas a receber", () => {
    const e = entrada({ estagio: "FATURADA", falta: [p("cobranca-vencida", "financeiro", "alerta")] });
    expect(proximaAcao(e, AUXILIAR).acao).toEqual({ tipo: "cobrar", rotulo: "Cobrar o cliente", destino: { tipo: "aba", aba: "financeiro" }, pendencia: "cobranca-vencida" });
    expect(rotulo(e, ENCARREGADO)).toBeNull();
  });

  it("cancelada: Reabrir para quem edita; ninguém mais", () => {
    expect(proximaAcao(entrada({ estagio: "CANCELADA" }), ENCARREGADO)).toEqual({ acao: { tipo: "reabrir", rotulo: "Reabrir", destino: { tipo: "botao" }, pendencia: null }, tambem: [], aguardando: null });
    expect(proximaAcao(entrada({ estagio: "CANCELADA" }), AUXILIAR).acao).toBeNull();
  });
});
