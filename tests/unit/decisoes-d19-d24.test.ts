/**
 * Decisões D-19 a D-24 (22/12) — as regras puras e o que cada tela manda:
 *  - D-19/D-23: quem entra na troca do executor (o anterior ou ninguém; quem foi escolhido à mão fica);
 *  - D-20: a fila das visitas do técnico no dia, pela duração e dentro do expediente, passando para o próximo dia útil;
 *  - D-24: o aviso da medição de período que ainda não começou (avisa e deixa seguir);
 *  - as telas: a caixa já marcada com a quantidade, e o pedido que vai junto do salvar.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { comOExecutor, entraNaTroca } from "@/lib/executor-futuras-server";
import { enfileirarVisitas, proximoDiaUtil } from "@/lib/calendario/fila-de-visitas";
import { JORNADA_PADRAO, type Jornada } from "@/lib/atendimento/prazo";
import { avisoPeriodoFuturo } from "@/lib/projetos/medicao";
import { textoAplicarExecutor, textoCancelarFuturas, textoLevarExecutor } from "@/components/ui/caixa-os-futuras";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const h = (hh: number, mm = 0) => hh * 60 + mm;

describe("D-19 e D-23: quem recebe o novo executor", () => {
  const rita = { tecnicoId: "tRita", equipeId: null };
  const lia = { tecnicoId: "tLia", equipeId: null };
  const norte = { tecnicoId: null, equipeId: "eqNorte" };
  it("a OS com o executor anterior ou sem ninguém entra; a escolhida à mão e a que já está com o novo ficam", () => {
    expect(entraNaTroca({ tecnicoId: "tRita", equipeId: null }, rita, lia)).toBe(true);
    expect(entraNaTroca({ tecnicoId: null, equipeId: null }, rita, lia)).toBe(true);
    expect(entraNaTroca({ tecnicoId: "tBeto", equipeId: null }, rita, lia)).toBe(false);
    expect(entraNaTroca({ tecnicoId: "tLia", equipeId: null }, rita, lia)).toBe(false);
    // Equipe: a OS da equipe (com o líder respondendo) é "com a equipe", qualquer que seja o responsável
    expect(entraNaTroca({ tecnicoId: "tLia", equipeId: "eqNorte" }, norte, rita)).toBe(true);
    expect(comOExecutor({ tecnicoId: "tLia", equipeId: "eqNorte" }, lia)).toBe(false);
  });
  it("sem novo executor (voltou para ninguém), nada muda", () => {
    expect(entraNaTroca({ tecnicoId: "tRita", equipeId: null }, rita, null)).toBe(false);
  });
});

describe("D-20: a fila das visitas do técnico no dia", () => {
  const v = (chave: string, dia: string, tecnicos: string[] = ["tRita"], duracaoMin?: number) => ({ chave, dia, tecnicos, duracaoMin });
  it("12 visitas do mesmo técnico no mesmo dia: uma depois da outra, das 08:00 às 17:00; o resto vai para o próximo dia útil", () => {
    // 25/11/2026 é quarta: cabem 10 visitas de 60 min (08:00–18:00); a 11ª e a 12ª vão para quinta
    const r = enfileirarVisitas(Array.from({ length: 12 }, (_, i) => v(`l${i + 1}`, "2026-11-25")), [], JORNADA_PADRAO, h(8));
    expect([...r.values()].map((l) => [l.dia, l.inicioMin / 60, l.passou])).toEqual([
      ...Array.from({ length: 10 }, (_, i) => ["2026-11-25", 8 + i, false]),
      ["2026-11-26", 8, true], ["2026-11-26", 9, true],
    ]);
  });
  it("respeita o que o técnico já tem marcado, a duração e a hora padrão; sexta cheia passa para segunda", () => {
    const ocupado = [{ tecnicoId: "tRita", dia: "2026-11-27", inicioMin: h(9), duracaoMin: 90 }];
    const r = enfileirarVisitas([v("a", "2026-11-27", ["tRita"], 45), v("b", "2026-11-27", ["tRita"], 120)], ocupado, JORNADA_PADRAO, h(8));
    expect(r.get("a")).toEqual({ dia: "2026-11-27", inicioMin: h(8), passou: false });
    expect(r.get("b")).toEqual({ dia: "2026-11-27", inicioMin: h(10, 30), passou: false });
    const cheia = [{ tecnicoId: "tRita", dia: "2026-11-27", inicioMin: h(8), duracaoMin: 600 }];
    expect(enfileirarVisitas([v("c", "2026-11-27")], cheia, JORNADA_PADRAO, h(8)).get("c")).toEqual({ dia: "2026-11-30", inicioMin: h(8), passou: true });
  });
  it("equipe: todos os técnicos livres ao mesmo tempo; técnicos diferentes não entram na fila um do outro", () => {
    const r = enfileirarVisitas([v("a", "2026-11-25", ["tLia"]), v("b", "2026-11-25", ["tBeto"]), v("c", "2026-11-25", ["tLia", "tBeto"])], [], JORNADA_PADRAO, h(8));
    expect([r.get("a")!.inicioMin, r.get("b")!.inicioMin, r.get("c")!.inicioMin]).toEqual([h(8), h(8), h(9)]);
  });
  it("visita sem técnico fica na hora padrão; a jornada da empresa vale (sábado de expediente curto)", () => {
    expect(enfileirarVisitas([v("x", "2026-11-25", [])], [], JORNADA_PADRAO, h(8)).get("x")).toEqual({ dia: "2026-11-25", inicioMin: h(8), passou: false });
    const comSabado: Jornada = [null, { inicio: h(7), fim: h(17) }, { inicio: h(7), fim: h(17) }, { inicio: h(7), fim: h(17) }, { inicio: h(7), fim: h(17) }, { inicio: h(7), fim: h(17) }, { inicio: h(8), fim: h(10) }];
    expect(proximoDiaUtil("2026-11-27", comSabado)).toBe("2026-11-28");
    const r = enfileirarVisitas([v("s1", "2026-11-28"), v("s2", "2026-11-28"), v("s3", "2026-11-28")], [], comSabado, h(8));
    expect([...r.values()].map((l) => [l.dia, l.inicioMin / 60])).toEqual([["2026-11-28", 8], ["2026-11-28", 9], ["2026-11-30", 8]]);
  });
});

describe("D-24: medição de período futuro avisa e segue", () => {
  it("o aviso só quando o período começa depois de hoje", () => {
    expect(avisoPeriodoFuturo("2027-03-01", "2027-02-10")).toBe("O período começa em 01/03/2027, depois de hoje. Confira se o contrato prevê faturar antes.");
    expect(avisoPeriodoFuturo("2027-02-10", "2027-02-10")).toBeNull();
    expect(avisoPeriodoFuturo(null, "2027-02-10")).toBeNull();
  });
  it("aparece ao criar, no detalhe, ao aprovar e ao faturar — sem bloquear", () => {
    const tela = ler("components/projetos/projeto-medicoes.tsx");
    expect(tela.match(/<AvisoPeriodoFuturo /g)?.length).toBe(2);
    expect(tela).toContain("aviso={avisoPeriodoFuturo(m.periodoInicio, hojeISO())}");
    expect(tela).toMatch(/if \(aviso && !\(await confirmar\(\{ titulo: `Faturar/);
    // nada no servidor recusa: a rota de faturar e a de aprovar não leem o aviso
    expect(ler("lib/projetos/medicao-server.ts")).not.toContain("avisoPeriodoFuturo");
  });
});

describe("as telas: a caixa marcada com a quantidade", () => {
  it("os textos", () => {
    expect(textoLevarExecutor(1)).toBe("Levar para 1 OS futura não iniciada");
    expect(textoLevarExecutor(12)).toBe("Levar para as 12 OS futuras não iniciadas");
    expect(textoAplicarExecutor(3)).toBe("Aplicar às 3 OS futuras não iniciadas");
    expect(textoCancelarFuturas(5)).toBe("Cancelar as 5 OS futuras não iniciadas");
  });
  it("D-19: o PMOC e o item do cronograma mandam levarExecutor só com a caixa marcada", () => {
    for (const f of ["components/pmoc/pmoc-editor.tsx", "components/pmoc/pmoc-cronograma.tsx"]) {
      const s = ler(f);
      expect(s, f).toContain("useState(true)");
      expect(s, f).toContain("...(nFuturasExecutor && levarExecutor ? { levarExecutor: true } : {})");
      expect(s, f).toContain("<CaixaOsFuturas");
    }
  });
  it("D-22: cancelar e entregar a obra perguntam; Enviar o termo não (a obra só fica entregue quando o cliente assina)", () => {
    expect(ler("components/projetos/projeto-tela.tsx")).toContain('const encerra = para === "CANCELADO" || para === "ENTREGUE";');
    const entrega = ler("components/projetos/projeto-entrega.tsx");
    expect(entrega).toContain('const cancelaAoEntregar = !!nFuturas && cancelarOs && opcao !== "ENVIAR";');
    expect(entrega).toContain('{opcao && opcao !== "ENVIAR" && (');
  });
  it("D-23: a etapa manda aplicarNasFuturas só com a caixa marcada e com OS › Editar", () => {
    const s = ler("components/projetos/projeto-etapas.tsx");
    expect(s).toContain("...(nFuturas && aplicarFuturas ? { aplicarNasFuturas: true } : {})");
    expect(s).toContain('pode("ordens", "editar")');
    expect(ler("app/api/projetos/[id]/etapas/[etapaId]/route.ts")).toContain('pode(u.permissoes, "ordens", "editar", u.role)');
  });
});
