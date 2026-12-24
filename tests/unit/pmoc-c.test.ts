/**
 * PMOC PR C — as regras puras (dados fictícios):
 *  - C3: a validade sugerida (coleta + 6 meses, fim de mês), a validação por campo, a situação pela validade (o último
 *    dia vale), o laudo ATUAL do local, o texto da situação, a antecedência na configuração;
 *  - o aviso no sino e nas Pendências: o toque leva à ficha do cliente com os laudos do local abertos;
 *  - C2: a chave nova do QR ("mostrar a situação do PMOC") nasce ligada sem UPDATE no que já está gravado.
 */
import { describe, expect, it } from "vitest";
import { diferencasDoLaudo, errosDoLaudo, laudoAtual, laudoSchema, situacaoLaudo, textoSituacaoLaudo, validadeSugerida } from "@/lib/pmoc-laudos";
import { hrefDoLaudo, itemPendencia } from "@/lib/alertas/pendencias";
import { mesclarQrConfig } from "@/lib/qr-config";
import { configPmocSchema } from "@/lib/pmoc-avisos";
import { chaveDaEmpresa, novaChave } from "@/lib/arquivos/chave";

const AGORA = new Date("2027-03-10T15:00:00Z");

describe("C3 — o laudo da qualidade do ar", () => {
  it("a validade sugerida é a coleta + 6 meses (no fim do mês quando o dia não existe)", () => {
    expect(validadeSugerida("2027-01-10")).toBe("2027-07-10");
    expect(validadeSugerida("2026-08-31")).toBe("2027-02-28");
    expect(validadeSugerida("2027-12-15")).toBe("2028-06-15");
    expect(validadeSugerida("")).toBe("");
  });

  it("a validação por campo: coleta no futuro, validade antes da coleta, laboratório e resultado", () => {
    const erros = (d: object) => { const r = laudoSchema(AGORA).safeParse(d); return r.success ? {} : errosDoLaudo(r.error.issues).campos; };
    const ok = { dataColeta: "2027-03-01", laboratorio: "Laboratório Ar Puro (fictício)", validade: "2027-09-01", resultado: "CONFORME" };
    expect(erros(ok)).toEqual({});
    expect(erros({ ...ok, dataColeta: "2027-03-11" })).toEqual({ dataColeta: "A data da coleta não pode ser no futuro. Informe hoje ou um dia anterior." });
    expect(erros({ ...ok, validade: "2027-03-01" })).toEqual({ validade: "A validade deve ser depois da data da coleta." });
    expect(erros({ ...ok, laboratorio: " " })).toEqual({ laboratorio: "Informe o laboratório." });
    expect(erros({ ...ok, resultado: "TALVEZ" })).toEqual({ resultado: "Escolha o resultado: conforme ou não conforme." });
    expect(erros({ ...ok, dataColeta: "2027-02-30" })).toEqual({ dataColeta: "Informe a data da coleta." });
    // a observação vazia vira nula
    expect(laudoSchema(AGORA).parse({ ...ok, observacao: "   " }).observacao).toBeNull();
  });

  it("a situação pela validade: o último dia ainda vale; a antecedência decide o 'vencendo'", () => {
    expect(situacaoLaudo("2027-03-10", AGORA)).toEqual({ situacao: "VENCENDO", dias: 0 });
    expect(situacaoLaudo("2027-03-09", AGORA)).toEqual({ situacao: "VENCIDO", dias: -1 });
    expect(situacaoLaudo("2027-04-10", AGORA, 30)).toEqual({ situacao: "VIGENTE", dias: 31 });
    expect(situacaoLaudo("2027-04-09", AGORA, 30)).toEqual({ situacao: "VENCENDO", dias: 30 });
    expect(situacaoLaudo("2027-04-10", AGORA, 60)).toEqual({ situacao: "VENCENDO", dias: 31 });
    expect(["Vence hoje", "Vence amanhã", "Vence em 12 dias", "Venceu ontem", "Venceu há 5 dias"]).toEqual([
      textoSituacaoLaudo({ situacao: "VENCENDO", dias: 0 }), textoSituacaoLaudo({ situacao: "VENCENDO", dias: 1 }), textoSituacaoLaudo({ situacao: "VIGENTE", dias: 12 }),
      textoSituacaoLaudo({ situacao: "VENCIDO", dias: -1 }), textoSituacaoLaudo({ situacao: "VENCIDO", dias: -5 }),
    ]);
  });

  it("o laudo ATUAL do local é o da coleta mais recente (no mesmo dia, o registrado por último)", () => {
    const l = (id: string, coleta: string, criado: string) => ({ id, dataColeta: coleta, criadoEm: criado });
    expect(laudoAtual([l("a", "2026-09-01", "2026-09-05"), l("b", "2027-03-01", "2027-03-02"), l("c", "2027-01-01", "2027-03-09")])?.id).toBe("b");
    expect(laudoAtual([l("a", "2027-03-01", "2027-03-02T10:00"), l("b", "2027-03-01", "2027-03-02T11:00")])?.id).toBe("b");
    expect(laudoAtual([])).toBeNull();
  });

  it("a antecedência do laudo na configuração: opcional (sem o campo, fica como está) e de 1 a 365", () => {
    expect(configPmocSchema.parse({ diasAviso: 30 }).diasAvisoLaudo).toBeUndefined();
    expect(configPmocSchema.parse({ diasAviso: 30, diasAvisoLaudo: 45 }).diasAvisoLaudo).toBe(45);
    expect(configPmocSchema.safeParse({ diasAviso: 30, diasAvisoLaudo: 0 }).success).toBe(false);
    expect(configPmocSchema.safeParse({ diasAviso: 30, diasAvisoLaudo: 366 }).success).toBe(false);
  });

  it("o arquivo do laudo tem a chave dele no armazenamento (da empresa; a de outra empresa não serve)", () => {
    const chave = novaChave("e1", "pmoc-laudo", "application/pdf", AGORA);
    expect(chave).toMatch(/^e1\/pmoc-laudo\/2027\/03\/[0-9a-f]{32}\.pdf$/);
    expect(chaveDaEmpresa(chave, "e1")).toBe(true);
    expect(chaveDaEmpresa(chave, "e2")).toBe(false);
  });
});

