import { describe, expect, it } from "vitest";
import { HORAS_A_CAMINHO, JANELA_VISITAS_DIAS, caminhoValendo, descricaoParaOCliente, emAndamento, pmocNumaLinha, estadoParaOCliente, itensAguardando, laudosAVencer, quandoOTecnicoVem, naturezaDaOs, ondeDoServico, ordenarVisitas, servicoParaOCliente, temHoraMarcada, visitaDaOs, type DadosAguardando } from "@/lib/portal/inicio";
import { osDoPortal, type OsLidaPortal } from "@/lib/portal/inicio-server";
import { dataDaLinha } from "@/components/portal/linha-os-portal";

const os = (o: Partial<Parameters<typeof naturezaDaOs>[0]>) => ({ origem: "MANUAL", periodoRecorrencia: null, temExecucaoPmoc: false, tipoOsIds: [], ...o });
const VISITA = new Set(["to-prev"]);

describe("Portal rodada 3: chamado ou visita programada (cada OS é uma das duas)", () => {
  it("aberto pelo cliente é chamado, mesmo com tipo de preventiva", () => {
    for (const origem of ["PORTAL_CLIENTE", "WHATSAPP"]) expect(naturezaDaOs(os({ origem, tipoOsIds: ["to-prev"] }), VISITA)).toBe("chamado");
  });
  it("recorrente de contrato e preventiva do PMOC são visita", () => {
    expect(naturezaDaOs(os({ origem: "RECORRENTE" }), VISITA)).toBe("visita");
    expect(naturezaDaOs(os({ temExecucaoPmoc: true }), VISITA)).toBe("visita");
    expect(naturezaDaOs(os({ periodoRecorrencia: "PMOC:2026-11" }), VISITA)).toBe("visita");
  });
  it("lançada pelo escritório: visita só com todas as atividades de um tipo de visita da empresa; o resto é chamado", () => {
    expect(naturezaDaOs(os({ tipoOsIds: ["to-prev"] }), VISITA)).toBe("visita");
    expect(naturezaDaOs(os({ tipoOsIds: ["to-prev", "to-corr"] }), VISITA)).toBe("chamado");
    expect(naturezaDaOs(os({ tipoOsIds: ["to-corr"] }), VISITA)).toBe("chamado");
    expect(naturezaDaOs(os({}), VISITA)).toBe("chamado");
    // sem configuração na empresa, nada vira visita pelo tipo (nada fixo no código)
    expect(naturezaDaOs(os({ tipoOsIds: ["to-prev"] }), new Set())).toBe("chamado");
  });
});

describe("o título que o cliente entende", () => {
  it("o tipo de serviço das atividades; sem ele, o tipo do problema; sem os dois, a descrição até o travessão", () => {
    expect(servicoParaOCliente({ tipos: ["Manutenção preventiva", null, "Manutenção preventiva"], tipoProblema: "Vazando", descricao: "x" })).toBe("Manutenção preventiva");
    expect(servicoParaOCliente({ tipos: ["Preventiva", "Limpeza química"] })).toBe("Preventiva, Limpeza química");
    expect(servicoParaOCliente({ tipos: [], tipoProblema: "Vazando água / pingando", descricao: "[Vazando água / pingando] Split da sala" })).toBe("Vazando água / pingando");
    expect(servicoParaOCliente({ tipos: [], descricao: "[Barulho] Split da recepção\nmais texto" })).toBe("Split da recepção");
    expect(servicoParaOCliente({ tipos: [], descricao: "Manutenção preventiva — PMOC 2026/2027 — Clínica (04/2027)" })).toBe("Manutenção preventiva");
    expect(servicoParaOCliente({ tipos: [], descricao: "a".repeat(80) })).toHaveLength(60);
    expect(servicoParaOCliente({ tipos: [], descricao: "  " })).toBeNull();
  });
  it("onde: o local e o equipamento (ou a contagem), cada um no seu espaço", () => {
    expect(ondeDoServico({ unidade: "Matriz", equipamento: "Split recepção", equipamentos: 3 })).toEqual(["Matriz", "Split recepção"]);
    expect(ondeDoServico({ unidade: "Matriz", equipamento: null, equipamentos: 8 })).toEqual(["Matriz", "8 equip."]);
    expect(ondeDoServico({ unidade: null, equipamento: null, equipamentos: 0 })).toEqual([]);
  });
});

