/**
 * Agendador de relatórios — a regra pura: o que entra no cadastro, o período de cada envio (o que acabou de fechar),
 * o dia em que sai, a DRE como tabela, a lista do e-mail (escapada), a permissão igual à da página Relatórios, o
 * modelo de e-mail e a rotina diária liberada no middleware e no vercel.json.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  LIMITE_ANEXOS_BYTES, RELATORIOS_AGENDAVEIS, chaveAutomatica, lerAgendamento, listaDoEmail, periodoDoEnvio, proximoEnvio, saiNoDia,
  situacaoDosEnvios, tabelaDre, textoFrequencia, HORA_DA_ROTINA_UTC, MAX_MENSAGEM, itensDoAgendamento, mensagemDoEmail, proximaRotina,
} from "@/lib/relatorios/agendador";
import { PERIODOS_ENVIO, TIPOS_PERIODO, diasDoPeriodo, paramsDoPeriodo, periodoDoConjunto, periodosDoTipo } from "@/lib/relatorios/agendador-periodos";
import { temGerador } from "@/lib/relatorios/geradores";
import { catalogoRelatorios, modulosDoCatalogo, podeAbrirRelatorio, relatoriosVisiveis } from "@/lib/financeiro/relatorios";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";
import { TEMPLATES_PADRAO, VARIAVEIS_DISPONIVEIS, VARIAVEIS_HTML } from "@/lib/email-templates";
import type { Dre } from "@/lib/financeiro/dre";

const RAIZ = path.resolve(__dirname, "../..");
const todos = () => true;

describe("cadastro", () => {
  const ok = { nome: "  Fechamento   do mês ", relatorios: ["margem", "dre", "dre"], formato: "XLSX", frequencia: "SEMANAL", diaSemana: 1, diaMes: 9, destinatarios: ["A@B.exemplo", " a@b.exemplo ", "c@d.exemplo"] };

  it("normaliza: nome sem espaços sobrando, relatórios sem repetir na ordem do catálogo, e-mails em minúsculas e únicos; dia só da frequência", () => {
    const r = lerAgendamento(ok, todos);
    expect(r).toEqual({ ok: true, dados: { nome: "Fechamento do mês", itens: [{ relatorio: "dre", periodo: "semana-anterior" }, { relatorio: "margem", periodo: "semana-anterior" }], formato: "XLSX", frequencia: "SEMANAL", intervalo: 1, diaSemana: 1, diasSemana: [1], diaMes: null, modoMes: null, semanaMes: null, mesAno: null, inicio: null, mensagem: null, destinatarios: ["a@b.exemplo", "c@d.exemplo"] } });
  });

  it("recusa com a mensagem por campo", () => {
    const r = lerAgendamento({ relatorios: ["nao-existe"], frequencia: "MENSAL", diaMes: 32, destinatarios: [] }, todos);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.campos).toEqual({ nome: "Dê um nome ao agendamento.", relatorios: "Escolha ao menos um relatório.", diaMes: "Escolha um dia de 1 a 31.", destinatarios: "Informe ao menos um e-mail." });
    const s = lerAgendamento({ ...ok, frequencia: "QUINZENAL" }, todos);
    expect(!s.ok && s.campos.frequencia).toBe("Escolha a frequência.");
    const t = lerAgendamento({ ...ok, destinatarios: ["ok@x.exemplo", "nao é email"] }, todos);
    expect(!t.ok && t.campos.destinatarios).toBe("E-mail inválido: nao é email");
  });

  it("o relatório que a pessoa não abre não entra; formato desconhecido vira PDF", () => {
    const r = lerAgendamento(ok, (id) => id !== "margem");
    expect(!r.ok && r.campos.relatorios).toBe("Há relatório fora das permissões do usuário.");
    const p = lerAgendamento({ ...ok, formato: "DOCX" }, todos);
    expect(p.ok && p.dados.formato).toBe("PDF");
  });
});

describe("quando sai e o que leva", () => {
  it("diária: o dia anterior, todo dia", () => {
    expect(periodoDoEnvio("DIARIA", "2026-03-01")).toEqual({ de: "2026-02-28", ate: "2026-02-28", mes: null, rotulo: "28/02/2026", chave: "2026-02-28" });
    expect(saiNoDia({ frequencia: "DIARIA", diaSemana: null, diaMes: null }, "2026-12-25")).toBe(true);
  });

  it("semanal: a semana anterior, de segunda a domingo, qualquer que seja o dia do envio", () => {
    const p = { de: "2026-12-14", ate: "2026-12-20", mes: null, rotulo: "14/12/2026 a 20/12/2026", chave: "2026-12-14-a-2026-12-20" };
    expect(periodoDoEnvio("SEMANAL", "2026-12-21")).toEqual(p); // segunda
    expect(periodoDoEnvio("SEMANAL", "2026-12-26")).toEqual(p); // sábado
    expect(periodoDoEnvio("SEMANAL", "2026-12-27").de).toBe("2026-12-14"); // domingo ainda é a semana do dia 21
    const seg = { frequencia: "SEMANAL", diaSemana: 1, diaMes: null };
    expect(saiNoDia(seg, "2026-12-21")).toBe(true);
    expect(saiNoDia(seg, "2026-12-22")).toBe(false);
  });

  it("mensal: o mês anterior (janeiro leva dezembro do ano anterior), no dia escolhido", () => {
    expect(periodoDoEnvio("MENSAL", "2027-01-05")).toEqual({ de: "2026-12-01", ate: "2026-12-31", mes: "2026-12", rotulo: "Dezembro de 2026", chave: "2026-12" });
    expect(periodoDoEnvio("MENSAL", "2028-03-01").ate).toBe("2028-02-29");
    const dia5 = { frequencia: "MENSAL", diaSemana: null, diaMes: 5 };
    expect(saiNoDia(dia5, "2027-01-05")).toBe(true);
    expect(saiNoDia(dia5, "2027-01-06")).toBe(false);
  });

  it("o próximo envio: hoje se ainda não saiu; senão o próximo dia que bate", () => {
    const seg = { frequencia: "SEMANAL", diaSemana: 1, diaMes: null };
    expect(proximoEnvio(seg, "2026-12-21", false)).toBe("2026-12-21");
    expect(proximoEnvio(seg, "2026-12-21", true)).toBe("2026-12-28");
    expect(proximoEnvio({ frequencia: "MENSAL", diaSemana: null, diaMes: 28 }, "2027-02-28", true)).toBe("2027-03-28");
    expect(proximoEnvio({ frequencia: "DIARIA", diaSemana: null, diaMes: null }, "2026-12-31", true)).toBe("2027-01-01");
  });

  it("os textos da tela", () => {
    expect(textoFrequencia({ frequencia: "DIARIA", diaSemana: null, diaMes: null })).toBe("Todo dia");
    expect(textoFrequencia({ frequencia: "SEMANAL", diaSemana: 1, diaMes: null })).toBe("Toda segunda-feira");
    expect(textoFrequencia({ frequencia: "SEMANAL", diaSemana: 6, diaMes: null })).toBe("Todo sábado");
    expect(textoFrequencia({ frequencia: "MENSAL", diaSemana: null, diaMes: 5 })).toBe("Todo mês, no dia 5");
    expect(chaveAutomatica("a1", "2026-12-01")).toBe("a1:2026-12-01");
    expect([situacaoDosEnvios(2, 2), situacaoDosEnvios(1, 2), situacaoDosEnvios(0, 2)]).toEqual(["ENVIADO", "PARCIAL", "FALHOU"]);
    expect(LIMITE_ANEXOS_BYTES).toBe(10 * 1024 * 1024);
  });
});

describe("período de cada relatório", () => {
  const HOJE = "2026-12-23"; // quarta-feira
  it("17 opções em 6 tipos, cada uma com os dias contados a partir do envio", () => {
    expect(PERIODOS_ENVIO).toHaveLength(17);
    expect(TIPOS_PERIODO.flatMap((t) => periodosDoTipo(t)).map((p) => p.id)).toEqual(PERIODOS_ENVIO.map((p) => p.id));
    const dias = Object.fromEntries(PERIODOS_ENVIO.map((p) => { const d = diasDoPeriodo(p.id, HOJE); return [p.id, `${d.de} ${d.ate}`]; }));
    expect(dias).toEqual({
      "dia-anterior": "2026-12-22 2026-12-22", "dia-atual": "2026-12-23 2026-12-23", "dia-proximo": "2026-12-24 2026-12-24",
      "semana-anterior": "2026-12-14 2026-12-20", "semana-atual": "2026-12-21 2026-12-27", "semana-proxima": "2026-12-28 2027-01-03",
      "mes-anterior": "2026-11-01 2026-11-30", "mes-atual": "2026-12-01 2026-12-31", "mes-proximo": "2027-01-01 2027-01-31",
      "trimestre-anterior": "2026-07-01 2026-09-30", "trimestre-atual": "2026-10-01 2026-12-31",
      "ano-anterior": "2025-01-01 2025-12-31", "ano-atual": "2026-01-01 2026-12-31",
      "ultimos-7": "2026-12-17 2026-12-23", "ultimos-30": "2026-11-24 2026-12-23", "proximos-7": "2026-12-23 2026-12-29", "proximos-30": "2026-12-23 2027-01-21",
    });
    expect(diasDoPeriodo("trimestre-anterior", "2027-02-10")).toMatchObject({ rotulo: "4º trimestre de 2026", chave: "2026-4-trimestre" });
  });

  it("os parâmetros de cada tela: o mês, o ano, os dias ou de janeiro até o mês do fim", () => {
    const mes = diasDoPeriodo("mes-anterior", HOJE), ano = diasDoPeriodo("ano-anterior", HOJE), prox = diasDoPeriodo("proximos-30", HOJE);
    expect([paramsDoPeriodo("periodo", mes), paramsDoPeriodo("periodo", ano), paramsDoPeriodo("periodo", prox)])
      .toEqual([{ mes: "2026-11" }, { periodo: "ano", ref: "2025-01-01" }, { de: "2026-12-23", ate: "2027-01-21" }]);
    expect([paramsDoPeriodo("mes", prox), paramsDoPeriodo("ano", mes), paramsDoPeriodo("mesOuAno", mes), paramsDoPeriodo("mesOuAno", ano), paramsDoPeriodo("dia", mes)])
      .toEqual([{ mes: "2027-01" }, { ano: "2026" }, { ano: "2026", mes: "11" }, { ano: "2025" }, {}]);
    expect(paramsDoPeriodo("acumulado", diasDoPeriodo("mes-anterior", "2026-04-10"))).toEqual({ ano: "2026", meses: "01,02,03" });
  });

  it("o assunto leva o período comum ou, com períodos diferentes, do primeiro ao último dia", () => {
    const m = diasDoPeriodo("mes-anterior", HOJE);
    expect(periodoDoConjunto([m, m])).toEqual(m);
    expect(periodoDoConjunto([m, diasDoPeriodo("proximos-7", HOJE)]).rotulo).toBe("01/11/2026 a 29/12/2026");
  });

  it("o mesmo relatório entra com dois períodos; repetido não; período desconhecido recusa; o personalizado vai no fim", () => {
    const corpo = (itens: unknown[]) => ({ nome: "x", itens, frequencia: "DIARIA", destinatarios: ["a@b.exemplo"] });
    const r = lerAgendamento(corpo([
      { relatorio: "personalizado:p1", periodo: "mes-atual" }, { relatorio: "margem", periodo: "mes-atual" }, { relatorio: "margem", periodo: "proximos-30" },
      { relatorio: "margem", periodo: "mes-atual" }, { relatorio: "dre", periodo: "ano-atual" },
    ]), todos);
    expect(r.ok && r.dados.itens).toEqual([
      { relatorio: "dre", periodo: "ano-atual" }, { relatorio: "margem", periodo: "mes-atual" }, { relatorio: "margem", periodo: "proximos-30" }, { relatorio: "personalizado:p1", periodo: "mes-atual" },
    ]);
    const ruim = lerAgendamento(corpo([{ relatorio: "dre", periodo: "seculo" }]), todos);
    expect(!ruim.ok && ruim.campos.relatorios).toBe("Escolha o período de cada relatório.");
    const grande = lerAgendamento({ ...corpo([{ relatorio: "dre", periodo: "ano-atual" }]), mensagem: "a".repeat(MAX_MENSAGEM + 1) }, todos);
    expect(!grande.ok && Object.keys(grande.campos)).toEqual(["mensagem"]);
  });

  it("o agendamento de antes, sem itens, leva o período da frequência", () => {
    expect(itensDoAgendamento({ itens: null, relatorios: ["dre"], frequencia: "MENSAL" })).toEqual([{ relatorio: "dre", periodo: "mes-anterior" }]);
    expect(itensDoAgendamento({ relatorios: ["dre"], frequencia: "SEMANAL" })).toEqual([{ relatorio: "dre", periodo: "semana-anterior" }]);
    expect(itensDoAgendamento({ itens: [{ relatorio: "dre", periodo: "ano-atual" }, { relatorio: 3 }], relatorios: ["dre"], frequencia: "MENSAL" })).toEqual([{ relatorio: "dre", periodo: "ano-atual" }]);
  });

  it("os nomes e os grupos são os do catálogo, e cada um tem como ser gerado", () => {
    const catalogo = new Map(catalogoRelatorios(2026).flatMap((g) => g.relatorios.map((r) => [r.id, `${g.nome} › ${r.nome}`])));
    for (const r of RELATORIOS_AGENDAVEIS) {
      // O agendamento gravado como "baixas" envia os dois lados, cada um numa tabela; no catálogo são dois relatórios
      expect(`${r.grupo} › ${r.nome}`).toBe(r.id === "baixas" ? "Análise financeira › Análise de recebimentos e pagamentos" : catalogo.get(r.id));
      expect(temGerador(r.id) || ["dre", "visao-de-caixa", "relacao-contas"].includes(r.id), r.id).toBe(true);
    }
  });
});

describe("recorrência", () => {
  const base = { diaSemana: null, diaMes: null };
  const dias = (q: Parameters<typeof saiNoDia>[0], de: string, n: number) => {
    const out: string[] = [];
    for (let dia = de, i = 0; i < n; i++) { const p = proximoEnvio(q, dia, i > 0); if (!p) break; out.push(p); dia = p; }
    return out;
  };

  it("a cada N dias e semanas, com vários dias, contado do primeiro envio", () => {
    expect(dias({ ...base, frequencia: "DIARIA", intervalo: 3, inicio: "2026-12-30" }, "2026-12-23", 3)).toEqual(["2026-12-30", "2027-01-02", "2027-01-05"]);
    const q = { ...base, frequencia: "SEMANAL", intervalo: 2, diasSemana: [5, 1], inicio: "2026-12-23" }; // quarta: a sexta 25 é o primeiro
    expect(dias(q, "2026-12-23", 4)).toEqual(["2026-12-25", "2027-01-04", "2027-01-08", "2027-01-18"]);
    expect(textoFrequencia(q)).toBe("A cada 2 semanas, segunda-feira e sexta-feira");
  });

  it("o dia 31 cai no último dia do mês mais curto; a cada 2 meses conta do primeiro envio, não do início", () => {
    expect(dias({ ...base, frequencia: "MENSAL", diaMes: 31 }, "2027-01-31", 4)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(dias({ ...base, frequencia: "MENSAL", diaMes: 5, intervalo: 2, inicio: "2026-12-23" }, "2026-12-23", 2)).toEqual(["2027-01-05", "2027-03-05"]);
  });

  it("a primeira e a última semana do mês", () => {
    const q = (semanaMes: number, diaSemana: number) => ({ frequencia: "MENSAL", diaMes: null, modoMes: "SEMANA", semanaMes, diaSemana });
    expect(dias(q(1, 1), "2026-12-23", 2)).toEqual(["2027-01-04", "2027-02-01"]);
    expect(dias(q(5, 5), "2026-12-23", 2)).toEqual(["2026-12-25", "2027-01-29"]);
    expect([textoFrequencia(q(1, 1)), textoFrequencia(q(5, 6))]).toEqual(["Todo mês, na primeira segunda-feira", "Todo mês, no último sábado"]);
  });

  it("todo ano e a cada 2 anos; 29 de fevereiro vira 28 no ano comum", () => {
    const q = { ...base, frequencia: "ANUAL", diaMes: 29, mesAno: 2 };
    expect(dias(q, "2026-12-23", 2)).toEqual(["2027-02-28", "2028-02-29"]);
    expect(dias({ ...q, intervalo: 2, inicio: "2026-12-23" }, "2026-12-23", 2)).toEqual(["2027-02-28", "2029-02-28"]);
    expect(textoFrequencia({ ...q, diaMes: 5, mesAno: 3 })).toBe("Todo ano, no dia 5 de março");
  });

  it("recusa intervalo, dias, semana e mês inválidos; sem início, o intervalo conta de hoje", () => {
    const l = (o: object) => { const r = lerAgendamento({ nome: "x", relatorios: ["dre"], destinatarios: ["a@b.exemplo"], ...o }, todos, "2026-12-23"); return r.ok ? r.dados : r.campos; };
    expect(l({ frequencia: "DIARIA", intervalo: 0 })).toEqual({ intervalo: "Informe um número de 1 a 90." });
    expect(l({ frequencia: "SEMANAL", diasSemana: [] })).toEqual({ diasSemana: "Escolha ao menos um dia da semana." });
    expect(l({ frequencia: "ANUAL", modoMes: "SEMANA", semanaMes: 6, diaSemana: 1, mesAno: 13 })).toEqual({ semanaMes: "Escolha a semana e o dia da semana.", mesAno: "Escolha o mês." });
    expect(l({ frequencia: "DIARIA", inicio: "2026-02-30" })).toEqual({ inicio: "Data inválida. Confira o dia, o mês e o ano." });
    expect(l({ frequencia: "DIARIA", intervalo: 2 })).toMatchObject({ intervalo: 2, inicio: "2026-12-23" });
  });

  it("a hora da rotina é a do vercel.json; salvo depois dela, o primeiro envio é amanhã", () => {
    const { crons } = JSON.parse(readFileSync(path.join(RAIZ, "vercel.json"), "utf8")) as { crons: { path: string; schedule: string }[] };
    expect(crons.find((c) => c.path === "/api/cron/relatorios-agendados")!.schedule).toBe(`${HORA_DA_ROTINA_UTC.minuto} ${HORA_DA_ROTINA_UTC.hora} * * *`);
    expect(proximaRotina(new Date("2026-12-23T08:00:00Z"), "2026-12-23")).toBe("2026-12-23");
    expect(proximaRotina(new Date("2026-12-23T14:00:00Z"), "2026-12-23")).toBe("2026-12-24");
    expect(proximaRotina(new Date("2026-12-24T01:00:00Z"), "2026-12-23")).toBe("2026-12-24"); // 22h de Brasília
  });
});

describe("a DRE como tabela", () => {
  const v = (...n: number[]) => [...n, ...Array(13 - n.length).fill(0)];
  const dre: Dre = {
    ano: 2026, quantidade: 3, receitaBruta: v(100, 200, 300),
    linhas: [
      { tipo: "secao", secao: { id: "s", rotulo: "Receita bruta", secao: "RECEITA_BRUTA" as any, valores: v(100, 200, 300), grupos: [
        { id: "g", rotulo: "Serviços", valores: v(100, 200, 300), categorias: [{ id: "c", rotulo: "Manutenção", valores: v(100, 200, 300) }, { id: "z", rotulo: "Zerada", valores: v(0, 0, 0, 50) }] },
        { id: "g2", rotulo: "Só em abril", valores: v(0, 0, 0, 80), categorias: [] },
      ] } },
      { tipo: "resultado", resultado: "LUCRO" as any, id: "r", rotulo: "Resultado", valores: v(100, 200, 300) },
    ],
  };

  it("de janeiro até o mês do fim do período, com o acumulado; o que não tem valor nesses meses não entra", () => {
    const t = tabelaDre(dre, "competencia", "2026-03-31");
    expect(t.arquivo).toBe("dre-2026-03");
    expect(t.filtros).toEqual(["Período: Janeiro a março de 2026", "Pela competência"]);
    expect(t.secoes[0].colunas.map((c) => c.titulo)).toEqual(["Descrição", "Jan/2026", "Fev/2026", "Mar/2026", "Acumulado"]);
    expect(t.secoes[0].linhas.map((l) => l.celulas)).toEqual([
      ["Receita bruta", 100, 200, 300, 600], ["Serviços", 100, 200, 300, 600], ["Manutenção", 100, 200, 300, 600], ["Resultado", 100, 200, 300, 600],
    ]);
    expect(tabelaDre(dre, "caixa", "2026-01-31")).toMatchObject({ titulo: "Visão de caixa", arquivo: "visao-de-caixa-2026-01", filtros: ["Período: Janeiro de 2026", "Pelo que entrou e saiu das contas"] });
    expect(tabelaDre({ ...dre, quantidade: 0 }, "competencia", "2026-03-31").secoes[0].linhas).toEqual([]);
  });
});

describe("e-mail e permissão", () => {
  it("a lista do e-mail escapa o nome do arquivo e diz o que ficou de fora", () => {
    expect(listaDoEmail(["dre-2026-11.pdf", "<b>.pdf"], [])).toBe("<ul><li>dre-2026-11.pdf</li><li>&lt;b&gt;.pdf</li></ul>");
    expect(listaDoEmail(["a.pdf"], ["DRE: sem acesso"])).toContain("<p>Ficou de fora:</p><ul><li>DRE: sem acesso</li></ul>");
  });

  it("a mensagem de quem agendou entra escapada, em parágrafos", () => {
    expect(mensagemDoEmail("Bom dia.\nSegue o fechamento.\n\n<b>Dúvidas</b> no ramal 20.")).toBe("<p>Bom dia.<br>Segue o fechamento.</p><p>&lt;b&gt;Dúvidas&lt;/b&gt; no ramal 20.</p>");
    expect(mensagemDoEmail(null)).toBe("");
  });

  it("o modelo RELATORIO_AGENDADO: as variáveis no editor; a lista (mensagem_relatorio) é a única que entra como HTML", () => {
    const t = TEMPLATES_PADRAO.find((x) => x.tipo === "RELATORIO_AGENDADO")!;
    expect(t.assunto).toBe("{{agendamento_nome}} · {{periodo}} · {{empresa_nome}}");
    expect(t.corpo).toContain("{{mensagem_relatorio}}");
    for (const v of ["agendamento_nome", "mensagem_relatorio", "periodo", "empresa_nome"]) expect(VARIAVEIS_DISPONIVEIS).toContain(v);
    expect(VARIAVEIS_HTML.has("mensagem_relatorio")).toBe(true);
    expect(VARIAVEIS_HTML.has("agendamento_nome")).toBe(false);
  });

  it("todo relatório agendável é do catálogo, e podeAbrirRelatorio dá o mesmo que a página Relatórios", () => {
    const ids = catalogoRelatorios(2026).flatMap((g) => g.relatorios.map((r) => r.id));
    for (const r of RELATORIOS_AGENDAVEIS) expect(ids).toContain(r.id);
    const perfis = [
      { permissoes: PRESETS.ADMINISTRADOR, role: "ADMIN" },
      { permissoes: PRESETS.CONTADOR },
      { permissoes: montarPermissoes({ financeiro: ["contasReceber"] }) },
      { permissoes: montarPermissoes({ financeiro: ["visualizar"] }) },
      { permissoes: montarPermissoes({}) },
    ];
    for (const u of perfis) for (const ligado of [todos, (m: string) => m !== "financeiro"]) {
      const naPagina = new Set(relatoriosVisiveis(2026, u, ligado).flatMap((g) => g.relatorios.map((r) => r.id)));
      for (const id of ids) {
        if (id !== "baixas") expect(podeAbrirRelatorio(id, u, ligado), `${id}`).toBe(naPagina.has(id));
        // Quem só vê o pagar tem a Análise de pagamentos na lista e continua abrindo o que gravou antes, com o lado dele
        else expect(podeAbrirRelatorio(id, u, ligado)).toBe(naPagina.has("baixas") || naPagina.has("baixas-pagar"));
      }
    }
    expect(podeAbrirRelatorio("nao-existe", { permissoes: PRESETS.ADMINISTRADOR, role: "ADMIN" }, todos)).toBe(false);
  });
});

describe("os módulos consultados", () => {
  // Um módulo fora da consulta vira undefined, e `!== false` o trataria como ligado
  it("a consulta traz todo módulo que o catálogo exige, tirado do próprio catálogo", () => {
    expect(modulosDoCatalogo().sort()).toEqual(["contratos", "estoque", "financeiro", "fiscal", "folha", "orcamentos", "relatorios"]);
    const src = readFileSync(path.join(RAIZ, "lib/relatorios/agendador-server.ts"), "utf8");
    expect(src).toMatch(/mapaDeModulos\(empresaId, modulosDoCatalogo\(\)\)/);
    expect(src).not.toMatch(/const MODULOS = \[/);
  });

  it("com o módulo desligado na consulta, o relatório dele não abre", () => {
    const mapa = Object.fromEntries(modulosDoCatalogo().map((m) => [m, m !== "orcamentos" && m !== "fiscal"]));
    const ligado = (m: string) => mapa[m] !== false;
    const admin = { permissoes: {}, role: "ADMIN" };
    expect(podeAbrirRelatorio("situacao-orcamentos", admin, ligado)).toBe(false);
    expect(podeAbrirRelatorio("impostos-notas", admin, ligado)).toBe(false);
    expect(podeAbrirRelatorio("dre", admin, ligado)).toBe(true);
  });
});

describe("rotina diária", () => {
  it("no vercel.json (de manhã cedo em Brasília) e liberada no middleware; a rota confere o segredo", () => {
    const vercel = JSON.parse(readFileSync(path.join(RAIZ, "vercel.json"), "utf8"));
    expect(vercel.crons).toContainEqual({ path: "/api/cron/relatorios-agendados", schedule: "51 9 * * *" });
    expect(readFileSync(path.join(RAIZ, "middleware.ts"), "utf8")).toContain('"/api/cron/relatorios-agendados"');
    expect(readFileSync(path.join(RAIZ, "app/api/cron/relatorios-agendados/route.ts"), "utf8")).toContain("segredoDoCronConfere(");
  });
});
