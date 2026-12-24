// @vitest-environment happy-dom
/**
 * UM DIA INTEIRO (23/12): o cliente estava no local e não assinou. O técnico registra o motivo em três toques (vale sem
 * sinal), a assinatura e o link continuam à mão, e o escritório lê o motivo na OS.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MOTIVOS_SEM_ASSINATURA, motivoDaRecusa, recusaLocalSchema, textoDaRecusa } from "@/lib/os/aceite";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const tecnico = vi.hoisted(() => ({ valor: null as any }));
const ditos = vi.hoisted(() => [] as string[]);
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/tecnico/contexto", () => ({ useTecnico: () => tecnico.valor, useTecnicoOpcional: () => null }));
vi.mock("@/components/ui/avisos", async (o) => ({ ...(await o<Record<string, unknown>>()), toast: (m: string) => { ditos.push(m); } }));
vi.mock("react-signature-canvas", () => ({ default: () => null }));

let root: Root; let caixa: HTMLDivElement;
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const texto = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); };
async function montar(el: React.ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el); });
  for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); });
}
beforeEach(() => { ditos.length = 0; tecnico.valor = { config: { exibirDadosCliente: true }, estado: { situacao: "online" } }; });
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const RECUSA = { motivo: "Discorda do serviço: a sala 2 não gela", em: "2026-12-23T19:05:00.000Z", por: "Caio" };

describe("cliente não assinou: o app do técnico", () => {
  const PENDENTE = { situacao: "PENDENTE", nome: null, confirmadoEm: null, osConcluida: true, ultimaDaOs: true };
  const ops: any[] = [];
  const abrir = async (aceite: unknown = PENDENTE, extra: object = {}) => {
    ops.length = 0;
    const { AceiteNaOs } = await import("@/components/tecnico/aceite-cliente");
    await montar(createElement(AceiteNaOs, {
      r: { cartao: { cliente: "Hospital", osNumero: "OS-1" }, aceite } as any,
      x: { atividade: { id: "a1", titulo: "Preventiva", status: "CONCLUIDA" }, os: { id: "os1", numero: "OS-1" }, ...extra } as any,
      aEnviar: 0, registrar: async (o: any[]) => { ops.push(...o); },
    }));
  };

  it("três toques: Cliente não assinou, o motivo, Registrar; sem motivo não registra", async () => {
    await abrir();
    await clicar("[data-aceite-recusou]");
    expect(($("[data-confirmar-recusa]") as HTMLButtonElement).disabled).toBe(true);
    await clicar(`[data-motivo-recusa="${MOTIVOS_SEM_ASSINATURA[0]}"]`);
    await clicar("[data-confirmar-recusa]");
    expect(ops).toEqual([{ tipo: "aceiteRecusado", atividadeId: "a1", dados: { motivo: "Prefere não assinar" } }]);
    expect($("[data-modal-recusa]")).toBeNull();
    expect(ditos).toEqual(["Registrado: o escritório vê o motivo na OS."]);
  });

  it("sem sinal também registra, e o aviso diz que sobe depois", async () => {
    tecnico.valor.estado.situacao = "offline";
    await abrir();
    await clicar("[data-aceite-recusou]"); await clicar(`[data-motivo-recusa="${MOTIVOS_SEM_ASSINATURA[2]}"]`); await clicar("[data-confirmar-recusa]");
    expect(ops).toHaveLength(1);
    expect(ditos).toEqual(["Registro guardado no celular: sobe quando houver sinal."]);
  });

  it("registrado (no aparelho ou no servidor): mostra o motivo e a assinatura continua à mão", async () => {
    for (const [aceite, extra] of [[{ ...PENDENTE, recusa: RECUSA }, {}], [PENDENTE, { recusaLocal: { ...RECUSA, por: null } }]] as const) {
      await abrir(aceite, extra);
      expect(texto($("[data-aceite-recusado]"))).toContain("Cliente não assinou: Discorda do serviço: a sala 2 não gela · 23/12/2026 às 16:05");
      expect($("[data-aceite-recusou]")).toBeNull();
      expect($("[data-aceite-assinar]")).toBeTruthy(); expect($("[data-aceite-enviar]")).toBeTruthy();
      act(() => root.unmount()); caixa.remove();
    }
    await abrir();
  });
});

describe("cliente não assinou: o escritório", () => {
  it("a OS mostra o motivo, quando e quem registrou, também para quem só visualiza", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      estado: "AGUARDANDO", statusOs: "CONCLUIDA", caminhoPublico: "/x",
      aceite: { token: "t", situacao: "PENDENTE", enviadoEm: null, vistoEm: null, recusa: RECUSA },
    }), { status: 200 })));
    const { useAceiteOs, AceiteNaOs } = await import("@/components/os/os-aceite");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { montarPermissoes } = await import("@/lib/permissoes");
    const Tela = () => createElement(AceiteNaOs, { controle: useAceiteOs({ osId: "os1", statusOs: "CONCLUIDA" }), numero: "OS-1", cliente: "Hospital" });
    for (const permissoes of [permissoesTotais(), montarPermissoes({ ordens: ["visualizar"] })]) {
      await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(Tela) } as any));
      expect(texto($("[data-aceite-recusado]"))).toBe("Cliente não assinouDiscorda do serviço: a sala 2 não gela · 23/12/2026 às 16:05 · Caio");
      act(() => root.unmount()); caixa.remove();
    }
    await montar(createElement("i"));
  });
});

describe("cliente não assinou: as regras", () => {
  it("o motivo e o detalhe viram um texto só; o vazio e o longo demais são recusados", () => {
    expect(motivoDaRecusa("Discorda do serviço", " a sala 2 não gela ")).toBe("Discorda do serviço: a sala 2 não gela");
    expect(motivoDaRecusa(null, "saiu antes do fim")).toBe("saiu antes do fim");
    expect(recusaLocalSchema.safeParse({ motivo: "  " }).success).toBe(false);
    expect(recusaLocalSchema.safeParse({ motivo: "x".repeat(301) }).success).toBe(false);
    expect(textoDaRecusa({ ...RECUSA, por: null })).toBe("Discorda do serviço: a sala 2 não gela · 23/12/2026 às 16:05");
  });
});

describe("iPhone que não abre a câmera ao vivo", () => {
  it("o botão da câmera do celular guarda o nome completo (o rótulo visível é só \"Antes\")", async () => {
    const { BotaoCamera } = await import("@/components/tecnico/camera-sequencia");
    await montar(createElement(BotaoCamera, { rotulo: "Antes", rotuloAcessivel: "Câmera: fotos antes", titulo: "Sala 1", passos: () => [] } as any));
    expect($("[data-foto-input]")).toBeTruthy(); // a câmera do celular, não a do app
    expect($("button")!.getAttribute("aria-label")).toBe("Câmera: fotos antes");
  });
});

describe("largar uma OS para atender outra", () => {
  it("o motivo Outro já vem com a OS que vai começar; o que foi escrito fica; motivo pronto não leva o texto", async () => {
    const { ModalPausar } = await import("@/components/tecnico/pausa");
    const gravadas: any[] = [];
    const abrir = () => montar(createElement(ModalPausar, { r: {}, x: { atividade: { id: "a1" } }, registrar: async (o: any[]) => { gravadas.push(...o); }, onFechar: () => {}, textoSugerido: "Atender a OS-0012" } as any));
    const campo = () => $("[data-observacao-pausar]") as HTMLTextAreaElement;
    await abrir();
    await clicar('[data-motivo-pausa="Outro"]');
    expect(campo().value).toBe("Atender a OS-0012");
    await clicar('[data-motivo-pausa="Cliente ausente"]');
    expect(campo().value).toBe("");
    await clicar('[data-motivo-pausa="Outro"]');
    await clicar("[data-confirmar-pausa]");
    expect(gravadas[0].dados).toMatchObject({ motivo: "Outro", observacao: "Atender a OS-0012" });
  });
});
