/**
 * R5 (teste de campo 05/12) — "ORÇAMENTO A FAZER": as regras puras (dados fictícios).
 *  - quem pede: o tipo (a escolha ou o padrão "não exige equipamento"), nunca o nome; o técnico;
 *  - o prazo em dias úteis no horário comercial da empresa (fim do expediente do N-ésimo dia útil);
 *  - a situação (aberta, vencida, orçada, dispensada), os textos e o motivo da dispensa;
 *  - o sino e o painel: o escopo (Orçamentos › Criar, nunca o técnico), o número, o destino do toque;
 *  - o filtro da lista de OS, o cadastro do tipo e o contrato com o App.
 */
import { describe, expect, it } from "vitest";
import {
  DICA_FILTRO_ORCAMENTO, FILTRO_ORCAMENTO_A_FAZER, MSG_MOTIVO, OPCOES_PEDIR_ORCAMENTO, ROTULO_ESTADO_PENDENCIA, ROTULO_FILTRO_ORCAMENTO,
  WHERE_OS_ORCAMENTO_A_FAZER, camposDoPedidoDoTecnico, descricaoDosEquipamentos, dispensaSchema, estadoDaPendencia, pedeOrcamento,
  pedidoDoTecnicoSchema, percentual, textoDaOrigem, textoDoPrazo, textoPedeOrcamento, whereAtividadePedeOrcamento,
} from "@/lib/orcamentos/pendencia";
import { fimDoDiaUtil, JORNADA_PADRAO, type Jornada } from "@/lib/atendimento/prazo";
import { escopoDoSino } from "@/lib/alertas/sino";
import { AVISOS_DO_NUMERO, numeroDoSino, totalDoSino } from "@/lib/alertas/lidos";
import { PENDENCIAS, URL_ORCAMENTOS_A_FAZER, itemPendencia, painelDePendencias, type DadosPendencias } from "@/lib/alertas/pendencias";
import { whereOrdens } from "@/lib/listas/filtros";
import { CADASTROS, padraoAoCriar } from "@/lib/cadastros/registro";
import { PRESETS, montarPermissoes, permissoesTotais } from "@/lib/permissoes";

describe("quem pede orçamento ao concluir", () => {
  it("a escolha do tipo manda; sem escolha, pede o tipo que não exige equipamento (vistoria, visita técnica)", () => {
    expect(pedeOrcamento({ pedirOrcamento: null, exigeEquipamento: false })).toBe(true);
    expect(pedeOrcamento({ pedirOrcamento: null, exigeEquipamento: true })).toBe(false);
    expect(pedeOrcamento({ pedirOrcamento: true, exigeEquipamento: true })).toBe(true);
    expect(pedeOrcamento({ pedirOrcamento: false, exigeEquipamento: false })).toBe(false);
    expect(pedeOrcamento(null)).toBe(false);
    expect(pedeOrcamento(undefined)).toBe(false);
  });

  it("nunca pelo nome: um tipo chamado “Vistoria” que exige equipamento não pede", () => {
    expect(pedeOrcamento({ exigeEquipamento: true, ...({ nome: "Vistoria" } as object) })).toBe(false);
  });

  it("o texto da coluna do cadastro diz se é a escolha ou o padrão", () => {
    expect(textoPedeOrcamento({ pedirOrcamento: null, exigeEquipamento: false })).toBe("Pede (padrão)");
    expect(textoPedeOrcamento({ pedirOrcamento: null, exigeEquipamento: true })).toBe("Não pede (padrão)");
    expect(textoPedeOrcamento({ pedirOrcamento: true, exigeEquipamento: true })).toBe("Pede");
    expect(textoPedeOrcamento({ pedirOrcamento: false, exigeEquipamento: false })).toBe("Não pede");
  });

  it("no banco: o técnico marcou, o tipo marcado Sim, ou o tipo sem escolha que não exige equipamento (atividade cancelada fora)", () => {
    expect(whereAtividadePedeOrcamento()).toEqual({
      status: { not: "CANCELADA" },
      OR: [
        { precisaOrcamento: true },
        { tipoOs: { pedirOrcamento: true } },
        { tipoOs: { pedirOrcamento: null, exigeEquipamento: false } },
      ],
    });
  });
});

