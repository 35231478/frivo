// @vitest-environment happy-dom
/**
 * F9-2 — o número digitado vale o mesmo em toda tela: "1.500" é mil e quinhentos, "2,5" e "2.5" são dois e meio. Cada tela
 * tinha a sua leitura: numas o ponto sumia sempre (150.50 virava 15.050), noutras era sempre decimal (1.500 virava 1,5).
 * E a quantidade da NF-e guardava só o número: a vírgula de "2," sumia e o 5 seguinte dava 25.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { InputNumero } from "@/components/ui/input-numero";
import { tipoEValor } from "@/components/produtos/acoes-produtos";
import { lerValor } from "@/lib/tecnico/despesas";
import { lerQuantidade } from "@/lib/estoque/contagem-fila";
import { lerQuantidade as lerDaPlanilha } from "@/lib/estoque/inventario-planilha";
import { validarRegra } from "@/lib/financeiro/regra-retencao";
import { lerNumeroCampo } from "@/lib/compras/pedido";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
/** Escreve o texto inteiro do campo, como o navegador faz a cada tecla */
const escrever = (campo: HTMLInputElement, texto: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, texto);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("o número digitado (F9-2)", () => {
  const casos: [string, number][] = [["1.500", 1500], ["1.500,50", 1500.5], ["150.50", 150.5], ["2,5", 2.5], ["2.5", 2.5], ["0.369", 0.369], ["12.000", 12000]];

  it("despesa do técnico, contagem do estoque, compra e reajuste de preço leem igual", () => {
    for (const [t, n] of casos) {
      expect(lerValor(t), `despesa ${t}`).toBe(n);
      expect(lerQuantidade(t), `contagem ${t}`).toBe(n);
      expect(lerNumeroCampo(t), `compra ${t}`).toBe(n);
      expect(lerDaPlanilha(t), `planilha de contagem ${t}`).toBe(n);
      expect(tipoEValor("DEFINIR" as never, t)?.valor, `reajuste ${t}`).toBe(n);
    }
    for (const t of ["", "abc", "1,2,3"]) { expect(lerValor(t)).toBeNaN(); expect(lerQuantidade(t)).toBeNull(); expect(lerNumeroCampo(t)).toBeNull(); }
  });

  it("o limite da regra de retenção digitado com ponto de milhar é gravado inteiro", () => {
    const v = validarRegra({ ativa: true, csrf: { limite: "5.000" }, irrf: { limite: "1.250,50" }, aliquotas: { pis: "0,65" } });
    expect(v.ok && [v.regra.csrf.limite, v.regra.irrf.limite, v.regra.aliquotas.pis]).toEqual([5000, 1250.5, 0.65]);
  });

  it("a quantidade da NF-e aceita a vírgula tecla por tecla e mostra o valor certo ao sair", async () => {
    let atual: number | null = null;
    const Campo = () => { const [v, setV] = useState<number | null>(1); atual = v; return h(InputNumero, { valor: v, onChange: setV, "aria-label": "Qtd." }); };
    const raiz = document.body.appendChild(document.createElement("div"));
    const root = createRoot(raiz);
    await act(async () => { root.render(h(Campo)); });
    const campo = raiz.querySelector("input")!;
    await act(async () => { campo.focus(); });
    await escrever(campo, "2");
    for (const c of ",5") await escrever(campo, campo.value + c);
    expect([campo.value, atual]).toEqual(["2,5", 2.5]);
    await escrever(campo, "1.500");
    await act(async () => { campo.blur(); });
    expect([campo.value, atual]).toEqual(["1.500", 1500]);
    await act(async () => { root.unmount(); });
  });

  // No campo type="number" quem decide a vírgula é o idioma do NAVEGADOR: em inglês, "12,5" virava 125 sem aviso
  it("financeiro, fatura e cobrança não usam type=number em valor com centavos", () => {
    const achados: string[] = [];
    for (const pasta of ["financeiro", "faturamento", "medicao", "config", "fiscal", "compras"]) {
      for (const f of readdirSync(join("components", pasta), { recursive: true }) as string[]) {
        if (!f.endsWith(".tsx")) continue;
        for (const m of readFileSync(join("components", pasta, f), "utf8").matchAll(/<(?:Input|input)\b[^>]*type="number"[^>]*/g)) {
          if (/step=(?:"0?\.\d+"|\{[^}]*0?\.\d)/.test(m[0])) achados.push(`${pasta}/${f}`);
        }
      }
    }
    expect(achados).toEqual([]);
  });
});
