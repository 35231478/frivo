// @vitest-environment happy-dom
/**
 * Proposta 5.4 (CT-03, CT-07, CT-08): a tela. DOM real, dados fictícios.
 *  - faixa da ficha: vencendo (com os dias), vence hoje, vencido; nada fora dos dias de aviso;
 *  - diálogo Renovar: o fim sugerido, o erro do fim antes do atual (só depois da tentativa), o corpo do POST com o fim
 *    esperado, o reajuste que já chegou (ligado por padrão; desligado não vai) e o próximo só como informação;
 *  - status: "Aguardando assinatura" no menu e o atalho "Assinado: ativar" (a mesma confirmação, para Ativo);
 *  - formulário: o status inicial oferece "Aguardando assinatura"; as opções sem rotina (alertas e renovação
 *    automática) saíram do formulário e da ficha.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { STATUS_CONTRATO_NOVO } from "@/lib/contratos/vigencia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const ctx = vi.hoisted(() => ({ refresh: 0, toasts: [] as [string, string | undefined][] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => { ctx.refresh++; }, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/contratos/ct-1", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t?: string) => { ctx.toasts.push([m, t]); },
}));

const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

let root: Root, caixa: HTMLDivElement;
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}

type Chamada = { url: string; metodo: string; corpo: any };
let chamadas: Chamada[] = [];
function stubFetch(resposta: (c: Chamada) => [number, unknown]) {
  chamadas = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const c = { url: String(url), metodo: init?.method ?? "GET", corpo: init?.body ? JSON.parse(String(init.body)) : null };
    chamadas.push(c);
    const [status, json] = resposta(c);
    return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
  }));
}

beforeAll(async () => {
  await import("@/components/providers/permissoes-provider");
  await import("@/components/contratos/renovar-contrato");
  await import("@/components/contratos/status-contrato");
}, 180_000);
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; ctx.toasts = []; ctx.refresh = 0; });

const dados = (extra: Record<string, unknown> = {}) => ({
  contratoId: "ct-1", numero: "CT-0001", fimAtual: "2026-12-31", fimSugerido: "2027-12-31", situacao: "vencendo", dias: 23, reajuste: null, ...extra,
});

describe("faixa da ficha", () => {
  it("vencendo: a data, os dias e o aviso de que não é automática", async () => {
    const { FaixaRenovacao } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(FaixaRenovacao, { dados: dados() as any }));
    const faixa = $("[data-faixa-renovacao='vencendo']")!;
    expect(txt(faixa)).toContain("Vigência termina em 31/12/2026 (em 23 dias).");
    expect(txt(faixa)).toContain("A renovação não é automática: renove ou mude a situação do contrato.");
    expect(faixa.className).toContain("atencao");
    // O Renovar é um só: o do rodapé do contrato (CO-08)
    expect(faixa.querySelector("button")).toBeNull();
  });

  it("vence hoje, vencido (com os dias) e fora dos dias de aviso (sem faixa)", async () => {
    const { FaixaRenovacao } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(FaixaRenovacao, { dados: dados({ dias: 0 }) as any }));
    expect(txt($("[data-faixa-renovacao]"))).toContain("Vigência termina hoje (31/12/2026).");
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(FaixaRenovacao, { dados: dados({ situacao: "vencido", dias: -1 }) as any }));
    const faixa = $("[data-faixa-renovacao='vencido']")!;
    expect(txt(faixa)).toContain("Vigência terminou em 31/12/2026 (há 1 dia).");
    expect(faixa.className).toContain("atrasado");
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(FaixaRenovacao, { dados: dados({ situacao: null, dias: 200 }) as any }));
    expect($("[data-faixa-renovacao]")).toBeNull();
  });
});

describe("diálogo Renovar", () => {
  it("o fim sugerido já vem; renovar manda o fim novo e o fim que a pessoa viu; sucesso avisa e recarrega", async () => {
    stubFetch(() => [200, { ok: true, fimNovo: "2027-12-31", reajuste: null }]);
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: dados() as any }));
    await clicar($("[data-renovar-contrato]"));
    expect(($("#renovacao-fim") as HTMLInputElement).value).toBe("31/12/2027");
    expect(txt($("[data-dialogo-renovacao]"))).toContain("Data de término atual: 31/12/2026");
    // Sem o valor do contrato (nada a reajustar), só a chave Renovar
    expect(document.querySelectorAll("[data-dialogo-renovacao] [role='switch']")).toHaveLength(1);
    await clicar($("[data-confirmar-renovacao]"));
    expect(chamadas).toEqual([{ url: "/api/contratos/ct-1/renovacao", metodo: "POST", corpo: { fimNovo: "2027-12-31", fimEsperado: "2026-12-31", reajuste: null } }]);
    expect(ctx.toasts).toEqual([["Contrato renovado até 31/12/2027.", undefined]]);
    expect(ctx.refresh).toBe(1);
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); }); // a gaveta desliza para fora antes de sair
    expect($("[data-dialogo-renovacao]")).toBeNull();
  });

  it("fim novo antes do atual: o erro aparece só depois da tentativa e nada é enviado", async () => {
    stubFetch(() => [200, {}]);
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: dados() as any }));
    await clicar($("[data-renovar-contrato]"));
    await digitar($("#renovacao-fim"), "30/06/2026");
    expect($("[data-erro-fim-novo]")).toBeNull();
    await clicar($("[data-confirmar-renovacao]"));
    expect(txt($("[data-erro-fim-novo]"))).toBe("O novo fim precisa ser depois de 31/12/2026.");
    expect(chamadas).toHaveLength(0);
    await digitar($("#renovacao-fim"), "30/06/2027");
    expect($("[data-erro-fim-novo]")).toBeNull();
    await clicar($("[data-confirmar-renovacao]"));
    expect(chamadas[0].corpo.fimNovo).toBe("2027-06-30");
  });

  it("o reajuste que já chegou vem ligado e vai junto; desligado, não vai; o retorno do reajuste vira aviso", async () => {
    const reajuste = { aplicavel: true, ano: 2026, competencia: "dez/2026", percentual: "5%", pct: 5, valorAtual: 1000, valorNovo: 1050 };
    stubFetch(() => [200, { ok: true, reajuste: { texto: "Reajuste de 5% aplicado: R$ 1.000,00 → R$ 1.050,00." } }]);
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: dados({ reajuste }) as any }));
    await clicar($("[data-renovar-contrato]"));
    const chave = $("[data-chave-reajustar] [role='switch']")!;
    expect(chave.getAttribute("aria-checked")).toBe("true");
    expect(txt($("[data-dialogo-renovacao]"))).toContain("Previsto: 5% em dez/2026");
    expect(txt($("[data-confirmar-renovacao]"))).toBe("Renovar e reajustar");
    expect(txt($("[data-valor-reajustado]"))).toBe("Valor: R$ 1.000,00 → R$ 1.050,00");
    await clicar($("[data-confirmar-renovacao]"));
    expect(chamadas[0].corpo.reajuste).toEqual({ ano: 2026, valorEsperado: 1000 });
    expect(ctx.toasts.map((t) => t[0])).toContain("Reajuste de 5% aplicado: R$ 1.000,00 → R$ 1.050,00.");

    act(() => root.unmount()); caixa.remove();
    stubFetch(() => [200, { ok: true, reajuste: null }]);
    await montar(createElement(RenovarContrato, { dados: dados({ reajuste }) as any }));
    await clicar($("[data-renovar-contrato]"));
    await clicar($("[data-chave-reajustar] [role='switch']"));
    await clicar($("[data-confirmar-renovacao]"));
    expect(chamadas[0].corpo.reajuste).toBeNull();
  });

  it("o próximo reajuste (aniversário ainda não chegou) aparece só como informação e não vai no corpo", async () => {
    const reajuste = { aplicavel: false, ano: 2027, competencia: "mar/2027", percentual: "5%", valorAtual: 1000, valorNovo: 1050 };
    stubFetch(() => [200, { ok: true, reajuste: null }]);
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: dados({ reajuste }) as any }));
    await clicar($("[data-renovar-contrato]"));
    expect($("[data-chave-reajustar] [role='switch']")!.getAttribute("aria-checked")).toBe("false");
    expect(txt($("[data-chave-reajustar]"))).toContain("Previsto: 5% em mar/2027");
    await clicar($("[data-confirmar-renovacao]"));
    expect(chamadas[0].corpo.reajuste).toBeNull();
  });

  const valor = { mensal: 1000, itens: [{ descricao: "Mensalidade", quantidade: 1, valorUnitario: 1000, servicoId: null }], desconto: { tipo: null, valor: null } };

  it("percentual avulso (386): sem reajuste previsto, a pessoa liga Reajustar, digita e vê o valor novo; vai junto da renovação", async () => {
    stubFetch(() => [200, { ok: true, reajuste: { texto: "Reajuste de 7,5% aplicado: R$ 1.000,00 → R$ 1.075,00." } }]);
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: dados({ valor }) as any }));
    await clicar($("[data-renovar-contrato]"));
    await clicar($("[data-chave-reajustar] [role='switch']"));
    await clicar($("[data-confirmar-renovacao]"));
    expect(chamadas).toHaveLength(0); // falta o percentual
    expect(txt($("[data-chave-reajustar]"))).toContain("Informe um percentual entre -99,99 e 99,99");
    await digitar($("[data-renovar-percentual]"), "7,5");
    expect(txt($("[data-valor-reajustado]"))).toBe("Valor: R$ 1.000,00 → R$ 1.075,00");
    await clicar($("[data-confirmar-renovacao]"));
    expect(chamadas).toEqual([{ url: "/api/contratos/ct-1/renovacao", metodo: "POST", corpo: { fimNovo: "2027-12-31", fimEsperado: "2026-12-31", reajuste: { indice: "PERCENTUAL_FIXO", percentual: 7.5, valorEsperado: 1000 } } }]);
    expect(ctx.toasts.map((t) => t[0])).toContain("Reajuste de 7,5% aplicado: R$ 1.000,00 → R$ 1.075,00.");
  });

  it("a janela diz de que cobrança em diante vale o percentual: renovando, a da vigência nova; sem renovar, a deste mês", async () => {
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    const alcance = { renovando: { cobranca: "jan/2027", aniversario: "jan/2027" }, semRenovar: { cobranca: null, aniversario: null } };
    await montar(createElement(RenovarContrato, { dados: dados({ valor, alcance }) as any }));
    await clicar($("[data-renovar-contrato]"));
    await clicar($("[data-chave-reajustar] [role='switch']"));
    expect(txt($("[data-alcance-reajuste]"))).toBe("Vale a partir da cobrança de jan/2027. O que já virou cobrança não muda.");
    await clicar($("[data-chave-renovar] [role='switch']"));
    expect(txt($("[data-alcance-reajuste]"))).toBe("Vale nas cobranças previstas do mês atual em diante. O que já virou cobrança não muda.");
  });

  it("contrato por índice, sem percentual combinado: a gaveta abre no índice dele, diz o aniversário que espera e traz o acumulado", async () => {
    stubFetch((c) => c.url.includes("/indice?") ? [200, { percentual: 4.5, de: { ano: 2026, mes: 5 }, ate: { ano: 2027, mes: 4 } }] : [200, { ok: true, reajuste: null }]);
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: dados({ indice: "IPCA", aniversarioPendente: "mai/2027", valor: { mensal: 1500, itens: [], desconto: { tipo: null, valor: null } } }) as any }));
    await clicar($("[data-renovar-contrato]"));
    const chave = $("[data-chave-reajustar] [role='switch']")!;
    expect(chave.getAttribute("aria-checked")).toBe("false");
    expect(txt($("[data-chave-reajustar]"))).toContain("Pendente: aniversário de mai/2027, sem percentual");
    await clicar(chave);
    expect(($("[data-renovar-indice]") as HTMLSelectElement).value).toBe("IPCA");
    expect(($("[data-renovar-percentual]") as HTMLInputElement).value).toBe("4,5");
    expect(txt($("[data-valor-reajustado]"))).toBe("Valor: R$ 1.500,00 → R$ 1.567,50");
    await clicar($("[data-confirmar-renovacao]"));
    expect(chamadas.at(-1)!.corpo.reajuste).toEqual({ indice: "IPCA", percentual: 4.5, valorEsperado: 1500 });
  });

  it("cada chave vale sozinha: só Reajustar vai para o reajuste (o previsto trocado vira o percentual digitado); as duas desligadas, nada", async () => {
    const reajuste = { aplicavel: true, ano: 2026, competencia: "dez/2026", percentual: "5%", pct: 5, valorAtual: 1000, valorNovo: 1050 };
    stubFetch(() => [200, { ok: true, texto: "Reajuste de 6% aplicado: R$ 1.000,00 → R$ 1.060,00." }]);
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: dados({ valor, reajuste }) as any }));
    await clicar($("[data-renovar-contrato]"));
    await clicar($("[data-chave-renovar] [role='switch']"));
    expect($("[data-renovar-meses]")).toBeNull();
    expect(txt($("[data-confirmar-renovacao]"))).toBe("Reajustar");
    await digitar($("[data-renovar-percentual]"), "6");
    await clicar($("[data-confirmar-renovacao]"));
    expect(chamadas).toEqual([{ url: "/api/contratos/ct-1/reajuste", metodo: "POST", corpo: { acao: "PERCENTUAL", indice: "PERCENTUAL_FIXO", percentual: 6, valorEsperado: 1000 } }]);
    await clicar($("[data-renovar-contrato]"));
    await clicar($("[data-chave-reajustar] [role='switch']"));
    expect(($("[data-confirmar-renovacao]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("contrato que pede o aceite do cliente: o percentual avulso não liga aqui, com o caminho escrito", async () => {
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: dados({ valor, exigeAceite: true }) as any }));
    await clicar($("[data-renovar-contrato]"));
    expect(($("[data-chave-reajustar] [role='switch']") as HTMLButtonElement).disabled).toBe(true);
    expect(txt($("[data-chave-reajustar]"))).toContain("Este contrato pede o aceite do cliente");
  });

  it("recusa do servidor (outra pessoa renovou): o erro vira aviso e o diálogo fica aberto", async () => {
    stubFetch(() => [409, { erro: "O fim da vigência mudou (outra pessoa renovou ou editou). Atualize a tela." }]);
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: dados() as any }));
    await clicar($("[data-renovar-contrato]"));
    await clicar($("[data-confirmar-renovacao]"));
    expect(ctx.toasts).toEqual([["O fim da vigência mudou (outra pessoa renovou ou editou). Atualize a tela.", "erro"]]);
    expect(ctx.refresh).toBe(0);
    expect($("[data-dialogo-renovacao]")).toBeTruthy();
  });
});

describe("Aguardando assinatura (CT-07)", () => {
  it("o menu de status oferece \"Aguardando assinatura\"", async () => {
    stubFetch(() => [200, { avisos: [] }]);
    const { MudarStatusContrato } = await import("@/components/contratos/status-contrato");
    await montar(createElement(MudarStatusContrato, { contratoId: "ct-1", status: "ATIVO", podeMudar: true, podeCancelar: true }));
    expect($("[data-assinado-ativar]")).toBeNull();
    await clicar($("[data-mudar-status-contrato]"));
    expect(txt(document.body)).toContain("Aguardando assinatura");
    expect(txt(document.body)).toContain("Sem cobranças até ser assinado e ativado");
  });

  it("aguardando: o atalho \"Assinado: ativar\" abre a confirmação para Ativo e grava", async () => {
    stubFetch((c) => [200, c.metodo === "GET" ? { avisos: [] } : { ok: true }]);
    const { MudarStatusContrato } = await import("@/components/contratos/status-contrato");
    await montar(createElement(MudarStatusContrato, { contratoId: "ct-1", status: "AGUARDANDO_ASSINATURA", podeMudar: true, podeCancelar: true }));
    // o rótulo da pílula vem de lib/utils (LABELS_STATUS_CONTRATO, arquivo comum; a caixa de frase é pedido)
    expect(txt($("[data-mudar-status-contrato]")).toLowerCase()).toContain("aguardando assinatura");
    await clicar($("[data-assinado-ativar]"));
    expect($("[data-confirmar-status-contrato='ATIVO']")).toBeTruthy();
    const confirmar = [...document.querySelectorAll("[data-confirmar-status-contrato] button")].find((b) => txt(b) === "Confirmar");
    await clicar(confirmar);
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/contratos/ct-1/status", metodo: "PATCH", corpo: { status: "ATIVO" } });
    expect($("[data-assinado-ativar]")).toBeNull();
  });

  it("quem não edita contrato vê só a pílula, sem o atalho", async () => {
    const { MudarStatusContrato } = await import("@/components/contratos/status-contrato");
    await montar(createElement(MudarStatusContrato, { contratoId: "ct-1", status: "AGUARDANDO_ASSINATURA", podeMudar: false, podeCancelar: false }));
    expect($("[data-assinado-ativar]")).toBeNull();
    expect($("[data-mudar-status-contrato]")).toBeNull();
  });
});

describe("formulário e ficha (CT-07 e CT-08)", () => {
  it("o status inicial do contrato novo oferece Aguardando assinatura", () => {
    expect(STATUS_CONTRATO_NOVO).toContain("AGUARDANDO_ASSINATURA");
    const src = ler("components/forms/contrato-form.tsx");
    expect(src).toContain('label="Aguardar a assinatura"');
    expect(src).toContain("As cobranças começam quando o contrato for ativado");
  });
  it("as opções sem rotina (alertas por e-mail e renovação automática) saíram do formulário e da ficha", () => {
    for (const arquivo of ["components/forms/contrato-form.tsx", "components/contratos/contrato-visualizacao.tsx"]) {
      const src = ler(arquivo);
      for (const campo of ["renovacaoAutomatica", "notificarClienteRenovacao", "alertaEmailCliente", "renovacaoMeses"]) {
        expect(src, `${arquivo}: ${campo}`).not.toMatch(new RegExp(`${campo}\\b(?!.*CT-08)`));
      }
    }
  });
});

describe("D3 (como no CA): por mais N meses e a numeração das parcelas na renovação", () => {
  const d3 = (extra: Record<string, unknown> = {}) => dados({ inicio: "2026-01-01", periodicidade: "MENSAL", ...extra });

  it("vem com 12 meses e a prévia: hoje 1 a 12, renovado 1 a 24, as novas de 13/24 a 24/24", async () => {
    stubFetch(() => [200, { ok: true }]);
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: d3() as any }));
    await clicar($("[data-renovar-contrato]"));
    expect(($("[data-renovar-meses]") as HTMLInputElement).value).toBe("12");
    expect(txt($("[data-numeracao-renovacao]"))).toBe("Hoje: parcelas 1 a 12. Renovado até 31/12/2027: 1 a 24, e as novas seguem de 13/24 a 24/24.");
  });

  it("por mais 6 meses leva o fim a 30/06/2027 (último dia do mês) e é ele que vai no POST; a data avulsa limpa o N", async () => {
    stubFetch(() => [200, { ok: true }]);
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: d3() as any }));
    await clicar($("[data-renovar-contrato]"));
    await digitar($("[data-renovar-meses]"), "6");
    expect(($("#renovacao-fim") as HTMLInputElement).value).toBe("30/06/2027");
    expect(txt($("[data-numeracao-renovacao]"))).toBe("Hoje: parcelas 1 a 12. Renovado até 30/06/2027: 1 a 18, e as novas seguem de 13/18 a 18/18.");
    await digitar($("#renovacao-fim"), "15/03/2027");
    expect(($("[data-renovar-meses]") as HTMLInputElement).value).toBe("");
    expect(txt($("[data-numeracao-renovacao]"))).toContain("Renovado até 15/03/2027: 1 a 15");
    await clicar($("[data-confirmar-renovacao]"));
    expect(chamadas[0].corpo.fimNovo).toBe("2027-03-15");
  });

  it("trimestral conta por cobrança (4 por ano); fim inválido não mostra prévia", async () => {
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados: d3({ periodicidade: "TRIMESTRAL" }) as any }));
    await clicar($("[data-renovar-contrato]"));
    expect(txt($("[data-numeracao-renovacao]"))).toBe("Hoje: parcelas 1 a 4. Renovado até 31/12/2027: 1 a 8, e as novas seguem de 5/8 a 8/8.");
    await digitar($("#renovacao-fim"), "30/06/2026");
    expect($("[data-numeracao-renovacao]")).toBeNull();
  });
});
