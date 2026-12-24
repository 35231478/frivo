/**
 * FR 4 (decisão do Edione, 18/12): a "Frequência" do modelo de checklist de veículo vale de verdade.
 *  - o período de cada frequência (diário, semanal de domingo a sábado, quinzenal 1–15 e 16–fim, mensal);
 *  - o app do colaborador (checklist obrigatório): nos dias marcados, cobra até o checklist do período ser feito;
 *    o "não vou usar" libera só o dia; o diário segue como antes;
 *  - o histórico do gestor não cobra o dia coberto pelo checklist do mesmo período;
 *  - "Sem checklist" (Frota) e "Checklists pendentes" (sino) usam a mesma regra (o filtro do período);
 *  - o SQL do QUINZENAL é aditivo e idempotente.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXPLICACAO_FREQUENCIA, FREQUENCIAS_CHECKLIST, checklistValeEm, fimDoPeriodo, frequenciaValida, inicioDoPeriodo, instanteInicioDoPeriodo,
  mesmoPeriodo, rotuloFrequencia, textoFrequenciaModelo, textoPrazoChecklist, whereChecklistNoPeriodo,
} from "@/lib/veiculos/frequencia-checklist";
import { feitoNoPeriodo, linhasDoHistorico, normalizarConfigDiario, porteiroAberto, type ConfigChecklistDiario, type ResumoPorteiro } from "@/lib/checklist-diario/regras";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (p: string) => fs.readFileSync(path.join(RAIZ, p), "utf8");

// 2027-06-13 é domingo (abre a semana); 2027-06-14, segunda; 2027-06-17, quinta; 2027-06-19, sábado (fecha a semana)
const SEG = "2027-06-14", QUA = "2027-06-16", QUI = "2027-06-17", SAB = "2027-06-19", DOM_ANTES = "2027-06-13", DOM = "2027-06-20", SEG_SEGUINTE = "2027-06-21";

describe("o período de cada frequência", () => {
  it("diário: o próprio dia", () => {
    expect([inicioDoPeriodo("DIARIO", QUI), fimDoPeriodo("DIARIO", QUI)]).toEqual([QUI, QUI]);
    expect(mesmoPeriodo("DIARIO", QUA, QUI)).toBe(false);
  });
  it("semanal: de domingo a sábado, como a semana do Calendário do Field e da nossa Agenda", () => {
    expect([inicioDoPeriodo("SEMANAL", QUI), fimDoPeriodo("SEMANAL", QUI)]).toEqual([DOM_ANTES, SAB]);
    expect([inicioDoPeriodo("SEMANAL", DOM_ANTES), inicioDoPeriodo("SEMANAL", SEG), inicioDoPeriodo("SEMANAL", SAB)]).toEqual([DOM_ANTES, DOM_ANTES, DOM_ANTES]);
    expect(inicioDoPeriodo("SEMANAL", DOM)).toBe(DOM); // o domingo abre a semana seguinte
    expect(mesmoPeriodo("SEMANAL", DOM_ANTES, SAB)).toBe(true);
    expect(mesmoPeriodo("SEMANAL", "2027-06-12", DOM_ANTES)).toBe(false); // sábado fecha a semana anterior
    expect(mesmoPeriodo("SEMANAL", SAB, DOM)).toBe(false);
    expect(mesmoPeriodo("SEMANAL", DOM, SEG_SEGUINTE)).toBe(true);
    // a semana que atravessa o mês e o ano (01/01/2027 é sexta)
    expect([inicioDoPeriodo("SEMANAL", "2027-01-01"), fimDoPeriodo("SEMANAL", "2026-12-28")]).toEqual(["2026-12-27", "2027-01-02"]);
  });
  it("quinzenal: dias 1 a 15 e 16 ao fim do mês (fevereiro e meses de 31 dias)", () => {
    expect([inicioDoPeriodo("QUINZENAL", "2027-06-15"), fimDoPeriodo("QUINZENAL", "2027-06-15")]).toEqual(["2027-06-01", "2027-06-15"]);
    expect([inicioDoPeriodo("QUINZENAL", "2027-06-16"), fimDoPeriodo("QUINZENAL", "2027-06-16")]).toEqual(["2027-06-16", "2027-06-30"]);
    expect(fimDoPeriodo("QUINZENAL", "2027-02-20")).toBe("2027-02-28");
    expect(fimDoPeriodo("QUINZENAL", "2028-02-20")).toBe("2028-02-29");
    expect(fimDoPeriodo("QUINZENAL", "2027-07-31")).toBe("2027-07-31");
    expect(mesmoPeriodo("QUINZENAL", "2027-06-15", "2027-06-16")).toBe(false);
  });
  it("mensal: o mês", () => {
    expect([inicioDoPeriodo("MENSAL", QUI), fimDoPeriodo("MENSAL", QUI)]).toEqual(["2027-06-01", "2027-06-30"]);
    expect(mesmoPeriodo("MENSAL", "2027-06-01", "2027-06-30")).toBe(true);
    expect(mesmoPeriodo("MENSAL", "2027-05-31", "2027-06-01")).toBe(false);
  });
  it("o início do período é a meia-noite de Brasília (03:00 UTC)", () => {
    expect(instanteInicioDoPeriodo("SEMANAL", QUI).toISOString()).toBe("2027-06-13T03:00:00.000Z");
    expect(instanteInicioDoPeriodo("DIARIO", QUI).toISOString()).toBe("2027-06-17T03:00:00.000Z");
    expect(instanteInicioDoPeriodo("MENSAL", QUI).toISOString()).toBe("2027-06-01T03:00:00.000Z");
  });
  it("valor desconhecido vale diário; rótulos e explicações das quatro", () => {
    expect([frequenciaValida("X"), frequenciaValida(null), frequenciaValida("QUINZENAL")]).toEqual(["DIARIO", "DIARIO", "QUINZENAL"]);
    expect(FREQUENCIAS_CHECKLIST.map(rotuloFrequencia)).toEqual(["Diário", "Semanal", "Quinzenal", "Mensal"]);
    expect(EXPLICACAO_FREQUENCIA.SEMANAL).toBe("Um checklist por semana (domingo a sábado).");
    expect([checklistValeEm("SEMANAL", SEG, QUI), checklistValeEm("DIARIO", SEG, QUI)]).toEqual([true, false]);
  });
  it("o filtro do período: um ramo por frequência, cada um com o início do PRÓPRIO período; excluído não conta", () => {
    const w = whereChecklistNoPeriodo(QUI);
    expect(w.inativadoEm).toBeNull();
    expect(w.OR.map((o) => [o.template.frequencia, o.criadoEm.gte.toISOString()])).toEqual([
      ["DIARIO", "2027-06-17T03:00:00.000Z"], ["SEMANAL", "2027-06-13T03:00:00.000Z"],
      ["QUINZENAL", "2027-06-16T03:00:00.000Z"], ["MENSAL", "2027-06-01T03:00:00.000Z"],
    ]);
  });
});

const resumo = (extra: Partial<ResumoPorteiro> = {}): ResumoPorteiro => ({
  dias: [1, 2, 3, 4, 5], diaServidor: QUI, veiculo: { id: "v1", placa: "ABC1D23", modelo: "Strada" },
  modelo: { id: "tpl", nome: "Semanal", itens: [] }, registro: null, ...extra,
});

describe("app do colaborador: o checklist obrigatório cobra um por período", () => {
  it("diário (e a página antiga, sem frequência): cada dia pede o seu, como antes", () => {
    expect(porteiroAberto(resumo({ frequencia: "DIARIO", feitoNoPeriodo: QUA }), QUI)).toBe(true);
    expect(porteiroAberto(resumo(), QUI, [{ dia: QUA, situacao: "FEITO" }])).toBe(true);
    expect(porteiroAberto(resumo(), QUI, [QUI])).toBe(false);
  });
  it("semanal: o feito na segunda libera a semana; na segunda seguinte, cobra de novo", () => {
    const r = resumo({ frequencia: "SEMANAL", feitoNoPeriodo: SEG });
    expect(porteiroAberto(r, QUI)).toBe(false);
    expect(porteiroAberto(r, SEG_SEGUINTE)).toBe(true);
    expect(porteiroAberto(resumo({ frequencia: "SEMANAL", feitoNoPeriodo: null }), QUI)).toBe(true);
  });
  it("semanal: o feito guardado no aparelho (sem sinal) também libera a semana; o \"não vou usar\" só o dia dele", () => {
    const r = resumo({ frequencia: "SEMANAL" });
    expect(porteiroAberto(r, QUI, [{ dia: SEG, situacao: "FEITO" }])).toBe(false);
    expect(porteiroAberto(r, QUI, [{ dia: QUA, situacao: "NAO_VAI_USAR" }])).toBe(true);
    expect(porteiroAberto(r, QUA, [{ dia: QUA, situacao: "NAO_VAI_USAR" }])).toBe(false);
    expect(porteiroAberto(r, QUI, [{ dia: DOM_ANTES, situacao: "FEITO" }])).toBe(false); // o domingo já é desta semana
    expect(porteiroAberto(r, QUI, [{ dia: "2027-06-12", situacao: "FEITO" }])).toBe(true); // o sábado fechou a anterior
  });
  it("mensal e quinzenal: o feito no período libera; o do período anterior, não", () => {
    expect(porteiroAberto(resumo({ frequencia: "MENSAL", feitoNoPeriodo: "2027-06-01" }), "2027-06-30")).toBe(false);
    expect(porteiroAberto(resumo({ frequencia: "MENSAL", feitoNoPeriodo: "2027-05-31" }), "2027-06-01")).toBe(true);
    expect(porteiroAberto(resumo({ frequencia: "QUINZENAL", feitoNoPeriodo: "2027-06-15" }), "2027-06-16")).toBe(true);
    expect(porteiroAberto(resumo({ frequencia: "QUINZENAL", feitoNoPeriodo: "2027-06-16" }), "2027-06-30")).toBe(false);
  });
  it("feitoNoPeriodo: o do servidor, o registro de hoje ou o do aparelho; diário nunca", () => {
    expect(feitoNoPeriodo({ frequencia: "SEMANAL", registro: { dia: QUI, situacao: "FEITO" } }, QUI)).toBe(QUI);
    expect(feitoNoPeriodo({ frequencia: "SEMANAL", registro: { dia: QUI, situacao: "NAO_VAI_USAR" } }, QUI)).toBeNull();
    expect(feitoNoPeriodo({ frequencia: "DIARIO", feitoNoPeriodo: QUI, registro: null }, QUI)).toBeNull();
  });
  it("o app mostra até quando o checklist do período vale", () => {
    const p = ler("components/tecnico/porteiro.tsx");
    expect(p).toContain("data-porteiro-prazo");
    expect(p).toContain("textoPrazoChecklist(frequencia, dataPorExtenso(fimDoPeriodo(frequencia, porteiro.hoje)))");
    expect(textoPrazoChecklist("SEMANAL", "Domingo, 21/12")).toBe("Checklist semanal: vale até domingo, 21/12.");
    // o porteiro recebe o que está no aparelho com a situação (o feito libera o período)
    expect(p).toContain("registrosDoVeiculo(guardado?.registros ?? [], veiculoId)");
    expect(p).toContain("porteiroAberto(resumo, hoje, registros)");
  });
});

describe("histórico do gestor: o dia coberto pelo checklist do período não é cobrado", () => {
  const obrigados = [{ tecnicoId: "a", nome: "Ana", veiculo: "ABC1D23" }];
  const reg = (dia: string, situacao: "FEITO" | "NAO_VAI_USAR" = "FEITO") => ({
    id: `r-${dia}`, tecnicoId: "a", nome: "Ana", dia, situacao, comAlertas: false, veiculo: "ABC1D23", feitoEm: `${dia}T12:00:00Z`,
    enviadoOffline: false, motivo: null, checklistId: null, situacaoAnterior: null, trocadoEm: null,
  });
  const config = (frequencia: "DIARIO" | "SEMANAL"): ConfigChecklistDiario => ({ ativo: true, dias: [1, 2, 3, 4, 5], templateId: "tpl", todos: true, tecnicos: [], desde: null, frequencia });

  it("semanal: feito na quarta cobre a semana inteira; a semana seguinte volta a cobrar", () => {
    const linhas = linhasDoHistorico({ config: config("SEMANAL"), obrigados, registros: [reg(QUA)], de: SEG, ate: "2027-06-22", hoje: "2027-06-22" });
    expect(linhas.map((l) => [l.dia, l.situacao])).toEqual([["2027-06-22", "PENDENTE"], [SEG_SEGUINTE, "SEM_REGISTRO"], [QUA, "FEITO"]]);
  });
  it("semanal: o \"não vou usar\" não cobre os outros dias", () => {
    const linhas = linhasDoHistorico({ config: config("SEMANAL"), obrigados, registros: [reg(SEG, "NAO_VAI_USAR")], de: SEG, ate: "2027-06-15", hoje: "2027-06-15" });
    expect(linhas.map((l) => [l.dia, l.situacao])).toEqual([["2027-06-15", "PENDENTE"], [SEG, "NAO_VAI_USAR"]]);
  });
  it("diário: como antes, cada dia sem registro aparece", () => {
    const linhas = linhasDoHistorico({ config: config("DIARIO"), obrigados, registros: [reg(SEG)], de: SEG, ate: QUA, hoje: QUA });
    expect(linhas.map((l) => [l.dia, l.situacao])).toEqual([[QUA, "PENDENTE"], ["2027-06-15", "SEM_REGISTRO"], [SEG, "FEITO"]]);
  });
  it("a configuração lê a frequência do modelo escolhido; sem modelo, diário", () => {
    expect(normalizarConfigDiario({ checklistDiarioTemplateId: "tpl", checklistDiarioTemplate: { frequencia: "MENSAL" } }).frequencia).toBe("MENSAL");
    expect(normalizarConfigDiario({ checklistDiarioTemplateId: null, checklistDiarioTemplate: { frequencia: "MENSAL" } }).frequencia).toBe("DIARIO");
    expect(normalizarConfigDiario({ checklistDiarioTemplateId: "tpl" }).frequencia).toBe("DIARIO");
  });
});

describe("Frota e sino: a mesma regra do período", () => {
  it("\"Sem checklist\" (lista) e \"Checklists pendentes\" (sino) usam o filtro do período", () => {
    expect(ler("lib/veiculo-listagem.ts")).toMatch(/checklists: \{ none: whereChecklistNoPeriodo\(chaveDiaBR\(agora\)\) \}/);
    expect(ler("lib/veiculo-server.ts")).toMatch(/\.\.\.whereChecklistNoPeriodo\(chaveDiaBR\(agora\)\)/);
    // A lista conta pelo mesmo whereAviso; o alerta do checklist virou a avaria em aberto, que não depende do período
    expect(ler("app/(dashboard)/veiculos/page.tsx")).toContain('contar(avisoComDias("sem_checklist"))');
    const lista = ler("app/(dashboard)/veiculos/veiculos-lista-client.tsx");
    expect(lista).not.toContain("Sem checklist hoje");
    expect(lista).toContain('rotulo: "Sem checklist"');
  });
  it("o modelo oferece as quatro frequências e explica cada uma; Configurações mostra a do modelo escolhido", () => {
    const m = ler("components/config/checklist-templates-client.tsx");
    expect(m).toContain("FREQUENCIAS_CHECKLIST.map");
    expect(m).toContain("hint={EXPLICACAO_FREQUENCIA[frequenciaValida(frequencia)]}");
    const c = ler("components/config/checklist-diario-config.tsx");
    expect(c).toContain("data-diario-frequencia");
    expect(c).toContain("textoFrequenciaModelo(modeloEscolhido.frequencia)");
    expect(textoFrequenciaModelo("DIARIO")).not.toContain("o app cobra");
    expect(textoFrequenciaModelo("MENSAL")).toMatch(/^Frequência do modelo: Mensal\. .* Nos dias marcados, o app cobra até ele ser feito\. Para mudar, edite o modelo abaixo\.$/);
    expect(c).toContain("frequencia: _frequencia");
  });
  it("SQL: só ADD VALUE IF NOT EXISTS (aditivo, idempotente), na ordem do schema", () => {
    const sql = ler("prisma/sql/2027-06-17_checklist_frequencia_quinzenal.sql").split("\n").filter((l) => !l.startsWith("--")).join("\n");
    expect(sql.trim()).toBe(`ALTER TYPE "FrequenciaChecklist" ADD VALUE IF NOT EXISTS 'QUINZENAL' AFTER 'SEMANAL';`);
    expect(ler("prisma/schema.prisma")).toMatch(/enum FrequenciaChecklist \{\s+DIARIO\s+SEMANAL\s+QUINZENAL\s+MENSAL\s+\}/);
  });
});
