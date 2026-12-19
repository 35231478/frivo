/**
 * Varredura operacional, PR 5 (Painel): cada número abre a lista com o mesmo conjunto, os rótulos de "hoje" dizem o
 * que contam e as explicações fixas foram para o (i).
 *  - DSH-02: "Fora do esperado" conta equipamentos e abre a lista de equipamentos com o filtro de medição (antes, só
 *    a OS da última leitura); "Vencendo hoje" abre a lista de etapas em "Vence hoje" (antes, todas as ativas);
 *  - DSH-03: "OS com atividade hoje" conta OS; o bloco por técnico e a Agenda contam atividades;
 *  - DSH-07: Personalizar e o convite de avisos sem parágrafo fixo.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { SecaoAtencao, SecaoEquipe } from "@/components/dashboard/secoes";
import { lerFiltros, montarWhere, whereMedicaoForaRecente } from "@/lib/equipamento-listagem";
import { BLOCOS } from "@/lib/dashboard/blocos";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

// Os blocos Equipamentos e Etapas com prazo saíram do painel na Visão geral (18/12); os destinos deles seguem valendo
describe("DSH-02: as listas que o painel abria", () => {
  it("a lista de equipamentos lê medicao=fora e filtra pela leitura fora da faixa nos últimos 30 dias", () => {
    const f = lerFiltros({ medicao: "fora" });
    expect(f.medicaoFora).toBe(true);
    expect(lerFiltros({}).medicaoFora).toBe(false);
    const agora = new Date("2026-12-08T15:00:00Z");
    expect(whereMedicaoForaRecente(agora)).toEqual({
      checklistRespostas: { some: { foraDaFaixa: true, respondidoEm: { gte: new Date("2026-11-08T15:00:00Z") } } },
    });
    expect(JSON.stringify(montarWhere("e1", f))).toContain('"foraDaFaixa":true');
    expect(JSON.stringify(montarWhere("e1", lerFiltros({})))).not.toContain("foraDaFaixa");
  });

  it("a lista de equipamentos tem a opção no filtro, e a de etapas tem Vence hoje", () => {
    expect(fonte("app/(dashboard)/equipamentos/equipamentos-lista-client.tsx")).toMatch(/Fora do esperado \(\$\{f\.foraDaFaixaDias \?\? DIAS_FORA_DA_FAIXA\} dias\)/);
    expect(fonte("app/(dashboard)/ordens/etapas/page.tsx")).toMatch(/value: STATUS_VENCE_HOJE, label: "Vence hoje"/);
  });
});

describe("DSH-03: cada número de hoje diz o que conta", () => {
  // 18/12 (Painel operacional = o Início do Field): a faixa "Hoje" deu lugar a "Precisa da sua atenção", que conta
  // atividades atrasadas (e abre a lista de Atividades filtrada)
  it("as atrasadas contam atividades (e abrem a lista de Atividades); a Equipe hoje conta atividades", () => {
    const op = renderToStaticMarkup(SecaoAtencao({ d: { atrasadas: 2, maiorAtraso: 3, solicitacoes: 0, origem: { portal: 0, whatsapp: 0 } }, verSolicitacoes: false }));
    expect(op).toContain("Atividades atrasadas");
    expect(op).toContain('href="/atividades?atrasadas=1&amp;sort=agendamento&amp;dir=asc"');
    const equipe = renderToStaticMarkup(SecaoEquipe({ d: { linhas: [{ chave: "t1", nome: "Ana", equipe: null, concluidas: 1, total: 3, aoVivoDesde: null, atual: null }], outros: 0, total: 3 } as any }));
    expect(equipe).toContain("Equipe hoje");
    expect(equipe).toContain("1/3");
    expect(BLOCOS.find((b) => b.id === "equipe")!.descricao).toContain("atividades");
  });
});

describe("DSH-07: sem parágrafo fixo", () => {
  it("Personalizar: a explicação é o (i) e o título diz Painel", () => {
    const src = fonte("components/dashboard/personalizar-dashboard.tsx");
    expect(src).toMatch(/^const AJUDA = "/m);
    expect(src).toContain('titulo="Personalizar painel"');
    expect(src).not.toMatch(/<p className="text-sm text-ink-muted mb-3">/);
  });

  it("convite de avisos: título com o (i) e o atalho para escolher os tipos", () => {
    const src = fonte("components/push/convite-notificacoes.tsx");
    expect(src).toMatch(/^const AJUDA = "/m);
    expect(src).toContain("Escolher os tipos de aviso");
    expect(src).not.toContain("—");
  });
});