describe("o aviso do laudo no sino e nas Pendências", () => {
  const aviso = { clienteId: "c1", clienteNome: "Clínica Boa Saúde (fictícia)", unidadeId: "u1", unidadeNome: "Sede", pmocId: "p1", dias: -3 };
  const d = (extra: object) => ({ laudosVencidos: 0, laudosVencendo: 0, ...extra }) as any;
  it("o toque leva ao PMOC em vigor do local, onde ficam os laudos (saíram da ficha do cliente em 16/12); um só local aparece no detalhe", () => {
    expect(hrefDoLaudo(aviso)).toBe("/pmoc/p1");
    expect(hrefDoLaudo({ ...aviso, pmocId: null })).toBe("/pmoc");
    expect(hrefDoLaudo(null)).toBe("/pmoc");
    const vencido = itemPendencia("laudosVencidos", d({ laudosVencidos: 1, laudoVencido: aviso }));
    expect(vencido).toMatchObject({ valor: 1, href: "/pmoc/p1", tom: "atrasado", detalhe: "Clínica Boa Saúde (fictícia) · Sede" });
    // vários locais: o toque vai ao mais urgente, sem o nome no detalhe
    expect(itemPendencia("laudosVencendo", d({ laudosVencendo: 3, laudoVencendo: { ...aviso, dias: 2 } }))).toMatchObject({ valor: 3, tom: "atencao", detalhe: null });
  });
});

