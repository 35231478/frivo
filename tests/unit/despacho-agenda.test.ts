/**
 * O DIA DE QUEM DESPACHA, na Agenda (regras puras): a visão Dia por equipe, a troca de equipe, o filtro por equipe, o feriado
 * no quadro e o nome curto do período para o celular (em 390 px a semana por extenso era cortada).
 */
import { describe, expect, it } from "vitest";
import { SEM_EQUIPE, colunasDoDia, duracaoDoCartao, grupoDaVisita, textoDaCarga } from "@/lib/calendario/dia";
import { FILTROS_VAZIOS, cardCasa, contarAtivos, gravarFiltrosNaUrl, hrefComFiltros, lerFiltrosDaUrl } from "@/lib/calendario/filtros";
import { gridCalendario, lerVisao, passoDoPeriodo, rotuloCurtoDoPeriodo, rotuloDoPeriodo } from "@/lib/calendario/grid";
import { trocaDeEquipe, type EquipeNaTroca } from "@/lib/despacho/regras";
import { feriadosNacionais, nomeDoFeriado } from "@/lib/dias-uteis";

const equipes = [{ id: "A", nome: "Equipe A", membros: ["Ana"] }, { id: "B", nome: "Equipe B", membros: [] }];
const v = (hora: string | null, equipeIds: string[], extra = {}) => ({ hora, equipeIds, duracaoMin: 90, ...extra });

describe("Agenda, visão Dia: as colunas", () => {
  it("toda equipe ativa tem coluna, mesmo livre; a visita sem equipe cai em Sem equipe", () => {
    const c = colunasDoDia([v("08:00", ["A"]), v(null, ["A"]), v("09:00", [])], equipes);
    expect(c.map((x) => [x.id, x.comHora.length, x.semHorario.length])).toEqual([["A", 1, 1], ["B", 0, 0], [SEM_EQUIPE, 1, 0]]);
    expect(c.map(textoDaCarga)).toEqual(["2 visitas · 1h30", "Livre", "1 visita · 1h30"]);
  });
  it("sem visita solta não há coluna Sem equipe; a de equipe inativada não some", () => {
    expect(colunasDoDia([v("08:00", ["A"])], equipes).map((x) => x.id)).toEqual(["A", "B"]);
    expect(colunasDoDia([v("08:00", ["inativada"])], equipes).at(-1)).toMatchObject({ id: SEM_EQUIPE, comHora: [{ hora: "08:00" }] });
  });
  it("a visita com duas equipes aparece nas duas; o filtro Equipe deixa só a coluna dela", () => {
    expect(colunasDoDia([v("08:00", ["A", "B"])], equipes).map((x) => x.comHora.length)).toEqual([1, 1]);
    expect(colunasDoDia([v("08:00", ["A"]), v("09:00", [])], equipes, "B").map((x) => x.id)).toEqual(["B"]);
  });
  it("a visita em curso desde outro dia vai para a faixa sem horário; sem duração, 60 min", () => {
    expect(colunasDoDia([v("08:00", ["A"], { desde: "23/12" })], equipes)[0]).toMatchObject({ comHora: [], semHorario: [{ desde: "23/12" }] });
    expect(duracaoDoCartao({ duracaoMin: null })).toBe(60);
  });
  it("a cor é a da visita, não a da OS", () => {
    expect(grupoDaVisita({ status: "EM_ANDAMENTO", atividadeStatus: "CONCLUIDA", atrasada: true })).toBe("concluida");
    expect(grupoDaVisita({ status: "AGENDADA", atividadeStatus: "EM_ANDAMENTO" })).toBe("andamento");
    expect(grupoDaVisita({ status: "AGENDADA", atividadeStatus: "AGENDADA", deslocamento: true })).toBe("deslocamento");
  });
});

