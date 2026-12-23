/**
 * Projetos / obras (O-5, PR A) — as regras puras do diário de obra e do relatório geral. Dados fictícios.
 *   npx vitest run tests/unit/projetos-diario-regras
 */
import { describe, expect, it } from "vitest";
import { diferencasDaNota, montarDiario, notaDiarioSchema, periodoDoDiario, type AtividadeDiario, type NotaDia } from "@/lib/projetos/diario";
import { dentroDoPeriodo, envioRelatorioSchema, mensagemRelatorio, periodoDoRelatorio, situacaoEtapa, textoPeriodoRelatorio, textoStatusOs } from "@/lib/projetos/relatorio";

// Horários de Brasília (UTC−3) escritos em UTC
const br = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);
const A = (extra: Partial<AtividadeDiario>): AtividadeDiario => ({
  id: "a1", osId: "os1", osNumero: "OS-901", etapa: "Infraestrutura", titulo: "Instalação (fictícia)", status: "CONCLUIDA",
  iniciadaEm: br("2027-01-04", "08:00"), concluidaEm: br("2027-01-04", "17:00"), resumo: "Fixação dos suportes do 2º pavimento.", pessoas: ["Rita (fictícia)", "Bruno (fictício)"],
  pausas: [], fotos: [], comentarios: [], quantidade: null, unidade: null, ...extra,
});

