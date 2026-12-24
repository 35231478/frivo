// @vitest-environment happy-dom
/**
 * Varredura do app (g4): chat, despesas, perfil, fila e sincronização.
 *  - g4-01: permissão concedida/retirada no escritório vale no app na próxima sincronização (sem sair e entrar);
 *  - g4-16: com "exige OS", a OS do dia para lançar a despesa;
 *  - g4-30: toda gravação da fila tem nome no Perfil › Sincronização (nunca o nome interno).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const RAIZ = path.resolve(__dirname, "../..");

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
const tec = vi.hoisted(() => ({
  estado: { situacao: "sincronizado", pendentes: 0, erros: 0, ultimoSync: null as number | null, versao: 0 },
  /** O Meu dia guardado no aparelho (o que o motor baixou por último) */
  meuDia: null as unknown,
  usuario: { id: "uT", nome: "Carlos", email: "c@x.com", empresaNome: "Clima", podeGravar: true, configVersao: "v1" as string | undefined },
}));
vi.mock("@/components/tecnico/contexto", async (orig) => ({
  ...(await orig<typeof import("@/components/tecnico/contexto")>()),
  useTecnico: () => ({ estado: tec.estado, usuario: tec.usuario, motor: { banco: { ler: async (chave: string) => (chave === "meuDia" ? tec.meuDia : null) } } }),
}));

const TECNICO = montarPermissoes({ ordens: ["visualizar", "editar", "concluir"] });
const COM_CONVERSAS = montarPermissoes({ ordens: ["visualizar", "editar", "concluir"], conversas: ["visualizar"] });

describe("g4-01: precisaRecarregar (a página tem o acesso de agora?)", () => {
  it("o servidor avisou (cookie velho) ou o acesso da sessão difere do da página: recarrega", async () => {
    const { precisaRecarregar } = await import("@/components/tecnico/acesso-na-sincronizacao");
    const pagina = { role: "TECNICO", permissoes: TECNICO };
    expect(precisaRecarregar({ user: { role: "TECNICO", permissoes: TECNICO, acessoMudou: false } }, pagina)).toBe(false);
    expect(precisaRecarregar({ user: { role: "TECNICO", permissoes: TECNICO, acessoMudou: true } }, pagina)).toBe(true);
    // A página veio da cópia guardada (acesso de antes) e o cookie já é o novo: a diferença também recarrega
    expect(precisaRecarregar({ user: { role: "TECNICO", permissoes: COM_CONVERSAS, acessoMudou: false } }, pagina)).toBe(true);
    expect(precisaRecarregar({ user: { role: "GESTOR", permissoes: TECNICO } }, pagina)).toBe(true);
    // Sessão encerrada ou resposta estranha: não recarrega (o indicador do topo trata a sessão)
    expect(precisaRecarregar(null, pagina)).toBe(false);
    expect(precisaRecarregar(undefined, pagina)).toBe(false);
    expect(precisaRecarregar({}, pagina)).toBe(false);
  });
});