describe("o prazo: dias úteis no horário comercial da empresa", () => {
  // 15/04/2027 é quinta-feira
  const quinta10h = new Date("2027-04-15T13:00:00Z"); // 10h em Brasília

  it("padrão (seg a sex, 8h às 18h): 2 dias úteis a partir de quinta = segunda às 18h", () => {
    expect(fimDoDiaUtil(quinta10h, 2).toISOString()).toBe("2027-04-19T21:00:00.000Z");
    expect(fimDoDiaUtil(quinta10h, 1).toISOString()).toBe("2027-04-16T21:00:00.000Z");
  });

  it("concluída no fim de semana: conta a partir do próximo dia útil", () => {
    const sabado = new Date("2027-04-17T15:00:00Z");
    expect(fimDoDiaUtil(sabado, 2).toISOString()).toBe("2027-04-20T21:00:00.000Z"); // terça
  });

  it("a jornada da empresa vale: sábado até o meio-dia conta como dia útil", () => {
    const comSabado: Jornada = [null, ...JORNADA_PADRAO.slice(1, 6), { inicio: 8 * 60, fim: 12 * 60 }];
    expect(fimDoDiaUtil(new Date("2027-04-16T13:00:00Z"), 1, comSabado).toISOString()).toBe("2027-04-17T15:00:00.000Z");
  });

  it("jornada sem nenhum dia vale o padrão; 0 ou negativo vira 1 dia", () => {
    const vazia: Jornada = [null, null, null, null, null, null, null];
    expect(fimDoDiaUtil(quinta10h, 2, vazia).toISOString()).toBe("2027-04-19T21:00:00.000Z");
    expect(fimDoDiaUtil(quinta10h, 0).toISOString()).toBe("2027-04-16T21:00:00.000Z");
  });

  it("o prazo dito por inteiro, no relógio de Brasília", () => {
    expect(textoDoPrazo("2027-04-19T21:00:00.000Z")).toBe("até 19/04 às 18:00");
  });
});

describe("a situação da pendência", () => {
  const prazo = new Date("2027-04-19T21:00:00Z");
  it("aberta no prazo, vencida depois; orçada e dispensada não vencem", () => {
    expect(estadoDaPendencia({ situacao: "ABERTA", prazoEm: prazo }, new Date("2027-04-19T20:59:00Z"))).toBe("ABERTA");
    expect(estadoDaPendencia({ situacao: "ABERTA", prazoEm: prazo }, new Date("2027-04-19T21:01:00Z"))).toBe("VENCIDA");
    expect(estadoDaPendencia({ situacao: "ORCADA", prazoEm: prazo }, new Date("2027-05-01T00:00:00Z"))).toBe("ORCADA");
    expect(estadoDaPendencia({ situacao: "DISPENSADA", prazoEm: prazo.toISOString() }, new Date("2027-05-01T00:00:00Z"))).toBe("DISPENSADA");
  });

  it("de onde veio: o tipo da OS ou o técnico", () => {
    expect(textoDaOrigem({ origem: "CONCLUSAO", tipos: ["Vistoria"] })).toBe("A OS de Vistoria foi concluída e pede orçamento.");
    expect(textoDaOrigem({ origem: "CONCLUSAO" })).toBe("A OS foi concluída e pede orçamento.");
    expect(textoDaOrigem({ origem: "TECNICO", tecnico: "Rafael Moura" })).toBe("Pedido pelo técnico Rafael Moura no app.");
    expect(textoDaOrigem({ origem: "TECNICO" })).toBe("Pedido pelo técnico no app.");
  });

  it("dispensar exige o motivo (3 a 500 caracteres) e nada além da ação", () => {
    expect(dispensaSchema.safeParse({ acao: "dispensar", motivo: "Cliente desistiu do serviço" }).success).toBe(true);
    const curto = dispensaSchema.safeParse({ acao: "dispensar", motivo: "  ok " });
    expect(curto.success).toBe(false);
    expect(curto.error?.issues[0].message).toBe(MSG_MOTIVO);
    expect(dispensaSchema.safeParse({ acao: "dispensar" }).error?.issues[0].message).toBe(MSG_MOTIVO);
    expect(dispensaSchema.safeParse({ acao: "dispensar", motivo: "x".repeat(501) }).success).toBe(false);
    expect(dispensaSchema.safeParse({ acao: "apagar", motivo: "Cliente desistiu" }).success).toBe(false);
    expect(dispensaSchema.safeParse({ acao: "dispensar", motivo: "Cliente desistiu", situacao: "ORCADA" }).success).toBe(false);
  });

  it("a descrição do orçamento já nasce com os equipamentos da OS (sem equipamento: vazia)", () => {
    expect(descricaoDosEquipamentos("OS-2027-0042", [{ titulo: "Split Sala 1", detalhe: "Daikin · TAG 12" }, { titulo: "Cassete Recepção", detalhe: null }]))
      .toBe("Equipamentos da OS OS-2027-0042:\n- Split Sala 1 (Daikin · TAG 12)\n- Cassete Recepção");
    expect(descricaoDosEquipamentos("OS-1", [])).toBeNull();
  });

  it("o indicador: percentual sobre as vistorias concluídas (sem base, nada)", () => {
    expect(percentual(2, 3)).toBe("67%");
    expect(percentual(0, 5)).toBe("0%");
    expect(percentual(1, 0)).toBeNull();
  });
});

