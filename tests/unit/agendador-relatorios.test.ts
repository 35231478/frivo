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
  situacaoDosEnvios, tabelaDre, textoDoPeriodo, textoFrequencia,
} from "@/lib/relatorios/agendador";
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
    expect(r).toEqual({ ok: true, dados: { nome: "Fechamento do mês", relatorios: ["dre", "margem"], formato: "XLSX", frequencia: "SEMANAL", diaSemana: 1, diaMes: null, destinatarios: ["a@b.exemplo", "c@d.exemplo"] } });
  });

  it("recusa com a mensagem por campo", () => {
    const r = lerAgendamento({ relatorios: ["fluxo-diario"], frequencia: "MENSAL", diaMes: 29, destinatarios: [] }, todos);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.campos).toEqual({ nome: "Dê um nome ao agendamento.", relatorios: "Escolha ao menos um relatório.", diaMes: "Escolha um dia de 1 a 28.", destinatarios: "Informe ao menos um e-mail." });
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
    expect(textoDoPeriodo("MENSAL")).toBe("o mês anterior");
    expect(chaveAutomatica("a1", "2026-12-01")).toBe("a1:2026-12-01");
    expect([situacaoDosEnvios(2, 2), situacaoDosEnvios(1, 2), situacaoDosEnvios(0, 2)]).toEqual(["ENVIADO", "PARCIAL", "FALHOU"]);
    expect(LIMITE_ANEXOS_BYTES).toBe(10 * 1024 * 1024);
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
      for (const id of ids) expect(podeAbrirRelatorio(id, u, ligado), `${id}`).toBe(naPagina.has(id));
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
