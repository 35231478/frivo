/** O que sai por e-mail e nos avisos (docs/varredura/VARREDURA-SAIDAS.md). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { empresaDoEmail } from "@/lib/email-empresa";
import { TEMPLATES_PADRAO, montarEmailHtml, substituirVariaveis, substituirVariaveisHtml } from "@/lib/email-templates";
import { variaveisRecusa } from "@/lib/pedido-cliente/lembretes";
import { lembreteDoEnviado, passouIntervalo, podeLembrar } from "@/lib/orcamentos/lembretes";

const cfg = { lembreteOrcNaoRespondido: true, lembreteOrcVencendo: true, lembreteOrcVencido: true, diasLembreteOrcamento: 3, diasLembreteOrcamentoVencendo: 3, maxLembretesOrcamento: 3, pararSeVisualizado: true };
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const tarde = new Date("2026-12-22T18:00:00Z"); // 15h em Brasília

describe("lembretes de orçamento", () => {
  /** Um mês de rotinas diárias: o que sai em cada dia, como a rota faz (um por dia, até o limite) */
  const mes = (o: { validadeEm: Date | null; enviadoEm: Date }, c = cfg) => {
    const saiu: string[] = []; let lembreteEnviadoEm: Date | null = null;
    for (let d = 1; d <= 30; d++) {
      const agora = new Date(Date.UTC(2026, 10, d, 11, 12));
      const est = { ...o, lembreteEnviadoEm, totalLembretes: saiu.length, lembretesAtivos: true, visualizadoEm: null };
      const tipo = o.enviadoEm <= agora && podeLembrar(c, est, agora) ? lembreteDoEnviado(c, est, agora) : null;
      if (tipo) { saiu.push(`${d} ${tipo}`); lembreteEnviadoEm = agora; }
    }
    return saiu;
  };
  it("o mesmo assunto não sai em dias seguidos: um por intervalo, um antes da validade e um depois", () => {
    const enviadoEm = new Date("2026-11-02T13:30:00Z");
    expect(mes({ enviadoEm, validadeEm: dia("2026-11-12") })).toEqual(["5 nao_respondido", "8 nao_respondido", "9 vencendo"]);
    expect(mes({ enviadoEm, validadeEm: dia("2026-11-12") }, { ...cfg, lembreteOrcNaoRespondido: false })).toEqual(["9 vencendo", "13 vencido"]);
    expect(mes({ enviadoEm, validadeEm: null }, { ...cfg, diasLembreteOrcamento: 7 })).toEqual(["9 nao_respondido", "16 nao_respondido", "23 nao_respondido"]);
  });
  it("validade nova recomeça o aviso de validade", () => {
    const agora = new Date("2026-11-20T11:12:00Z"), base = { enviadoEm: dia("2026-11-02"), lembreteEnviadoEm: new Date("2026-11-09T11:12:00Z") };
    expect(lembreteDoEnviado(cfg, { ...base, validadeEm: dia("2026-11-22") }, agora)).toBe("vencendo");
    expect(lembreteDoEnviado(cfg, { ...base, validadeEm: dia("2026-11-10") }, agora)).toBe("vencido");
    expect(lembreteDoEnviado(cfg, { ...base, validadeEm: dia("2026-11-10"), lembreteEnviadoEm: new Date("2026-11-11T11:12:00Z") }, agora)).toBeNull();
  });
  it("aprovado sem OS: a cada prazo, contado da aprovação e do lembrete anterior", () => {
    const em = (d: number) => new Date(Date.UTC(2026, 10, d, 11, 12));
    expect([passouIntervalo(5, em(18), null, em(22)), passouIntervalo(5, em(18), null, em(23)), passouIntervalo(5, em(18), em(23), em(24)), passouIntervalo(5, em(18), em(23), em(28))]).toEqual([false, true, false, true]);
  });
  it("no dia da validade o orçamento ainda vale, a qualquer hora", () => {
    const o = { validadeEm: dia("2026-12-22"), enviadoEm: dia("2026-12-10") };
    expect(lembreteDoEnviado(cfg, o, tarde)).toBe("vencendo");
    expect(lembreteDoEnviado(cfg, o, new Date("2026-12-23T02:30:00Z"))).toBe("vencendo"); // 23h30 do dia 22
    expect(lembreteDoEnviado(cfg, o, new Date("2026-12-23T13:00:00Z"))).toBe("vencido");
  });
  it("vencido com o aviso desligado não vira 'aguarda resposta'; sem validade, conta do envio", () => {
    expect(lembreteDoEnviado({ ...cfg, lembreteOrcVencido: false }, { validadeEm: dia("2026-12-01"), enviadoEm: dia("2026-11-01") }, tarde)).toBeNull();
    expect(lembreteDoEnviado(cfg, { validadeEm: null, enviadoEm: new Date("2026-12-19T18:00:00Z") }, tarde)).toBe("nao_respondido");
    expect(lembreteDoEnviado(cfg, { validadeEm: null, enviadoEm: new Date("2026-12-21T18:00:00Z") }, tarde)).toBeNull();
  });
  it("'parar se visualizou' não cala o aviso do aprovado sem OS", () => {
    const o = { totalLembretes: 0, lembretesAtivos: true, visualizadoEm: dia("2026-12-10"), lembreteEnviadoEm: null };
    expect(podeLembrar(cfg, o, tarde)).toBe(false);
    expect(podeLembrar(cfg, o, tarde, true)).toBe(true);
  });
  it("um por dia do calendário: a rotina que roda segundos mais cedo não pula o dia", () => {
    const o = { totalLembretes: 1, lembretesAtivos: true, visualizadoEm: null, lembreteEnviadoEm: new Date("2026-12-21T18:00:05Z") };
    expect(podeLembrar(cfg, o, tarde)).toBe(true);
    expect(podeLembrar(cfg, o, new Date("2026-12-21T22:00:00Z"))).toBe(false);
    expect(podeLembrar(cfg, { ...o, totalLembretes: 3 }, tarde)).toBe(false);
  });
});