describe("o estado para o cliente: ponto e rótulo", () => {
  it("cada status com o seu tom; a visita que passou é 'A reagendar' em âmbar, nunca o vermelho de atrasada", () => {
    expect(estadoParaOCliente("AGUARDANDO_ATENDIMENTO", false)).toEqual({ tom: "a-fazer", rotulo: "Aguardando atendimento" });
    expect(estadoParaOCliente("AGENDADA", false)).toEqual({ tom: "a-fazer", rotulo: "Agendada" });
    expect(estadoParaOCliente("AGENDADA", true)).toEqual({ tom: "andamento", rotulo: "A reagendar" });
    expect(estadoParaOCliente("EM_ANDAMENTO", true)).toEqual({ tom: "andamento", rotulo: "Em execução" });
    expect(estadoParaOCliente("CONCLUIDA", true)).toEqual({ tom: "concluida", rotulo: "Concluída" });
    expect(estadoParaOCliente("CANCELADA", false)).toEqual({ tom: "cancelada", rotulo: "Cancelada" });
    for (const s of ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA", "CONCLUIDA", "CANCELADA"]) {
      expect(estadoParaOCliente(s, true).tom).not.toBe("atrasada");
    }
  });
  it("as visitas: em execução, a reagendar, as próximas pela data e a sem data por último", () => {
    const v = (id: string, status: string, visita: string | null, visitaPassou = false) => ({ id, status, visita, visitaPassou });
    const ordem = ordenarVisitas([v("futura2", "AGENDADA", "2027-02-10"), v("semData", "ABERTA", null), v("futura1", "AGENDADA", "2027-01-10"), v("passou", "AGENDADA", "2026-11-28", true), v("agora", "EM_ANDAMENTO", "2026-12-04")]);
    expect(ordem.map((o) => o.id)).toEqual(["agora", "passou", "futura1", "futura2", "semData"]);
  });
  it("a data da linha: a visita marcada; sem ela, a abertura do chamado; encerrada, nenhuma", () => {
    expect(dataDaLinha({ status: "AGENDADA", visita: "2026-12-12", visitaHora: null, aberto: "2026-12-01", natureza: "visita" })).toEqual({ rotulo: "Visita", valor: "12/12/2026" });
    expect(dataDaLinha({ status: "AGENDADA", visita: "2026-12-12", visitaHora: "14:00", aberto: "2026-12-01", natureza: "chamado" })).toEqual({ rotulo: "Visita", valor: "12/12/2026 14:00" });
    expect(dataDaLinha({ status: "AGUARDANDO_ATENDIMENTO", visita: null, visitaHora: null, aberto: "2026-12-03", natureza: "chamado" })).toEqual({ rotulo: "Abertura", valor: "03/12/2026" });
    expect(dataDaLinha({ status: "ABERTA", visita: null, visitaHora: null, aberto: "2026-12-03", natureza: "visita" })).toBeNull();
    expect(dataDaLinha({ status: "CONCLUIDA", visita: "2026-12-12", visitaHora: null, aberto: "2026-12-01", natureza: "chamado" })).toBeNull();
  });

  it("a visita da OS: a próxima que não começou (sem próxima, a última); a hora só quando foi marcada de verdade", () => {
    const at = (d: string | null, semHorario = false, iniciadaEm: string | null = null) => ({ dataAgendada: d ? new Date(d) : null, semHorario, iniciadaEm: iniciadaEm ? new Date(iniciadaEm) : null });
    const agora = new Date("2026-12-05T12:00:00Z");
    const passada = at("2026-12-01T13:00:00Z", false, "2026-12-01T13:10:00Z");
    const proxima = at("2026-12-10T17:00:00Z");
    const depois = at("2026-12-20T15:00:00Z", true);
    expect(visitaDaOs([depois, passada, proxima], agora)).toBe(proxima);
    expect(visitaDaOs([passada], agora)).toBe(passada);
    expect(visitaDaOs([at(null)], agora)).toBeNull();
    expect(temHoraMarcada(proxima)).toBe(true);
    // o 12:00 do cronograma do PMOC ("sem horário") e a OS sem atividade não têm hora
    expect(temHoraMarcada(depois)).toBe(false);
    expect(temHoraMarcada(null)).toBe(false);
  });
});