describe("o contrato com o App: “Precisa de orçamento”", () => {
  const agora = new Date("2027-04-15T13:00:00Z");
  it("marcar grava o texto (aparado; vazio vira null) e o instante; desmarcar limpa os três", () => {
    expect(camposDoPedidoDoTecnico({ precisaOrcamento: true, precisaOrcamentoObs: "  Compressor com ruído  " }, agora))
      .toEqual({ precisaOrcamento: true, precisaOrcamentoObs: "Compressor com ruído", precisaOrcamentoEm: agora });
    expect(camposDoPedidoDoTecnico({ precisaOrcamento: true, precisaOrcamentoObs: "   " }, agora).precisaOrcamentoObs).toBeNull();
    expect(camposDoPedidoDoTecnico({ precisaOrcamento: false, precisaOrcamentoObs: "x" }, agora))
      .toEqual({ precisaOrcamento: false, precisaOrcamentoObs: null, precisaOrcamentoEm: null });
  });
  it("o texto do técnico vai até 2000 caracteres", () => {
    expect(pedidoDoTecnicoSchema.safeParse({ precisaOrcamento: true, precisaOrcamentoObs: "x".repeat(2000) }).success).toBe(true);
    expect(pedidoDoTecnicoSchema.safeParse({ precisaOrcamento: true, precisaOrcamentoObs: "x".repeat(2001) }).success).toBe(false);
  });
});

describe("o sino e o painel de pendências", () => {
  it("quem faz orçamento (Orçamentos › Criar) recebe; quem só vê orçamentos não; o técnico nunca", () => {
    expect(escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false }).orcamentosAFazer).toBe(true);
    const soVer = montarPermissoes({ orcamentos: ["visualizar"] });
    expect(escopoDoSino({ permissoes: soVer, role: "OPERADOR", restrito: false }).orcamentosAFazer).toBe(false);
    expect(escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: true }).orcamentosAFazer).toBe(false);
    expect(escopoDoSino({ permissoes: PRESETS.TECNICO, role: "TECNICO", restrito: false }).orcamentosAFazer).toBe(false);
  });

  it("os dois avisos entram no número do sino (e no “lido” pela OS mais urgente)", () => {
    expect(AVISOS_DO_NUMERO.orcamentosAFazer).toBe("orcamentoAFazerOsId");
    expect(AVISOS_DO_NUMERO.orcamentosAFazerVencidos).toBe("orcamentoAFazerVencidoOsId");
    const d = { orcamentosAFazer: 2, orcamentoAFazerOsId: "os1", orcamentosAFazerVencidos: 1, orcamentoAFazerVencidoOsId: "os9" };
    expect(totalDoSino(d)).toBe(3);
    expect(numeroDoSino(d, {}, "2027-04-15")).toBe(3);
  });

  it("no painel, área Comercial: uma OS abre a OS; várias, a lista de OS filtrada", () => {
    const base = { osSemTecnico: 0, osSemTecnicoId: null, atendimentosAtraso: 0, atividadesEsquecidas: 0, atividadeEsquecidaOsId: null, comentariosCampo: 0, comentarioCampoOsId: null, pmocsVencendo: 0, orcamentosVencendo: 0, orcamentoVencendoId: null, despesasCampo: 0, estoqueNegativoCampo: 0 } satisfies DadosPendencias;
    const um = itemPendencia("orcamentosAFazer", { ...base, orcamentosAFazer: 1, orcamentoAFazerOsId: "os1" });
    expect(um).toMatchObject({ rotulo: "Orçamento a fazer", valor: 1, href: "/ordens/os1", tom: "atencao", icone: "orcamento" });
    const varios = itemPendencia("orcamentosAFazerVencidos", { ...base, orcamentosAFazerVencidos: 3, orcamentoAFazerVencidoOsId: "os9" });
    expect(varios).toMatchObject({ rotulo: "Orçamento a fazer com prazo vencido", valor: 3, href: URL_ORCAMENTOS_A_FAZER, tom: "atrasado" });
    expect(URL_ORCAMENTOS_A_FAZER).toBe("/ordens?orcamento=a-fazer&periodo=todos");

    const escopo = escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false });
    const painel = painelDePendencias({ ...base, orcamentosAFazer: 2, orcamentoAFazerOsId: "os1", orcamentosAFazerVencidos: 1, orcamentoAFazerVencidoOsId: "os9" }, escopo);
    expect(painel.find((a) => a.area === "comercial")?.itens.map((i) => [i.id, i.valor])).toEqual([["orcamentosAFazerVencidos", 1], ["orcamentosAFazer", 2]]);
    // sem a permissão: o item não aparece
    const semCriar = escopoDoSino({ permissoes: montarPermissoes({ orcamentos: ["visualizar"], ordens: ["visualizar"] }), role: "OPERADOR", restrito: false });
    expect(painelDePendencias({ ...base, orcamentosAFazer: 2, orcamentoAFazerOsId: "os1" }, semCriar).find((a) => a.area === "comercial")).toBeUndefined();
    // resposta antiga (sem os campos, no meio de um deploy): zero, sem erro
    expect(itemPendencia("orcamentosAFazer", base).valor).toBe(0);
  });
});

