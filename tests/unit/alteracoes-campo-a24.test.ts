/**
 * SEGUNDA RODADA, ITEM 5 (A24/A30): as regras PURAS dos dados do equipamento alterados em campo
 * (lib/equipamento/alteracoes-campo.ts): a configuração, o que mudou de fato, as ações do escritório, a conferência
 * antes de gravar, a lista "Mesmo modelo com tipos diferentes" e o "Sem unidade externa".
 */
import { describe, expect, it } from "vitest";
import {
  acoesDaAlteracao, CAMPOS_ETIQUETA, conferirDecisao, correcaoEquipamentoSchema, ehUnidadeInterna, gruposMesmoModelo,
  MODO_CORRECAO_PADRAO, modoCorrecao, MODOS_CORRECAO, mudancasDaCorrecao, ROTA_CONFERIR_CADASTRO, ROTULO_MODO_CORRECAO,
  rotuloCampo, semUnidadeExterna, situacaoDaAcao, valorDaDecisao, valorLimpo,
} from "@/lib/equipamento/alteracoes-campo";

describe("configuração: O técnico corrige dados do equipamento", () => {
  it("três modos, padrão de fábrica com conferência; valor desconhecido volta ao padrão", () => {
    expect([...MODOS_CORRECAO]).toEqual(["CONFERENCIA", "SUGERE", "NAO"]);
    expect(MODO_CORRECAO_PADRAO).toBe("CONFERENCIA");
    expect(modoCorrecao("SUGERE")).toBe("SUGERE");
    expect(modoCorrecao("NAO")).toBe("NAO");
    expect(modoCorrecao("qualquer")).toBe("CONFERENCIA");
    expect(modoCorrecao(null)).toBe("CONFERENCIA");
    expect(Object.keys(ROTULO_MODO_CORRECAO)).toEqual([...MODOS_CORRECAO]);
    expect(ROTA_CONFERIR_CADASTRO).toBe("/equipamentos/conferir");
  });
});

describe("campos e a operação corrigirEquipamento", () => {
  it("rótulos legíveis; os campos da etiqueta não incluem tipo, patrimônio, setor, ambiente nem o local da externa", () => {
    expect(rotuloCampo("numeroSerie")).toBe("Nº de série");
    expect(rotuloCampo("localizacao")).toBe("Ambiente");
    expect(rotuloCampo("desconhecido")).toBe("desconhecido");
    expect(CAMPOS_ETIQUETA).toContain("marca");
    expect(CAMPOS_ETIQUETA).toContain("externaNumeroSerie");
    for (const c of ["tipoEquipamentoId", "patrimonio", "setor", "localizacao", "externaLocal"]) expect(CAMPOS_ETIQUETA).not.toContain(c);
  });
  it("valorLimpo: espaços em excesso fora, vazio vira null", () => {
    expect(valorLimpo("  LG   Dual  ")).toBe("LG Dual");
    expect(valorLimpo("   ")).toBeNull();
    expect(valorLimpo(undefined)).toBeNull();
  });
  it("o schema aceita só os campos corrigíveis, ao menos um, e recusa campo de fora (cliente, unidade, garantia)", () => {
    expect(correcaoEquipamentoSchema.safeParse({ campos: { modelo: "S4-NQ" } }).success).toBe(true);
    expect(correcaoEquipamentoSchema.safeParse({ campos: { patrimonio: null } }).success).toBe(true);
    expect(correcaoEquipamentoSchema.safeParse({ campos: {} }).success).toBe(false);
    expect(correcaoEquipamentoSchema.safeParse({ campos: { unidadeId: "u2" } }).success).toBe(false);
    expect(correcaoEquipamentoSchema.safeParse({ campos: { modelo: "x" }, extra: 1 }).success).toBe(false);
    expect(correcaoEquipamentoSchema.safeParse({ campos: { modelo: "x".repeat(121) } }).success).toBe(false);
  });
  it("mudancasDaCorrecao: só o que mudou de fato; maiúsculas, acentos e espaços não contam; obrigatório não fica vazio", () => {
    const atual = { marca: "LG", modelo: "S4", numeroSerie: null, tipoEquipamentoId: "t1", setor: "TI" };
    expect(mudancasDaCorrecao(atual, { marca: " lg ", modelo: "S4-NQ", numeroSerie: "ABC123", setor: undefined })).toEqual([
      { campo: "modelo", antes: "S4", depois: "S4-NQ" },
      { campo: "numeroSerie", antes: null, depois: "ABC123" },
    ]);
    expect(mudancasDaCorrecao(atual, { marca: "", modelo: "  ", tipoEquipamentoId: null })).toEqual([]);
    expect(mudancasDaCorrecao(atual, { setor: "" })).toEqual([{ campo: "setor", antes: "TI", depois: null }]);
    expect(mudancasDaCorrecao(atual, { tipoEquipamentoId: "t2" })).toEqual([{ campo: "tipoEquipamentoId", antes: "t1", depois: "t2" }]);
  });
});

