// @vitest-environment happy-dom
/**
 * Banco Inter › Proteção da emissão (a janela do teste e as chaves):
 *  - só o administrador vê; sem Produção ligada, não aparece;
 *  - abrir não fala com o banco: só depois de confirmar o custo;
 *  - com a janela aberta o teste anda sozinho na hora do passo; fechada, para; reaberta, continua;
 *  - o resultado e o porquê em português; a chave que não pode mudar fica travada e diz por quê; mudar pede confirmação.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

const pergunta = vi.hoisted(() => ({ resposta: true, feitas: [] as any[] }));
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmacaoNaTela: () => false, confirmar: vi.fn(async (o: any) => { pergunta.feitas.push(o); return pergunta.resposta; }) }));

const etapas = (atual: string) => ["PEDIR", "PROCURAR", "REPETIR", "CONFERIR", "CANCELAR"].map((id, i, l) => ({ id, rotulo: id, texto: null, estado: id === atual ? "atual" : i < l.indexOf(atual) ? "feita" : "futura" }));
const chaves = (x: { aprovado?: boolean; confirmar?: boolean }) => [
  { id: "confirmar", nome: "Pesquisar no banco antes de repetir", dica: "d", ligada: !!x.confirmar, impedimento: x.aprovado ? null : "Disponível depois do teste da emissão aprovado." },
  { id: "novaTentativa", nome: "Tentar de novo no mesmo dia", dica: "d", ligada: false, impedimento: x.confirmar ? null : "Primeiro, a outra." },
  { id: "fila", nome: "Fila para muitos boletos", dica: "d", ligada: false, impedimento: x.confirmar ? null : "Primeiro, a outra." },
];
const base = { producao: true, impedimento: null, teste: null as any, aprovado: false, chaveGeral: true, chaves: chaves({}) };
const andando = (atual: string, em: number) => ({ ...base, teste: { id: "t", emAndamento: true, iniciadoEm: new Date().toISOString(), por: "Ana", concluidoEm: null, proximaEm: new Date(Date.now() + em).toISOString(), etapas: etapas(atual), veredito: null, titulo: null, motivos: [], boletos: [] } });
const PRONTO = { ...base, aprovado: true, chaves: chaves({ aprovado: true }), teste: { id: "t", emAndamento: false, iniciadoEm: new Date().toISOString(), por: "Ana", concluidoEm: new Date().toISOString(), proximaEm: null, etapas: etapas("").map((e) => ({ ...e, estado: "feita" })), veredito: "PODE", titulo: "Pode ligar", motivos: ["O boleto apareceu na busca em 40 segundos."], boletos: [{ codigo: "cs-1", seuNumero: "990000000000001", situacao: "ABERTO", erro: null }] } };

let root: Root, caixa: HTMLDivElement;
let estado: any, posts: any[], respostas: any[];
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const txt = (s: string) => ($(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
const andar = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const clicar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); await andar(); };

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  estado = base; posts = []; respostas = []; pergunta.resposta = true; pergunta.feitas = [];
  vi.stubGlobal("fetch", vi.fn(async (_u: any, init?: any) => {
    if (init?.method === "POST") { posts.push(JSON.parse(init.body)); if (respostas.length) estado = respostas.shift(); }
    return new Response(JSON.stringify(estado), { status: 200 });
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.useRealTimers(); });

async function abrir(role = "ADMIN") {
  const { EmissaoInter } = await import("@/components/config/bancos/emissao-inter");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role, permissoes: permissoesTotais(), children: createElement(EmissaoInter, { versao: "1", alterado: false }) })); });
  await andar();
}

describe("Banco Inter › Proteção da emissão", () => {
  it("quem não é administrador não vê nem pergunta ao servidor; sem Produção ligada, não aparece", async () => {
    await abrir("OPERADOR");
    expect([$("[data-emissao-inter]"), (fetch as any).mock.calls.length]).toEqual([null, 0]);
    await act(async () => root.unmount());
    estado = { ...base, producao: false, impedimento: "x" };
    await abrir();
    expect($("[data-emissao-inter]")).toBeNull();
  });

  it("abrir a janela não começa nada; recusar o custo também não; aceitar começa", async () => {
    await abrir();
    expect(txt("[data-abrir-teste]")).toBe("Testar a emissão");
    await clicar("[data-abrir-teste]");
    await andar(120_000);
    expect(posts).toEqual([]);
    expect(txt("[data-custo]")).toContain("até três boletos de R$ 2,50 no CNPJ da empresa");
    pergunta.resposta = false;
    await clicar("[data-iniciar-teste]");
    expect([posts, pergunta.feitas[0].mensagem]).toEqual([[], expect.stringContaining("R$ 2,50")]);
    pergunta.resposta = true;
    respostas = [andando("PEDIR", 0)];
    await clicar("[data-iniciar-teste]");
    expect(posts).toEqual([{ acao: "INICIAR", confirmo: true }]);
  });

  it("aberta, anda na hora de cada passo; fechada, para; reaberta, continua até o resultado", async () => {
    estado = andando("PROCURAR", 30_000);
    await abrir();
    expect(txt("[data-abrir-teste]")).toBe("Continuar o teste");
    await andar(60_000);
    expect(posts).toEqual([]); // só a gaveta aberta não anda
    estado = andando("PROCURAR", 30_000);
    await clicar("[data-abrir-teste]");
    await andar(29_000); // a hora do estado lido já passou: anda depois da pausa mínima
    expect(posts.every((p) => p.acao === "SEGUIR") && posts.length > 0).toBe(true);
    await clicar("[data-cancelar-janela]");
    const n = posts.length;
    await andar(300_000);
    expect(posts).toHaveLength(n);
    respostas = [PRONTO];
    await clicar("[data-abrir-teste]");
    await andar(5_000);
    expect(txt("[data-resultado]")).toBe("Pode ligarO boleto apareceu na busca em 40 segundos.");
    expect(txt("[data-sobra]")).toContain("Cancele de novo ou pelo Internet Banking");
    const m = posts.length;
    await andar(300_000);
    expect(posts).toHaveLength(m); // acabou: não chama mais
  });

  it("sem conexão: avisa, espera e tenta de novo", async () => {
    estado = andando("PROCURAR", 0);
    await abrir();
    await clicar("[data-abrir-teste]");
    const bom = fetch; let falhas = 0;
    vi.stubGlobal("fetch", vi.fn(async () => { falhas++; throw new TypeError("fetch failed"); }));
    await andar(3_000);
    expect([falhas, txt("[data-erro-teste]")]).toEqual([1, "Sem conexão. Nova tentativa em instantes."]);
    await andar(10_000);
    expect(falhas).toBe(1);
    vi.stubGlobal("fetch", bom);
    await andar(6_000);
    expect([posts.length > 0, $("[data-erro-teste]")]).toEqual([true, null]);
  });

  it("chaves: travada diz por quê; ligar uma pede confirmação e manda só ela", async () => {
    await abrir();
    const botao = (id: string) => `[data-chave=${id}] [role=switch]`;
    expect($<HTMLButtonElement>(botao("confirmar"))!.disabled).toBe(true);
    expect(txt("[data-chave=confirmar]")).toContain("Disponível depois do teste da emissão aprovado.");
    await act(async () => root.unmount());
    estado = PRONTO;
    await abrir();
    expect($<HTMLButtonElement>(botao("fila"))!.disabled).toBe(true);
    respostas = [{ ...PRONTO, chaves: chaves({ aprovado: true, confirmar: true }) }];
    await clicar(botao("confirmar"));
    expect([posts, pergunta.feitas[0].titulo]).toEqual([[{ acao: "CHAVE", chave: "confirmar", ligar: true }], 'Ligar "Pesquisar no banco antes de repetir"?']);
    expect($("[data-chave=confirmar]")!.getAttribute("data-ligada")).toBe("sim");
    expect($<HTMLButtonElement>(botao("fila"))!.disabled).toBe(false);
  });
});
