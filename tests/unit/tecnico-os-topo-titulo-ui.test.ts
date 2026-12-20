// @vitest-environment happy-dom
/**
 * G10 (teste de campo 19/12, OS-4479): o topo da OS ficava só com ícones sem nome. Na barra da OS (BarraInterna com
 * `rotulos`), a sincronização ganha o rótulo curto do estado; fora dela (equipamento, telas internas), só o ícone.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { IndicadorSync, ROTULO_CURTO_SYNC } from "@/components/tecnico/indicador-sync";
import { ProvedorRotulosNaBarra } from "@/components/tecnico/rotulo-barra";
import { BarraInterna } from "@/components/tecnico/barra-interna";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });

async function montar(el: ReturnType<typeof createElement>) {
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  await act(async () => { root = createRoot(caixa); root.render(el); });
}

const estado = (situacao: string, pendentes = 0) => ({ situacao, pendentes, erros: 0 }) as any;

describe("G10: o nome dos ícones da barra da OS", () => {
  it("a sincronização, na barra da OS: o rótulo curto embaixo; o aria-label continua com o texto inteiro", async () => {
    await montar(createElement(ProvedorRotulosNaBarra, { value: true }, createElement(IndicadorSync, { estado: estado("pendente", 3) })));
    const b = document.querySelector("[data-sync]")!;
    expect(b.querySelector("[data-rotulo-barra]")!.textContent).toBe("A enviar");
    expect(b.getAttribute("aria-label")).toBe("3 a enviar. Envia sozinho em instantes.");
  });

  it("os rótulos curtos cabem embaixo de um ícone de 44 px (até 9 letras)", () => {
    expect(Object.values(ROTULO_CURTO_SYNC).every((t) => t.length <= 9)).toBe(true);
    expect(ROTULO_CURTO_SYNC.sincronizado).toBe("Enviado");
  });

  it("fora da barra da OS (equipamento, telas internas) fica só o ícone, como antes", async () => {
    await montar(createElement(IndicadorSync, { estado: estado("sincronizado") }));
    expect(document.querySelector("[data-rotulo-barra]")).toBeNull();
  });

  it("a barra com o título fixo mostra o título no alto, sem rolar; sem ele, só depois de rolar (equipamento)", async () => {
    await montar(createElement("div", null,
      createElement(BarraInterna, { voltar: { rotulo: "Meu dia", onClick: () => {} }, titulo: "Higienização · OS-4479", tituloFixo: true, rotulos: true, "data-os": "" }),
      createElement(BarraInterna, { voltar: { rotulo: "Equipamentos da OS", onClick: () => {} }, titulo: "Higienização · OS-4479", "data-equip": "" })));
    const [os, equip] = [...document.querySelectorAll("[data-titulo-barra]")];
    expect(os.hasAttribute("data-visivel")).toBe(true);
    expect(equip.hasAttribute("data-visivel")).toBe(false);
    const [barraOs, barraEquip] = [...document.querySelectorAll("[data-barra-interna]")];
    expect(barraOs.hasAttribute("data-rotulos")).toBe(true);
    expect(barraEquip.hasAttribute("data-rotulos")).toBe(false);
  });
});
