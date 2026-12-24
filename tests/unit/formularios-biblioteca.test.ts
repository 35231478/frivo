/**
 * Biblioteca de formulários de climatização: o conteúdo (puro).
 *  - 7 equipamentos x 9 serviços; ids, nomes e chaves únicos;
 *  - toda pergunta passa no que a API e o construtor exigem; toda condição aponta para uma pergunta anterior;
 *  - faixa só com fonte (e a lista das que existem é esta: uma faixa nova precisa entrar aqui, com o documento);
 *  - a preventiva mais completa contém a rotina da anterior.
 */
import { describe, expect, it } from "vitest";
import { BIBLIOTECA, EQUIPAMENTOS, FONTES, SERVICOS, modeloDaBiblioteca, modeloDaOrigem, nomeLivre, origemDoModelo, resumoDoModelo } from "@/lib/formularios/biblioteca";
import { configNumero, perguntaVisivel, problemaDaCondicao, problemaDaPergunta } from "@/lib/formularios/perguntas";
import { formularioCriarSchema } from "@/lib/formulario-schema";
import { lerArquivoDeModelo, modeloParaArquivo } from "@/lib/formularios/exportacao";

const rotulos = (id: string) => modeloDaBiblioteca(id)!.perguntas.map((p) => p.label);

describe("Biblioteca de formulários de climatização", () => {
  it("um modelo por equipamento e serviço, com id e nome únicos", () => {
    expect(EQUIPAMENTOS.map((e) => e.id)).toEqual(["split", "piso-teto", "cassete", "vrf", "splitao", "chiller", "camara-fria"]);
    expect(SERVICOS).toHaveLength(9);
    expect(BIBLIOTECA).toHaveLength(63);
    expect(new Set(BIBLIOTECA.map((m) => m.id)).size).toBe(63);
    expect(new Set(BIBLIOTECA.map((m) => m.nome)).size).toBe(63);
  });

  it.each(BIBLIOTECA.map((m) => [m.id, m] as const))("%s: perguntas válidas, condições para trás, sem texto repetido", (_id, m) => {
    expect(new Set(m.perguntas.map((p) => p.chave)).size).toBe(m.perguntas.length);
    expect(m.perguntas.map((p) => p.label).filter((l, i, t) => t.indexOf(l) !== i)).toEqual([]);
    m.perguntas.forEach((p, i) => {
      expect(problemaDaPergunta(p), p.label).toBeNull();
      expect(problemaDaCondicao(p, i, m.perguntas), p.label).toBeNull();
      expect(p.label.length).toBeLessThanOrEqual(255);
      expect(p.label.trim()).toBe(p.label);
    });
    expect(formularioCriarSchema.safeParse({ nome: m.nome, descricao: m.descricao, campos: m.perguntas.map(({ fonte: _f, ...p }) => p) }).success).toBe(true);
    // o mesmo formato do Exportar e do Importar modelo
    const arquivo = modeloParaArquivo({ nome: m.nome, campos: m.perguntas.map((p) => ({ ...p, id: p.chave, condicoes: p.condicao ? [{ campoOrigemId: p.condicao.origem, operador: p.condicao.operador, valor: p.condicao.valor }] : [] })) });
    expect(lerArquivoDeModelo(JSON.stringify(arquivo))).toMatchObject({ ok: true });
    // as preventivas e a higienização saem de documento público; corretiva e vistoria são de uso geral
    if (/preventiva|higienizacao/.test(m.servico)) expect(m.fontes.length).toBeGreaterThan(0);
    if (/corretiva|vistoria/.test(m.servico)) expect(m.fontes).toEqual([]);
    for (const f of m.fontes) expect(FONTES[f].url).toMatch(/^https:\/\/www\.gov\.br\//);
  });

  it("faixa só com fonte; as que existem são as duas do vácuo, em split, piso-teto e cassete", () => {
    const comFaixa = BIBLIOTECA.flatMap((m) => m.perguntas.filter((p) => p.tipo === "NUMERO").map((p) => ({ m: m.id, p, ...configNumero(p.opcoes) })))
      .filter((x) => x.min !== null || x.max !== null || x.p.fonte);
    expect(comFaixa.map((x) => [x.m, x.p.label, x.min, x.max, x.unidade, x.p.fonte])).toEqual(["split", "piso-teto", "cassete"].flatMap((e) => ["instalacao", "teste"].flatMap((s) => [
      [`${e}/${s}`, "Vácuo com a bomba ligada", null, 500, "µmHg", "MMA_SPLIT"],
      [`${e}/${s}`, "Vácuo após 5 minutos com a bomba desligada", null, 1500, "µmHg", "MMA_SPLIT"],
    ])));
    // a fonte da faixa também está nas fontes do modelo
    for (const x of comFaixa) expect(modeloDaBiblioteca(x.m)!.fontes).toContain(x.p.fonte);
  });

  it("toda medição tem unidade", () => {
    for (const m of BIBLIOTECA) for (const p of m.perguntas) if (p.tipo === "NUMERO") expect(configNumero(p.opcoes).unidade, `${m.id}: ${p.label}`).not.toBe("");
  });

  it("todo modelo tem foto e condição, e as fotos de antes e depois na higienização", () => {
    for (const m of BIBLIOTECA) {
      const r = resumoDoModelo(m);
      expect(r.fotos, m.id).toBeGreaterThan(0);
      // o teste de pressão e vácuo é curto, sem pergunta que dependa de outra
      if (m.servico !== "teste") expect(r.condicionais, m.id).toBeGreaterThan(0);
    }
    for (const e of EQUIPAMENTOS) expect(rotulos(`${e.id}/higienizacao`)).toEqual(expect.arrayContaining(["Fotos antes da limpeza", "Fotos depois da limpeza"]));
  });

  it("a preventiva mais completa tem mais itens que a anterior e só troca a inspeção pela limpeza do mesmo item", () => {
    const TROCA: Record<string, string> = {
      "Serpentina da evaporadora sem sujeira aparente": "Serpentina da evaporadora lavada e sem biofilme",
      "Serpentina da condensadora sem sujeira aparente": "Serpentina da condensadora lavada e sem incrustação",
      "Serpentinas das unidades internas sem sujeira aparente": "Serpentinas das unidades internas lavadas e sem biofilme",
    };
    for (const e of EQUIPAMENTOS) {
      const niveis = ["mensal", "trimestral", "semestral", "anual"].map((n) => rotulos(`${e.id}/preventiva-${n}`));
      for (let i = 1; i < 4; i++) {
        expect(niveis[i].length, e.id).toBeGreaterThan(niveis[i - 1].length);
        for (const l of niveis[i - 1]) expect(niveis[i], `${e.id}: ${l}`).toContain(niveis[i].includes(l) ? l : TROCA[l]);
      }
    }
  });

  it("condição na prática: o vazamento pede local e foto só quando a resposta é Sim", () => {
    const { perguntas } = modeloDaBiblioteca("split/preventiva-mensal")!;
    const porChave = new Map(perguntas.map((p) => [p.chave, p]));
    const visiveis = (r: Record<string, string>) => perguntas.filter((p) => perguntaVisivel(p, porChave, (k) => r[k])).map((p) => p.label);
    expect(visiveis({})).not.toContain("Local do vazamento");
    expect(visiveis({ vazamento: "Não" })).not.toContain("Foto do local do vazamento");
    expect(visiveis({ vazamento: "Sim" })).toEqual(expect.arrayContaining(["Local do vazamento", "Foto do local do vazamento"]));
    expect(visiveis({ alimentacao: "Trifásica" })).toContain("Tensão entre as fases R-S");
    expect(visiveis({ alimentacao: "Trifásica" })).not.toContain("Tensão de alimentação");
  });

  it("origem gravada e nome da cópia", () => {
    const m = modeloDaBiblioteca("chiller/vistoria")!;
    expect(origemDoModelo(m)).toBe("chiller/vistoria@1");
    expect(modeloDaOrigem("chiller/vistoria@12")).toBe("chiller/vistoria");
    expect(modeloDaOrigem(null)).toBeNull();
    expect(nomeLivre("Split", [])).toBe("Split");
    expect(nomeLivre("Split", ["SPLIT", "split (2)"])).toBe("Split (3)");
  });
});
