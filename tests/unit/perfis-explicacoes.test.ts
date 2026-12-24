// @vitest-environment happy-dom
/**
 * Perfis de acesso para quem nunca viu o Frivo: cada módulo e cada permissão especial da matriz diz o que faz, na ⓘ.
 * Módulo ou permissão nova sem explicação reprova aqui.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PRESETS, SECOES, permissoesTotais, permissoesVazias, ehRestritiva } from "@/lib/permissoes";
import { especiais } from "@/lib/perfis/matriz";
import { avisoDaLinha, EXPLICACAO_ACAO, EXPLICACAO_MODULO, explicacaoDaAcao } from "@/lib/perfis/explicacoes";
import { EditorPerfil } from "@/components/cadastros/editores/editor-perfil";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/configuracoes/perfis" }));

const modulos = SECOES.flatMap((s) => s.modulos);
const modulo = (id: string) => modulos.find((m) => m.id === id)!;

describe("toda chave tem explicação", () => {
  it("cada módulo e cada permissão especial, sem texto sobrando de chave que não existe mais", () => {
    expect(Object.keys(EXPLICACAO_MODULO).sort()).toEqual(modulos.map((m) => m.id).sort());
    expect(Object.keys(EXPLICACAO_ACAO).sort()).toEqual(modulos.flatMap((m) => especiais(m).map((a) => `${m.id}.${a}`)).sort());
  });
  it("frase curta, com ponto; a que limita começa por \"Limita:\"", () => {
    for (const t of [...Object.values(EXPLICACAO_MODULO), ...Object.values(EXPLICACAO_ACAO)]) {
      expect(t.endsWith("."), t).toBe(true);
      expect(t.length, t).toBeLessThanOrEqual(110);
    }
    for (const m of modulos) for (const a of especiais(m)) expect(explicacaoDaAcao(m.id, a)!.startsWith("Limita:"), `${m.id}.${a}`).toBe(ehRestritiva(a));
  });
});

describe("aviso da linha que não vale sozinha", () => {
  it("permissão marcada sem Ver; conciliar sem o fluxo de caixa; o resto não avisa", () => {
    const p = permissoesVazias();
    expect(avisoDaLinha(p, modulo("clientes"))).toBeNull();
    expect(avisoDaLinha({ ...p, clientes: { criar: true } }, modulo("clientes"))).toContain("Sem “Ver”");
    expect(avisoDaLinha({ ...p, clientes: { visualizar: true, criar: true } }, modulo("clientes"))).toBeNull();
    expect(avisoDaLinha({ ...p, ordens: { verSoProprios: true } }, modulo("ordens"))).toBeNull();
    expect(avisoDaLinha({ ...p, admissao: { gerenciar: true } }, modulo("admissao"))).toBeNull();
    expect(avisoDaLinha({ ...p, financeiro: { visualizar: true, conciliar: true } }, modulo("financeiro"))).toContain("Fluxo de caixa");
  });
  it("nenhum perfil pronto do escritório nasce com aviso", () => {
    for (const [tipo, p] of Object.entries({ ...PRESETS, TOTAL: permissoesTotais() })) {
      if (tipo === "TECNICO" || tipo === "AUXILIAR") continue; // entram pelo app, não pelo escritório
      expect(modulos.map((m) => avisoDaLinha(p, m)).filter(Boolean), tipo).toEqual([]);
    }
  });
});

describe("no editor", () => {
  let root: Root; let caixa: HTMLDivElement;
  beforeEach(async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(EditorPerfil, { item: null, aberto: true, onFechar() {}, onSalvo() {} } as any)); });
  });
  afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });

  it("cada módulo e cada permissão tem a ⓘ com o texto", () => {
    const dicas = [...document.querySelectorAll('[role="tooltip"]')].map((d) => d.textContent);
    for (const m of modulos) expect(dicas).toContain(EXPLICACAO_MODULO[m.id]);
    expect(dicas).toContain(EXPLICACAO_ACAO["ordens.garantiaCortesia"]);
  });
  it("marcar Criar sem Ver avisa na linha; marcar Ver tira o aviso", async () => {
    const marcar = (k: string) => act(async () => { document.querySelector<HTMLInputElement>(`[data-permissao="${k}"]`)!.click(); });
    await marcar("clientes.criar");
    expect(document.querySelector('[data-aviso-linha="clientes"]')?.textContent).toContain("Sem “Ver”");
    await marcar("clientes.visualizar");
    expect(document.querySelector('[data-aviso-linha="clientes"]')).toBeNull();
  });
});
