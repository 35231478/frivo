// @vitest-environment happy-dom
/**
 * D1 — PAUSAR / IMPEDIMENTO nas telas (componentes de verdade): o botão só na atividade em andamento; o modal com os
 * motivos da empresa (motivo obrigatório; "Outro" pede o texto); a faixa "Pausada: motivo, há X" com Retomar e,
 * no impedimento, "Encerrar a visita: não concluída" (com confirmação). E o escritório: OS, lista, Pendências,
 * relatório interno (o cliente nunca vê).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", () => ({ toast: avisos.toast, confirmar: avisos.confirmar }));
const lerArq = (f: string) => readFileSync(join(process.cwd(), f), "utf8");
// A câmera do app depende do contexto do aparelho: aqui, um botão que "tira" uma foto fictícia
vi.mock("@/components/tecnico/captura", async () => {
  const { createElement: h } = await import("react");
  return {
    BotaoDitar: () => null, // o Ditar (voz) tem o próprio teste: tecnico-ditado-ui
    BotaoFoto: (p: { onFoto: (d: string) => void; rotulo?: string }) => h("button", { type: "button", "data-botao-foto": "", onClick: () => p.onFoto("data:image/jpeg;base64,Zm90bw==") }, p.rotulo),
    Miniatura: (p: { alt: string; onRemover?: () => void }) => h("button", { type: "button", "data-miniatura": p.alt, onClick: p.onRemover }, p.alt),
  };
});

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const esperar = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await act(async () => { await esperar(); });
}
async function clicar(el: Element | null) { await act(async () => { (el as HTMLElement).click(); await esperar(); }); }
async function digitar(el: Element | null, v: string) {
  await act(async () => {
    const i = el as HTMLTextAreaElement;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(i, v);
    i.dispatchEvent(new Event("input", { bubbles: true }));
    await esperar();
  });
}
beforeEach(() => { avisos.confirmar.mockReset(); avisos.confirmar.mockImplementation(async () => true); avisos.toast.mockClear(); });
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; document.body.innerHTML = ""; });

const MOTIVOS = [
  { id: "m1", nome: "Falta de peça/material", tipo: "IMPEDIMENTO", pedeTexto: false },
  { id: "m6", nome: "Almoço/intervalo", tipo: "INTERVALO", pedeTexto: false },
  { id: "m7", nome: "Outro", tipo: "IMPEDIMENTO", pedeTexto: true },
] as const;
const tela = (extra: Record<string, unknown> = {}) => ({ atividade: { id: "a1", titulo: "Visita", status: "EM_ANDAMENTO", tipoOs: null }, bloqueada: false, equipamentos: [], adicionais: [], ...extra }) as any;

describe("app: pausar", () => {
  it("o botão só aparece em andamento, sem pausa aberta e sem só-leitura", async () => {
    const { BotaoPausar } = await import("@/components/tecnico/pausa");
    for (const [x, aparece] of [[tela(), true], [tela({ atividade: { id: "a1", titulo: "", status: "AGENDADA", tipoOs: null } }), false], [tela({ pausa: { clientId: "c", motivo: "x", impedimento: true, inicio: new Date().toISOString() } }), false], [tela({ bloqueada: true }), false]] as const) {
      await montar(createElement(BotaoPausar, { r: { motivosPausa: MOTIVOS } as any, x, registrar: vi.fn() }));
      expect(!!$("[data-pausar]")).toBe(aparece);
      await act(async () => root?.unmount()); caixa?.remove();
    }
  });

  it("23/12, em dupla: a folha diz que a pausa vale para o colega; o sino tem legenda; a pausa de outra OS diz qual OS para", async () => {
    const { ModalPausar } = await import("@/components/tecnico/pausa");
    const pessoas = [["t1", "Ana Fictícia", true], ["t2", "Bruno Fictício", true], ["t3", "Caio Fictício", false]].map(([id, nome, presente]) => ({ id, nome, presente, responsavel: id === "t1", horas: null }));
    const presentes = { perguntar: true, informado: true, informadoEm: null, informadoPor: null, eu: "t1", pessoas };
    const abrir = async (r: any, os?: string) => { await montar(createElement(ModalPausar, { r: { motivosPausa: MOTIVOS, ...r }, x: tela(), os, registrar: vi.fn(), onFechar: vi.fn() } as any)); };
    const fechar = async () => { await act(async () => root?.unmount()); caixa?.remove(); };
    await abrir({ presentes }, "OS-0012");
    expect(document.body.textContent).toContain("Pausar OS-0012");
    expect($("[data-pausa-da-equipe]")!.textContent).toBe("A pausa vale também para Bruno."); // o Caio não está junto
    expect($("[data-legenda-sino]")!.textContent!.trim()).toBe("Avisa o escritório");
    await fechar();
    await abrir({ presentes: { ...presentes, pessoas: pessoas.slice(0, 1) } });
    expect(document.body.textContent).toContain("Pausar atividade");
    expect($("[data-pausa-da-equipe]")).toBeNull();
  });

  it("modal: motivo obrigatório (diz o que falta); escolher e pausar grava a operação com o motivo do cadastro", async () => {
    const { BotaoPausar } = await import("@/components/tecnico/pausa");
    const registrar = vi.fn(async () => {});
    await montar(createElement(BotaoPausar, { r: { motivosPausa: MOTIVOS } as any, x: tela(), registrar }));
    await clicar($("[data-pausar]"));
    const opcoes = $$("[data-motivo-pausa]");
    expect(opcoes.map((b) => b.getAttribute("data-motivo-pausa"))).toEqual(["Falta de peça/material", "Almoço/intervalo", "Outro"]);
    expect(opcoes.every((b) => b.className.includes("min-h-[48px]"))).toBe(true);
    // g2-30: sem "Avisa o escritório" em cada motivo — o sino marca os que avisam (o leitor de tela ouve o aviso)
    expect($("[data-motivo-pausa='Almoço/intervalo']")!.textContent).toBe("Almoço/intervalo");
    expect($("[data-motivo-pausa='Almoço/intervalo'] [data-avisa-escritorio]")).toBeNull();
    expect($("[data-motivo-pausa='Almoço/intervalo']")!.getAttribute("aria-label")).toBe("Almoço/intervalo");
    expect($("[data-motivo-pausa='Falta de peça/material']")!.textContent).toBe("Falta de peça/material");
    expect($("[data-motivo-pausa='Falta de peça/material'] [data-avisa-escritorio]")).not.toBeNull();
    expect($("[data-motivo-pausa='Falta de peça/material']")!.getAttribute("aria-label")).toBe("Falta de peça/material, avisa o escritório");
    // g2-30: sem repetir em cada motivo; 23/12: uma legenda só, que explica o sino
    expect(document.body.textContent!.split("Avisa o escritório")).toHaveLength(2);
    // g2-31: o botão principal padrão (não mais preto), fixo no rodapé da folha (g2-29)
    expect($("[data-confirmar-pausa]")!.className).toContain("bg-primary-600");
    expect($("[data-confirmar-pausa]")!.className).not.toContain("bg-ink");
    expect($("[data-rodape-pausar]")!.className).toContain("sticky bottom-0");
    expect(($("[data-confirmar-pausa]") as HTMLButtonElement).disabled).toBe(true);
    expect($("[data-falta-pausa]")!.textContent).toBe("Escolha o motivo da pausa.");
    await clicar($("[data-motivo-pausa='Falta de peça/material']"));
    expect($("[data-motivo-pausa='Falta de peça/material']")!.getAttribute("aria-checked")).toBe("true");
    await digitar($("[data-observacao-pausar]"), "peça chega amanhã");
    await clicar($("[data-confirmar-pausa]"));
    expect(registrar).toHaveBeenCalledTimes(1);
    const [ops] = registrar.mock.calls[0] as unknown as [any[]];
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ tipo: "pausar", atividadeId: "a1", dados: { motivoId: "m1", motivo: "Falta de peça/material", impedimento: true, observacao: "peça chega amanhã" } });
    expect(ops[0].dados.clientId).toMatch(/^[A-Za-z0-9_-]{8,}$/);
    // g2-33: um toast só, curto
    expect(avisos.toast).toHaveBeenCalledWith("Atividade pausada.");
    expect(avisos.toast).toHaveBeenCalledTimes(1);
    expect($("[data-modal-pausar]")).toBeNull(); // fechou
  });

  it("'Outro' pede o texto antes de pausar; intervalo não 'avisa o escritório'", async () => {
    const { BotaoPausar } = await import("@/components/tecnico/pausa");
    const registrar = vi.fn(async () => {});
    await montar(createElement(BotaoPausar, { r: { motivosPausa: MOTIVOS } as any, x: tela(), registrar }));
    await clicar($("[data-pausar]"));
    await clicar($("[data-motivo-pausa='Outro']"));
    expect($("[data-falta-pausa]")!.textContent).toBe("Escreva o motivo (pelo menos 3 letras).");
    expect(($("[data-confirmar-pausa]") as HTMLButtonElement).disabled).toBe(true);
    await digitar($("[data-observacao-pausar]"), "Portão trancado");
    expect($("[data-falta-pausa]")).toBeNull();
    await clicar($("[data-motivo-pausa='Almoço/intervalo']"));
    // foto opcional: vai para as fotos do serviço, com a legenda da pausa (um jeito só)
    expect($("[data-botao-foto]")!.textContent).toBe("Foto (opcional)");
    await clicar($("[data-botao-foto]"));
    expect($("[data-miniatura='foto da pausa']")).not.toBeNull();
    await clicar($("[data-confirmar-pausa]"));
    const [ops] = registrar.mock.calls[0] as unknown as [any[]];
    expect(ops[0].dados).toMatchObject({ motivo: "Almoço/intervalo", impedimento: false, observacao: "Portão trancado" });
    expect(ops[1]).toMatchObject({ tipo: "fotoOs", atividadeId: "a1", dados: { dataUrl: "data:image/jpeg;base64,Zm90bw==", equipamentoId: null, legenda: "Pausa: Almoço/intervalo" } });
    expect(ops[1].dados.clientId).not.toBe(ops[0].dados.clientId);
    expect(avisos.toast).toHaveBeenCalledWith("Atividade pausada.");
  });

  it("retrato antigo (sem a lista): os padrões, mandados sem id (o servidor confere pelo nome)", async () => {
    const { motivosDoRetrato } = await import("@/components/tecnico/pausa");
    const ms = motivosDoRetrato({} as any);
    expect(ms).toHaveLength(7);
    expect(ms.some((m) => /oficina/.test(m.nome))).toBe(false); // só na empresa que o tem
    expect(ms[0]).toEqual({ id: "padrao:Falta de peça/material", nome: "Falta de peça/material", tipo: "IMPEDIMENTO", pedeTexto: false });
    expect(motivosDoRetrato({ motivosPausa: MOTIVOS } as any)).toBe(MOTIVOS);
    const { BotaoPausar } = await import("@/components/tecnico/pausa");
    const registrar = vi.fn(async () => {});
    await montar(createElement(BotaoPausar, { r: {} as any, x: tela(), registrar }));
    await clicar($("[data-pausar]"));
    await clicar($("[data-motivo-pausa='Cliente ausente']"));
    await clicar($("[data-confirmar-pausa]"));
    expect((registrar.mock.calls[0] as unknown as [any[]])[0][0].dados).toMatchObject({ motivoId: null, motivo: "Cliente ausente", impedimento: true });
  });
});

describe("app: pausada", () => {
  const pausa = (impedimento: boolean) => ({ clientId: "c9", motivo: impedimento ? "Falta de peça/material" : "Almoço/intervalo", impedimento, inicio: new Date(Date.now() - 125 * 60_000).toISOString(), observacao: "peça amanhã" });

  it("faixa: motivo e há quanto tempo numa linha; Retomar grava; impedimento sem 'O escritório foi avisado'", async () => {
    const { FaixaPausa } = await import("@/components/tecnico/pausa");
    const registrar = vi.fn(async () => {});
    await montar(createElement(FaixaPausa, { x: tela({ pausa: pausa(true) }), registrar }));
    // g2-34: uma linha, o tempo junto do "Pausada" e depois o motivo (cinza: a pausa não é alerta)
    expect([...$("[data-texto-pausada]")!.children].map((s) => s.textContent)).toEqual(["Pausada há 2 h 5 min", "Falta de peça/material"]);
    expect($("[data-texto-pausada]")!.textContent).toBe("Pausada há 2 h 5 min · Falta de peça/material");
    expect($("[data-encerrar-nao-concluida]")!.textContent).toBe(" Encerrar sem concluir");
    expect($("[data-pausada]")!.className).not.toMatch(/atencao|atrasado/);
    expect($("[data-observacao-pausa]")!.textContent).toBe("peça amanhã");
    expect($("[data-pausada]")!.getAttribute("data-pausada")).toBe("impedimento");
    expect(document.body.textContent).not.toContain("O escritório foi avisado.");
    await clicar($("[data-retomar]"));
    expect(registrar).toHaveBeenCalledWith([{ tipo: "retomar", atividadeId: "a1", dados: { pausaClientId: "c9" } }]);
  });

  it("impedimento: encerrar pergunta antes; Cancelar não grava; confirmar grava 'naoConcluida'. Intervalo: sem encerrar", async () => {
    const { FaixaPausa } = await import("@/components/tecnico/pausa");
    const registrar = vi.fn(async () => {});
    await montar(createElement(FaixaPausa, { x: tela({ pausa: pausa(true) }), registrar }));
    // Item 15 (A26): a pergunta virou o modal com o "Recado para a próxima equipe" (opcional) — antes, o confirmar
    await clicar($("[data-encerrar-nao-concluida]"));
    expect($("[data-modal-encerrar-visita]")).not.toBeNull();
    // g2-35: a pergunta curta
    expect(document.body.textContent).toContain("Encerrar a visita sem concluir?");
    expect($("[data-motivo-encerrar]")!.textContent).toBe("Falta de peça/material. O escritório reagenda.");
    expect($("[data-recado-proxima]")).not.toBeNull();
    await clicar($("[data-cancelar-encerrar]"));
    expect($("[data-modal-encerrar-visita]")).toBeNull();
    expect(registrar).not.toHaveBeenCalled();
    await clicar($("[data-encerrar-nao-concluida]"));
    await clicar($("[data-confirmar-encerrar]"));
    expect(registrar).toHaveBeenCalledWith([{ tipo: "naoConcluida", atividadeId: "a1", dados: { pausaClientId: "c9" } }]);
    await act(async () => root?.unmount()); caixa?.remove();
    await montar(createElement(FaixaPausa, { x: tela({ pausa: pausa(false) }), registrar: vi.fn() }));
    expect($("[data-encerrar-nao-concluida]")).toBeNull();
    expect($("[data-pausada]")!.getAttribute("data-pausada")).toBe("intervalo");
    expect(document.body.textContent).not.toContain("O escritório foi avisado.");
  });

  it("encerrada como não concluída: a faixa diz o motivo e que aguarda reagendamento; sem pausa, nada", async () => {
    const { FaixaPausa } = await import("@/components/tecnico/pausa");
    await montar(createElement(FaixaPausa, { x: tela({ naoConcluida: { motivo: "Cliente ausente", em: new Date().toISOString() } }), registrar: vi.fn() }));
    // g2-36
    expect($("[data-visita-nao-concluida]")!.textContent).toBe("Não concluída: Cliente ausente. Aguardando reagendamento.");
    await act(async () => root?.unmount()); caixa?.remove();
    await montar(createElement(FaixaPausa, { x: tela(), registrar: vi.fn() }));
    expect(caixa!.innerHTML).toBe("");
  });
});

describe("telas: onde a pausa aparece", () => {
  it("app: a faixa na OS e no equipamento; o botão Pausar na OS (menu 'Mais opções'); pausada, o principal é 'Retomar' (sem Concluir) e a 'esquecida' não aparece", () => {
    // A moldura da OS (topo, faixa única, rodapé e menu) e as regras do botão e da faixa
    const mo = lerArq("components/tecnico/os-moldura.tsx");
    expect(mo).toContain("<FaixaPausa x={x} registrar={registrar} semRetomar />");
    expect(mo).toContain("{pausar && podePausar(x) && <BotaoPausar r={r} x={x} registrar={registrar} className={ITEM_MENU_OS} aoFechar={fechar} />}");
    // PR C: o estado do topo vem da regra única da linha (estadoDaLinha → "Pausada"), com o ponto de cor e o rótulo
    // g2-34: o motivo fica só na faixa (o topo diz "Pausada"); o ponto só pulsa com o cronômetro correndo (est.pulsa)
    // g2-36: a visita encerrada sem concluir diz "Não concluída" no topo (antes, "A fazer")
    expect(mo).toContain('const pausada = !!x.pausa && status === "EM_ANDAMENTO";');
    expect(mo).toContain("const est = x.naoConcluida ? ESTADO_NAO_CONCLUIDA : estadoDaLinha({ estado: ESTADO_DO_STATUS[status] ?? \"antes\", status, pausada, prazo: c.prazo, agora, faltaCompletar: c.faltaCompletar });");
    expect(mo).toContain('export const ESTADO_NAO_CONCLUIDA = { tom: "neutra", rotulo: "Não concluída", pulsa: false } as const;');
    // direção A: no cartão escuro o estado é um selo claro com o ponto (a mesma cor do tom) e o rótulo
    expect(mo).toContain('data-status={status} data-tom-estado={est.tom}>');
    expect(mo).toContain('PONTO_ESCURO[est.tom], est.pulsa && "ponto-pulsando")');
    const ex = lerArq("components/tecnico/execucao.tsx");
    expect(ex).toContain("const concluirNoMenu = !so && !x.pausa && !x.naoConcluida && acao.tipo !== \"concluir\" ? abrirConcluir : null;");
    const regras = lerArq("lib/tecnico/acao-os.ts");
    expect(regras).toContain('if (e.pausada) return { tipo: "retomar" };');
    expect(regras).toContain("if (e.esquecida && !e.pausada && !e.encerrada) return \"esquecida\";");
    expect(lerArq("components/tecnico/equipamento.tsx")).toContain("<FaixaPausa x={x} registrar={registrar} />");
    expect(lerArq("components/tecnico/meu-dia.tsx")).toContain("pausaDoCartao(c.atividadeId, c.pausa, fila)");
  });
  it("escritório: OS e lista mostram 'Pausada: motivo, há X'; Pendências e sino; relatório só na versão interna", () => {
    // QA-09: o "há X" vem do relógio do navegador (components/os/texto-pausada), não de new Date() na renderização
    expect(lerArq("components/os/os-atividades.tsx")).toContain("<TextoPausada pausa={p} />");
    expect(lerArq("components/ordens/ordens-lista-client.tsx")).toContain("{os.pausa && <StatusPill");
    expect(lerArq("components/ordens/ordens-lista-client.tsx")).toContain("<TextoPausada pausa={os.pausa} />");
    const pend = lerArq("lib/alertas/pendencias.ts");
    expect(pend).toContain('rotulo: "Atividades pausadas por impedimento"');
    expect(pend).toContain('rotulo: "Visitas não concluídas (reagendar)"');
    expect(lerArq("components/layout/header.tsx")).toContain('{doPainel("impedimentosAbertos")}');
    const doc = lerArq("components/relatorio/relatorio-os-documento.tsx");
    // Relatório único (21/12): as pausas ficam na OS, no sistema; o relatório (o mesmo para todos) não as mostra
    expect(doc).not.toContain('data-secao="pausas"');
    expect(doc).not.toContain("d.pausas");
    // o relatório de atividade (o do cliente, PDF e WhatsApp) não lê pausas
    expect(lerArq("lib/relatorio-atividade-pdf.ts")).not.toMatch(/pausa/i);
  });
});