describe("decisões do PR C (regras puras)", () => {
  const aviso = { clienteId: "c1", clienteNome: "Clínica Boa Saúde (fictícia)", unidadeId: "u1", unidadeNome: "Sede", pmocId: "p1", dias: 0 };
  it("2: 'Sem laudo da qualidade do ar' vem de foraDoNumero (não conta no sino) e leva ao PMOC do local", () => {
    const d = (fora: object | undefined) => ({ laudosVencidos: 0, laudosVencendo: 0, foraDoNumero: fora }) as any;
    expect(itemPendencia("laudosAusentes", d({ locaisSemLaudo: 1, localSemLaudo: aviso }))).toMatchObject({
      valor: 1, rotulo: "Sem laudo da qualidade do ar", tom: "atencao", href: "/pmoc/p1", detalhe: "Clínica Boa Saúde (fictícia) · Sede",
    });
    expect(itemPendencia("laudosAusentes", d({ locaisSemLaudo: 4, localSemLaudo: aviso }))).toMatchObject({ valor: 4, detalhe: null });
    expect(itemPendencia("laudosAusentes", d(undefined))).toMatchObject({ valor: 0, href: "/pmoc" });
  });

  it("6: a trilha diz o que mudou, campo a campo; nada mudou, lista vazia", () => {
    const antes = { dataColeta: new Date("2027-01-10T00:00:00Z"), laboratorio: "Lab A", validade: "2027-07-10", resultado: "CONFORME", observacao: null };
    const igual = { dataColeta: "2027-01-10", laboratorio: "Lab A", validade: "2027-07-10", resultado: "CONFORME" as const, observacao: null };
    expect(diferencasDoLaudo(antes, igual)).toEqual([]);
    expect(diferencasDoLaudo(antes, { dataColeta: "2027-01-12", laboratorio: "Lab B", validade: "2027-07-12", resultado: "NAO_CONFORME", observacao: "x" })).toEqual([
      "Data da coleta: 10/01/2027 → 12/01/2027", "Laboratório: Lab A → Lab B", "Validade: 10/07/2027 → 12/07/2027", "Resultado: Conforme → Não conforme", "Observação incluída",
    ]);
    expect(diferencasDoLaudo({ ...antes, observacao: "a" }, { ...igual, observacao: "b" })).toEqual(["Observação alterada"]);
    expect(diferencasDoLaudo({ ...antes, observacao: "a" }, igual)).toEqual(["Observação removida"]);
  });
});

describe("C2 — a chave nova do QR", () => {
  it("'mostrar a situação do PMOC' nasce ligada (o já gravado, sem a chave, lê ligado) e pode ser desligada", () => {
    expect(mesclarQrConfig(null).mostrarPmoc).toBe(true);
    expect(mesclarQrConfig({ mostrarHistorico: false }).mostrarPmoc).toBe(true);
    expect(mesclarQrConfig({ mostrarPmoc: false }).mostrarPmoc).toBe(false);
  });
});

describe("anotação de 16/12: Laudos do ar saiu da ficha do cliente (por enquanto)", () => {
  it("a ficha e o editar do cliente não passam os laudos aos locais, e a página não lê mais ?laudos=", async () => {
    const { readFileSync } = await import("node:fs");
    const form = readFileSync("components/forms/cliente-form.tsx", "utf8");
    expect(form).not.toMatch(/\blaudos=\{/);
    expect(form).not.toContain("laudosIniciais");
    expect(readFileSync("app/(dashboard)/clientes/[id]/page.tsx", "utf8")).not.toContain("laudos");
    // os laudos continuam na página do PMOC, os de cada local do plano
    expect(readFileSync("app/(dashboard)/pmoc/[id]/page.tsx", "utf8")).toMatch(/ordenados\.map\(\(\[unidadeId, nome\]\) => <LaudosQualidadeAr key=\{unidadeId\} unidadeId=\{unidadeId\}/);
  });
});