describe("Aguardando você", () => {
  const vazio: DadosAguardando = { verValores: true, orcamentos: [], faturasAprovar: [], podeAprovarFaturas: false, faturasAbertas: [], confirmar: [], pedidosSemCompra: 0, contratosVencendo: [] };

  it("nada pendente: nenhum item (o bloco some)", () => {
    expect(itensAguardando(vazio)).toEqual([]);
  });

  it("na ordem pedida: orçamento, fatura para aprovar, faturas em aberto, serviço para confirmar, pedido de compra, contrato", () => {
    const itens = itensAguardando({
      ...vazio,
      orcamentos: [{ id: "o1", codigo: "ORC-1", nome: "Split novo", proposta: false, total: 952.4, validade: "2026-12-06", href: "/orcamento/t1" }],
      faturasAprovar: [{ id: "m1", mes: 11, ano: 2026, valor: 2450 }],
      faturasAbertas: [{ vencimento: "2026-12-10", vencida: false, saldo: 100 }, { vencimento: "2026-11-10", vencida: true, saldo: 50 }],
      confirmar: [{ osId: "os1", numero: "OS-9", servico: "Manutenção preventiva", concluidaEm: "2026-12-02", href: "/aceite/x" }],
      pedidosSemCompra: 3,
      contratosVencendo: [{ numero: "CT-38", fim: "2026-12-20", dias: 16 }],
    });
    expect(itens.map((i) => i.tipo)).toEqual(["orcamento", "fatura-aprovar", "faturas", "confirmar", "pedido", "contrato"]);
    const [orc, med, fat, conf, ped, ct] = itens;
    expect(orc).toMatchObject({ principal: "Orçamento Nº 1", apoio: ["Split novo", "Validade 06/12/2026"], acao: "Aprovar", href: "/orcamento/t1", externo: true });
    expect(orc.valor).toMatch(/^R\$\s952,40$/);
    expect(med).toMatchObject({ principal: "Fatura de novembro/2026", apoio: ["Aguardando aprovação"], acao: "Ver" });
    expect(fat).toMatchObject({ principal: "2 faturas em aberto", apoio: ["Próximo vencimento 10/12/2026"], estado: { tom: "atrasada", rotulo: "1 vencida" } });
    expect(fat.valor).toMatch(/150,00$/);
    expect(conf).toMatchObject({ principal: "Manutenção preventiva", apoio: ["OS-9", "Concluída 02/12/2026"], acao: "Confirmar", href: "/aceite/x" });
    expect(ped).toMatchObject({ principal: "Pedido de compra", apoio: ["3 serviços sem pedido"], acao: "Enviar" });
    expect(ct).toMatchObject({ principal: "Contrato CT-38", apoio: ["Data de término: 20/12/2026"], estado: { rotulo: "16 dias" }, href: null, acao: null });
  });

  it("o laudo do ar vencido vem primeiro; os vencidos num item e os que estão perto em outro; o vigente não aparece", () => {
    const laudo = (unidadeId: string, situacao: string, validade: string, dias: number) =>
      ({ unidadeId, unidadeNome: `Local ${unidadeId}`, laudos: [{ atual: true, situacao, validade, dias }, { atual: false, situacao: "VENCIDO", validade: "2020-01-01", dias: -999 }] });
    const orcamentos = [{ id: "o1", codigo: "ORC-1", nome: "", proposta: false, total: 1, validade: null, href: "/o" }];
    const um = laudosAVencer([laudo("u1", "VENCIDO", "2026-12-01", -10), laudo("u2", "VIGENTE", "2027-06-01", 170), laudo("u1", "VENCIDO", "2026-12-01", -10)]);
    expect(um).toHaveLength(1);
    const itens = itensAguardando({ ...vazio, laudos: um, orcamentos });
    expect(itens.map((i) => i.tipo)).toEqual(["laudo", "orcamento"]);
    expect(itens[0]).toMatchObject({ principal: "Laudo da qualidade do ar", apoio: ["Local u1", "Venceu em 01/12/2026"], estado: { tom: "atrasada", rotulo: "Vencido" }, href: "/portal/documentos?local=u1" });
    const rede = itensAguardando({ ...vazio, laudos: laudosAVencer([laudo("u1", "VENCIDO", "2026-12-01", -10), laudo("u2", "VENCIDO", "2026-12-02", -9), laudo("u3", "VENCENDO", "2026-12-20", 9)]) });
    expect(rede.map((i) => [i.principal, i.estado?.rotulo, i.href])).toEqual([
      ["2 laudos da qualidade do ar", "Vencidos", "/portal/documentos"], ["Laudo da qualidade do ar", "Vence em 9 dias", "/portal/documentos?local=u3"],
    ]);
    expect(laudosAVencer([{ unidadeId: "u9", unidadeNome: "Sem laudo", laudos: [] }])).toEqual([]);
  });

  it("VP-02: uma fatura em aberto mostra 'Vencimento'; com mais de uma, 'Próximo vencimento'", () => {
    const base = { verValores: true, orcamentos: [], faturasAprovar: [], confirmar: [], pedidosSemCompra: 0, contratosVencendo: [] };
    const uma = itensAguardando({ ...base, faturasAbertas: [{ vencimento: "2027-01-05", vencida: false, saldo: 450.5 }] } as any);
    expect(uma[0]).toMatchObject({ principal: "Fatura em aberto", apoio: ["Vencimento 05/01/2027"], estado: null });
    const duas = itensAguardando({ ...base, faturasAbertas: [{ vencimento: "2027-01-05", vencida: false, saldo: 450.5 }, { vencimento: "2027-02-05", vencida: false, saldo: 300 }] } as any);
    expect(duas[0].apoio).toEqual(["Próximo vencimento 05/01/2027"]);
  });

  it("sem 'ver valores', nenhum valor; com 'aprovar medições', a fatura é para aprovar", () => {
    const itens = itensAguardando({
      ...vazio, verValores: false, podeAprovarFaturas: true,
      orcamentos: [{ id: "o1", codigo: "ORC-1", nome: "", proposta: true, total: 10, validade: null, href: "/orcamento/t1" }],
      faturasAprovar: [{ id: "m1", mes: null, ano: null, valor: 10 }],
    });
    expect(itens.every((i) => i.valor === null)).toBe(true);
    expect(itens[0]).toMatchObject({ principal: "Proposta Nº 1", apoio: [] });
    expect(itens[1]).toMatchObject({ principal: "Fatura", acao: "Aprovar" });
  });

  it("padrão visual: rótulo e número, sem '·' nem travessão", () => {
    const itens = itensAguardando({
      ...vazio,
      orcamentos: [{ id: "o1", codigo: "ORC-1", nome: "Split", proposta: false, total: 1, validade: "2026-12-06", href: "/o" }],
      confirmar: [{ osId: "os1", numero: "OS-9", servico: "Preventiva", concluidaEm: null, href: "/a" }],
      pedidosSemCompra: 1,
    });
    const textos = itens.flatMap((i) => [i.principal, ...i.apoio, i.acao ?? ""]);
    for (const t of textos) expect(t).not.toMatch(/[·—–]/);
  });
});

