// @vitest-environment happy-dom
/**
 * Pedido da sessão App: o "Cheguei" que não avisou o cliente por algo que o escritório resolve vira aviso no Resumo da
 * OS e no painel de Pendências, até o "Ciente". Regra pura e a tela.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "fs";
import { join } from "path";
import {
  avisosQuePedemAcao, causaDoAvisoNaoSaiu, causasDistintas, MOTIVO_CLIENTE_NAO_RECEBE, MOTIVO_CLIENTE_SEM_EMAIL, MOTIVO_EMPRESA_SEM_EMAIL,
  PREFIXO_FALHA_ENVIO, type AvisoChegadaNaoSaiu,
} from "@/lib/os/aviso-chegada";
import { escopoDoSino } from "@/lib/alertas/sino";
import { itemPendencia, painelDePendencias, PENDENCIAS, type DadosPendencias } from "@/lib/alertas/pendencias";
import { montarPermissoes, PRESETS } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams() }));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));
const perm = vi.hoisted(() => ({ pode: (_m: string, _a?: string): boolean => true }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ admin: false, role: "ADMIN", permissoes: undefined, pode: (m: string, a?: string) => perm.pode(m, a) }) }));

const linha = (id: string, avisoStatus: string, avisoDetalhe: string | null, evento = "CHEGOU", em = "2026-12-08T13:00:00.000Z") =>
  ({ id, evento, avisoStatus, avisoDetalhe, registradoEm: em, atividade: { titulo: "Limpeza dos splits" } });

describe("o aviso do Cheguei que pede ação do escritório", () => {
  it("cliente sem e-mail, e-mail da empresa e falha no envio pedem ação", () => {
    expect(causaDoAvisoNaoSaiu(linha("a", "SEM_DESTINO", MOTIVO_CLIENTE_SEM_EMAIL))).toBe("CLIENTE_SEM_EMAIL");
    expect(causaDoAvisoNaoSaiu(linha("a", "INDISPONIVEL", MOTIVO_EMPRESA_SEM_EMAIL))).toBe("EMPRESA_SEM_EMAIL");
    expect(causaDoAvisoNaoSaiu(linha("a", "INDISPONIVEL", `${PREFIXO_FALHA_ENVIO}: Domínio não verificado`))).toBe("FALHA_ENVIO");
  });

  it("o que não pede ação fica de fora: escolha do cliente, aviso desligado, OS cancelada, toque tarde, enviado, A caminho", () => {
    expect(causaDoAvisoNaoSaiu(linha("a", "SEM_DESTINO", MOTIVO_CLIENTE_NAO_RECEBE))).toBeNull();
    expect(causaDoAvisoNaoSaiu(linha("a", "INDISPONIVEL", "aviso ao cliente desligado em Equipes › App do colaborador"))).toBeNull();
    expect(causaDoAvisoNaoSaiu(linha("a", "INDISPONIVEL", "OS cancelada"))).toBeNull();
    expect(causaDoAvisoNaoSaiu(linha("a", "ATRASADO", "tocado sem sinal; chegou ao sistema 12 min depois"))).toBeNull();
    expect(causaDoAvisoNaoSaiu(linha("a", "ENVIADO", null))).toBeNull();
    expect(causaDoAvisoNaoSaiu(linha("a", "INDISPONIVEL", MOTIVO_EMPRESA_SEM_EMAIL, "A_CAMINHO"))).toBeNull();
  });

  it("a lista da OS: só os que pedem ação, o mais recente primeiro; as causas uma vez cada", () => {
    const lista = avisosQuePedemAcao([
      linha("velho", "SEM_DESTINO", MOTIVO_CLIENTE_SEM_EMAIL, "CHEGOU", "2026-12-01T12:00:00.000Z"),
      linha("fora", "SEM_DESTINO", MOTIVO_CLIENTE_NAO_RECEBE),
      linha("novo", "INDISPONIVEL", MOTIVO_EMPRESA_SEM_EMAIL, "CHEGOU", "2026-12-08T13:00:00.000Z"),
      linha("outro", "SEM_DESTINO", MOTIVO_CLIENTE_SEM_EMAIL, "CHEGOU", "2026-12-05T12:00:00.000Z"),
    ]);
    expect(lista.map((a) => a.id)).toEqual(["novo", "outro", "velho"]);
    expect(causasDistintas(lista)).toEqual(["CLIENTE_SEM_EMAIL", "EMPRESA_SEM_EMAIL"]);
  });

  it("o servidor do aviso grava os mesmos motivos que a regra lê (um texto só)", () => {
    const fonte = readFileSync(join(process.cwd(), "lib/execucao/aviso-cliente.ts"), "utf8");
    for (const nome of ["MOTIVO_CLIENTE_NAO_RECEBE", "MOTIVO_CLIENTE_SEM_EMAIL", "MOTIVO_EMPRESA_SEM_EMAIL", "PREFIXO_FALHA_ENVIO"]) expect(fonte).toContain(nome);
    expect(fonte).not.toMatch(/"o cliente não tem e-mail para avisos de OS"|"e-mail da empresa não configurado/);
  });
});

describe("Pendências", () => {
  const vazio = { foraDoNumero: {} } as unknown as DadosPendencias;
  it("quem vê OS no escritório vê o item; o técnico e quem não vê OS, não", () => {
    expect(escopoDoSino({ permissoes: montarPermissoes({ ordens: ["visualizar"] }), role: "OPERADOR", restrito: false }).avisosChegada).toBe(true);
    expect(escopoDoSino({ permissoes: montarPermissoes({ clientes: ["visualizar"] }), role: "OPERADOR", restrito: false }).avisosChegada).toBe(false);
    expect(escopoDoSino({ permissoes: PRESETS.TECNICO, role: "TECNICO", restrito: true }).avisosChegada).toBe(false);
  });

  it("uma OS: o toque abre ela; várias: a lista só com elas; zero não aparece", () => {
    expect(PENDENCIAS.avisosChegada).toMatchObject({ area: "operacao", rotulo: "Cliente não avisado da chegada", tom: "atencao" });
    const d = { foraDoNumero: { avisosChegada: 2, avisoChegadaOsId: "os9" } } as unknown as DadosPendencias;
    expect(itemPendencia("avisosChegada", d)).toMatchObject({ valor: 2, href: "/ordens?aviso=chegada&periodo=todos" });
    expect(itemPendencia("avisosChegada", { foraDoNumero: { avisosChegada: 1, avisoChegadaOsId: "os9" } } as unknown as DadosPendencias).href).toBe("/ordens/os9");
    expect(itemPendencia("avisosChegada", vazio)).toMatchObject({ valor: 0 });
    const escopo = escopoDoSino({ permissoes: montarPermissoes({ ordens: ["visualizar"] }), role: "OPERADOR", restrito: false });
    expect(painelDePendencias(d, escopo).flatMap((a) => a.itens.map((i) => i.id))).toContain("avisosChegada");
    expect(painelDePendencias(vazio, escopo).flatMap((a) => a.itens.map((i) => i.id))).not.toContain("avisosChegada");
  });
});

describe("o aviso no Resumo da OS", () => {
  let root: Root;
  let caixa: HTMLDivElement;
  afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); perm.pode = () => true; avisos.toast.mockClear(); });
  async function montar(lista: AvisoChegadaNaoSaiu[]) {
    const { AvisoChegadaOs } = await import("@/components/os/central/aviso-chegada");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(AvisoChegadaOs, { osId: "os1", clienteId: "c1", avisos: lista })); });
  }
  const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
  const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const DOIS: AvisoChegadaNaoSaiu[] = [
    { id: "a2", em: "2026-12-08T13:00:00.000Z", atividade: "Limpeza dos splits", causa: "EMPRESA_SEM_EMAIL" },
    { id: "a1", em: "2026-12-05T12:00:00.000Z", atividade: "Visita 1", causa: "CLIENTE_SEM_EMAIL" },
  ];

  it("mostra o motivo, onde resolver e o Ciente; Ciente chama a rota e o aviso some", async () => {
    const chamadas: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => { chamadas.push(`${init.method} ${url}`); return new Response(JSON.stringify({ marcados: 2 }), { status: 200 }); }));
    await montar(DOIS);
    expect($("[data-aviso-chegada]")!.getAttribute("data-aviso-chegada")).toBe("2");
    expect(txt($("[data-aviso-chegada]"))).toContain("Cliente não avisado da chegada do técnico");
    expect(txt($("[data-aviso-chegada-quando]"))).toMatch(/^2 chegadas sem aviso; a última em "Limpeza dos splits", /);
    expect(txt($('[data-aviso-chegada-causa="CLIENTE_SEM_EMAIL"]'))).toBe("O cliente não tem e-mail para avisos de OS. Cadastrar o e-mail do cliente");
    expect($('[data-aviso-chegada-causa="CLIENTE_SEM_EMAIL"] a')!.getAttribute("href")).toBe("/clientes/c1?aba=comunicacao");
    expect(txt($('[data-aviso-chegada-causa="EMPRESA_SEM_EMAIL"]'))).toBe("O e-mail da empresa não está configurado. Configurar o e-mail da empresa");
    await act(async () => { $('[data-acao="aviso-chegada-ciente"]')!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(chamadas).toEqual(["POST /api/ordens/os1/aviso-chegada"]);
    expect($("[data-aviso-chegada]")).toBeNull();
    expect(avisos.toast).toHaveBeenCalledWith("Aviso marcado como ciente.");
  });

  it("sem Ordens › Editar não há Ciente; sem ver clientes, o motivo fica sem link; sem aviso, nada", async () => {
    perm.pode = (m, a) => !(m === "ordens" && a === "editar") && m !== "clientes";
    await montar(DOIS);
    expect($('[data-acao="aviso-chegada-ciente"]')).toBeNull();
    expect($('[data-aviso-chegada-causa="CLIENTE_SEM_EMAIL"] a')).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar([]);
    expect($("[data-aviso-chegada]")).toBeNull();
  });
});
