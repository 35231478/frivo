// @vitest-environment happy-dom
// O salvar do rodapé (fora do <form>) fica sempre ligado ao formulário, mesmo se o id do servidor for outro.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { act, createElement as h, useEffect, useId, useState } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useIdDoForm } from "@/components/ui/use-id-do-form";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Como na tela cheia: o botão só entra depois de montar, fora do formulário */
function tela(usarId: () => string | undefined) {
  return function Tela() {
    const id = usarId();
    const [rodape, setRodape] = useState(false);
    useEffect(() => setRodape(true), []);
    return h("div", null, h("form", { id }), rodape ? h("button", { type: "submit", form: id }, "Salvar") : null);
  };
}

/** Assume o HTML do servidor com um id diferente do que o navegador calcula: o que acontecia na tela */
async function abrir(usarId: () => string | undefined) {
  const Tela = tela(usarId);
  const caixa = document.createElement("div");
  document.body.append(caixa);
  caixa.innerHTML = renderToString(h(Tela));
  const form = caixa.querySelector("form")!;
  if (form.id) form.id = "_R_do_servidor_";
  vi.spyOn(console, "error").mockImplementation(() => {});
  await act(async () => { hydrateRoot(caixa, h(Tela)); });
  return { form, botao: caixa.querySelector("button")! };
}

describe("o salvar do rodapé e o formulário", () => {
  afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });

  it("com o useId puro, o botão perde o formulário (o defeito)", async () => {
    const { form, botao } = await abrir(useId);
    expect(botao.getAttribute("form")).not.toBe(form.id);
  });

  it("com useIdDoForm, os dois têm o mesmo id", async () => {
    const { form, botao } = await abrir(useIdDoForm);
    expect(form.id).toBeTruthy();
    expect(botao.getAttribute("form")).toBe(form.id);
  });

  it("todo formulário salvo por um botão de fora usa useIdDoForm", () => {
    const arquivos = execFileSync("git", ["grep", "-lE", "type=\"submit\" form=\\{", "--", "components", "app"], { encoding: "utf8" }).trim().split("\n");
    expect(arquivos.length).toBeGreaterThan(0);
    for (const a of arquivos) {
      const fonte = readFileSync(a, "utf8");
      // O botão num componente à parte recebe o id de quem o usa: aí a regra vale para cada um que o chama
      const recebe = /\bidForm: string \| undefined;/.test(fonte) && fonte.match(/export function (\w+)\(\{ idForm\b/)?.[1];
      if (!recebe) { expect(fonte, a).toContain("useIdDoForm()"); continue; }
      const donos = execFileSync("git", ["grep", "-l", `<${recebe} `, "--", "components", "app"], { encoding: "utf8" }).trim().split("\n");
      for (const d of donos) expect(readFileSync(d, "utf8"), d).toContain("idForm = useIdDoForm()");
    }
  });
});