describe("Em andamento (painel, direção A, #607)", () => {
  const hoje = "2026-12-08";
  const os = (id: string, natureza: "chamado" | "visita", extra: Partial<{ status: string; visita: string | null; visitaHora: string | null; visitaPassou: boolean; aberto: string }> = {}) => ({
    id, natureza, status: "AGENDADA", visita: null as string | null, visitaHora: null as string | null, visitaPassou: false, aberto: "2026-12-01", ...extra,
  });

  it("os chamados sempre; as visitas só nos próximos 7 dias, a em execução e a que ficou para trás; nada encerrado", () => {
    const lista = [
      os("ch-sem-dia", "chamado", { status: "AGUARDANDO_ATENDIMENTO" }),
      os("ch-longe", "chamado", { visita: "2026-12-30" }),
      os("vi-7", "visita", { visita: "2026-12-15" }),
      os("vi-8", "visita", { visita: "2026-12-16" }),
      os("vi-exec", "visita", { status: "EM_ANDAMENTO", visita: "2026-12-08" }),
      os("vi-passou", "visita", { visita: "2026-12-01", visitaPassou: true }),
      os("ch-fim", "chamado", { status: "CONCLUIDA" }),
    ];
    const ids = emAndamento(lista, hoje, true).map((o) => o.id);
    expect(JANELA_VISITAS_DIAS).toBe(7);
    expect(ids).toEqual(["vi-exec", "vi-passou", "vi-7", "ch-longe", "ch-sem-dia"]);
    // quem só abre chamados não vê a programação
    expect(emAndamento(lista, hoje, false).map((o) => o.id)).toEqual(["ch-longe", "ch-sem-dia"]);
  });

  it("no mesmo dia, a hora marcada vem antes da visita sem hora", () => {
    const ids = emAndamento([
      os("sem-hora", "visita", { visita: "2026-12-09" }),
      os("16h", "chamado", { visita: "2026-12-09", visitaHora: "16:00" }),
      os("9h", "chamado", { visita: "2026-12-09", visitaHora: "09:00" }),
    ], hoje, true).map((o) => o.id);
    expect(ids).toEqual(["9h", "16h", "sem-hora"]);
  });

  it("quando o técnico vem, em palavras (hoje, amanhã, o dia; a hora só quando marcada)", () => {
    const q = (extra: Parameters<typeof os>[2]) => quandoOTecnicoVem(os("x", "chamado", extra), hoje).rotulo;
    expect(q({ status: "EM_ANDAMENTO", visita: hoje })).toBe("Técnico no local");
    expect(q({ status: "AGUARDANDO_PECA" })).toBe("Aguardando peça");
    expect(q({ visita: "2026-12-01", visitaPassou: true })).toBe("A reagendar");
    expect(q({ visita: hoje, visitaHora: "14:00" })).toBe("Técnico vem hoje, 14:00");
    expect(q({ visita: "2026-12-09" })).toBe("Técnico vem amanhã");
    expect(q({ visita: "2026-12-12", visitaHora: "09:30" })).toBe("Técnico vem 12/12, 09:30");
    expect(q({ visita: "2027-01-02" })).toBe("Técnico vem 02/01");
    expect(q({ status: "AGUARDANDO_ATENDIMENTO" })).toBe("Aguardando agendamento");
    expect(quandoOTecnicoVem(os("x", "chamado", { status: "EM_ANDAMENTO" }), hoje).tom).toBe("andamento");
  });
});

