// @vitest-environment happy-dom
/**
 * Configurações › App do colaborador: as chaves que já agiam e não tinham opção (atendimento anterior de outra OS, locais da
 * unidade externa, situação do equipamento, primeiro acesso), nos dois sentidos: da tela ao que a API grava e ao que a regra
 * do app decide no aparelho (as mesmas funções, com e sem sinal). E os textos que prometiam mais do que a opção faz.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO, normalizarConfigApp, type ConfigApp } from "@/lib/tecnico/config-app";
import { faltasDaSituacao } from "@/lib/tecnico/situacao-equipamento";
import { guiaAbre, listaPrimeiroAcesso, regrasPrimeiroAcessoSchema } from "@/lib/tecnico/primeiro-acesso";
import { regrasSituacaoSchema } from "@/lib/tecnico/regras-situacao";
import { LOCAIS_EXTERNA_PADRAO, locaisExternaSchema } from "@/lib/tecnico/unidade-externa";
import { podeGaleria, type OndeFoto } from "@/lib/tecnico/camera";
import { acaoPrincipalDaOs } from "@/lib/tecnico/acao-os";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
let root: Root | null = null; let caixa: HTMLDivElement; let fetchFalso: ReturnType<typeof vi.fn>;
beforeEach(() => { fetchFalso = vi.fn(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", fetchFalso); });
afterEach(() => { act(() => root?.unmount()); root = null; caixa?.remove(); vi.unstubAllGlobals(); });
const $ = <T extends Element = HTMLElement>(s: string) => caixa.querySelector(s) as T | null;
const esperar = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const chave = (rotulo: string) => [...caixa.querySelectorAll("label")].find((l) => l.textContent?.includes(rotulo))?.querySelector("button[role=switch]");
async function digitar(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); }); await esperar();
}
async function montar(inicial: ConfigApp = CONFIG_APP_PADRAO, appLigado = true) {
  const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(AppColaboradorClient, { inicial, appLigado })); }); await esperar();
}
/** Salva e devolve o corpo do PUT e a configuração que o app passa a ler */
async function salvar() {
  fetchFalso.mockClear();
  await clicar($("[data-salvar]"));
  const corpo = JSON.parse(fetchFalso.mock.calls[0][1].body);
  return { corpo, app: normalizarConfigApp(corpo) };
}

