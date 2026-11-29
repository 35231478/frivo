/**
 * PMOC — ocorrências automáticas: as regras puras (lib/pmoc-ocorrencias-auto) e o item das Pendências.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  descricaoDaOs, descricaoDaResposta, ehAutomatica, ehPreventivaDoCronograma, gravidadeDaPrioridade, osGeraOcorrencia, resolucaoDaOs,
  respostaPedeOcorrencia, situacaoDaOs, prioridadeDaGravidade, descricaoParaGerar, nomeDoOrcamentoDaOcorrencia, origemDoCanal,
} from "@/lib/pmoc-ocorrencias-auto";
import { itemPendencia } from "@/lib/alertas/pendencias";

const r = (extra: object = {}) => ({ status: "ATENCAO", observacao: null, textoItem: "Limpeza dos filtros", valor: null, unidade: null, faixaMin: null, faixaMax: null, foraDaFaixa: null, ...extra });

describe("1. a resposta do checklist", () => {
  it("pede ocorrência: Atenção ou a medição fora da faixa; OK, Não se aplica e dentro da faixa, não", () => {
    expect(respostaPedeOcorrencia({ status: "ATENCAO", foraDaFaixa: null })).toBe(true);
    expect(respostaPedeOcorrencia({ status: null, foraDaFaixa: true })).toBe(true);
    for (const s of ["OK", "NAO_SE_APLICA", null]) expect(respostaPedeOcorrencia({ status: s, foraDaFaixa: false })).toBe(false);
  });

  it("a descrição: o item, a Atenção e a observação; a medição com o valor e a faixa", () => {
    expect(descricaoDaResposta(r())).toBe("Limpeza dos filtros: Atenção");
    expect(descricaoDaResposta(r({ observacao: "  Filtro\n rasgado.  " }))).toBe("Limpeza dos filtros: Atenção — Filtro rasgado.");
    const m = { status: null, textoItem: "Pressão de sucção", valor: 45.5, unidade: "psi", foraDaFaixa: true };
    expect(descricaoDaResposta(r({ ...m, faixaMin: 60, faixaMax: 80 }))).toBe("Pressão de sucção: 45,5 psi, fora da faixa (60 a 80 psi)");
    expect(descricaoDaResposta(r({ ...m, faixaMin: 60 }))).toBe("Pressão de sucção: 45,5 psi, fora da faixa (mínimo 60 psi)");
    expect(descricaoDaResposta(r({ ...m, faixaMax: 40 }))).toBe("Pressão de sucção: 45,5 psi, fora da faixa (máximo 40 psi)");
    expect(descricaoDaResposta(r({ ...m, unidade: null }))).toBe("Pressão de sucção: 45,5, fora da faixa");
    expect(descricaoDaResposta(r({ textoItem: "  " }))).toBe("Item do checklist: Atenção");
    expect(descricaoDaResposta(r({ observacao: "x".repeat(3000) }))).toHaveLength(2000);
  });
});

describe("2. a OS", () => {
  it("só a preventiva do cronograma e a recorrente de contrato não geram; corretiva, chamado do portal e do QR geram", () => {
    expect(ehPreventivaDoCronograma({ periodoRecorrencia: "PMOC:2026-11", temExecucaoPmoc: false })).toBe(true);
    expect(ehPreventivaDoCronograma({ periodoRecorrencia: null, temExecucaoPmoc: true })).toBe(true);
    expect(ehPreventivaDoCronograma({ periodoRecorrencia: "2026-11", temExecucaoPmoc: false })).toBe(false);
    const os = (origem: string, periodoRecorrencia: string | null = null, temExecucaoPmoc = false) => osGeraOcorrencia({ origem, periodoRecorrencia, temExecucaoPmoc });
    expect([os("MANUAL"), os("PORTAL_CLIENTE"), os("RECORRENTE", "2026-11"), os("MANUAL", "PMOC:2026-11"), os("MANUAL", null, true)]).toEqual([true, true, false, false, false]);
  });

  it("a situação segue a OS; cancelada tira (null)", () => {
    expect(["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA", "CONCLUIDA", "CANCELADA"].map(situacaoDaOs))
      .toEqual(["ABERTA", "ABERTA", "ABERTA", "EM_ANDAMENTO", "EM_ANDAMENTO", "EM_ANDAMENTO", "RESOLVIDA", null]);
  });

  it("a gravidade vem da prioridade (o escritório ajusta); a descrição é o problema relatado; a resolução, o que foi feito", () => {
    expect(["BAIXA", "NORMAL", "ALTA", "URGENTE", "CRITICO", null, "OUTRA"].map(gravidadeDaPrioridade)).toEqual(["BAIXA", "MEDIA", "ALTA", "ALTA", "CRITICA", "MEDIA", "MEDIA"]);
    expect(descricaoDaOs("  Ar não gela  ")).toBe("Ar não gela");
    expect(descricaoDaOs("")).toBe("Chamado sem descrição");
    expect(resolucaoDaOs([
      { status: "CONCLUIDA", resumo: "Dreno desobstruído.", observacaoDoEquipamento: "Bandeja limpa." },
      { status: "AGENDADA", resumo: "Não conta", observacaoDoEquipamento: null },
      { status: "CONCLUIDA", resumo: "Dreno desobstruído.", observacaoDoEquipamento: null },
    ])).toBe("Dreno desobstruído. · Bandeja limpa.");
    expect(resolucaoDaOs([{ status: "CONCLUIDA", resumo: null, observacaoDoEquipamento: " " }])).toBeNull();
  });

  it("automáticas: APP e OS; a manual não", () => {
    expect(["APP", "OS", "MANUAL"].map(ehAutomatica)).toEqual([true, true, false]);
  });
});

describe("o aviso ao gestor (Pendências e sino)", () => {
  it("'Ocorrência nova Alta ou Crítica no PMOC' leva à aba Ocorrências do plano da mais recente", () => {
    const d = (extra: object) => ({ ocorrenciasNovas: 0, ...extra }) as any;
    expect(itemPendencia("ocorrenciasNovas", d({ ocorrenciasNovas: 2, ocorrenciaNovaId: "o9", ocorrenciaNovaPmocId: "p1" }))).toMatchObject({
      valor: 2, rotulo: "Ocorrência nova Alta ou Crítica no PMOC", tom: "atrasado", href: "/pmoc/p1?aba=ocorrencias",
    });
    expect(itemPendencia("ocorrenciasNovas", d({}))).toMatchObject({ valor: 0, href: "/pmoc" });
  });
});

describe("item 3 e o selo", () => {
  it("a gravidade vira a prioridade da OS corretiva; a descrição leva o equipamento e o plano; o nome do orçamento é curto", () => {
    expect(["BAIXA", "MEDIA", "ALTA", "CRITICA", "OUTRA"].map(prioridadeDaGravidade)).toEqual(["BAIXA", "NORMAL", "ALTA", "CRITICO", "NORMAL"]);
    expect(descricaoParaGerar({ descricao: "  Vazamento no dreno. ", equipamento: "AC-01 · Split", plano: "PMOC 2027" }))
      .toBe("Vazamento no dreno.\n\nEquipamento: AC-01 · Split\nOcorrência do PMOC: PMOC 2027");
    expect(descricaoParaGerar({ descricao: "x".repeat(5000), equipamento: "E", plano: "P" })).toHaveLength(4000);
    expect(nomeDoOrcamentoDaOcorrencia("AC-01 · Split")).toBe("Correção — AC-01 · Split");
    expect(nomeDoOrcamentoDaOcorrencia("y".repeat(300))).toHaveLength(120);
  });

  it("o selo: App quando veio do app; Checklist quando o escritório preencheu; sem canal, App", () => {
    expect([origemDoCanal("app"), origemDoCanal("escritorio"), origemDoCanal(undefined)]).toEqual(["APP", "CHECKLIST", "APP"]);
    expect(ehAutomatica("CHECKLIST")).toBe(true);
  });
});