describe("a lista de OS, o cadastro do tipo e os textos", () => {
  it("?orcamento=a-fazer filtra as OS com a pendência aberta (a regra única)", () => {
    expect(FILTRO_ORCAMENTO_A_FAZER).toBe("a-fazer");
    const w = whereOrdens("e1", { orcamento: FILTRO_ORCAMENTO_A_FAZER, periodo: "todos" });
    expect(w.AND).toContainEqual(WHERE_OS_ORCAMENTO_A_FAZER);
    expect(WHERE_OS_ORCAMENTO_A_FAZER).toEqual({ status: { not: "CANCELADA" }, pendenciaOrcamento: { is: { situacao: "ABERTA" } } });
    expect(JSON.stringify(whereOrdens("e1", { periodo: "todos" }))).not.toContain("pendenciaOrcamento");
  });

  it("cadastro do tipo de OS: vazio = o padrão (null); Sim/Não gravam; nada mais muda; nasce no padrão", () => {
    const def = CADASTROS["tipos-os"];
    expect(def.campos.find((c) => c.key === "pedirOrcamento")).toMatchObject({ label: "Ao concluir, pedir orçamento", tipo: "select" });
    expect(def.schemaEditar.parse({ pedirOrcamento: "" })).toEqual({ pedirOrcamento: null });
    expect(def.schemaEditar.parse({ pedirOrcamento: "true" })).toEqual({ pedirOrcamento: true });
    expect(def.schemaEditar.parse({ pedirOrcamento: "false" })).toEqual({ pedirOrcamento: false });
    expect(def.schemaEditar.safeParse({ pedirOrcamento: "talvez" }).success).toBe(false);
    expect(padraoAoCriar(def, "pedirOrcamento")).toBeNull();
    expect(def.schemaCriar.parse({ nome: "Vistoria" }).pedirOrcamento).toBeNull();
  });

  it("textos novos: sem travessão, sem “você”, sem exclamação", () => {
    const textos = [
      ...OPCOES_PEDIR_ORCAMENTO.map((o) => o.label), ...Object.values(ROTULO_ESTADO_PENDENCIA), MSG_MOTIVO, DICA_FILTRO_ORCAMENTO, ROTULO_FILTRO_ORCAMENTO,
      PENDENCIAS.orcamentosAFazer.rotulo, PENDENCIAS.orcamentosAFazerVencidos.rotulo,
      textoDaOrigem({ origem: "CONCLUSAO", tipos: ["Vistoria"] }), textoDaOrigem({ origem: "TECNICO", tecnico: "A" }),
      CADASTROS["tipos-os"].campos.find((c) => c.key === "pedirOrcamento")!.ajuda!,
    ];
    for (const t of textos) {
      expect(t).not.toContain("—");
      expect(t).not.toMatch(/\bvocê\b/i);
      expect(t).not.toContain("!");
    }
  });
});