describe("g4-01: AcessoNaSincronizacao (a cada sincronização que deu certo)", () => {
  let root: Root | null = null, caixa: HTMLDivElement | null = null;
  let resposta: unknown;
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(resposta), { status: 200 }));
  beforeEach(async () => {
    nav.refresh.mockClear(); fetchMock.mockClear();
    tec.estado = { ...tec.estado, ultimoSync: null };
    tec.meuDia = { dados: { configVersao: "v1" }, baixadoEm: 0 };
    (await import("@/components/tecnico/acesso-na-sincronizacao")).esquecerVersoesPedidas();
    resposta = { user: { role: "TECNICO", permissoes: TECNICO, acessoMudou: false } };
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
  async function render() {
    const { AcessoNaSincronizacao } = await import("@/components/tecnico/acesso-na-sincronizacao");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const el = createElement(PermissoesProvider, { role: "TECNICO", permissoes: TECNICO, children: createElement(AcessoNaSincronizacao) });
    if (!root) { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); }
    await act(async () => { root!.render(el); });
    await esperar();
  }

  it("antes da primeira sincronização não consulta; depois dela lê a sessão e, sem mudança, não recarrega", async () => {
    await render();
    expect(fetchMock).not.toHaveBeenCalled();
    tec.estado = { ...tec.estado, ultimoSync: Date.now() };
    await render();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]).toEqual(["/api/auth/session", { cache: "no-store", credentials: "same-origin" }]);
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("permissão nova no escritório: a sincronização seguinte recarrega a página (no máximo uma consulta a cada 30 s)", async () => {
    const agora = Date.now();
    const relogio = vi.spyOn(Date, "now").mockReturnValue(agora);
    resposta = { user: { role: "TECNICO", permissoes: COM_CONVERSAS, acessoMudou: true } };
    tec.estado = { ...tec.estado, ultimoSync: agora };
    await render();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    // Outra sincronização 10 s depois: não consulta de novo
    relogio.mockReturnValue(agora + 10_000);
    tec.estado = { ...tec.estado, ultimoSync: agora + 10_000 };
    await render();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // 31 s depois: consulta de novo
    relogio.mockReturnValue(agora + 31_000);
    tec.estado = { ...tec.estado, ultimoSync: agora + 31_000 };
    await render();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sem sinal (a consulta falha): nada quebra e nada recarrega", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    tec.estado = { ...tec.estado, ultimoSync: Date.now() + 60_000 };
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 120_000);
    await render();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("g4-02: configuração do app mudada no escritório (versão do Meu dia diferente da página): recarrega uma vez só", async () => {
    const agora = Date.now();
    const relogio = vi.spyOn(Date, "now").mockReturnValue(agora);
    tec.meuDia = { dados: { configVersao: "v2" }, baixadoEm: agora };
    tec.estado = { ...tec.estado, ultimoSync: agora };
    await render();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled(); // já recarrega: a sessão vem junto com a página
    // A página não chegou (sem sinal, cópia guardada com a versão velha): a mesma versão não recarrega de novo
    relogio.mockReturnValue(agora + 31_000);
    tec.estado = { ...tec.estado, ultimoSync: agora + 31_000 };
    await render();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1); // segue conferindo o acesso
  });

  it("g4-02: Meu dia guardado antes desta versão (sem a versão) ou página sem versão: não confere a configuração", async () => {
    const { configMudou } = await import("@/components/tecnico/acesso-na-sincronizacao");
    expect(configMudou("v1", undefined)).toBe(false);
    expect(configMudou(undefined, "v2")).toBe(false);
    expect(configMudou("v1", "v1")).toBe(false);
    expect(configMudou("v1", "v2")).toBe(true);
    tec.meuDia = { dados: {}, baixadoEm: 0 };
    tec.estado = { ...tec.estado, ultimoSync: Date.now() + 200_000 };
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 300_000);
    await render();
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("o app monta a conferência junto do motor (dentro do ProvedorTecnico)", () => {
    const app = readFileSync(path.join(RAIZ, "components/tecnico/app-tecnico.tsx"), "utf8");
    expect(app).toMatch(/<ProvedorTecnico usuario=\{usuario\} config=\{config\}>[\s\S]*<AcessoNaSincronizacao \/>[\s\S]*<\/ProvedorTecnico>/);
  });
});

describe("g4-02: versaoConfigApp (a mesma conta na página e no Meu dia)", () => {
  it("o mesmo conteúdo dá a mesma versão, em qualquer ordem; uma chave mudada dá outra", async () => {
    const { versaoConfigApp } = await import("@/lib/tecnico/config-app-versao");
    const { CONFIG_APP_PADRAO } = await import("@/lib/tecnico/config-app");
    const invertida = Object.fromEntries(Object.entries(CONFIG_APP_PADRAO).reverse()) as typeof CONFIG_APP_PADRAO;
    expect(versaoConfigApp(invertida)).toBe(versaoConfigApp(CONFIG_APP_PADRAO));
    expect(versaoConfigApp({ ...CONFIG_APP_PADRAO, rastrearLocalizacao: !CONFIG_APP_PADRAO.rastrearLocalizacao })).not.toBe(versaoConfigApp(CONFIG_APP_PADRAO));
    expect(versaoConfigApp(CONFIG_APP_PADRAO)).toMatch(/^[0-9a-z]+$/);
  });

  it("a página e o Meu dia mandam a versão da configuração lida da empresa", () => {
    const pagina = readFileSync(path.join(RAIZ, "app/tecnico/page.tsx"), "utf8");
    const rota = readFileSync(path.join(RAIZ, "app/api/tecnico/meu-dia/route.ts"), "utf8");
    expect(pagina).toContain("configVersao: versaoConfigApp(configApp)");
    expect(rota).toContain("const configVersao = versaoConfigApp(config);");
    expect(rota).toMatch(/outroAparelho, pedidosFotos, veiculosDespesa: veiculos, .*configVersao \}/);
  });
});

