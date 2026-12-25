/** O valor em dinheiro abre com os centavos no formulário (107,80), como na lista; quantidade e fator ficam como foram gravados. */
import { expect, it, vi } from "vitest";
import { valorParaForm } from "@/components/cadastros/cadastro-padrao";
import { valoresDoKit } from "@/components/produtos/itens-do-kit";
import { CADASTROS } from "@/lib/cadastros/registro";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
const campo = (entidade: "produtos" | "servicos", key: string) => CADASTROS[entidade].campos.find((c) => c.key === key)!;

it("produto e serviço: duas casas; mais de duas ficam como foram gravadas", () => {
  for (const [entidade, key] of [["produtos", "valorPadrao"], ["servicos", "valorPadrao"], ["servicos", "valorCusto"]] as const) {
    const abre = (v: unknown) => valorParaForm(campo(entidade, key), v);
    expect(["107.8", 49.9, "240", 0, "1500"].map(abre), `${entidade}.${key}`).toEqual(["107,80", "49,90", "240,00", "0,00", "1500,00"]);
    expect(abre("1.234")).toBe("1,234");
    expect(abre(null)).toBe("");
  }
});

it("número que não é dinheiro não ganha centavos", () => {
  const numero = CADASTROS.produtos.campos.find((c) => c.tipo === "numero")!;
  expect(valorParaForm(numero, "2.5")).toBe("2,5");
  expect(valorParaForm(numero, 3)).toBe("3");
});

it("kit clonado: o valor do metro com centavos, o comprimento como está", () => {
  expect(valoresDoKit({ comprimentoPadrao: "3", valorMetroAdicional: "45.5", itens: [] })).toMatchObject({ comprimentoPadrao: "3", valorMetroAdicional: "45,50" });
});
