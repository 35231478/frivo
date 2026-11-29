/**
 * PMOC B-1 — as regras puras e os pedaços de tela que não dependem do servidor:
 *  - quem executa as OS do cronograma: o do item, senão o padrão do plano; um OU outro; a equipe entra com os membros
 *    aptos e o líder responde;
 *  - as OS futuras que ainda não começaram (as que o cancelamento em lote tira da agenda);
 *  - "Vigência encerrada" na mensagem ao cliente do plano expirado;
 *  - os esquemas: ausente mantém, vazio limpa, os dois juntos não;
 *  - o campo "Quem executa" e a ficha do contrato.
 * As rotas, a geração e os efeitos no banco estão em pmoc-b1-pg.test.ts; a tela do editor, em pmoc-b1-ui.test.ts.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { composicaoDaEquipe, executorDoItem, executorValido } from "@/lib/pmoc-executor";
import { cancelarFuturasSchema, motivoSugerido, osFuturasNaoIniciadas } from "@/lib/pmoc-futuras";
import { mensagemEnvio, vigenciaEncerradaEm } from "@/lib/pmoc-avisos";
import { pmocSchema } from "@/lib/pmoc";
import { itemCronogramaSchema, type ExecucaoExistente } from "@/lib/pmoc-cronograma";
import { dadosB1 } from "@/lib/pmoc-server";
import { codificarExecutor, decodificarExecutor } from "@/components/pmoc/pmoc-executor-campo";
import { PlanosDoContrato } from "@/components/pmoc/pmoc-do-contrato";

const semTags = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("quem executa as OS do cronograma", () => {
  it("o do item vale; sem ele, o padrão do plano; sem nenhum, ninguém (a OS nasce sem técnico, como antes)", () => {
    expect(executorDoItem({ tecnicoId: "tItem" }, { equipePadraoId: "ePlano" })).toEqual({ tecnicoId: "tItem", equipeId: null, origem: "ITEM" });
    expect(executorDoItem({ equipeId: "eItem" }, { tecnicoPadraoId: "tPlano" })).toEqual({ tecnicoId: null, equipeId: "eItem", origem: "ITEM" });
    expect(executorDoItem({}, { tecnicoPadraoId: "tPlano" })).toEqual({ tecnicoId: "tPlano", equipeId: null, origem: "PLANO" });
    expect(executorDoItem({ tecnicoId: null, equipeId: null }, { equipePadraoId: "ePlano" })).toEqual({ tecnicoId: null, equipeId: "ePlano", origem: "PLANO" });
    expect(executorDoItem({}, {})).toBeNull();
    expect(executorDoItem({}, { tecnicoPadraoId: null, equipePadraoId: null })).toBeNull();
  });
  it("um OU outro: dado com os dois junto é inválido; e, se chegar assim, o técnico vence (nunca os dois na OS)", () => {
    expect([executorValido({ tecnicoId: "t" }), executorValido({ equipeId: "e" }), executorValido({}), executorValido({ tecnicoId: "t", equipeId: "e" })]).toEqual([true, true, true, false]);
    expect(executorDoItem({ tecnicoId: "t", equipeId: "e" }, {})).toEqual({ tecnicoId: "t", equipeId: null, origem: "ITEM" });
    expect(executorDoItem({}, { tecnicoPadraoId: "t", equipePadraoId: "e" })).toEqual({ tecnicoId: "t", equipeId: null, origem: "PLANO" });
  });
  const m = (id: string, nome: string, ativo = true, competente = true) => ({ id, nome, ativo, competente });
  it("a equipe: entram os ativos com competência no tipo de OS; o líder responde quando é apto", () => {
    expect(composicaoDaEquipe({ liderId: "l", membros: [m("a", "Ana"), m("l", "Lia"), m("x", "Xavier", false), m("s", "Sem", true, false)] }))
      .toEqual({ responsavel: "l", outros: ["a"] });
  });
  it("líder fora (inativo, sem competência ou sem líder): responde o primeiro apto pelo nome; ninguém apto: null", () => {
    expect(composicaoDaEquipe({ liderId: "l", membros: [m("l", "Lia", true, false), m("z", "Zeca"), m("b", "Bia")] })).toEqual({ responsavel: "b", outros: ["z"] });
    expect(composicaoDaEquipe({ liderId: null, membros: [m("c", "Caio")] })).toEqual({ responsavel: "c", outros: [] });
    expect(composicaoDaEquipe({ liderId: "l", membros: [m("l", "Lia", false), m("s", "Sem", true, false)] })).toBeNull();
    expect(composicaoDaEquipe({ liderId: null, membros: [] })).toBeNull();
  });
});

describe("as OS futuras que ainda não começaram", () => {
  const HOJE = "2026-11-12";
  const x = (id: string, osId: string, eq: string, dia: string, os: Partial<NonNullable<ExecucaoExistente["os"]>> = {}): ExecucaoExistente => ({
    id, cronogramaId: "i1", equipamentoId: eq, periodo: dia.slice(0, 7), dataPrevista: `${dia}T15:00:00.000Z`,
    os: { id: osId, numero: `OS-${osId}`, status: "AGENDADA", atividadeId: `a${osId}`, atividadeStatus: "AGENDADA", dataAgendada: `${dia}T15:00:00.000Z`, equipamentoIds: ["q1", "q2"], feitos: [], ...os },
  });
  it("entra a OS agendada, de hoje em diante, sem nada feito; uma vez por OS, em ordem de data", () => {
    const lista = osFuturasNaoIniciadas([x("x3", "3", "q1", "2027-01-10"), x("x1", "1", "q1", "2026-11-12"), x("x2", "1", "q2", "2026-11-12"), x("x4", "2", "q1", "2026-12-10")], HOJE);
    expect(lista).toEqual([
      { id: "1", numero: "OS-1", data: "2026-11-12", equipamentos: 2 },
      { id: "2", numero: "OS-2", data: "2026-12-10", equipamentos: 2 },
      { id: "3", numero: "OS-3", data: "2027-01-10", equipamentos: 2 },
    ]);
  });
  it("NUNCA entra: a passada, a iniciada, a concluída, a com equipamento feito, a dividida em visitas e a sem OS", () => {
    const lista = osFuturasNaoIniciadas([
      x("p", "p", "q1", "2026-11-11"),                                             // passada (ontem)
      x("i", "i", "q1", "2026-12-10", { atividadeStatus: "EM_ANDAMENTO", status: "EM_ANDAMENTO" }), // iniciada
      x("c", "c", "q1", "2026-12-10", { status: "CONCLUIDA", atividadeStatus: "CONCLUIDA" }),       // concluída
      x("f", "f", "q1", "2026-12-10", { feitos: ["q2"] }),                           // outro equipamento já atendido
      x("v", "v", "q1", "2026-12-10", { emVisitas: true }),                          // visitas
      { ...x("s", "s", "q1", "2026-12-10"), os: null },                             // a OS foi apagada
    ], HOJE);
    expect(lista).toEqual([]);
  });
  it("encurtar a vigência: só as DEPOIS do novo último dia (o próprio dia ainda vale)", () => {
    const xs = [x("a", "a", "q1", "2027-03-10"), x("b", "b", "q1", "2027-03-31"), x("c", "c", "q1", "2027-04-01")];
    expect(osFuturasNaoIniciadas(xs, HOJE, "2027-03-31").map((o) => o.numero)).toEqual(["OS-c"]);
    expect(osFuturasNaoIniciadas(xs, HOJE, null).map((o) => o.numero)).toEqual(["OS-a", "OS-b", "OS-c"]);
  });
  it("o motivo: obrigatório (mín. 3), até 300; sugerido pelo que aconteceu com o plano", () => {
    expect(cancelarFuturasSchema.safeParse({ motivo: "  " }).success).toBe(false);
    expect(cancelarFuturasSchema.safeParse({ motivo: "ok" }).error?.issues[0].message).toBe("Informe o motivo do cancelamento (mín. 3 caracteres).");
    expect(cancelarFuturasSchema.safeParse({ motivo: "x".repeat(301) }).success).toBe(false);
    expect(cancelarFuturasSchema.safeParse({ motivo: "Cliente encerrou", apos: "2027-03-31" }).data).toEqual({ motivo: "Cliente encerrou", apos: "2027-03-31" });
    expect(cancelarFuturasSchema.safeParse({ motivo: "Cliente encerrou", apos: "31/03/2027" }).success).toBe(false);
    expect(["inativado", "rascunho", "encurtado"].map((c) => motivoSugerido(c as never, "PMOC 2027"))).toEqual([
      "Plano PMOC 2027 inativado.", "Plano PMOC 2027 voltou para rascunho.", "Vigência do plano PMOC 2027 encurtada.",
    ]);
  });
});

describe("plano expirado: envia, com 'Vigência encerrada'", () => {
  const AGORA = new Date("2026-11-29T15:00:00.000Z");
  it("só o PUBLICADO que já passou da expiração (o dia da expiração ainda vale); rascunho não", () => {
    expect(vigenciaEncerradaEm({ status: "PUBLICADO", dataInicio: "2025-12-01", dataExpiracao: "2026-11-20" }, AGORA)).toBe("20/11/2026");
    expect(vigenciaEncerradaEm({ status: "PUBLICADO", dataInicio: "2025-12-01", dataExpiracao: "2026-11-29" }, AGORA)).toBeNull();
    expect(vigenciaEncerradaEm({ status: "RASCUNHO", dataInicio: "2025-12-01", dataExpiracao: "2026-11-20" }, AGORA)).toBeNull();
  });
  it("a mensagem ao cliente diz, em letras grandes, que a vigência acabou; sem isso, a de sempre", () => {
    const base = { contato: "Maria Lima", nomePmoc: "PMOC 2026", empresa: "Ventura (fictícia)", url: "https://x/rel", vigencia: "01/12/2025 a 20/11/2026" };
    expect(mensagemEnvio({ ...base, encerradaEm: "20/11/2026" })).toBe(
      "Prezado(a) Maria,\n\nSegue o documento do PMOC 2026 (vigência: 01/12/2025 a 20/11/2026):\nhttps://x/rel\n\nVIGÊNCIA ENCERRADA em 20/11/2026: este plano não está mais em vigor.\n\nAtenciosamente,\nVentura (fictícia)");
    expect(mensagemEnvio(base)).not.toMatch(/ENCERRADA/);
  });
});

describe("os esquemas: ausente mantém, vazio limpa, os dois juntos não", () => {
  const plano = { nome: "PMOC 2027", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-12-01", dataExpiracao: "2027-11-30" };
  it("plano: técnico OU equipe padrão; o erro cai no campo 'Quem executa'", () => {
    const dois = pmocSchema.safeParse({ ...plano, tecnicoPadraoId: "t", equipePadraoId: "e" });
    expect(dois.success).toBe(false);
    expect(dois.error!.issues.map((i) => [i.path.join("."), i.message])).toEqual([["executorPadrao", "Escolha um técnico OU uma equipe, não os dois."]]);
    const ausente = pmocSchema.parse(plano);
    expect([ausente.tecnicoPadraoId, ausente.equipePadraoId, ausente.contratoId]).toEqual([undefined, undefined, undefined]);
    const vazio = pmocSchema.parse({ ...plano, tecnicoPadraoId: "", equipePadraoId: null, contratoId: "" });
    expect([vazio.tecnicoPadraoId, vazio.equipePadraoId, vazio.contratoId]).toEqual([null, null, null]);
  });
  it("o que grava: ausente não mexe; o executor vai em par (trocar o técnico por equipe limpa o técnico)", () => {
    expect(dadosB1({})).toEqual({});
    expect(dadosB1({ equipePadraoId: "e" })).toEqual({ tecnicoPadraoId: null, equipePadraoId: "e" });
    expect(dadosB1({ tecnicoPadraoId: null, equipePadraoId: null, contratoId: "k1" })).toEqual({ tecnicoPadraoId: null, equipePadraoId: null, contratoId: "k1" });
    expect(dadosB1({ contratoId: null })).toEqual({ contratoId: null });
  });
  it("item do cronograma: o executor próprio também é um OU outro (erro no campo 'Quem executa')", () => {
    const item = { tipoOsId: "to1", dataInicio: "2026-12-01", intervaloMeses: 1, diaExecucao: 10 };
    const r = itemCronogramaSchema.safeParse({ ...item, tecnicoId: "t", equipeId: "e" });
    expect(r.error!.issues.map((i) => [i.path.join("."), i.message])).toEqual([["executor", "Escolha um técnico OU uma equipe, não os dois."]]);
    expect(itemCronogramaSchema.parse(item).tecnicoId).toBeUndefined();
    expect(itemCronogramaSchema.parse({ ...item, tecnicoId: "" }).tecnicoId).toBeNull();
  });
});

describe("o campo 'Quem executa' e a ficha do contrato", () => {
  it("o valor do campo: t:/e:/vazio, nos dois sentidos", () => {
    expect([codificarExecutor({ tecnicoId: "t1" }), codificarExecutor({ equipeId: "e1" }), codificarExecutor({}), codificarExecutor({ tecnicoId: null, equipeId: null })]).toEqual(["t:t1", "e:e1", "", ""]);
    expect([decodificarExecutor("t:t1"), decodificarExecutor("e:e1"), decodificarExecutor("")]).toEqual([
      { tecnicoId: "t1", equipeId: null }, { tecnicoId: null, equipeId: "e1" }, { tecnicoId: null, equipeId: null },
    ]);
  });
  it("a ficha do contrato mostra o(s) plano(s) ligado(s), com link e vigência; sem plano, nada", () => {
    const html = renderToStaticMarkup(createElement(PlanosDoContrato, { planos: [{ id: "p1", nome: "PMOC 2027 — Clínica", dataInicio: "2026-12-01", dataExpiracao: "2027-11-30" }] }));
    expect(semTags(html)).toBe("PMOC: PMOC 2027 — Clínica (01/12/2026 – 30/11/2027)");
    expect(html).toContain('href="/pmoc/p1"');
    expect(renderToStaticMarkup(createElement(PlanosDoContrato, { planos: [] }))).toBe("");
  });
});
