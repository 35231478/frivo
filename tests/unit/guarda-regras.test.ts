/** LGPD, prazos de guarda: a parte pura e a garantia de que nada apaga nem nasce ligado */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ASSUNTOS, COM_PRAZO, corteDoPrazo, lerPrazos, prazoPorExtenso, prazosEmVigor, REGRAS } from "@/lib/guarda/regras";
import { consultasDaPrevia } from "@/lib/guarda/servidor";

const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
const HOJE = new Date("2026-12-23T15:00:00Z");
const validos = Object.fromEntries(COM_PRAZO.map((a) => [a, REGRAS[a].sugerido]));

describe("prazos", () => {
  it("sem nada gravado vale o sugerido; valor inválido ou abaixo do mínimo legal também", () => {
    expect(prazosEmVigor(null).OS).toBe(REGRAS.OS.sugerido);
    expect(prazosEmVigor({ OS: 24, NOTAS: 12, CHAT: "x", CADASTROS: 10 })).toMatchObject({ OS: 24, NOTAS: REGRAS.NOTAS.sugerido, CHAT: REGRAS.CHAT.sugerido, CADASTROS: null });
  });
  it("lê o formulário inteiro ou devolve o erro de cada campo", () => {
    expect(lerPrazos({ ...validos, OS: " 18 " })).toMatchObject({ ok: true, prazos: { OS: 18 } });
    const l = lerPrazos({ ...validos, NOTAS: "59", ACESSOS: "5", CHAT: "", OS: 1.5, FOLHA: 601 });
    expect(l.ok).toBe(false);
    expect(Object.keys((l as any).campos).sort()).toEqual(["ACESSOS", "CHAT", "FOLHA", "NOTAS", "OS"]);
    expect(lerPrazos(null).ok).toBe(false);
  });
  it("o corte: do dia do registro, ou de 1º de janeiro do ano seguinte", () => {
    // Registro de 23/12/2024 com 24 meses vence hoje; o de 24/12/2024, não
    expect(dia(corteDoPrazo("CHAT", 24, HOJE))).toBe("2024-12-24");
    // Nota de 2020 conta de 01/01/2021 e vence em 01/01/2026; a de 2021, só em 2027
    expect(dia(corteDoPrazo("NOTAS", 60, HOJE))).toBe("2021-01-01");
    expect(dia(corteDoPrazo("NOTAS", 60, new Date("2027-01-01T12:00:00Z")))).toBe("2022-01-01");
    expect(dia(corteDoPrazo("CHAT", 1, new Date("2027-03-31T12:00:00Z")))).toBe("2027-03-01");
    expect(corteDoPrazo("CADASTROS", null, HOJE)).toBeNull();
    // 23h30 em Brasília ainda é o dia 22
    expect(dia(corteDoPrazo("CHAT", 24, new Date("2026-12-23T02:30:00Z")))).toBe("2024-12-23");
  });
  it("por extenso", () => expect([1, 12, 18, 60].map(prazoPorExtenso)).toEqual(["1 mês", "1 ano", "1 ano e 6 meses", "5 anos"]));
  it("o motivo não escreve o prazo: o número vem da configuração", () => {
    for (const a of ASSUNTOS) expect(REGRAS[a].motivo, a).not.toMatch(/\d+\s*(anos?|m[eê]s|meses|dias)/i);
  });
});

describe("só lê e só quando a tela abre", () => {
  const fontes = ["lib/guarda/regras.ts", "lib/guarda/servidor.ts", "app/api/admin/guarda/route.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
  it("nenhum comando que apaga ou muda dado da empresa", () => {
    expect(fontes).not.toMatch(/\.delete(Many)?\(|\$execute|DELETE\s+FROM|TRUNCATE|apagarArquivo|updateMany/);
    expect(fontes.match(/\.(update|upsert|create)\(/g)).toEqual([".upsert("]); // o prazo em plataforma_config
    for (const c of consultasDaPrevia()) { expect(c.sql).toMatch(/^SELECT count/); expect(c.sql).not.toMatch(/;|\b(DELETE|UPDATE|INSERT|DROP|ALTER)\b/); }
  });
  it("nenhuma rotina agendada usa os prazos", () => {
    const crons = execFileSync("git", ["grep", "-l", "lib/guarda/", "--", "app", "lib", "components"], { encoding: "utf8" }).split("\n").filter(Boolean);
    expect(crons.filter((f) => /cron|rotina/i.test(f))).toEqual([]);
    expect(readFileSync("vercel.json", "utf8")).not.toMatch(/guarda/);
    expect(readdirSync("app/api/cron").filter((d) => /guarda|limpeza-lgpd/.test(d))).toEqual([]);
  });
  it("cada assunto tem tabela, e os que vencem têm data", () => {
    const c = consultasDaPrevia();
    for (const a of ASSUNTOS) expect(c.some((x) => x.assunto === a), a).toBe(true);
    expect(c.filter((x) => x.assunto !== "CADASTROS" && !x.temData).map((x) => x.modelo)).toEqual([]);
    const de = (m: string) => c.find((x) => x.modelo === m)?.assunto;
    expect(["FotoAtendimento", "NotaFiscalItem", "FolhaLancamento", "WhatsappMensagem", "ContaPagar", "OrdemServico", "EmpresaEvento", "Pmoc", "Contrato", "Cliente", "Tecnico"].map(de))
      .toEqual(["FOTOS", "NOTAS", "FOLHA", "CHAT", "FINANCEIRO", "OS", "ACESSOS", "TECNICA", "CONTRATOS", "CADASTROS", "CADASTROS"]);
  });
});