describe("montarDiario", () => {
  it("a atividade de um dia: quem trabalhou, o que foi feito e a quantidade no dia da conclusão", () => {
    const d = montarDiario([A({ quantidade: 12, unidade: "suportes" })], new Map(), "2027-01-01", "2027-01-31", "2027-01-20");
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ dia: "2027-01-04", pessoas: ["Bruno (fictício)", "Rita (fictícia)"], nota: null });
    expect(d[0].itens[0]).toMatchObject({ concluidaNoDia: true, emAndamento: false, feito: "Fixação dos suportes do 2º pavimento.", quantidade: 12, unidade: "suportes" });
  });

  it("a que atravessa dias aparece em cada dia; o resumo e a quantidade só no dia da conclusão; o mais recente primeiro", () => {
    const d = montarDiario([A({ iniciadaEm: br("2027-01-04", "08:00"), concluidaEm: br("2027-01-06", "11:00"), quantidade: 3, unidade: "un" })], new Map(), "2027-01-01", "2027-01-31", "2027-01-20");
    expect(d.map((x) => x.dia)).toEqual(["2027-01-06", "2027-01-05", "2027-01-04"]);
    expect(d.map((x) => [x.itens[0].concluidaNoDia, x.itens[0].emAndamento, x.itens[0].feito, x.itens[0].quantidade])).toEqual([
      [true, false, "Fixação dos suportes do 2º pavimento.", 3], [false, true, null, null], [false, true, null, null],
    ]);
  });

  it("a em andamento vai até hoje; o período corta as pontas", () => {
    const d = montarDiario([A({ status: "EM_ANDAMENTO", concluidaEm: null, iniciadaEm: br("2027-01-18", "08:00") })], new Map(), "2027-01-19", "2027-01-31", "2027-01-20");
    expect(d.map((x) => x.dia)).toEqual(["2027-01-20", "2027-01-19"]);
    expect(d.every((x) => x.itens[0].emAndamento)).toBe(true);
  });

  it("o dia de Brasília: 22:30 de Brasília ainda é o mesmo dia (01:30 UTC do seguinte)", () => {
    const d = montarDiario([A({ iniciadaEm: br("2027-01-04", "20:00"), concluidaEm: br("2027-01-04", "22:30") })], new Map(), "2027-01-01", "2027-01-31", "2027-01-20");
    expect(d.map((x) => x.dia)).toEqual(["2027-01-04"]);
  });

  it("pausas, impedimentos, fotos e observações do campo, cada um no seu dia; a cancelada só pelo que foi registrado", () => {
    const d = montarDiario([
      A({
        iniciadaEm: br("2027-01-04", "08:00"), concluidaEm: br("2027-01-05", "12:00"),
        pausas: [
          { inicio: br("2027-01-05", "09:00"), fim: br("2027-01-05", "10:00"), motivo: "Falta de energia (fictício)", impedimento: true, observacao: "Quadro desligado", naoConcluida: false },
          { inicio: br("2027-01-04", "12:00"), fim: br("2027-01-04", "13:00"), motivo: "Almoço", impedimento: false, observacao: null, naoConcluida: false },
        ],
        fotos: [{ id: "f1", em: br("2027-01-05", "11:00"), src: "/f1" }],
        comentarios: [{ em: br("2027-01-04", "15:00"), autor: "Rita (fictícia)", texto: "Laje sem furação prevista." }],
      }),
      A({ id: "a2", status: "CANCELADA", pessoas: ["Caio (fictício)"], iniciadaEm: br("2027-01-07", "08:00"), concluidaEm: null,
        pausas: [{ inicio: br("2027-01-07", "08:30"), fim: br("2027-01-07", "09:00"), motivo: "Cliente ausente", impedimento: true, observacao: null, naoConcluida: true }] }),
    ], new Map(), "2027-01-01", "2027-01-31", "2027-01-20");
    expect(d.map((x) => x.dia)).toEqual(["2027-01-07", "2027-01-05", "2027-01-04"]);
    // A cancelada: só a pausa, e ninguém "trabalhou" nela
    expect(d[0].itens[0]).toMatchObject({ atividadeId: "a2", emAndamento: false, concluidaNoDia: false, pausas: [{ motivo: "Cliente ausente", naoConcluida: true }] });
    expect(d[0].pessoas).toEqual([]);
    expect(d[1].itens[0].pausas.map((p) => p.motivo)).toEqual(["Falta de energia (fictício)"]);
    expect(d[1].itens[0].fotos).toEqual([{ id: "f1", src: "/f1" }]);
    expect(d[2].itens[0].pausas.map((p) => p.motivo)).toEqual(["Almoço"]);
    expect(d[2].itens[0].comentarios).toEqual([{ em: br("2027-01-04", "15:00").toISOString(), autor: "Rita (fictícia)", texto: "Laje sem furação prevista." }]);
  });

  it("o dia só com a anotação do escritório entra; a anotação fora do período não", () => {
    const nota: NotaDia = { clima: "CHUVOSO", visitaCliente: null, observacao: "Sem acesso ao telhado.", atualizadoPorNome: "Gabriela (fictícia)", atualizadoEm: "2027-01-08T18:00:00.000Z" };
    const d = montarDiario([A({})], new Map([["2027-01-08", nota], ["2026-12-30", nota], ["2027-01-04", nota]]), "2027-01-01", "2027-01-31", "2027-01-20");
    expect(d.map((x) => [x.dia, x.nota?.clima, x.itens.length])).toEqual([["2027-01-08", "CHUVOSO", 0], ["2027-01-04", "CHUVOSO", 1]]);
  });

  it("as OS em ordem de número no dia", () => {
    const d = montarDiario([A({ id: "x", osNumero: "OS-1000" }), A({ id: "y", osNumero: "OS-999" })], new Map(), "2027-01-01", "2027-01-31", "2027-01-20");
    expect(d[0].itens.map((i) => i.osNumero)).toEqual(["OS-999", "OS-1000"]);
  });
});

describe("o período do diário", () => {
  it("padrão: os últimos 30 dias até hoje", () => {
    expect(periodoDoDiario(null, null, "2027-01-30")).toEqual({ de: "2027-01-01", ate: "2027-01-30", erro: null });
  });
  it("fim antes do início, data inválida e mais de 93 dias são recusados no campo", () => {
    expect(periodoDoDiario("2027-01-10", "2027-01-09", "2027-01-30").erro).toEqual({ campo: "ate", mensagem: "Período inválido. Confira o campo." });
    expect(periodoDoDiario("ontem", null, "2027-01-30").erro).toEqual({ campo: "de", mensagem: "Período inválido. Confira o campo." });
    // 01/01 a 03/04: 31 + 28 + 31 + 3 = 93 dias (cabe); até 04/04 = 94 (não cabe)
    expect(periodoDoDiario("2027-01-01", "2027-04-04", "2027-04-04").erro).toEqual({ campo: "de", mensagem: "Escolha um período de até 93 dias." });
    expect(periodoDoDiario("2027-01-01", "2027-04-03", "2027-04-04").erro).toBeNull();
  });
});

