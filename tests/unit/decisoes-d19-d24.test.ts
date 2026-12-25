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
import { enfileirarVisitas, filaDaAgendaSchema, janelaDaJornada, minutosEntreLocais, proximoDiaUtil, type Janela, type LocalDaVisita } from "@/lib/calendario/fila-de-visitas";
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
  const U1 = { id: "u1" };
  const v = (chave: string, dia: string, tecnicos: string[] = ["tRita"], duracaoMin?: number, local: LocalDaVisita | null = U1) => ({ chave, dia, tecnicos, duracaoMin, local });
  const ALMOCO = { inicio: h(12), fim: h(13) };
  const lugares = (r: Map<string, { dia: string; inicioMin: number }>) => [...r.values()].map((l) => `${l.dia.slice(8)} ${String(Math.floor(l.inicioMin / 60)).padStart(2, "0")}:${String(l.inicioMin % 60).padStart(2, "0")}`);

  it("ajuste do Edione: 12 locais diferentes sem coordenada, com almoço e folga — nada de 11 visitas coladas", () => {
    // 25/11/2026 é quarta. Locais diferentes sem coordenada: 30 min de folga entre um e outro; almoço 12:00–13:00
    const r = enfileirarVisitas(Array.from({ length: 12 }, (_, i) => v(`l${i + 1}`, "2026-11-25", ["tRita"], 60, { id: `u${i + 1}` })), [], JORNADA_PADRAO, h(8), { almocoPadrao: ALMOCO, folgaMin: 30 });
    expect(lugares(r)).toEqual(["25 08:00", "25 09:30", "25 11:00", "25 13:00", "25 14:30", "25 16:00", "26 08:00", "26 09:30", "26 11:00", "26 13:00", "26 14:30", "26 16:00"]);
    expect([...r.values()].filter((l) => l.passou)).toHaveLength(6);
  });
  it("o mesmo local, uma visita depois da outra; locais com coordenadas, o deslocamento estimado; vizinhos, nada", () => {
    const r = enfileirarVisitas([v("a", "2026-11-25"), v("b", "2026-11-25"), v("c", "2026-11-25")], [], JORNADA_PADRAO, h(8), { almocoPadrao: ALMOCO });
    expect(lugares(r)).toEqual(["25 08:00", "25 09:00", "25 10:00"]);
    // ~5 km em linha reta, a 30 km/h: 10 min, arredondado para 15
    const centro = { id: "c", lat: -16.68, lng: -49.25 }, longe = { id: "l", lat: -16.725, lng: -49.25 }, vizinho = { id: "n", lat: -16.6801, lng: -49.2501 };
    expect(minutosEntreLocais(centro, longe, 30)).toBe(15);
    expect(minutosEntreLocais(centro, vizinho, 30)).toBe(0);
    expect(minutosEntreLocais(centro, { id: "s" }, 30)).toBe(30);
    expect(minutosEntreLocais(centro, centro, 30)).toBe(0);
    const d = enfileirarVisitas([v("a", "2026-11-25", ["tRita"], 60, centro), v("b", "2026-11-25", ["tRita"], 60, longe), v("c", "2026-11-25", ["tRita"], 60, vizinho)], [], JORNADA_PADRAO, h(8), { folgaMin: 30 });
    // c (vizinho do centro) volta de longe: 15 min de novo
    expect(lugares(d)).toEqual(["25 08:00", "25 09:15", "25 10:30"]);
  });
  it("a jornada do técnico: o intervalo e o fim dele; sem intervalo na ficha, o almoço padrão; dia de folga vai para o próximo útil", () => {
    // Rita: seg a sex, 07:00–16:00, intervalo 11:00–12:00 (Equipes › Colaborador)
    const faixas = [{ dias: ["SEG", "TER", "QUA", "QUI", "SEX"], entrada: "07:00", saida: "16:00", intervaloInicio: "11:00", intervaloFim: "12:00" }];
    const janelaDoTecnico = (_t: string, dia: number) => janelaDaJornada(faixas, dia, ALMOCO);
    expect(janelaDaJornada(faixas, 3, ALMOCO)).toEqual({ inicio: h(7), fim: h(16), almoco: { inicio: h(11), fim: h(12) } });
    expect(janelaDaJornada(faixas, 6, ALMOCO)).toBeNull();
    expect(janelaDaJornada([{ ...faixas[0], intervaloInicio: null, intervaloFim: null }], 3, ALMOCO)!.almoco).toEqual(ALMOCO);
    expect(janelaDaJornada([], 3, ALMOCO)).toBeUndefined();
    expect(janelaDaJornada([{ ...faixas[0], entrada: "22:00", saida: "06:00" }], 3, ALMOCO)).toBeUndefined(); // noturna: vale a da empresa
    const r = enfileirarVisitas(Array.from({ length: 4 }, (_, i) => v(`d${i}`, "2026-11-25", ["tRita"], 120)), [], JORNADA_PADRAO, h(8), { janelaDoTecnico, almocoPadrao: ALMOCO });
    expect(lugares(r)).toEqual(["25 08:00", "25 12:00", "25 14:00", "26 08:00"]);
    // O cronograma manteve o sábado; a Rita não trabalha no sábado: segunda
    const s = enfileirarVisitas([v("s", "2026-11-28")], [], JORNADA_PADRAO, h(8), { janelaDoTecnico, almocoPadrao: ALMOCO });
    expect(s.get("s")).toEqual({ dia: "2026-11-30", inicioMin: h(8), passou: true });
  });
  it("PMOC: a fila não passa do fim da vigência; o que não cabe vai para o dia útil anterior, nunca antes de hoje", () => {
    const cheio = (dia: string) => ({ tecnicoId: "tRita", dia, inicioMin: h(8), duracaoMin: 600 });
    const visita = (de: string, ate: string) => ({ ...v("p", "2026-11-30"), limites: { de, ate } }); // segunda
    const lugar = (de: string, ate: string, ocupadas: string[]) => enfileirarVisitas([visita(de, ate)], ocupadas.map(cheio), JORNADA_PADRAO, h(8), {}).get("p");
    expect(lugar("2026-11-01", "2026-12-31", ["2026-11-30"])).toMatchObject({ dia: "2026-12-01", passou: true });
    expect(lugar("2026-11-01", "2026-11-30", ["2026-11-30"])).toMatchObject({ dia: "2026-11-27", passou: true }); // pula o fim de semana
    expect(lugar("2026-11-01", "2026-12-01", ["2026-11-30", "2026-12-01", "2026-11-27"])).toMatchObject({ dia: "2026-11-26" });
    // Sem dia livre entre hoje e o fim: fica no dia do cronograma
    expect(lugar("2026-11-30", "2026-11-30", ["2026-11-30"])).toEqual({ dia: "2026-11-30", inicioMin: h(8), passou: false });
  });
  it("equipe: a janela comum (o primeiro fim manda) e o almoço de cada um", () => {
    const fichas: Record<string, Janela> = { tLia: { inicio: h(8), fim: h(17), almoco: ALMOCO }, tBeto: { inicio: h(8), fim: h(15), almoco: { inicio: h(11, 30), fim: h(12, 30) } } };
    const r = enfileirarVisitas(Array.from({ length: 6 }, (_, i) => v(`e${i}`, "2026-11-25", ["tLia", "tBeto"])), [], JORNADA_PADRAO, h(8), { janelaDoTecnico: (t) => fichas[t], almocoPadrao: ALMOCO });
    expect(lugares(r)).toEqual(["25 08:00", "25 09:00", "25 10:00", "25 13:00", "25 14:00", "26 08:00"]);
  });
  it("respeita o que o técnico já tem marcado (com o caminho até lá), a duração e a hora padrão; sexta cheia passa para segunda", () => {
    const ocupado = [{ tecnicoId: "tRita", dia: "2026-11-27", inicioMin: h(9), duracaoMin: 90, local: U1 }];
    const r = enfileirarVisitas([v("a", "2026-11-27", ["tRita"], 45), v("b", "2026-11-27", ["tRita"], 120)], ocupado, JORNADA_PADRAO, h(8));
    expect(r.get("a")).toEqual({ dia: "2026-11-27", inicioMin: h(8), passou: false });
    expect(r.get("b")).toEqual({ dia: "2026-11-27", inicioMin: h(10, 30), passou: false });
    // A visita marcada é em outro local, sem coordenada: a de 45 min não cabe antes dela (falta a folga) e vai depois
    const outro = [{ ...ocupado[0], local: { id: "u9" } }];
    expect(enfileirarVisitas([v("a", "2026-11-27", ["tRita"], 45)], outro, JORNADA_PADRAO, h(8), { folgaMin: 30 }).get("a")!.inicioMin).toBe(h(11));
    const cheia = [{ tecnicoId: "tRita", dia: "2026-11-27", inicioMin: h(8), duracaoMin: 600, local: U1 }];
    expect(enfileirarVisitas([v("c", "2026-11-27")], cheia, JORNADA_PADRAO, h(8)).get("c")).toEqual({ dia: "2026-11-30", inicioMin: h(8), passou: true });
  });
  it("técnicos diferentes não entram na fila um do outro; visita sem técnico fica na hora padrão; sábado de expediente curto", () => {
    const r = enfileirarVisitas([v("a", "2026-11-25", ["tLia"]), v("b", "2026-11-25", ["tBeto"]), v("c", "2026-11-25", ["tLia", "tBeto"])], [], JORNADA_PADRAO, h(8));
    expect([r.get("a")!.inicioMin, r.get("b")!.inicioMin, r.get("c")!.inicioMin]).toEqual([h(8), h(8), h(9)]);
    expect(enfileirarVisitas([v("x", "2026-11-25", [])], [], JORNADA_PADRAO, h(8)).get("x")).toEqual({ dia: "2026-11-25", inicioMin: h(8), passou: false });
    const comSabado: Jornada = [null, { inicio: h(7), fim: h(17) }, { inicio: h(7), fim: h(17) }, { inicio: h(7), fim: h(17) }, { inicio: h(7), fim: h(17) }, { inicio: h(7), fim: h(17) }, { inicio: h(8), fim: h(10) }];
    expect(proximoDiaUtil("2026-11-27", comSabado)).toBe("2026-11-28");
    const s = enfileirarVisitas([v("s1", "2026-11-28"), v("s2", "2026-11-28"), v("s3", "2026-11-28")], [], comSabado, h(8));
    expect([...s.values()].map((l) => [l.dia, l.inicioMin / 60])).toEqual([["2026-11-28", 8], ["2026-11-28", 9], ["2026-11-30", 8]]);
  });
  it("a configuração: folga de 0 a 240 min; almoço com os dois horários ou nenhum", () => {
    expect(filaDaAgendaSchema.safeParse({ folgaMin: 30, almocoInicio: "12:00", almocoFim: "13:00" }).success).toBe(true);
    expect(filaDaAgendaSchema.safeParse({ folgaMin: 0, almocoInicio: null, almocoFim: null }).success).toBe(true);
    expect(filaDaAgendaSchema.safeParse({ folgaMin: 300, almocoInicio: null, almocoFim: null }).success).toBe(false);
    expect(filaDaAgendaSchema.safeParse({ folgaMin: 30, almocoInicio: "12:00", almocoFim: null }).error!.issues[0].message).toBe("Informe o início e o fim do almoço, ou deixe os dois vazios.");
    expect(filaDaAgendaSchema.safeParse({ folgaMin: 30, almocoInicio: "13:00", almocoFim: "12:00" }).error!.issues[0].message).toBe("O fim do almoço vem depois do início.");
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