describe("decisão do escritório", () => {
  it("gravada → Manter ou Voltar ao anterior; sugestão → Aplicar ou Descartar; já conferida → nada", () => {
    expect(acoesDaAlteracao({ situacao: "PENDENTE", aplicada: true })).toEqual(["manter", "voltar"]);
    expect(acoesDaAlteracao({ situacao: "PENDENTE", aplicada: false })).toEqual(["aplicar", "descartar"]);
    expect(acoesDaAlteracao({ situacao: "MANTIDA", aplicada: true })).toEqual([]);
    expect(situacaoDaAcao("manter")).toBe("MANTIDA");
    expect(situacaoDaAcao("voltar")).toBe("VOLTOU");
    expect(situacaoDaAcao("aplicar")).toBe("APLICADA");
    expect(situacaoDaAcao("descartar")).toBe("DESCARTADA");
  });
  it("valorDaDecisao: voltar grava o de antes, aplicar o de depois, manter e descartar não mexem", () => {
    const a = { valorAntes: "S4", valorDepois: "S4-NQ" };
    expect(valorDaDecisao("voltar", a)).toBe("S4");
    expect(valorDaDecisao("aplicar", a)).toBe("S4-NQ");
    expect(valorDaDecisao("manter", a)).toBeUndefined();
    expect(valorDaDecisao("descartar", a)).toBeUndefined();
  });
  it("conferirDecisao: alguém mexeu depois → recusa com o valor de agora; nada é trocado", () => {
    const a = { campo: "modelo", valorAntes: "S4", valorDepois: "S4-NQ" };
    expect(conferirDecisao("voltar", a, "s4-nq")).toBeNull();
    expect(conferirDecisao("voltar", a, "S4")).toBeNull();
    expect(conferirDecisao("voltar", a, "S9")).toBe("Modelo mudou depois da alteração em campo (agora: S9). Nada foi trocado: confira o cadastro.");
    expect(conferirDecisao("aplicar", a, "S4")).toBeNull();
    expect(conferirDecisao("aplicar", a, null)).toContain("agora: vazio");
    expect(conferirDecisao("manter", a, "S9")).toBeNull();
    expect(conferirDecisao("voltar", { campo: "tipoEquipamentoId", valorAntes: "t1", valorDepois: "t2" }, "t3")).toContain("Tipo mudou");
  });
});

describe("Mesmo modelo com tipos diferentes", () => {
  it("agrupa marca + modelo sem diferença de maiúsculas e espaços; só os grupos com mais de um tipo; maior primeiro", () => {
    const g = gruposMesmoModelo([
      { id: "1", marca: "LG", modelo: "S4-NQ", tipoId: "split", tipoNome: "Split" },
      { id: "2", marca: "lg", modelo: " s4-nq ", tipoId: "split", tipoNome: "Split" },
      { id: "3", marca: "LG", modelo: "S4-NQ", tipoId: "cass", tipoNome: "Cassete" },
      { id: "4", marca: "Daikin", modelo: "FTX", tipoId: "split", tipoNome: "Split" },
      { id: "5", marca: "Daikin", modelo: "FTX", tipoId: "split", tipoNome: "Split" },
      { id: "6", marca: "Midea", modelo: "", tipoId: "a", tipoNome: "A" },
      { id: "7", marca: "Midea", modelo: "", tipoId: "b", tipoNome: "B" },
    ]);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ marca: "LG", modelo: "S4-NQ", total: 3 });
    expect(g[0].tipos.map((t) => [t.tipoNome, t.quantidade, t.ids])).toEqual([["Split", 2, ["1", "2"]], ["Cassete", 1, ["3"]]]);
  });
});

describe("filtros da lista de equipamentos (URL)", () => {
  it("semExterna=1 e etiqueta=1 ligam os filtros; sem eles, desligados; o where só entra com o filtro", async () => {
    const { lerFiltros, montarWhere, WHERE_SEM_EXTERNA, WHERE_ETIQUETA_A_CONFIRMAR } = await import("@/lib/equipamento-listagem");
    const f = lerFiltros({ semExterna: "1", etiqueta: "1" });
    expect([f.semExterna, f.etiquetaAConfirmar]).toEqual([true, true]);
    const nada = lerFiltros({});
    expect([nada.semExterna, nada.etiquetaAConfirmar]).toEqual([false, false]);
    const and = (w: any) => w.AND as unknown[];
    expect(and(montarWhere("e1", f))).toEqual(expect.arrayContaining([WHERE_SEM_EXTERNA, WHERE_ETIQUETA_A_CONFIRMAR]));
    expect(and(montarWhere("e1", nada))).not.toContain(WHERE_SEM_EXTERNA);
    expect(and(montarWhere("e1", nada))).not.toContain(WHERE_ETIQUETA_A_CONFIRMAR);
  });
});

describe("Sem unidade externa", () => {
  it("só os tipos de unidade interna, sem condensadora ligada e sem dado da externa", () => {
    expect(ehUnidadeInterna("EVAPORADORA")).toBe(true);
    expect(ehUnidadeInterna("JANELA")).toBe(false);
    expect(ehUnidadeInterna(null)).toBe(false);
    expect(semUnidadeExterna({ tipo: "AR_CONDICIONADO_SPLIT" })).toBe(true);
    expect(semUnidadeExterna({ tipo: "AR_CONDICIONADO_SPLIT", ligadaAId: "c1" })).toBe(false);
    expect(semUnidadeExterna({ tipo: "AR_CONDICIONADO_SPLIT", externaNumeroSerie: "X1" })).toBe(false);
    expect(semUnidadeExterna({ tipo: "AR_CONDICIONADO_SPLIT", externaMarca: "  " })).toBe(true);
    expect(semUnidadeExterna({ tipo: "JANELA" })).toBe(false);
  });
});