describe("as chaves que não tinham opção", () => {
  it("atendimento anterior de outra OS: ligado de fábrica; desliga e liga", async () => {
    await montar();
    const c = () => chave("Mostrar o atendimento anterior de outra OS");
    expect(c()!.getAttribute("aria-checked")).toBe("true");
    await clicar(c());
    expect((await salvar()).app.anteriorOutrasOs).toBe(false);
    await clicar(c());
    expect((await salvar()).app.anteriorOutrasOs).toBe(true);
  });

  it("situação do equipamento: Obrigatória, Opcional e Desligada mudam o que falta no app; a foto do problema também", async () => {
    const eq = (situacao: string | null) => ({ feito: true, observacao: null, situacao, necessidade: "Placa queimada", fotos: [], situacaoAudio: null }) as never;
    await montar();
    let s = await salvar();
    expect(s.corpo.appSituacaoEquipamento).toBeNull(); // o padrão de fábrica continua sendo a coluna vazia
    expect(faltasDaSituacao(eq(null), s.app.situacaoEquipamento, false)).toEqual(["situacao"]);
    expect(faltasDaSituacao(eq("PARADO"), s.app.situacaoEquipamento, false)).toEqual([]);
    await clicar(chave("Exigir a foto do problema"));
    s = await salvar();
    expect(regrasSituacaoSchema.safeParse(s.corpo.appSituacaoEquipamento).success).toBe(true);
    expect(faltasDaSituacao(eq("PARADO"), s.app.situacaoEquipamento, false)).toEqual(["foto"]);
    await clicar($("[data-modo-situacao='OPCIONAL']"));
    s = await salvar();
    expect(faltasDaSituacao(eq(null), s.app.situacaoEquipamento, false)).toBeUndefined();
    await clicar($("[data-modo-situacao='DESLIGADA']"));
    expect(chave("Exigir a foto do problema")).toBeFalsy();
    s = await salvar();
    expect(faltasDaSituacao(eq("PARADO"), s.app.situacaoEquipamento, false)).toBeUndefined();
  });

  it("primeiro acesso: desligado, o guia não abre; por item, Obrigatório, Recomendado e Desligado; o texto da LGPD fica", async () => {
    await montar({ ...CONFIG_APP_PADRAO, primeiroAcesso: { ...CONFIG_APP_PADRAO.primeiroAcesso, textoLgpd: "Texto da empresa" } });
    const lista = (a: ConfigApp) => listaPrimeiroAcesso(a.primeiroAcesso, {}, { pix: true });
    const abre = (a: ConfigApp) => guiaAbre({ ativo: a.primeiroAcesso.ativo, passos: lista(a), emAndamento: false, noMeuDia: true, travado: false });
    await clicar($("[data-item-acesso='foto'] [data-modo-item='OBRIGATORIO']"));
    await clicar($("[data-item-acesso='assinatura'] [data-modo-item='DESLIGADO']"));
    let s = await salvar();
    expect(regrasPrimeiroAcessoSchema.safeParse(s.corpo.appPrimeiroAcesso).success).toBe(true);
    expect(lista(s.app).find((i) => i.item === "foto")?.modo).toBe("OBRIGATORIO");
    expect(lista(s.app).some((i) => i.item === "assinatura")).toBe(false);
    expect(abre(s.app)).toBe(true);
    await clicar(chave("Guiar o primeiro acesso"));
    expect($("[data-item-acesso]")).toBeNull();
    s = await salvar();
    expect([abre(s.app), s.app.primeiroAcesso.textoLgpd]).toEqual([false, "Texto da empresa"]);
  });

  it("locais da unidade externa: a lista da empresa, vazia e no limite; acima dele, o erro e o Salvar travado", async () => {
    await montar();
    const campo = () => $("[data-input-locais-externa]");
    await digitar(campo(), "Laje, Cobertura,  laje ,");
    expect((await salvar()).app.locaisExterna).toEqual(["Laje", "Cobertura"]);
    await digitar(campo(), "");
    let s = await salvar();
    expect([s.corpo.appLocaisExterna, s.app.locaisExterna]).toEqual([[], []]);
    await digitar(campo(), Array.from({ length: 12 }, (_, i) => `Local ${i}`).join(", "));
    s = await salvar();
    expect(locaisExternaSchema.safeParse(s.corpo.appLocaisExterna).success).toBe(true);
    for (const [v, erro] of [[Array.from({ length: 13 }, (_, i) => `Local ${i}`).join(","), "No máximo 12 opções do Local."], ["x".repeat(41), "Cada opção do Local tem até 40 caracteres."]]) {
      await digitar(campo(), v);
      expect($("[data-locais-externa-invalido]")!.textContent).toBe(erro);
      expect($<HTMLButtonElement>("[data-salvar]")!.disabled).toBe(true);
    }
  });

  it("Voltar ao padrão inclui as quatro e não grava; o texto da LGPD fica", async () => {
    await montar({ ...CONFIG_APP_PADRAO, anteriorOutrasOs: false, locaisExterna: [], situacaoEquipamento: { situacao: "DESLIGADA", fotoProblema: "OBRIGATORIA" },
      primeiroAcesso: { ativo: false, textoLgpd: "Texto da empresa", itens: { ...CONFIG_APP_PADRAO.primeiroAcesso.itens, foto: "DESLIGADO" } } });
    await clicar($("[data-voltar-ao-padrao]"));
    expect(fetchFalso).not.toHaveBeenCalled();
    expect($<HTMLInputElement>("[data-input-locais-externa]")!.value).toBe(LOCAIS_EXTERNA_PADRAO.join(", "));
    const { app } = await salvar();
    expect(app).toEqual({ ...CONFIG_APP_PADRAO, primeiroAcesso: { ...CONFIG_APP_PADRAO.primeiroAcesso, textoLgpd: "Texto da empresa" } });
  });
});

describe("a dica diz o que acontece", () => {
  const dica = async (rotulo: string) => { await clicar($(`button[aria-label*='${rotulo}']`)); return (document.body.textContent ?? "").replace(/\s+/g, " "); };
  it("Foto somente pela câmera: o que trava e o que continua aceitando a galeria", async () => {
    await montar();
    expect(await dica("Foto somente pela câmera")).toContain("Fotos gerais da OS, cupom de despesa e chat continuam aceitando a galeria.");
    const galeria = (ligada: boolean, onde: OndeFoto[]) => onde.map((o) => podeGaleria({ fotoSomenteCamera: ligada }, o));
    expect(galeria(true, ["equipamento", "ficha", "etiqueta", "geralOs", "despesa", "chat"])).toEqual([false, false, false, true, true, true]);
    expect(galeria(false, ["equipamento", "ficha", "etiqueta", "geralOs", "despesa", "chat"])).toEqual([true, true, true, true, true, true]);
  });
  it("Avisar o cliente: desligado, A caminho some e Cheguei continua", async () => {
    await montar();
    expect(await dica("Avisar o cliente")).toContain("Desligado: “A caminho” some, “Cheguei” continua e o cliente não recebe o aviso.");
    const acao = (avisarCliente: boolean) => acaoPrincipalDaOs({ previa: true, avisarCliente, aCaminho: false } as never);
    expect([acao(true), acao(false)]).toEqual([{ tipo: "cheguei", aCaminho: true }, { tipo: "cheguei" }]);
  });
  it("módulo desligado: aponta Módulos no grupo Empresa, e as opções do app somem", async () => {
    await montar(CONFIG_APP_PADRAO, false);
    expect($("[data-app-desligado-config]")!.textContent).toContain("Configurações › Empresa › Módulos");
    expect($("[data-secao-primeiro-acesso]")).toBeNull();
  });
});