describe("g4-16: osParaDespesa (com 'exige OS', onde lançar)", () => {
  const c = (atividadeId: string, status: string) => ({ atividadeId, status, osNumero: `OS-${atividadeId}` }) as any;
  it("a em andamento (também a começada antes); sem ela, a próxima por fazer; nenhuma: null", async () => {
    const { osParaDespesa } = await import("@/components/tecnico/despesas");
    expect(osParaDespesa({ atividades: [c("1", "CONCLUIDA"), c("2", "AGENDADA"), c("3", "EM_ANDAMENTO")] })?.atividadeId).toBe("3");
    expect(osParaDespesa({ anteriores: [c("0", "EM_ANDAMENTO")], atividades: [c("2", "EM_ANDAMENTO")] })?.atividadeId).toBe("0");
    expect(osParaDespesa({ atividades: [c("1", "CONCLUIDA"), c("2", "CANCELADA"), c("4", "AGENDADA")] })?.atividadeId).toBe("4");
    expect(osParaDespesa({ atividades: [c("1", "CONCLUIDA")] })).toBeNull();
    expect(osParaDespesa(null)).toBeNull();
  });
});

describe("g4-30: toda gravação da fila tem nome na Sincronização", () => {
  it("cada tipo de operação do servidor (lib/tecnico/sync) tem rótulo; os rótulos usam o vocabulário do app", async () => {
    const { ROTULO_OPERACAO } = await import("@/components/tecnico/perfil");
    const sync = readFileSync(path.join(RAIZ, "lib/tecnico/sync.ts"), "utf8");
    const tipos = [...new Set([...sync.matchAll(/tipo: z\.literal\("([a-zA-Z]+)"\)/g)].map((m) => m[1]))];
    expect(tipos.length).toBeGreaterThan(40);
    expect(tipos.filter((t) => !ROTULO_OPERACAO[t])).toEqual([]);
    expect(ROTULO_OPERACAO.desfazerCadastroEquipamento).toBe("Cadastro desfeito");
    expect(ROTULO_OPERACAO.precisaOrcamento).toBe("Precisa de orçamento");
    expect(ROTULO_OPERACAO.presentes).toBe("Presentes");
    expect([ROTULO_OPERACAO.iniciar, ROTULO_OPERACAO.naoConcluida, ROTULO_OPERACAO.scan, ROTULO_OPERACAO.fotoOs])
      .toEqual(["Atividade iniciada", "Atividade não concluída", "Etiqueta lida", "Foto da atividade"]);
    // "Serviço extra" é o nome da tela de execução (fica); "Foto do serviço" sozinho era a foto da atividade
    // Assumir visita (#2296) é o nome da opção em Configurações e no Hoje: o rótulo segue a tela
    expect([ROTULO_OPERACAO.assumirVisita, ROTULO_OPERACAO.devolverVisita]).toEqual(["Visita assumida", "Visita devolvida"]);
    const { assumirVisita: _a, devolverVisita: _d, ...outros } = ROTULO_OPERACAO;
    expect(Object.values(outros).filter((r) => /Visita|QR Code|atendimento|Foto do serviço(?! extra)/.test(r))).toEqual([]);
  });

  it("tipo sem rótulo (gravação nova de outra versão): \"Gravação\", nunca o nome interno", async () => {
    const { gravacaoRecusada } = await import("@/components/tecnico/perfil");
    const o = { id: "x", seq: 1, tipo: "tipoNovoQualquer", atividadeId: "a1", estado: "erro", erro: "Recusada." } as any;
    expect(gravacaoRecusada(o, { a1: "OS-1" })).toEqual({ titulo: "Gravação — OS-1", motivo: "Recusada." });
  });
});