describe("a anotação do dia", () => {
  it("valida e limpa os campos; a trilha diz o que mudou", () => {
    const n = notaDiarioSchema.parse({ dia: "2027-01-04", clima: "NUBLADO", visitaCliente: "  ", observacao: " Concretagem adiada. " });
    expect(n).toEqual({ dia: "2027-01-04", clima: "NUBLADO", visitaCliente: null, observacao: "Concretagem adiada." });
    expect(notaDiarioSchema.safeParse({ dia: "2027-01-04", clima: "GRANIZO" }).success).toBe(false);
    expect(diferencasDaNota(null, n)).toEqual(["Clima: — → Nublado", "Observação: Concretagem adiada."]);
    expect(diferencasDaNota(n, { ...n, clima: "CHUVOSO", observacao: null })).toEqual(["Clima: Nublado → Chuvoso", "Observação removida"]);
    expect(diferencasDaNota(n, n)).toEqual([]);
  });
});

describe("o relatório geral (regras)", () => {
  it("a situação da etapa", () => {
    expect(situacaoEtapa({ avanco: 100, dataInicio: null, dataFim: "2027-01-01" }, "2027-02-01")).toBe("CONCLUIDA");
    expect(situacaoEtapa({ avanco: 40, dataInicio: "2027-01-01", dataFim: "2027-01-31" }, "2027-02-01")).toBe("ATRASADA");
    expect(situacaoEtapa({ avanco: 0, dataInicio: "2027-01-01", dataFim: "2027-03-01" }, "2027-02-01")).toBe("EM_ANDAMENTO");
    expect(situacaoEtapa({ avanco: 0, dataInicio: "2027-03-01", dataFim: "2027-04-01" }, "2027-02-01")).toBe("A_INICIAR");
  });
  it("o período: invertido é trocado; fora do formato é ignorado; o texto", () => {
    expect(periodoDoRelatorio("2027-02-01", "2027-01-01")).toEqual({ de: "2027-01-01", ate: "2027-02-01" });
    expect(periodoDoRelatorio("x", undefined)).toEqual({ de: null, ate: null });
    expect(dentroDoPeriodo(null, { de: null, ate: null })).toBe(true);
    expect(dentroDoPeriodo(null, { de: "2027-01-01", ate: null })).toBe(false);
    expect(dentroDoPeriodo("2027-01-15", { de: "2027-01-01", ate: "2027-01-31" })).toBe(true);
    expect(dentroDoPeriodo("2027-02-01", { de: "2027-01-01", ate: "2027-01-31" })).toBe(false);
    expect(textoPeriodoRelatorio({ de: "2027-01-01", ate: "2027-01-31" })).toBe("01/01/2027 a 31/01/2027");
    expect(textoPeriodoRelatorio({ de: null, ate: null })).toBe("Desde o início da obra");
    expect(envioRelatorioSchema.safeParse({ canal: "LINK", de: "2027-02-01", ate: "2027-01-01" }).error?.issues[0]).toMatchObject({ path: ["ate"], message: "O fim do período precisa ser depois do início." });
  });
  it("a mensagem e a situação da OS em texto", () => {
    expect(mensagemRelatorio({ obra: "OBR-9 Galpão (fictício)", periodo: "Desde o início da obra", url: "https://x/obra/relatorio/t", empresa: "Ventura (fictícia)" }))
      .toBe("Olá.\n\nSegue o relatório da obra OBR-9 Galpão (fictício) (desde o início da obra), com o avanço, as etapas e as ordens de serviço:\nhttps://x/obra/relatorio/t\n\nAtenciosamente,\nVentura (fictícia)");
    expect(textoStatusOs("EM_ANDAMENTO")).toBe("Em andamento");
    expect(textoStatusOs("CONCLUIDA")).toBe("Concluída");
  });
});
