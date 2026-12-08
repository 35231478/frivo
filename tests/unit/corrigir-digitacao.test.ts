// @vitest-environment happy-dom
/**
 * Correção da digitação (anotação do Edione, 08/12): o sistema corrige na hora, ao sair do campo.
 *  - todo em maiúsculas ou todo em minúsculas vira escrita padrão (nomes com iniciais maiúsculas);
 *  - siglas e termos técnicos não se desfazem (VRF, BTU, TR, LTDA→Ltda, ME, CNPJ, QR, R-410A; QA-29);
 *  - texto misto fica como foi digitado (QA-29: "Júlia Compras QA"); acento faltando não é inventado;
 *  - a empresa desliga em Configurações › Preferências (ligada de fábrica); desligada, só apara espaços;
 *  - um componente só (Input caixa), e o cartão "Padronização de digitação" saiu das Configurações.
 */
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { correcaoLigada, definirLeitorCorrecao, normalizarTexto, padronizarEndereco, padronizarNome } from "@/lib/texto/normalizar";
import { SECOES_CONFIGURACOES } from "@/lib/navegacao/configuracoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const RAIZ = path.resolve(__dirname, "../..");
const fonte = (arq: string) => readFileSync(path.join(RAIZ, arq), "utf8");

afterEach(() => definirLeitorCorrecao(() => true));

describe("a regra: conserta CAPS e minúsculo, não reescreve o que foi digitado", () => {
  it("todo em maiúsculas ou todo em minúsculas vira escrita padrão", () => {
    expect(padronizarNome("JOSÉ DA SILVA")).toBe("José da Silva");
    expect(padronizarNome("maria das graças e souza")).toBe("Maria das Graças e Souza");
    expect(normalizarTexto("SENADOR CANEDO", "cidade")).toBe("Senador Canedo");
  });

  it("siglas e termos técnicos ficam (lista do pedido), em CAPS ou em minúsculo", () => {
    expect(padronizarNome("SPLIT VRF 36000 BTU 3 TR")).toBe("Split VRF 36000 BTU 3 TR");
    expect(padronizarNome("refrigeração polar ltda me")).toBe("Refrigeração Polar Ltda ME");
    expect(padronizarNome("CNPJ E QR DO CLIENTE")).toBe("CNPJ e QR do Cliente");
    expect(padronizarNome("GÁS R-410A")).toBe("Gás R-410A");
    expect(padronizarNome("gás r-410a e r22")).toBe("Gás R-410A e R22");
  });

  it("palavra sem vogal é sigla e número romano fica em maiúsculas; tratamento abreviado tem forma fixa", () => {
    expect(padronizarNome("LG ELECTRONICS")).toBe("LG Electronics");
    expect(padronizarNome("jm refrigeração")).toBe("JM Refrigeração");
    expect(padronizarNome("DR. JOÃO PAULO II")).toBe("Dr. João Paulo II");
    // nome curto de gente tem vogal: não vira sigla
    expect(padronizarNome("ANA IVO")).toBe("Ana Ivo");
  });

  it("QA-29: texto misto fica como foi digitado; só a palavra toda minúscula ganha a inicial", () => {
    expect(padronizarNome("Júlia Compras QA")).toBe("Júlia Compras QA");
    expect(padronizarNome("Júlia compras QA")).toBe("Júlia Compras QA");
    expect(padronizarNome("Lanchonete McDonald da Praça")).toBe("Lanchonete McDonald da Praça");
    expect(padronizarNome("Loja do iPhone")).toBe("Loja do iPhone");
  });

  it("palavra entre parênteses é nota e fica em minúsculas, menos sigla (antes \"(QA)\" virava \"(qa)\")", () => {
    expect(padronizarNome("Ana S. (financeiro)")).toBe("Ana S. (financeiro)");
    expect(padronizarNome("CLÍNICA ALFA (FICTÍCIA)")).toBe("Clínica Alfa (fictícia)");
    expect(padronizarNome("Júlia (QA)")).toBe("Júlia (QA)");
    expect(padronizarNome("SPLIT (VRF)")).toBe("Split (VRF)");
  });

  it("texto misto com palavra comum em CAPS ou embaralhada é consertado", () => {
    expect(padronizarNome("GERENTE de COMPRAS")).toBe("Gerente de Compras");
    expect(padronizarNome("Ana DE Souza")).toBe("Ana de Souza");
    expect(padronizarNome("jOãO dOs SaNtOs")).toBe("João dos Santos");
  });

  it("acento faltando não é inventado; e-mail e texto livre não mudam de caixa", () => {
    expect(padronizarNome("JOSE CONCEICAO")).toBe("Jose Conceicao");
    expect(normalizarTexto("Julia.VITTA@Exemplo.com", "email")).toBe("julia.vitta@exemplo.com");
    expect(normalizarTexto("TROCAR O CAPACITOR  DA CONDENSADORA", "livre")).toBe("TROCAR O CAPACITOR DA CONDENSADORA");
  });

  it("idempotente: corrigir de novo não muda nada", () => {
    for (const v of ["JOSÉ DA SILVA", "Júlia compras QA", "GÁS R-410A", "DR. JOÃO PAULO II", "GERENTE de COMPRAS"]) {
      const uma = padronizarNome(v);
      expect(padronizarNome(uma)).toBe(uma);
    }
  });
});

