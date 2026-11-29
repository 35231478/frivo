/**
 * Projetos / obras (O-1) — as regras puras (lib/projetos/regras): situações e transições (motivo ao pausar e cancelar),
 * o avanço físico (manual > quantidade > OS; a obra pela média ponderada), o prazo (decorridos × previstos, atraso),
 * os filtros da lista, a trilha, os modelos de etapas (ida e volta) e o modelo padrão da empresa nova. Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  avancoEtapa, avancoManualSchema, avancoObra, diferencasDaEtapa, diferencasDoProjeto, diferencasDoRecebimento, recebimentoSchema, efeitosDaSituacao, etapaSchema, etapasDoModelo, etapasParaModelo,
  lerFiltrosProjetos, MODELO_PADRAO, mensagemListaVazia, obraAtrasada, podeIrPara, prazoDaObra, projetoSchema, rotuloTransicao, situacaoSchema, SITUACOES,
  somaDosPesos, textoPrazo, TRANSICOES, whereProjetos, type EtapaInput, type ProjetoInput,
} from "@/lib/projetos/regras";
import { MODULOS, permissoesTotais, PRESETS, moduloDaRota } from "@/lib/permissoes";
import { MODULOS_COM_GATE, moduloDaPermissao, moduloDaRotaModular } from "@/lib/modulos/catalogo";
import { NUMERACOES, TIPOS_NUMERACAO } from "@/lib/numeracao";
import { TIPOS_OS_PADRAO, perfisPadrao } from "@/lib/empresa/padroes";
import { chaveDaEmpresa, novaChave } from "@/lib/arquivos/chave";

const projeto = (extra: Partial<ProjetoInput> = {}): ProjetoInput => ({
  titulo: "Climatização da sede (fictícia)", descricao: null, clienteId: "c1", unidadeId: "u1", responsavelId: null, dataInicio: "2026-12-01", dataFim: "2027-03-30",
  valorFechado: 480000, ...extra,
});
const etapa = (extra: Partial<EtapaInput> = {}): EtapaInput => ({
  nome: "Instalação dos aparelhos", descricao: null, peso: 25, dataInicio: "2027-01-15", dataFim: "2027-03-05", tecnicoId: null, equipeId: null, tipoOsId: null,
  quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA", valor: null, avancoManual: null, avancoManualMotivo: null, ...extra,
});

describe("acesso: módulo, permissão, rota e numeração", () => {
  it("Projetos é um módulo com gate nas três camadas e permissões próprias (visualizar, criar, editar, excluir; ver custo e margem na O-2; medições na O-4)", () => {
    expect(MODULOS_COM_GATE).toContain("projetos");
    expect(MODULOS.find((m) => m.id === "projetos")?.acoes).toEqual(["visualizar", "criar", "editar", "excluir", "verCusto", "medicoes"]);
    expect(moduloDaPermissao("projetos", "editar")).toBe("projetos");
    expect(moduloDaRotaModular("/projetos/abc")).toBe("projetos");
    expect(moduloDaRotaModular("/api/projetos/abc/etapas")).toBe("projetos");
    expect(moduloDaRota("/projetos/abc")).toBe("projetos");
  });
  it("só o administrador nasce com Projetos: nenhum preset (Gestor, Financeiro, Técnico, Vendas) ganha a permissão", () => {
    expect(permissoesTotais().projetos).toEqual({ visualizar: true, criar: true, editar: true, excluir: true, verCusto: true, medicoes: true });
    for (const tipo of ["SUPERVISOR", "FINANCEIRO", "TECNICO", "AUXILIAR"]) expect(Object.values(PRESETS[tipo].projetos ?? {}).some(Boolean), tipo).toBe(false);
    for (const p of perfisPadrao().filter((x) => x.tipo !== "ADMINISTRADOR")) expect(Object.values(p.permissoes.projetos ?? {}).some(Boolean), p.nome).toBe(false);
  });
  it("o número da obra é OBR-N, lido da tabela projetos", () => {
    expect(TIPOS_NUMERACAO).toContain("projeto");
    expect(NUMERACOES.projeto).toMatchObject({ prefixo: "OBR", tabela: "projetos", coluna: "numero" });
  });
  it("o documento da obra tem chave própria no armazenamento, presa à empresa", () => {
    const c = novaChave("emp1", "projeto-doc", "application/pdf", new Date("2026-12-01T12:00:00Z"), "a".repeat(32));
    expect(c).toBe(`emp1/projeto-doc/2026/12/${"a".repeat(32)}.pdf`);
    expect(chaveDaEmpresa(c, "emp1")).toBe(true);
    expect(chaveDaEmpresa(c, "emp2")).toBe(false);
  });
});

describe("situação", () => {
  it("as sete situações e as transições: só o caminho previsto, e voltar é explícito", () => {
    expect(SITUACOES).toEqual(["EM_ORCAMENTO", "APROVADO", "EM_EXECUCAO", "PAUSADO", "ENTREGUE", "ENCERRADO", "CANCELADO"]);
    expect(podeIrPara("EM_ORCAMENTO", "APROVADO")).toBe(true);
    expect(podeIrPara("EM_ORCAMENTO", "EM_EXECUCAO")).toBe(false);
    expect(podeIrPara("EM_EXECUCAO", "PAUSADO")).toBe(true);
    expect(podeIrPara("PAUSADO", "EM_EXECUCAO")).toBe(true);
    expect(podeIrPara("ENCERRADO", "CANCELADO")).toBe(false);
    expect(podeIrPara("CANCELADO", "EM_ORCAMENTO")).toBe(true);
    expect(podeIrPara("XYZ", "APROVADO")).toBe(false);
    for (const [de, paras] of Object.entries(TRANSICOES)) for (const p of paras) expect(de).not.toBe(p);
    expect(rotuloTransicao("PAUSADO", "EM_EXECUCAO")).toBe("Retomar execução");
    expect(rotuloTransicao("APROVADO", "EM_EXECUCAO")).toBe("Iniciar execução");
  });
  it("pausar e cancelar pedem o motivo; as outras não", () => {
    expect(situacaoSchema.safeParse({ situacao: "PAUSADO" }).success).toBe(false);
    expect(situacaoSchema.safeParse({ situacao: "PAUSADO", motivo: "  " }).success).toBe(false);
    expect(situacaoSchema.safeParse({ situacao: "CANCELADO", motivo: "Cliente desistiu" }).success).toBe(true);
    expect(situacaoSchema.safeParse({ situacao: "APROVADO" }).success).toBe(true);
    const r = situacaoSchema.safeParse({ situacao: "CANCELADO" });
    expect(!r.success && r.error.issues[0].path).toEqual(["motivo"]);
  });
  it("iniciar grava o início real e entregar grava a entrega (sem sobrescrever); reabrir a entregue limpa a entrega", () => {
    expect(efeitosDaSituacao("EM_EXECUCAO", { dataInicioReal: null, dataEntrega: null }, "2026-12-02")).toEqual({ dataInicioReal: "2026-12-02" });
    expect(efeitosDaSituacao("EM_EXECUCAO", { dataInicioReal: "2026-12-01", dataEntrega: null }, "2026-12-09", "PAUSADO")).toEqual({});
    expect(efeitosDaSituacao("ENTREGUE", { dataInicioReal: "2026-12-01", dataEntrega: null }, "2027-03-28")).toEqual({ dataEntrega: "2027-03-28" });
    expect(efeitosDaSituacao("EM_EXECUCAO", { dataInicioReal: "2026-12-01", dataEntrega: "2027-03-28" }, "2027-03-29", "ENTREGUE")).toEqual({ dataEntrega: null });
  });
});

describe("cadastro e etapa: validação no campo", () => {
  it("o projeto exige título e cliente; o fim não vem antes do início; valor e recebimento são opcionais", () => {
    const r = projetoSchema.safeParse({ titulo: "", clienteId: "" });
    expect(!r.success && r.error.issues.map((i) => i.path[0])).toEqual(["titulo", "clienteId"]);
    const fim = projetoSchema.safeParse({ ...projeto(), dataFim: "2026-11-30" });
    expect(!fim.success && fim.error.issues[0].path).toEqual(["dataFim"]);
    const ok = projetoSchema.parse({ ...projeto(), valorFechado: "" });
    expect(ok.valorFechado).toBeNull();
    // O cadastro é o mínimo: recebimento e dias de trabalho não entram por ele (Financeiro e Gerar OS)
    expect(Object.keys(projetoSchema.parse({ ...projeto(), formaRecebimento: "MEDICAO", incluiSabado: true }))).not.toContain("formaRecebimento");
    expect(recebimentoSchema.parse({ formaRecebimento: "", recebimentoObs: " " })).toEqual({ formaRecebimento: null, recebimentoObs: null });
    expect(recebimentoSchema.safeParse({ formaRecebimento: "BOLETO" }).success).toBe(false);
    expect(projetoSchema.safeParse({ ...projeto(), valorFechado: -1 }).success).toBe(false);
    expect(projetoSchema.safeParse({ ...projeto(), dataInicio: "2026-02-30" }).success).toBe(false);
  });
  it("a etapa: peso de 0 a 100, técnico OU equipe, quantidade positiva, avanço manual de 0 a 100", () => {
    expect(etapaSchema.safeParse(etapa({ peso: 101 })).success).toBe(false);
    const dois = etapaSchema.safeParse(etapa({ tecnicoId: "t1", equipeId: "e1" }));
    expect(!dois.success && dois.error.issues[0].path).toEqual(["equipeId"]);
    expect(etapaSchema.safeParse(etapa({ quantidadePrevista: 0 })).success).toBe(false);
    expect(etapaSchema.parse(etapa({ quantidadePrevista: "" as never })).quantidadePrevista).toBeNull();
    expect(etapaSchema.safeParse(etapa({ avancoManual: 120 })).success).toBe(false);
    expect(etapaSchema.parse(etapa({ frequenciaOs: undefined as never })).frequenciaOs).toBe("UNICA");
  });
  it("o ajuste manual da obra pede o motivo; vazio volta ao calculado sem motivo", () => {
    expect(avancoManualSchema.safeParse({ avancoManual: 40 }).success).toBe(false);
    expect(avancoManualSchema.safeParse({ avancoManual: 40, motivo: "Medição do fiscal" }).success).toBe(true);
    expect(avancoManualSchema.parse({ avancoManual: "" }).avancoManual).toBeNull();
  });
});

describe("avanço físico", () => {
  it("a etapa: o ajuste manual vence; depois a quantidade executada sobre a prevista; depois as OS concluídas; sem nada, 0", () => {
    expect(avancoEtapa({ avancoManual: 30, quantidadePrevista: 50 }, { osTotal: 10, osConcluidas: 10, quantidadeExecutada: 50 })).toEqual({ percentual: 30, origem: "MANUAL" });
    expect(avancoEtapa({ avancoManual: null, quantidadePrevista: 50 }, { osTotal: 10, osConcluidas: 2, quantidadeExecutada: 12 })).toEqual({ percentual: 24, origem: "QUANTIDADE" });
    expect(avancoEtapa({ avancoManual: null, quantidadePrevista: 50 }, { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 60 }).percentual).toBe(100);
    expect(avancoEtapa({ avancoManual: null, quantidadePrevista: null }, { osTotal: 3, osConcluidas: 1, quantidadeExecutada: 0 })).toEqual({ percentual: 33.3, origem: "OS" });
    expect(avancoEtapa({ avancoManual: null, quantidadePrevista: null })).toEqual({ percentual: 0, origem: "SEM_DADOS" });
  });
  it("a obra: média ponderada pelo peso; sem peso nenhum, a média simples; o ajuste manual da obra vence", () => {
    expect(avancoObra({ avancoManual: null }, [{ peso: 75, percentual: 100 }, { peso: 25, percentual: 0 }])).toEqual({ percentual: 75, manual: false });
    expect(avancoObra({ avancoManual: null }, [{ peso: 30, percentual: 50 }, { peso: 30, percentual: 100 }]).percentual).toBe(75);
    expect(avancoObra({ avancoManual: null }, [{ peso: 0, percentual: 40 }, { peso: 0, percentual: 80 }]).percentual).toBe(60);
    expect(avancoObra({ avancoManual: 12.5 }, [{ peso: 100, percentual: 90 }])).toEqual({ percentual: 12.5, manual: true });
    expect(avancoObra({ avancoManual: null }, [])).toEqual({ percentual: 0, manual: false });
    expect(somaDosPesos([{ peso: 33.33 }, { peso: 33.33 }, { peso: 33.34 }])).toBe(100);
  });
});

describe("prazo", () => {
  const p = (extra: Record<string, unknown> = {}) => ({ situacao: "EM_EXECUCAO", dataInicio: "2026-12-01", dataFim: "2027-03-30", dataEntrega: null, ...extra }) as never;
  it("dias decorridos × previstos e o avanço esperado pelo tempo", () => {
    const pz = prazoDaObra(p(), "2026-12-30");
    expect(pz).toMatchObject({ estado: "NO_PRAZO", diasPrevistos: 120, diasDecorridos: 30, diasAtraso: 0, avancoEsperado: 25 });
    expect(prazoDaObra(p({ situacao: "APROVADO" }), "2026-11-29")).toMatchObject({ estado: "A_INICIAR", diasDecorridos: 0 });
  });
  it("atrasa quem está andando com o fim previsto antes de hoje; a orçada e a cancelada não atrasam", () => {
    expect(prazoDaObra(p(), "2027-04-02")).toMatchObject({ estado: "ATRASADA", diasAtraso: 3, diasDecorridos: 120 });
    expect(prazoDaObra(p({ situacao: "PAUSADO" }), "2027-04-01").estado).toBe("ATRASADA");
    expect(prazoDaObra(p({ situacao: "EM_ORCAMENTO" }), "2027-04-02").estado).toBe("NO_PRAZO");
    expect(prazoDaObra(p({ situacao: "CANCELADO" }), "2027-04-02").estado).toBe("CANCELADA");
    expect(obraAtrasada({ situacao: "EM_EXECUCAO", dataFim: "2027-03-30" }, "2027-03-31")).toBe(true);
    expect(obraAtrasada({ situacao: "EM_EXECUCAO", dataFim: "2027-03-30" }, "2027-03-30")).toBe(false);
    expect(obraAtrasada({ situacao: "EM_EXECUCAO", dataFim: "2027-03-30", ativo: false }, "2027-04-30")).toBe(false);
  });
  it("a entregue mede a entrega contra o fim previsto", () => {
    expect(prazoDaObra(p({ situacao: "ENTREGUE", dataEntrega: "2027-04-04" }), "2027-05-01")).toMatchObject({ estado: "ENTREGUE_COM_ATRASO", diasAtraso: 5 });
    expect(prazoDaObra(p({ situacao: "ENCERRADO", dataEntrega: "2027-03-20" }), "2027-05-01").estado).toBe("ENTREGUE_NO_PRAZO");
    expect(textoPrazo(prazoDaObra(p(), "2027-04-01"), "2027-03-30")).toBe("2 dias de atraso");
    expect(textoPrazo(prazoDaObra(p({ dataFim: null }), "2027-04-01"), null)).toBe("Sem prazo");
  });
});

describe("a lista", () => {
  it("lê os filtros da URL (o que não é válido some) e monta o where da empresa", () => {
    const f = lerFiltrosProjetos({ busca: " sede ", situacao: "XYZ", de: "2026-13-01", ate: "2027-01-31", responsavel: "u9", atrasadas: "1" });
    expect(f).toMatchObject({ busca: "sede", situacao: "", de: "", ate: "2027-01-31", responsavel: "u9", atrasadas: true, inativos: false });
    const w = whereProjetos("e1", f, "2026-12-15") as any;
    expect(w.empresaId).toBe("e1");
    expect(w.ativo).toBe(true);
    expect(JSON.stringify(w.AND)).toContain("\"responsavelId\":\"u9\"");
    expect(JSON.stringify(w.AND)).toContain("EM_EXECUCAO");
    expect(whereProjetos("e1", lerFiltrosProjetos({ inativos: "1" }), "2026-12-15")).toEqual({ empresaId: "e1" });
    expect(whereProjetos("e1", lerFiltrosProjetos({ situacao: "ANDAMENTO" }), "2026-12-15")).toEqual({ empresaId: "e1", ativo: true, AND: [{ situacao: { in: ["APROVADO", "EM_EXECUCAO", "PAUSADO"] } }] });
  });
  it("o estado vazio diz o que fazer", () => {
    expect(mensagemListaVazia(lerFiltrosProjetos({}), true)).toBe("Cadastre o primeiro projeto em Novo projeto.");
    expect(mensagemListaVazia(lerFiltrosProjetos({}), false)).toBe("Nenhum projeto cadastrado.");
    expect(mensagemListaVazia(lerFiltrosProjetos({ busca: "x" }), true)).toBe("Nenhum projeto com estes filtros.");
  });
});

describe("a trilha", () => {
  it("o projeto: cada campo que mudou, com os nomes", () => {
    const d = diferencasDoProjeto({ ...projeto(), responsavelNome: null }, { ...projeto({ titulo: "Sede nova", responsavelId: "u2", dataFim: "2027-04-10", valorFechado: 500000 }), responsavelNome: "Rita (fictícia)" });
    expect(d.map((x) => x.replace(/\u00a0/g, " "))).toEqual([
      "Título: Climatização da sede (fictícia) → Sede nova", "Responsável: — → Rita (fictícia)", "Fim previsto: 30/03/2027 → 10/04/2027",
      "Valor fechado: R$ 480.000,00 → R$ 500.000,00",
    ]);
    expect(diferencasDoProjeto(projeto(), projeto())).toEqual([]);
  });
  it("o recebimento (aba Financeiro)", () => {
    expect(diferencasDoRecebimento({ formaRecebimento: null, recebimentoObs: null }, { formaRecebimento: "MEDICAO", recebimentoObs: "Saldo por medição" }))
      .toEqual(["Forma de recebimento: — → Por medição", "Observação do recebimento alterada"]);
    expect(diferencasDoRecebimento({ formaRecebimento: "A_VISTA", recebimentoObs: null }, { formaRecebimento: "A_VISTA", recebimentoObs: null })).toEqual([]);
  });
  it("a etapa: o ajuste manual leva o motivo", () => {
    const d = diferencasDaEtapa(etapa(), etapa({ peso: 30, avancoManual: 40, avancoManualMotivo: "Conferido em campo" }));
    expect(d).toEqual(["Peso: 25% → 30%", "Avanço: Calculado → 40% — Motivo: Conferido em campo"]);
  });
});

describe("modelos de etapas", () => {
  it("ida e volta: a obra vira modelo (dias a partir do início) e o modelo volta com as datas de outra obra", () => {
    const m = etapasParaModelo("2026-12-01", [
      { nome: "Infraestrutura", descricao: null, peso: 40, dataInicio: "2026-12-01", dataFim: "2026-12-30", tipoOsId: "to1", quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "DIARIA" },
      { nome: "Aparelhos", descricao: null, peso: 60, dataInicio: "2027-01-10", dataFim: "2027-02-08", tipoOsId: null, quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "XYZ" },
      { nome: "Sem data", descricao: null, peso: 0, dataInicio: null, dataFim: null, tipoOsId: null, quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "UNICA" },
    ]);
    expect(m.map((e) => [e.ordem, e.inicioDia, e.duracaoDias, e.frequenciaOs])).toEqual([[1, 0, 30, "DIARIA"], [2, 40, 30, "UNICA"], [3, null, null, "UNICA"]]);
    const v = etapasDoModelo("2027-02-01", m, 4);
    expect(v.map((e) => [e.ordem, e.dataInicio, e.dataFim])).toEqual([[4, "2027-02-01", "2027-03-02"], [5, "2027-03-13", "2027-04-11"], [6, null, null]]);
    expect(etapasDoModelo(null, m, 1).every((e) => e.dataInicio === null && e.dataFim === null)).toBe(true);
  });
  it("o modelo da empresa nova: fornecer e instalar, cerca de 120 dias, pesos somando 100, tipos de OS dos padrões", () => {
    expect(somaDosPesos(MODELO_PADRAO)).toBe(100);
    const fim = Math.max(...MODELO_PADRAO.map((e) => (e.inicioDia ?? 0) + (e.duracaoDias ?? 0)));
    expect(fim).toBe(120);
    const nomes = TIPOS_OS_PADRAO.map((t) => t.nome);
    for (const e of MODELO_PADRAO) if (e.tipoOs) expect(nomes).toContain(e.tipoOs);
    expect(MODELO_PADRAO.find((e) => e.unidadeQuantidade === "aparelhos")?.nome).toBe("Instalação dos aparelhos");
  });
});
