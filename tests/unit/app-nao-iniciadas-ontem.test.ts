// @vitest-environment happy-dom
/**
 * 24/12: a OS que ninguém iniciou ontem sumia do Hoje na virada do dia (só aparecia em Agenda, "Dias anteriores").
 * Volta em uma linha discreta: uma OS, tocar abre; mais de uma, a linha abre a lista. Depois do "Cheguei", sai da linha
 * e entra no dia. Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { diaDeSemanaAntes } from "@/lib/tecnico/agenda";
import { diaDaAgendaGuardada } from "@/lib/tecnico/dia-sem-sinal";
import { textoNaoIniciadas } from "@/lib/tecnico/inicio-dia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => {}), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));
vi.mock("@/components/perfil/perfil-client", () => ({ PerfilClient: () => null, redimensionar: async () => "" }));

const HOJE = "2027-01-05", ONTEM = "2027-01-04";
const os = (id: string, dia: string, status = "AGENDADA", x: object = {}) => ({
  atividadeId: id, osId: `os-${id}`, osNumero: `OS-${id}`, titulo: "Preventiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia, hora: "08:00",
  duracaoMin: null, cliente: "Mercado Exemplo", telefone: null, unidade: `Loja ${id}`, endereco: "Rua Exemplo, 1", rota: null, descricao: "", equipamentos: 0, atendidos: 0, adicionais: 0, pausa: null, ...x,
});

describe("de qual dia são", () => {
  it("o último dia de semana antes de hoje: na segunda, a sexta", () => {
    expect(["2027-01-05", "2027-01-04", "2027-01-03", "2027-01-02"].map(diaDeSemanaAntes)).toEqual(["2027-01-04", "2027-01-01", "2027-01-01", "2027-01-01"]);
  });
  it("uma linha, com a data quando não é de ontem", () => {
    expect(textoNaoIniciadas([], HOJE)).toBeNull();
    expect(textoNaoIniciadas([os("1", ONTEM)], HOJE)).toBe("OS-1, não iniciada ontem");
    expect(textoNaoIniciadas([os("1", ONTEM), os("2", ONTEM)], HOJE)).toBe("2 OS não iniciadas ontem");
    expect(textoNaoIniciadas([os("1", "2027-01-01")], ONTEM)).toBe("OS-1, não iniciada em 01/01");
    expect(textoNaoIniciadas([os("1", "2027-01-01"), os("2", "2027-01-01")], ONTEM)).toBe("2 OS não iniciadas em 01/01");
    expect(textoNaoIniciadas([os("1", "2027-01-01"), os("2", "2027-01-03")], ONTEM)).toBe("2 OS não iniciadas desde 01/01");
  });
});

describe("sem sinal, no dia novo", () => {
  const agenda = (dias: object[] = []) => ({ baixadoEm: 1, dados: { periodo: { de: ONTEM, ate: "2027-01-17" }, dias: dias as any } });
  const guardada = { dia: ONTEM, atividades: [os("parada", ONTEM), os("feita", ONTEM, "CONCLUIDA"), os("remarcada", ONTEM)], anteriores: [], naoIniciadas: [os("velha", "2027-01-01"), os("chegou", "2027-01-01")] };
  const ids = (l: any[]) => l.map((c) => c.atividadeId);
  it("sai da lista guardada: só a que ninguém iniciou, não foi remarcada e é do último dia de semana", () => {
    const x = diaDaAgendaGuardada(guardada as any, agenda([{ dia: "2027-01-08", atividades: [os("remarcada", "2027-01-08")] }]), [{ atividadeId: "chegou", tipo: "avisoCliente", estado: "pendente" }], HOJE)!.dados as any;
    expect(ids(x.naoIniciadas)).toEqual(["parada"]);
    expect(ids(x.anteriores)).toEqual(["chegou"]); // o "Cheguei" que não subiu não some
  });
});

describe("no Hoje", () => {
  let root: Root | undefined, caixa: HTMLDivElement, naoIniciadas: unknown[] = [], anteriores: unknown[] = [];
  const fetchFalso = vi.fn(async (url: string) => {
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
    if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "Carlos" }, dia: HOJE, atividades: [os("hoje", HOJE)], anteriores, naoIniciadas });
    return json({}, 404);
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.parse("2027-01-05T13:00:00Z"));
    (globalThis as any).indexedDB = new IDBFactory(); naoIniciadas = []; anteriores = [];
    vi.stubGlobal("fetch", fetchFalso);
    window.history.replaceState(null, "", "/tecnico");
  });
  afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });
  const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
  const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
  async function abrir() {
    const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(AppTecnico, { usuario: { id: "uT", nome: "Carlos", email: "c@exemplo.test", empresaNome: "Clima Exemplo", podeGravar: true }, config: { ...CONFIG_APP_PADRAO }, perfilInicial: {} as any, primeiroAcesso: null })); });
    for (let i = 0; i < 200 && !$("[data-cartao='hoje']"); i++) await esperar(1);
    await esperar();
  }
  const clicar = async (s: string) => { expect($(s)).toBeTruthy(); await act(async () => { $(s)!.click(); }); await esperar(); };

  it("uma OS: a linha abre a OS; não conta como serviço de hoje nem vira Parado", async () => {
    naoIniciadas = [os("9", ONTEM)];
    await abrir();
    expect($("[data-linha-nao-iniciadas]")!.textContent).toBe("OS-9, não iniciada ontem");
    expect($("[data-secao-parado]")).toBeNull();
    expect($("[data-cabecalho-inicio]")!.textContent).toContain("1 serviço");
    await clicar("[data-linha-nao-iniciadas]");
    expect(window.location.search).toContain("a=9");
  }, 60_000);

  it("mais de uma: a linha abre a lista, e cada uma abre a OS; nenhuma, nada aparece", async () => {
    naoIniciadas = [os("9", ONTEM), os("8", ONTEM)];
    await abrir();
    expect($("[data-cartao='9']")).toBeNull();
    await clicar("[data-linha-nao-iniciadas]");
    expect($("[data-nao-iniciadas] [data-cartao='8']")).toBeTruthy();
    act(() => root!.unmount()); root = undefined; caixa.remove(); naoIniciadas = [];
    await abrir();
    expect($("[data-nao-iniciadas]")).toBeNull();
  }, 60_000);

  it("com o Cheguei de hoje, sai da linha e vira a OS de agora", async () => {
    naoIniciadas = [os("9", ONTEM, "AGENDADA", { avisos: { CHEGOU: { em: "2027-01-05T12:50:00Z" } } })];
    await abrir();
    expect($("[data-nao-iniciadas]")).toBeNull();
    expect($("[data-cartao='9']")).toBeTruthy();
  }, 60_000);
});