describe("a empresa desliga (ligada de fábrica)", () => {
  it("sem leitor: ligada", () => {
    expect(correcaoLigada()).toBe(true);
  });

  it("desligada: nome, cidade e endereço só aparam espaços", () => {
    definirLeitorCorrecao(() => false);
    expect(padronizarNome("  JOSÉ  DA SILVA ")).toBe("JOSÉ DA SILVA");
    expect(padronizarEndereco("RUA DAS FLORES")).toBe("RUA DAS FLORES");
    expect(normalizarTexto("goiânia", "cidade")).toBe("goiânia");
  });
});

describe("um componente só: o Input corrige ao sair do campo", () => {
  async function campo(ligada: boolean) {
    definirLeitorCorrecao(() => ligada);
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
      setter.call(input, "JÚLIA DE SOUZA");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      input.focus();
      input.blur();
    });
    const lido = { campo: input.value, estado: valor };
    await act(async () => root.unmount());
    div.remove();
    return lido;
  }

  it("ligada: o campo e o estado do formulário recebem o texto corrigido", async () => {
    expect(await campo(true)).toEqual({ campo: "Júlia de Souza", estado: "Júlia de Souza" });
  });

  it("desligada: fica como foi digitado", async () => {
    expect(await campo(false)).toEqual({ campo: "JÚLIA DE SOUZA", estado: "JÚLIA DE SOUZA" });
  });
});

describe("nas telas", () => {
  it("o cartão Padronização de digitação saiu das Configurações (e a ferramenta de limpeza junto)", () => {
    const itens = SECOES_CONFIGURACOES.flatMap((s) => s.subgrupos.flatMap((g) => g.itens));
    expect(itens.map((i) => i.id)).not.toContain("padronizacao");
    expect(itens.map((i) => i.label)).not.toContain("Padronização de digitação");
    for (const arq of ["components/config/telas/padronizacao.tsx", "components/config/padronizacao-client.tsx", "app/api/configuracoes/padronizacao/route.ts", "lib/texto/limpeza.ts"])
      expect(existsSync(path.join(RAIZ, arq))).toBe(false);
    // a busca das Configurações leva às Preferências, onde está o interruptor
    expect(itens.find((i) => i.id === "preferencias")!.termos).toEqual(expect.arrayContaining(["maiúsculas", "minúsculas", "digitação"]));
  });

  it("Preferências › Regras de cadastro: o interruptor, com a explicação no (i)", () => {
    const src = fonte("components/forms/configuracoes-client.tsx");
    expect(src).toContain('label="Corrigir maiúsculas e minúsculas ao digitar" dica={DICA_CORRIGIR_DIGITACAO} checked={cfg.corrigirDigitacao}');
    expect(fonte("app/api/configuracoes/route.ts")).toContain("corrigirDigitacao: z.boolean().optional()");
  });

  it("o painel diz ao navegador a regra da empresa a cada navegação", () => {
    const src = fonte("app/(dashboard)/layout.tsx");
    expect(src.match(/<CorrecaoDigitacao ligada=/g)).toHaveLength(2);
  });

  it("toda rota que grava nome e endereço valida com a regra da empresa", () => {
    const rotas = [
      "app/api/clientes/route.ts", "app/api/clientes/[id]/route.ts", "app/api/clientes/[id]/contatos/route.ts",
      "app/api/clientes/[id]/contatos/[contatoId]/route.ts", "app/api/unidades/route.ts", "app/api/unidades/[id]/route.ts",
      "app/api/tecnicos/route.ts", "app/api/tecnicos/[id]/route.ts", "app/api/equipes/route.ts", "app/api/equipes/[id]/route.ts",
      "app/api/equipes/montador/route.ts", "app/api/importacao/[entidade]/route.ts", "lib/cadastros/rotas.ts", "lib/leads/criar-lead-site.ts",
    ];
    for (const r of rotas) {
      const src = fonte(r);
      expect(src, r).toContain("comCorrecaoDaEmpresa(");
      // nenhuma validação dos schemas que corrigem fica de fora
      expect(src.match(/^\s*const parsed = (?!await comCorrecaoDaEmpresa)\w+Schema\.safeParse/m), r).toBeNull();
    }
  });

  it("os campos que faltavam corrigem ao sair (nome, marca, ambiente, dados da empresa, complemento, contato de compras)", () => {
    expect(fonte("components/forms/equipamento-form.tsx")).toMatch(/aria-label="Marca" caixa="nome"[\s\S]*aria-label="Ambiente" caixa="endereco"/);
    expect(fonte("components/forms/configuracoes-client.tsx")).toContain('<Input caixa="nome" value={emp.nomeFantasia}');
    expect(fonte("components/forms/colaborador-form.tsx")).toContain('<Input caixa="endereco" {...register("complemento")} />');
    expect(fonte("components/forms/cliente-form.tsx")).toContain('<Input caixa="nome" {...register("comprasNome")}');
    expect(fonte("lib/cadastros/registro.ts")).toContain('placeholder: "Ex: Gás R410A", caixa: "nome"');
  });
});
