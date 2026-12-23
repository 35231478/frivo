/**
 * App do gestor (o sistema do escritório no celular, instalado na tela inicial): o que o robô do app do gestor achou
 * em 390 (tests/robo/app-gestor.mjs, docs/varredura/app-gestor-mapa.md). O navegador do teste unitário não tem área
 * segura nem largura de celular: aqui a regra é conferida no código, e o robô confere a tela.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageHeader } from "@/components/ui/page-header";
import { join } from "node:path";

const ler = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("app do gestor: área segura do iPhone", () => {
  it("o app instalado desenha sob o relógio (status bar translúcida), então a casca tem de respeitar a área segura", () => {
    const layout = ler("app/layout.tsx");
    expect(layout).toMatch(/statusBarStyle:\s*"black-translucent"/);
    expect(layout).toMatch(/viewportFit:\s*"cover"/);
  });

  it("o cabeçalho do escritório começa depois do relógio", () => {
    expect(ler("components/layout/header.tsx")).toMatch(/<header data-cabecalho className="[^"]*pt-\[calc\(0\.75rem\+var\(--area-segura-topo\)\)\]/);
  });

  it("a gaveta do menu (Mais) começa depois do relógio e termina antes da barra de início", () => {
    expect(ler("components/layout/sidebar.tsx")).toMatch(/variant === "mobile" \? "w-72 h-full safe-top safe-bottom"/);
  });
});

describe("app do gestor: nada passa da borda", () => {
  it("o cabeçalho das telas de formulário (PageHeader) quebra a linha das ações em vez de empurrá-las para fora", () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { title: "Novo orçamento", backHref: "/orcamentos", actions: createElement("button", null, "Criar orçamento") }));
    const raiz = /^<div class="([^"]*)"/.exec(html)![1].split(" ");
    expect(raiz).toContain("flex-wrap");
    expect(raiz).not.toContain("flex-nowrap");
    // as ações não podem ser shrink-0 no celular: era isso que empurrava "Criar orçamento" para fora da tela
    const acoes = /data-acoes-cabecalho="[^"]*" class="([^"]*)"/.exec(html)![1].split(" ");
    expect(acoes).toEqual(expect.arrayContaining(["max-sm:w-full", "sm:shrink-0"]));
    expect(acoes).not.toContain("shrink-0");
    expect(acoes).not.toContain("max-sm:shrink-0");
  });
});

describe("app do gestor: voltar do Android", () => {
  it("no celular (toque e tela estreita) o voltar fecha a camada de cima, como no app do técnico; no computador nada muda", () => {
    const c = ler("components/layout/mobile-shell.tsx");
    expect(c).toContain('import { ligarVoltar } from "@/components/ui/camadas";');
    expect(c).toMatch(/matchMedia\("\(pointer: coarse\) and \(max-width: 1023px\)"\)/);
    expect(c).toMatch(/const aplicar = \(\) => ligarVoltar\(mq\.matches\);/);
    // ao sair da casca do escritório, desliga (o app do técnico liga o dele)
    expect(c).toMatch(/ligarVoltar\(false\); \};/);
  });

  it("a gaveta e o modal comuns registram o voltar (é o que o voltar fecha)", () => {
    expect(ler("components/ui/drawer.tsx")).toMatch(/abrirCamada\(\{ fechar:/);
    expect(ler("components/ui/modal.tsx")).toMatch(/abrirCamada\(\{ fechar:/);
  });
});

describe("app do gestor: gaveta comum no iPhone", () => {
  it("o painel da gaveta respeita o relógio e a barra de início (Filtros › Ver a lista ficava sob a barra)", () => {
    expect(ler("components/ui/drawer.tsx")).toMatch(/flex flex-col transition-transform[^"]* pt-\[var\(--area-segura-topo\)\] pb-\[var\(--area-segura-baixo\)\]"/);
  });
});

describe("app do gestor: toque de 44 px no topo do celular", () => {
  // o robô mediu 36x36 (lupa, conversas, sino) e 32x32 (Sair); no computador o tamanho continua o mesmo (max-lg)
  const CEL = "max-lg:min-w-11 max-lg:min-h-11";
  it("sino, Sair e conversas têm 44 px só abaixo do lg; a lupa (só no celular) usa o touch-target", () => {
    const h = ler("components/layout/header.tsx");
    expect(h).toMatch(new RegExp(`transition-colors ${CEL}[^"]*"\\s*title="Notificações"`));
    expect(h).toMatch(new RegExp(`p-2 rounded-lg ${CEL}[^"]*"\\s*title="Sair" aria-label="Sair"`));
    expect(ler("components/chat/icone-conversas.tsx")).toContain(CEL);
    expect(ler("components/layout/busca-global.tsx")).toMatch(/className="md:hidden p-2 touch-target/);
  });
});

describe("app do gestor: Mais filtros no celular", () => {
  it("a lista abre acima da barra de baixo e cabe na tela (antes: 70vh abaixo do botão, até 1074 px numa tela de 844)", () => {
    const c = ler("components/listagem/barra-filtros.tsx");
    expect(c).toMatch(/data-menu-filtros/);
    expect(c).toMatch(/className="absolute z-40 left-0 sm:left-auto sm:right-0 mt-1 w-64 max-h-\[70vh\][^"]*max-sm:fixed max-sm:inset-x-3 max-sm:w-auto max-sm:mt-0 max-sm:bottom-\[calc\(4\.5rem\+var\(--area-segura-baixo\)\)\] max-sm:max-h-\[55dvh\]"/);
  });
});
