// @vitest-environment happy-dom
/**
 * Anotação do Edione (16/12): "PAINEL (/dashboard): tirar a cara de IA e profissionalizar (saudação, cartões, textos),
 * padrão Field/Conta Azul". O que vale agora:
 *  - sem saudação (já era assim desde 07/12) e sem ícone ilustrativo nos títulos dos blocos nem nos indicadores;
 *  - indicador: rótulo em caixa de frase, número, linha de contexto; cor só num ponto + texto, quando pede atenção;
 *  - agenda de 14 dias em cartões iguais, sem o mapa de calor; hoje marcado pela borda;
 *  - destaque da Implantação em cartão branco, sem foguete, com "Continuar implantação".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Bloco, Kpi } from "@/components/dashboard/ui";
import { BlocoAgenda } from "@/components/dashboard/blocos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/dashboard", useSearchParams: () => new URLSearchParams() }));

const ler = (f: string) => readFileSync(f, "utf8");
let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });
const render = (el: React.ReactElement) => act(() => { raiz.render(el); });

describe("Painel profissional (16/12)", () => {
  it("indicador: rótulo, número e contexto, sem ícone; a cor só quando pede atenção, sempre com texto", () => {
    render(createElement("div", null,
      createElement(Kpi, { rotulo: "Atrasadas", valor: 9, tom: "critico", detalhe: "prazo vencido", href: "/ordens?prazo=atrasadas" }),
      createElement(Kpi, { rotulo: "OS abertas", valor: 41, tom: "info", detalhe: "2 em andamento", href: "/ordens" }),
    ));
    const [atrasadas, abertas] = [...caixa.querySelectorAll("a")];
    expect(atrasadas.getAttribute("href")).toBe("/ordens?prazo=atrasadas");
    expect(atrasadas.textContent).toBe("Atrasadas9prazo vencido");
    expect(atrasadas.querySelector("svg")).toBeNull();
    expect(atrasadas.querySelector("[data-kpi-tom]")!.getAttribute("data-kpi-tom")).toBe("critico");
    expect(abertas.querySelector("svg")).toBeNull();
    expect(abertas.querySelector("[data-kpi-tom]")).toBeNull();
    expect(caixa.innerHTML).not.toMatch(/uppercase/);
  });

  it("bloco: título simples e o link em texto, sem ícone", () => {
    render(createElement(Bloco, { id: "operacional", titulo: "Operacional", href: "/ordens", link: "Ver OS", children: "x" }));
    expect(caixa.querySelector("h2")!.textContent).toBe("Operacional");
    expect(caixa.querySelector("svg")).toBeNull();
    expect(caixa.querySelector("a")!.textContent).toBe("Ver OS");
  });

  it("agenda: 14 cartões iguais, hoje marcado, cada dia abre a semana dele; sem o mapa de calor", () => {
    const base = Date.UTC(2026, 11, 16, 12);
    const dias = Array.from({ length: 14 }, (_, i) => ({ chave: `d${i}`, inicio: new Date(base + i * 864e5).toISOString(), total: i % 3 }));
    render(createElement(BlocoAgenda, { d: { dias, proximas: [] } as any }));
    const links = [...caixa.querySelectorAll("[data-agenda-dias] a")];
    expect(links).toHaveLength(14);
    expect(links[0].getAttribute("aria-current")).toBe("date");
    expect(links[0].textContent).toMatch(/^Hoje16/);
    expect(links[1].getAttribute("href")).toBe("/calendario?view=semanal&ano=2026&mes=12&dia=17");
    expect(caixa.innerHTML).not.toMatch(/bg-primary-(500|700)/);
  });

  it("fonte: sem foguete no destaque da Implantação e sem saudação no Painel", () => {
    expect(ler("components/dashboard/destaque-implantacao.tsx")).not.toMatch(/Rocket/);
    expect(ler("components/dashboard/destaque-implantacao.tsx")).toContain("Continuar implantação");
    expect(ler("app/(dashboard)/dashboard/page.tsx")).not.toMatch(/Bom dia|Boa tarde|Boa noite|Olá/);
  });
});
