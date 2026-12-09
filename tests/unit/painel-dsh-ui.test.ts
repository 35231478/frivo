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
import { BlocoEquipamentos, BlocoOperacional, BlocoOsDoDia, BlocoPrazos } from "@/components/dashboard/blocos";
import { lerFiltros, montarWhere, whereMedicaoForaRecente } from "@/lib/equipamento-listagem";
import { STATUS_VENCE_HOJE } from "@/lib/prazo-helpers";
import { BLOCOS } from "@/lib/dashboard/blocos";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

describe("DSH-02: o número e o destino contam a mesma coisa", () => {
  it("Fora do esperado abre a lista de equipamentos filtrada; cada leitura abre a sua OS", () => {
    const html = renderToStaticMarkup(BlocoEquipamentos({
      d: {
        total: 10, garantiaVencendo: 0, garantiaVigente: 2, semQr: 0,
        foraDaFaixa: { equipamentos: 2, ultimas: [{ id: "r1", equipamento: "Split sala 1", item: "Sucção", valor: 40, unidade: "psi", faixa: { min: 60, max: 80 }, os: { id: "os9", numero: "OS-9" } }] },
      } as any,
    }));
    expect(html).toContain('href="/equipamentos?medicao=fora"');
    expect(html).toContain('href="/ordens/os9?aba=relatorios"');
  });

  it("Vencendo hoje abre as etapas em Vence hoje, não todas as ativas", () => {
    const html = renderToStaticMarkup(BlocoPrazos({ d: { prazosVencidos: 1, etapasVencendoHoje: 2, pedidosPendentes: null } }));
    expect(html).toContain(`href="/ordens/etapas?status=${STATUS_VENCE_HOJE}"`);
    expect(html).not.toContain("status=ATIVO");
  });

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
  it("o Operacional conta OS; o bloco por técnico conta atividades", () => {
    const op = renderToStaticMarkup(BlocoOperacional({ d: { abertas: 5, agendadasHoje: 2, atrasadas: 0, concluidasMes: 1, emAndamento: 0 } }));
    expect(op).toContain("OS com atividade hoje");
    expect(op).not.toContain("Agendadas hoje");
    const dia = renderToStaticMarkup(BlocoOsDoDia({ d: { linhas: [], outros: 0, total: 0 } }));
    expect(dia).toContain("Atividades de hoje por técnico");
    expect(BLOCOS.find((b) => b.id === "os-do-dia")!.titulo).toBe("Atividades de hoje por técnico");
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
