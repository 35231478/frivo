// @vitest-environment happy-dom
/**
 * Acesso e contador, PR 5, a regra pura e a tela do pacote mensal (Configurações › Contador › Pacote mensal):
 *  - os meses oferecidos (o anterior é o padrão), o mês que serve, o tamanho, o LEIA-ME, o trecho do e-mail e a
 *    situação do envio;
 *  - a tela: enviar pergunta antes e mostra o envio no histórico; o erro aparece; sem contador ou sem e-mail o botão
 *    fica desligado e a tela diz por quê; "Baixar ZIP" aponta para o mês escolhido.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  LIMITE_ANEXO_BYTES, conferirMes, leiaMe, mensagemDoPacote, mesAnterior, mesesDoPacote, situacaoDosEnvios, tamanhoLegivel, vaiComoLink,
  type EnvioPacoteTela,
} from "@/lib/contador/pacote";

vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ confirmou: true, perguntas: [] as any[], toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  confirmar: vi.fn(async (o: any) => { avisos.perguntas.push(o); return avisos.confirmou; }),
  toast: vi.fn((t: string) => { avisos.toasts.push(t); }),
}));

const RESUMO = { mes: "2026-11", nfseEmitidas: 3, nfseRecebidas: 1, nfeRecebidas: 2, arquivos: 16, pendencias: [] as string[] };

describe("a regra pura", () => {
  it("meses: o atual e os 12 anteriores, o padrão é o que acabou de fechar (virada de ano também)", () => {
    expect(mesAnterior("2026-12-22")).toBe("2026-11");
    expect(mesAnterior("2027-01-05")).toBe("2026-12");
    const m = mesesDoPacote("2027-01-05");
    expect(m).toHaveLength(13);
    expect(m[0]).toEqual({ valor: "2027-01", rotulo: "Janeiro de 2027" });
    expect(m[1]).toEqual({ valor: "2026-12", rotulo: "Dezembro de 2026" });
    expect(m[12].valor).toBe("2026-01");
  });

  it("o mês que serve: AAAA-MM e não depois do mês de hoje", () => {
    expect(conferirMes("2026-11", "2026-12-22")).toBeNull();
    expect(conferirMes("2026-12", "2026-12-22")).toBeNull();
    expect(conferirMes("2027-01", "2026-12-22")).toContain("já começou");
    expect(conferirMes("2026-13", "2026-12-22")).toContain("válido");
    expect(conferirMes(undefined, "2026-12-22")).toContain("válido");
  });

  it("tamanho e limite do anexo (10 MB)", () => {
    expect(tamanhoLegivel(300)).toBe("1 KB");
    expect(tamanhoLegivel(830 * 1024)).toBe("830 KB");
    expect(tamanhoLegivel(1.25 * 1024 * 1024)).toBe("1,3 MB");
    expect(LIMITE_ANEXO_BYTES).toBe(10 * 1024 * 1024);
    expect(vaiComoLink(LIMITE_ANEXO_BYTES)).toBe(false);
    expect(vaiComoLink(LIMITE_ANEXO_BYTES + 1)).toBe(true);
  });

  it("LEIA-ME: o mês, as pastas com as contagens e o que ficou de fora", () => {
    const t = leiaMe({ ...RESUMO, pendencias: ["NFS-e emitida 101 (PDF): o PlugNotas não respondeu"] }, { empresa: "Clima Total", geradoEm: "22/12/2026 10:00" });
    expect(t).toContain("Pacote do contador - Clima Total");
    expect(t).toContain("Mês: Novembro de 2026");
    expect(t).toContain("NFS-e emitidas no mês (3)");
    expect(t).toContain("NF-e recebidas no mês (2)");
    expect(t).toContain("  - NFS-e emitida 101 (PDF): o PlugNotas não respondeu");
    expect(t).toContain("\r\n");
  });

  it("o trecho do e-mail: anexo ou botão com a validade; o que ficou de fora", () => {
    expect(mensagemDoPacote(RESUMO, { comoLink: false, tamanho: "830 KB" })).toBe(
      "<p>6 notas: 3 NFS-e emitidas, 1 NFS-e recebidas e 2 NF-e recebidas.</p><p>O arquivo segue em anexo (830 KB).</p>",
    );
    const link = mensagemDoPacote({ ...RESUMO, pendencias: ["a", "b"] }, { comoLink: true, tamanho: "12,0 MB", validade: "29/12/2026 às 10:00" });
    expect(link).toContain("vai pelo botão abaixo, que vale até 29/12/2026 às 10:00");
    expect(link).toContain("2 arquivos ficaram de fora");
    expect(mensagemDoPacote({ ...RESUMO, nfseEmitidas: 0, nfseRecebidas: 0, nfeRecebidas: 0 }, { comoLink: false, tamanho: "40 KB" })).toContain("Nenhuma nota no mês.");
  });

  it("situação: todos receberam, parte, nenhum", () => {
    expect(situacaoDosEnvios(2, 2)).toBe("ENVIADO");
    expect(situacaoDosEnvios(1, 2)).toBe("PARCIAL");
    expect(situacaoDosEnvios(0, 2)).toBe("FALHOU");
  });
});

let root: Root | null = null, caixa: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount()); caixa?.remove(); root = null; caixa = null;
  avisos.perguntas = []; avisos.toasts = []; avisos.confirmou = true;
  vi.unstubAllGlobals();
});
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector<T>(s);
const $$ = (s: string) => [...document.body.querySelectorAll<HTMLElement>(s)];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });

const ENVIO: EnvioPacoteTela = {
  id: "p1", mes: "2026-10", situacao: "ENVIADO", destinatarios: ["renata@contabil.exemplo"], notas: 12, arquivos: 30, tamanho: 830 * 1024,
  comoLink: false, expiraEm: null, pendencias: 0, erro: null, automatico: false, enviadoPor: "Marina Duarte", criadoEm: "2026-11-03T13:15:00.000Z",
};

async function tela(p: Partial<{ inicial: EnvioPacoteTela[]; contadores: number; emailConfigurado: boolean }> = {}) {
  const { PacoteContador } = await import("@/components/contador/pacote-contador");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PacoteContador, {
      inicial: p.inicial ?? [], meses: mesesDoPacote("2026-12-22"), padrao: "2026-11", contadores: p.contadores ?? 2, emailConfigurado: p.emailConfigurado ?? true,
    }));
  });
  await esperar();
}

describe("Configurações › Contador › Pacote mensal", () => {
  it("abre no mês que acabou de fechar; o histórico vazio diz; Baixar aponta para o mês escolhido", async () => {
    await tela();
    const sel = $<HTMLSelectElement>("[data-mes-pacote]")!;
    expect(sel.value).toBe("2026-11");
    expect($("[data-pacote-vazio]")?.textContent).toContain("Nenhum pacote enviado");
    expect($<HTMLAnchorElement>("[data-baixar-pacote]")!.getAttribute("href")).toBe("/api/contador/pacote/baixar?mes=2026-11");
    await act(async () => { sel.value = "2026-10"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    expect($<HTMLAnchorElement>("[data-baixar-pacote]")!.getAttribute("href")).toBe("/api/contador/pacote/baixar?mes=2026-10");
  });

  it("o histórico: mês, situação, quem, quantas notas, tamanho e como foi, para quem", async () => {
    await tela({ inicial: [ENVIO, { ...ENVIO, id: "p2", situacao: "PARCIAL", comoLink: true, expiraEm: "2026-11-10T13:15:00.000Z", pendencias: 2, erro: "joao@contabil.exemplo: caixa cheia" }] });
    const [a, b] = $$("[data-pacote-envio]");
    expect(a.textContent).toContain("Outubro de 2026");
    expect(a.querySelector("[data-pacote-situacao]")?.textContent).toBe("Enviado");
    expect(a.querySelector("[data-pacote-detalhe]")?.textContent).toBe("03/11/2026 às 10:15 por Marina Duarte · 12 notas · 830 KB, anexo");
    expect(a.querySelector("[data-pacote-para]")?.textContent).toBe("Para: renata@contabil.exemplo");
    expect(b.querySelector("[data-pacote-situacao]")?.textContent).toBe("Enviado em parte");
    expect(b.querySelector("[data-pacote-detalhe]")?.textContent).toContain("link até 10/11/2026 às 10:15");
    expect(b.querySelector("[data-pacote-pendencias]")?.textContent).toContain("2 arquivos ficaram de fora");
    expect(b.querySelector("[data-pacote-envio-erro]")?.textContent).toContain("caixa cheia");
  });

  it("enviar: pergunta antes (cancelar não envia); confirmado, manda o mês e põe o envio no topo do histórico", async () => {
    const pedidos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      pedidos.push({ url, corpo: JSON.parse(init.body) });
      return json({ envio: { ...ENVIO, id: "novo", mes: "2026-11", criadoEm: "2026-12-22T13:00:00.000Z" } }, 201);
    }));
    await tela({ inicial: [ENVIO] });
    avisos.confirmou = false;
    await clicar($("[data-enviar-pacote]"));
    expect(avisos.perguntas[0]).toMatchObject({ titulo: "Enviar o pacote de Novembro de 2026?", confirmarTexto: "Enviar agora" });
    expect(avisos.perguntas[0].mensagem).toContain("2 contadores com acesso");
    // Sem a conferência do mês (falhou ou ainda carrega), a confirmação não finge que está tudo certo
    expect(avisos.perguntas[0].mensagem).toContain("A conferência do mês não terminou: pode haver pendência.");
    expect(pedidos).toEqual([]);

    avisos.confirmou = true;
    await clicar($("[data-enviar-pacote]"));
    expect(pedidos).toEqual([{ url: "/api/contador/pacote", corpo: { mes: "2026-11" } }]);
    expect($$("[data-pacote-envio]").map((e) => e.dataset.pacoteEnvio)).toEqual(["novo", "p1"]);
    expect(avisos.toasts).toContain("Pacote de Novembro de 2026 enviado.");
  });

  it("enviar: a confirmação repete o que falta no mês escolhido", async () => {
    const semComprovante = { id: "pagasSemComprovante", texto: "2 despesas pagas sem comprovante nem anexo.", href: "/financeiro/contas-pagar" };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const mes = new URL(url, "http://localhost").searchParams.get("mes");
      return json({ mes, avisos: mes === "2026-11" ? [semComprovante] : [], situacao: { fechado: false } });
    }));
    await tela();
    avisos.confirmou = false;
    await clicar($("[data-enviar-pacote]"));
    expect(avisos.perguntas[0].mensagem).toBe("Vai para os 2 contadores com acesso, um e-mail para cada.\n\nPendente no mês:\n• 2 despesas pagas sem comprovante nem anexo.");
    const sel = $<HTMLSelectElement>("[data-mes-pacote]")!;
    await act(async () => { sel.value = "2026-10"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
    await clicar($("[data-enviar-pacote]"));
    expect(avisos.perguntas[1].mensagem).toBe("Vai para os 2 contadores com acesso, um e-mail para cada.");
  });

  it("o servidor recusa, ou o envio sai sem ninguém receber: a tela mostra o motivo", async () => {
    let resposta = json({ erro: "O e-mail da empresa não está configurado." }, 409);
    vi.stubGlobal("fetch", vi.fn(async () => resposta));
    await tela();
    await clicar($("[data-enviar-pacote]"));
    expect($("[data-pacote-erro]")?.textContent).toContain("não está configurado");
    resposta = json({ envio: { ...ENVIO, id: "f1", situacao: "FALHOU", erro: "renata@contabil.exemplo: caixa cheia" } }, 201);
    await clicar($("[data-enviar-pacote]"));
    expect($("[data-pacote-erro]")?.textContent).toContain("caixa cheia");
    expect($('[data-pacote-envio="f1"] [data-pacote-situacao]')?.textContent).toBe("Não enviado");
  });

  it("sem contador ou sem o e-mail da empresa: Enviar desligado e a tela diz por quê (Baixar continua)", async () => {
    await tela({ contadores: 0 });
    expect($<HTMLButtonElement>("[data-enviar-pacote]")!.disabled).toBe(true);
    expect($("[data-pacote-aviso]")?.textContent).toContain("Nenhum contador com acesso");
    expect($("[data-baixar-pacote]")).toBeTruthy();
    await act(async () => root?.unmount()); caixa?.remove();
    await tela({ emailConfigurado: false });
    expect($<HTMLButtonElement>("[data-enviar-pacote]")!.disabled).toBe(true);
    expect($("[data-pacote-aviso]")?.textContent).toContain("e-mail da empresa não está configurado");
  });
});