describe("Troca de equipe pela coluna", () => {
  const eq = (id: string, membros: string[], liderId: string | null = membros[0] ?? null, aptos = membros): EquipeNaTroca => ({ id, membros, liderId, aptos });
  const todas = [eq("A", ["a1", "a2"]), eq("B", ["b1", "b2"], "b2"), eq("C", ["c1"])];
  it("saem os da origem, entram os do destino com o líder respondendo; quem foi acrescentado à mão fica", () => {
    expect(trocaDeEquipe({ tecnicoIds: ["a1", "a2", "avulso"], equipeIds: ["A"] }, { de: "A", para: "B" }, todas))
      .toEqual({ tecnicoIds: ["b1", "b2", "avulso"], responsavelId: "b2", equipeId: "B", equipeIds: ["B"] });
  });
  it("com duas equipes, só a da coluna de origem sai", () => {
    expect(trocaDeEquipe({ tecnicoIds: ["a1", "a2", "c1"], equipeIds: ["A", "C"] }, { de: "A", para: "B" }, todas))
      .toMatchObject({ tecnicoIds: ["b1", "b2", "c1"], equipeIds: ["B", "C"] });
  });
  it("da coluna Sem equipe, a equipe assume; o líder fora dos aptos não vira responsável", () => {
    expect(trocaDeEquipe({ tecnicoIds: ["x"], equipeIds: [] }, { de: null, para: "C" }, todas)).toMatchObject({ tecnicoIds: ["c1"], responsavelId: "c1" });
    expect(trocaDeEquipe({ tecnicoIds: ["x"], equipeIds: [] }, { de: null, para: "B" }, [eq("B", ["b1", "b2"], "b2", ["b1"])])).toMatchObject({ tecnicoIds: ["b1"], responsavelId: "b1" });
  });
  it("ninguém apto no destino: a lista volta vazia (o servidor recusa, a visita não fica sem dono)", () => {
    expect(trocaDeEquipe({ tecnicoIds: ["a1", "avulso"], equipeIds: ["A"] }, { de: "A", para: "B" }, [todas[0], eq("B", ["b1"], "b1", [])]).tecnicoIds).toEqual([]);
  });
});

describe("Filtro por equipe", () => {
  const card = { clienteId: "c", tipoOsId: null, numero: "OS-1", unidadeId: null, tecnicoId: null, status: "AGENDADA", prioridade: "NORMAL" };
  it("filtra, conta, vai para a URL, volta e acompanha os links do período", () => {
    const f = { ...FILTROS_VAZIOS, equipeId: "A" };
    expect([cardCasa({ ...card, equipeIds: ["A", "B"] }, f), cardCasa({ ...card, equipeIds: ["B"] }, f), cardCasa(card, f)]).toEqual([true, false, false]);
    expect(contarAtivos(f)).toBe(1);
    const url = gravarFiltrosNaUrl(new URLSearchParams("view=diaria"), f);
    expect(url.toString()).toBe("view=diaria&equipeId=A");
    expect(lerFiltrosDaUrl(url).equipeId).toBe("A");
    expect(hrefComFiltros("?view=semanal", url)).toBe("?view=semanal&equipeId=A");
  });
});

describe("Período e feriado", () => {
  it("a visão Dia tem um dia só, anda de um em um e vira o ano", () => {
    expect([lerVisao("diaria"), lerVisao("semanal"), lerVisao("x"), lerVisao(undefined)]).toEqual(["diaria", "semanal", "mensal", "mensal"]);
    const g = gridCalendario({ ano: 2026, mes: 12, view: "diaria", dia: 31 });
    expect([...g.chaves]).toEqual(["2026-12-31"]);
    expect(g.periodo.gte.toISOString()).toBe("2026-12-31T03:00:00.000Z");
    expect(passoDoPeriodo("diaria", { ano: 2026, mes: 12, dia: 31 }, 1)).toEqual({ ano: 2027, mes: 1, dia: 1 });
    expect(rotuloDoPeriodo("diaria", g.dias, 12, 2026)).toBe("Quinta-feira, 31 de dezembro de 2026");
  });
  it("o rótulo do celular é curto", () => {
    const semana = gridCalendario({ ano: 2026, mes: 12, view: "semanal", dia: 28 });
    expect(rotuloCurtoDoPeriodo("semanal", semana.dias, 12, 2026)).toBe("27 dez – 2 jan 2027");
    expect(rotuloCurtoDoPeriodo("diaria", [semana.dias[1]], 12, 2026)).toBe("Seg, 28 dez 2026");
    expect(rotuloCurtoDoPeriodo("mensal", semana.dias, 12, 2026)).toBe("Dezembro 2026");
  });
  it("todo feriado nacional tem nome, e dia comum não tem", () => {
    for (const ano of [2023, 2026, 2027]) for (const d of feriadosNacionais(ano)) expect(nomeDoFeriado(d), d).toBeTruthy();
    expect([nomeDoFeriado("2026-12-25"), nomeDoFeriado("2027-03-26"), nomeDoFeriado("2026-12-28"), nomeDoFeriado("2023-11-20")]).toEqual(["Natal", "Sexta-feira Santa", null, null]);
  });
});