describe("Varredura 23/12: o técnico a caminho no Início e nos Chamados", () => {
  const agora = new Date("2026-12-23T15:00:00Z");
  const lida = (o: { status?: string; toque?: string; iniciada?: string }) => ({
    id: "o1", numero: "OS-1", chamadoNumero: null, descricao: "x", status: o.status ?? "AGENDADA", origem: "RECORRENTE", periodoRecorrencia: null,
    criadoEm: agora, previsaoConclusao: new Date("2026-12-20T00:00:00Z"), unidade: null, tipoProblema: null, equipamento: null, pmocExecucoes: [],
    atividades: [{ tipoOsId: null, tipoOs: null, equipamentos: [], dataAgendada: null, semHorario: false, iniciadaEm: o.iniciada ? new Date(o.iniciada) : null,
      avisosCliente: o.toque ? [{ registradoEm: new Date(o.toque) }] : [] }],
  }) as unknown as OsLidaPortal;
  const ver = (o: Parameters<typeof lida>[0]) => osDoPortal(lida(o), new Set(), agora);

  it("com o toque do dia, a visita que passou diz Técnico a caminho e vem no topo, mesmo longe da janela", () => {
    const o = ver({ toque: "2026-12-23T14:30:00Z" });
    expect(o).toMatchObject({ aCaminho: true, visitaPassou: false, estado: { tom: "deslocamento", rotulo: "Técnico a caminho" } });
    expect(quandoOTecnicoVem(o, "2026-12-23").rotulo).toBe("Técnico a caminho");
    const atrasada = { ...ver({}), id: "o0" };
    expect(emAndamento([atrasada, { ...o, visita: "2027-02-01" }], "2026-12-23", true).map((x) => x.id)).toEqual(["o1", "o0"]);
  });
  it("o toque antigo, a atividade iniciada e a OS em execução ou encerrada não ficam a caminho", () => {
    expect(ver({ toque: "2026-12-22T14:30:00Z" }).estado.rotulo).toBe("A reagendar");
    expect(ver({ toque: "2026-12-23T14:30:00Z", iniciada: "2026-12-23T14:50:00Z" }).aCaminho).toBe(false);
    for (const status of ["EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA", "CONCLUIDA", "CANCELADA"]) expect(ver({ status, toque: "2026-12-23T14:30:00Z" }).aCaminho, status).toBe(false);
  });
  it("o toque vale por horas, não pelo dia civil (a visita que atravessa a meia-noite)", () => {
    expect(HORAS_A_CAMINHO).toBe(12);
    expect(caminhoValendo(new Date("2026-12-23T03:01:00Z"), agora)).toBe(true);
    expect(caminhoValendo(new Date("2026-12-23T02:59:00Z"), agora)).toBe(false);
    expect(caminhoValendo(null, agora)).toBe(false);
    expect(caminhoValendo(new Date("2026-12-23T15:20:00Z"), agora)).toBe(true);
    expect(caminhoValendo(new Date("2026-12-25T15:00:00Z"), agora)).toBe(false);
  });
});

