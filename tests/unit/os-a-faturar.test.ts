/**
 * Ficha da OS, parte 5b — regras puras: a fila A faturar (lib/os/a-faturar), o item de Pendências e do sino, e o perfil
 * pronto "Administrativo" (lib/permissoes › PRESETS.ADMINISTRATIVO, lib/empresa/padroes).
 */
import { describe, expect, it } from "vitest";
import { modoFilaFaturar, resumoDaFila, SEM_OS_A_FATURAR, URL_OS_A_FATURAR, urlDaOsAFaturar } from "@/lib/os/a-faturar";
import { ETAPA_CONFERIR_PADRAO } from "@/lib/os/conferencia";
import { itemPendencia, painelDePendencias, type DadosPendencias } from "@/lib/alertas/pendencias";
import { escopoDoSino } from "@/lib/alertas/sino";
import { AVISOS_DO_NUMERO, totalDoSino } from "@/lib/alertas/lidos";
import { CORES_PERFIL, PRESETS, TIPOS_PERFIL_LABEL, montarPermissoes, pode, permissoesTotais } from "@/lib/permissoes";
import { perfisPadrao } from "@/lib/empresa/padroes";

describe("a fila A faturar: quem entra, pela configuração da conferência", () => {
  it("padrão de fábrica (ligada, TODAS, Faturar espera): as conferidas", () => {
    expect(modoFilaFaturar(ETAPA_CONFERIR_PADRAO)).toBe("CONFERIDAS");
  });
  it("só com destaque: saem as que estão na fila A conferir", () => {
    expect(modoFilaFaturar({ ...ETAPA_CONFERIR_PADRAO, quais: "DESTAQUE" })).toBe("SEM_AS_A_CONFERIR");
  });
  it("etapa desligada ou Faturar sem esperar: todas as concluídas com algo a cobrar", () => {
    expect(modoFilaFaturar({ ...ETAPA_CONFERIR_PADRAO, ligada: false })).toBe("TODAS");
    expect(modoFilaFaturar({ ...ETAPA_CONFERIR_PADRAO, faturarEspera: false })).toBe("TODAS");
    expect(modoFilaFaturar({ ligada: false, quais: "DESTAQUE", faturarEspera: false })).toBe("TODAS");
  });
  it("o resumo: quantas, o valor somado (centavos certos) e a OS quando é uma só", () => {
    expect(resumoDaFila([], new Map())).toEqual(SEM_OS_A_FATURAR);
    expect(resumoDaFila(["a"], new Map([["a", 0.1]]))).toEqual({ osAFaturar: 1, osAFaturarTotal: 0.1, osAFaturarOsId: "a" });
    expect(resumoDaFila(["a", "b", "c"], new Map([["a", 0.1], ["b", 0.2]]))).toEqual({ osAFaturar: 3, osAFaturarTotal: 0.3, osAFaturarOsId: null });
  });
});

