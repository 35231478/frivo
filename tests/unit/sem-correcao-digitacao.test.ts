// @vitest-environment happy-dom
/**
 * Sem correção de maiúsculas e minúsculas (anotação 07/12, Configurações › Empresa: "remover a padronização de digitação").
 *  - nome, cidade e endereço ficam como foram digitados, só aparam espaços ("joão DA silva" fica "joão DA silva");
 *  - o que não é caixa continua: e-mail em minúsculas, texto livre aparado com as quebras de linha;
 *  - o Input não muda maiúsculas e minúsculas ao sair do campo;
 *  - o interruptor saiu das Preferências, e a leitura da regra por empresa saiu do painel e das rotas.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { normalizarTexto, padronizarEndereco, padronizarNome } from "@/lib/texto/normalizar";
import { SECOES_CONFIGURACOES } from "@/lib/navegacao/configuracoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const RAIZ = path.resolve(__dirname, "../..");
const fonte = (arq: string) => readFileSync(path.join(RAIZ, arq), "utf8");

describe("a regra: o texto fica como foi digitado", () => {
  it("nome: \"joão DA silva\" fica \"joão DA silva\"; todo em maiúsculas ou todo em minúsculas também fica", () => {
    expect(padronizarNome("  joão  DA silva ")).toBe("joão DA silva");
    expect(padronizarNome("JOSÉ DA SILVA")).toBe("JOSÉ DA SILVA");
    expect(padronizarNome("maria das graças")).toBe("maria das graças");
    expect(normalizarTexto("refrigeração polar ltda", "nome")).toBe("refrigeração polar ltda");
  });

  it("cidade e endereço: só aparam espaços", () => {
    expect(padronizarEndereco(" RUA  DAS FLORES ")).toBe("RUA DAS FLORES");
    expect(normalizarTexto("goiânia", "cidade")).toBe("goiânia");
    expect(normalizarTexto("av. t-63 qd 12", "endereco")).toBe("av. t-63 qd 12");
  });

  it("o que não é caixa continua: e-mail em minúsculas, texto livre aparado com as quebras de linha", () => {
    expect(normalizarTexto(" Julia.VITTA@Exemplo.com ", "email")).toBe("julia.vitta@exemplo.com");
    expect(normalizarTexto("TROCAR  O CAPACITOR \n DA CONDENSADORA", "livre")).toBe("TROCAR O CAPACITOR\nDA CONDENSADORA");
  });
});

describe("o Input não muda maiúsculas e minúsculas ao sair do campo", () => {
  it("o campo e o estado do formulário ficam com o que foi digitado (só sem os espaços das pontas)", async () => {
    const { Input } = await import("@/components/ui/input");
    let valor = "";
    function Teste() {
      const [v, setV] = useState("");
      valor = v;
      return createElement(Input, { caixa: "nome", value: v, onChange: (e: { target: { value: string } }) => setV(e.target.value), "aria-label": "Nome" });
    }
    const div = document.createElement("div");
    document.body.appendChild(div);
    const root = createRoot(div);
    await act(async () => root.render(createElement(Teste)));
    const input = div.querySelector("input")!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input, " joão DA silva ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      input.focus();
      input.blur();
    });
    expect({ campo: input.value, estado: valor }).toEqual({ campo: "joão DA silva", estado: "joão DA silva" });
    await act(async () => root.unmount());
    div.remove();
  });
});

describe("nas telas e no servidor", () => {
  it("Preferências › Regras de cadastro: o interruptor saiu, e a busca das Configurações não leva mais a ele", () => {
    const src = fonte("components/forms/configuracoes-client.tsx");
    expect(src).not.toContain("Corrigir maiúsculas e minúsculas");
    expect(src).not.toContain("corrigirDigitacao");
    const itens = SECOES_CONFIGURACOES.flatMap((s) => s.subgrupos.flatMap((g) => g.itens));
    expect(itens.find((i) => i.id === "preferencias")!.termos).not.toEqual(expect.arrayContaining(["maiúsculas"]));
    expect(itens.map((i) => i.id)).not.toContain("padronizacao");
  });

  it("Configurações não aceita o campo como regra: tira do que sai e do que chega (a coluna fica no banco)", () => {
    const rota = fonte("app/api/configuracoes/route.ts");
    expect(rota).not.toMatch(/corrigirDigitacao:\s*z\./);
    expect(rota).toMatch(/semCampoMorto = [\s\S]*corrigirDigitacao: _semCorrecao/);
    expect(fonte("prisma/schema.prisma")).toMatch(/corrigirDigitacao\s+Boolean @default\(true\) @map\("corrigir_digitacao"\)/);
  });

  it("ninguém lê mais a regra da empresa: nem o painel, nem as rotas que gravam", () => {
    for (const arq of ["lib/texto/correcao-server.ts", "components/providers/correcao-digitacao.tsx"])
      expect(existsSync(path.join(RAIZ, arq)), arq).toBe(false);
    expect(fonte("app/(dashboard)/layout.tsx")).not.toContain("CorrecaoDigitacao");
    const rotas = [
      "app/api/clientes/route.ts", "app/api/clientes/[id]/route.ts", "app/api/clientes/[id]/contatos/route.ts",
      "app/api/clientes/[id]/contatos/[contatoId]/route.ts", "app/api/unidades/route.ts", "app/api/unidades/[id]/route.ts",
      "app/api/tecnicos/route.ts", "app/api/tecnicos/[id]/route.ts", "app/api/equipes/route.ts", "app/api/equipes/[id]/route.ts",
      "app/api/equipes/montador/route.ts", "app/api/importacao/[entidade]/route.ts", "lib/cadastros/rotas.ts", "lib/leads/criar-lead-site.ts",
    ];
    for (const r of rotas) expect(fonte(r), r).not.toContain("comCorrecaoDaEmpresa");
  });
});