describe("PC-08: a descrição como o cliente escreveu", () => {
  it("tira o prefixo do tipo do problema (o tipo já está no título); outro colchete fica", () => {
    expect(descricaoParaOCliente("[Vazando água] Split da recepção", "Vazando água")).toBe("Split da recepção");
    expect(descricaoParaOCliente("[Vazando água] Split da recepção", null)).toBe("[Vazando água] Split da recepção");
    expect(descricaoParaOCliente("[Outro] Texto", "Vazando água")).toBe("[Outro] Texto");
    expect(descricaoParaOCliente("Sem prefixo", "Vazando água")).toBe("Sem prefixo");
  });
});

describe("PMOC numa linha (painel, direção A, #607)", () => {
  const plano = (situacao: "VIGENTE" | "A_INICIAR" | "ENCERRADO", dataExpiracao: string, dataInicio = "2026-01-01") => ({ situacao, dataInicio, dataExpiracao });
  const eq = (estado: "EM_DIA" | "REAGENDADA" | "A_AGENDAR" | null, proxima: string | null = null) => ({ pmoc: estado ? { estado, proxima } : null });

  it("com o laudo do ar vencido, a linha não diz 'Em dia' e leva aos Documentos", () => {
    const p = { planos: [plano("VIGENTE", "2027-12-31")], equipamentos: [eq("EM_DIA", "2027-01-10")] };
    expect(pmocNumaLinha(p)).toMatchObject({ principal: "Em dia" });
    expect(pmocNumaLinha({ ...p, laudosVencidos: 1 })).toMatchObject({ tom: "atrasada", principal: "Laudo do ar vencido", destino: "documentos" });
    expect(pmocNumaLinha({ ...p, laudosVencidos: 3 })).toMatchObject({ principal: "3 laudos do ar vencidos" });
    // A preventiva pendente continua na frente: o laudo já está em "Precisa de você"
    expect(pmocNumaLinha({ ...p, equipamentos: [eq("A_AGENDAR")], laudosVencidos: 1 })?.principal).not.toContain("Laudo");
  });

  it("sem plano e sem equipamento no PMOC, o bloco não aparece", () => {
    expect(pmocNumaLinha({ planos: [], equipamentos: [eq(null), eq(null)] })).toBeNull();
    expect(pmocNumaLinha({ planos: [], equipamentos: null })).toBeNull();
  });

  it("em dia: a validade do plano que vence primeiro e a próxima preventiva", () => {
    const l = pmocNumaLinha({
      planos: [plano("VIGENTE", "2027-06-30"), plano("VIGENTE", "2027-03-31"), plano("ENCERRADO", "2026-02-28")],
      equipamentos: [eq("EM_DIA", "2026-12-24"), eq("EM_DIA", "2026-12-20"), eq(null)],
    });
    expect(l).toEqual({ tom: "concluida", principal: "Em dia", apoio: ["Plano válido até 31/03/2027", "Próxima preventiva 20/12"], destino: "equipamentos" });
  });

  it("preventiva fora do prazo: quantos estão em dia, nas palavras da tela Equipamentos (nunca 'atrasada')", () => {
    const l = pmocNumaLinha({ planos: [plano("VIGENTE", "2027-03-31")], equipamentos: [eq("EM_DIA", "2026-12-12"), eq("REAGENDADA", "2026-12-15"), eq("A_AGENDAR")] });
    expect(l).toEqual({ tom: "a-fazer", principal: "1 de 3 equipamentos em dia", apoio: ["Próxima preventiva 12/12"], destino: "equipamentos" });
    expect(pmocNumaLinha({ planos: [], equipamentos: [eq("A_AGENDAR")] })?.principal).toBe("0 de 1 equipamento em dia");
    expect(JSON.stringify(l)).not.toMatch(/atrasad/i);
  });

  it("sem plano vigente: a iniciar ou com a vigência encerrada", () => {
    expect(pmocNumaLinha({ planos: [plano("A_INICIAR", "2027-12-31", "2027-01-10")], equipamentos: null }))
      .toEqual({ tom: "a-fazer", principal: "Plano a iniciar", apoio: ["Começa em 10/01/2027"], destino: "documentos" });
    expect(pmocNumaLinha({ planos: [plano("ENCERRADO", "2026-05-31"), plano("ENCERRADO", "2026-10-31")], equipamentos: [] }))
      .toEqual({ tom: "a-fazer", principal: "Plano com a vigência encerrada", apoio: ["Venceu em 31/10/2026"], destino: "documentos" });
  });

  it("quem não vê equipamentos: a linha fala só do plano, sem dizer 'em dia'", () => {
    expect(pmocNumaLinha({ planos: [plano("VIGENTE", "2027-03-31")], equipamentos: null }))
      .toEqual({ tom: "concluida", principal: "Plano vigente", apoio: ["Plano válido até 31/03/2027"], destino: "documentos" });
  });
});