describe("Pendências e o sino: a fila de quem fatura", () => {
  const dados = (o: Partial<DadosPendencias>) => o as DadosPendencias;
  it("uma OS: a seção Valores dela; várias: a lista filtrada, com o valor no detalhe", () => {
    expect(itemPendencia("osAFaturar", dados({ osAFaturar: 1, osAFaturarTotal: 1180, osAFaturarOsId: "os1" })))
      .toMatchObject({ rotulo: "OS a faturar", valor: 1, href: urlDaOsAFaturar("os1"), tom: "acento" });
    expect(urlDaOsAFaturar("os1")).toBe("/ordens/os1?aba=financeiro");
    const varias = itemPendencia("osAFaturar", dados({ osAFaturar: 4, osAFaturarTotal: 6840, osAFaturarOsId: null }));
    expect(varias).toMatchObject({ valor: 4, href: URL_OS_A_FATURAR });
    expect(varias.detalhe).toMatch(/^R\$\s?6\.840,00$/);
    // sem valor (itens ainda não marcados como executados): sem detalhe
    expect(itemPendencia("osAFaturar", dados({ osAFaturar: 2, osAFaturarTotal: 0 })).detalhe).toBeNull();
    // resposta sem o campo (versão anterior, no meio de um deploy): zero
    expect(itemPendencia("osAFaturar", dados({})).valor).toBe(0);
  });
  it("só quem fatura (Financeiro › Medições e faturamento) vê a fila; ela fica na área Financeiro", () => {
    const fatura = escopoDoSino({ permissoes: montarPermissoes({ financeiro: ["visualizar", "medicoes"] }), role: "OPERADOR", restrito: false });
    const confere = escopoDoSino({ permissoes: montarPermissoes({ ordens: ["visualizar", "conferirMateriais"] }), role: "OPERADOR", restrito: false });
    expect(fatura.osAFaturar).toBe(true);
    expect(confere.osAFaturar).toBe(false);
    expect(escopoDoSino({ permissoes: permissoesTotais(), role: "ADMIN", restrito: false }).osAFaturar).toBe(true);
    const d = dados({ osAFaturar: 2, osAFaturarTotal: 10 });
    expect(painelDePendencias(d, fatura).find((a) => a.area === "financeiro")?.itens.map((i) => i.id)).toContain("osAFaturar");
    expect(painelDePendencias(d, confere).flatMap((a) => a.itens).map((i) => i.id)).not.toContain("osAFaturar");
  });
  it("no sino, a fila fica fora do número vermelho (é fila de trabalho, não aviso novo)", () => {
    expect(Object.keys(AVISOS_DO_NUMERO)).not.toContain("osAFaturar");
    expect(totalDoSino({ osAFaturar: 7, osAFaturarTotal: 100 })).toBe(0);
  });
});

describe("o perfil pronto Administrativo: confere e fatura, sem agenda", () => {
  const p = PRESETS.ADMINISTRATIVO;
  const pd = (m: string, a: string) => pode(p, m as never, a as never, "OPERADOR");
  it("confere, corrige o lançado, fatura e acompanha o recebimento", () => {
    for (const [m, a] of [["ordens", "visualizar"], ["ordens", "conferirMateriais"], ["ordens", "editar"], ["financeiro", "visualizar"], ["financeiro", "medicoes"], ["financeiro", "contasReceber"], ["clientes", "visualizar"]])
      expect(pd(m, a), `${m}.${a}`).toBe(true);
  });
  it("não agenda, não conclui, não cria nem exclui OS, nem mexe no caixa, na folha ou no fiscal", () => {
    for (const [m, a] of [["calendario", "visualizar"], ["ordens", "concluir"], ["ordens", "criar"], ["ordens", "excluir"], ["financeiro", "fluxoCaixa"], ["financeiro", "folha"], ["financeiro", "fiscal"], ["configuracoes", "visualizar"], ["equipes", "gerenciar"]])
      expect(pd(m, a), `${m}.${a}`).toBe(false);
  });
  it("tem nome e cor próprios; a empresa nova nasce com ele (mais Conversas), sem mudar os outros", () => {
    expect(TIPOS_PERFIL_LABEL.ADMINISTRATIVO).toBe("Administrativo");
    expect(CORES_PERFIL.ADMINISTRATIVO).toBeTruthy();
    const perfis = perfisPadrao();
    expect(perfis.map((x) => x.tipo)).toEqual(["ADMINISTRADOR", "SUPERVISOR", "FINANCEIRO", "TECNICO", "PERSONALIZADO", "ADMINISTRATIVO", "PERSONALIZADO", "PERSONALIZADO", "PERSONALIZADO"]);
    const adm = perfis[5];
    expect(adm).toMatchObject({ nome: "Administrativo", cor: CORES_PERFIL.ADMINISTRATIVO });
    expect(adm.permissoes).toEqual({ ...PRESETS.ADMINISTRATIVO, conversas: { ...PRESETS.ADMINISTRATIVO.conversas, visualizar: true, enviar: true } });
    expect(adm.permissoes).not.toBe(PRESETS.ADMINISTRATIVO);
  });
});
