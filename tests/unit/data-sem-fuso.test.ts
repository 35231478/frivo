/**
 * Nenhuma tela mostra data ou hora no fuso do aparelho: em Manaus ou no Acre, o reajuste das 00h30 de 01/01 aparecia em
 * 31/12, e "hoje" dos cupons e do reajuste das assinaturas era o dia anterior. O fuso do sistema é o de lib/fuso.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const arquivos = ["app", "components", "lib"].flatMap((p) =>
  readdirSync(path.join(RAIZ, p), { recursive: true }).map((f) => path.join(p, String(f))).filter((f) => /\.tsx?$/.test(f)));

/** As chamadas de formatação de data ou hora sem `timeZone` nas opções */
function semFuso(fonte: string): string[] {
  const achados: string[] = [];
  for (const m of fonte.matchAll(/(toLocale(?:Date|Time)?String|DateTimeFormat)\(([^;]{0,260})/g)) {
    const opcoes = m[2].split("})")[0];
    const deData = m[1] !== "toLocaleString" || /dateStyle|timeStyle|\b(?:hour|day|month|year|weekday):/.test(opcoes);
    // `fuso`: as opções prontas com o fuso dentro (components/config/bancos/quando-foi.ts)
    if (deData && !/timeZone|\bfuso\b/.test(opcoes)) achados.push(m[0].slice(0, 120));
  }
  return achados;
}

describe("data e hora nas telas", () => {
  it("o leitor acha a formatação sem fuso e aceita a com fuso", () => {
    expect(semFuso('new Date(x).toLocaleString("pt-BR", { dateStyle: "short" })')).toHaveLength(1);
    expect(semFuso('new Date(x).toLocaleDateString("pt-BR")')).toHaveLength(1);
    expect(semFuso('new Date(x).toLocaleString("pt-BR", { timeZone: FUSO_OPERACAO, dateStyle: "short" })')).toEqual([]);
    expect(semFuso('(1234).toLocaleString("pt-BR", { minimumFractionDigits: 2 })')).toEqual([]);
  });

  it("toda data formatada diz o fuso", () => {
    expect(arquivos.length).toBeGreaterThan(1000);
    expect(arquivos.flatMap((f) => semFuso(readFileSync(path.join(RAIZ, f), "utf8")).map((t) => `${f}: ${t}`))).toEqual([]);
  });

  it("nenhuma tela monta o dia de hoje pelo relógio do aparelho", () => {
    const telas = arquivos.filter((f) => f.startsWith("components") || f.startsWith("app"));
    expect(telas.filter((f) => /\.getFullYear\(\)\}?-\$?\{?String\(/.test(readFileSync(path.join(RAIZ, f), "utf8")))).toEqual([]);
  });
});