describe("avisos internos", () => {
  it("o vencimento do veículo abre a ficha (a rota /veiculos/[id] sozinha não existe)", () => {
    expect(readFileSync("lib/dashboard/visao-geral-server.ts", "utf8")).not.toMatch(/`\/veiculos\/\$\{v\.id\}`/);
  });
});

describe("modelos de e-mail", () => {
  it("nenhum modelo deixa variável crua, nem vazia nem preenchida", () => {
    for (const t of TEMPLATES_PADRAO) {
      const nomes = [...`${t.assunto}${t.corpo}`.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map((m) => m[1]);
      for (const vars of [{}, Object.fromEntries(nomes.map((n) => [n, "Ação & Cia"]))]) {
        const assunto = substituirVariaveis(t.assunto, vars);
        expect(`${assunto}${substituirVariaveisHtml(t.corpo, vars)}`, t.tipo).not.toMatch(/\{\{|\}\}|undefined|null/);
        expect(assunto, t.tipo).not.toContain("&amp;");
      }
    }
  });
  it("o motivo da recusa é escapado uma vez só", () => {
    const v = variaveisRecusa({ contatoNome: null, clienteNome: "P", numero: "1", motivo: "Peças & <frete>", itens: [], link: "" });
    const html = substituirVariaveisHtml("{{motivo_recusa}}", v);
    expect(html).toBe("Peças &amp; &lt;frete&gt;");
  });
  it("o rodapé leva o endereço inteiro, com a cidade uma vez", () => {
    const empresa = empresaDoEmail({ nome: "Ventura Ltda", nomeFantasia: "Ventura", telefone: "62900001001", endereco: "Rua A", numero: "12", bairro: "Centro", cidade: "Goiânia", estado: "GO", cep: null, complemento: null });
    const html = montarEmailHtml({ empresa, corpoHtml: "" });
    expect(html).toContain("Rua A, 12 · Centro · Goiânia/GO");
    expect(html.split("Goiânia/GO")).toHaveLength(2);
    expect(html).toContain("(62) 90000-1001");
  });
});
