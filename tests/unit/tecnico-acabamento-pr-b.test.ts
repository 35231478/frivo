// @vitest-environment happy-dom
/**
 * PR B — acabamento do app do técnico (teste do Edione em produção, 04/12):
 *  - a GRADE (components/tecnico/grade.tsx): um padrão de linha (ícone, rótulo, valor, seta, 44 px), grupo que some
 *    sem linhas e o topo da subtela (voltar no alto, título embaixo);
 *  - o PERFIL novo: faixa (foto, nome, função, estado do aparelho), "Meu dinheiro", "Meu trabalho", "Conta" e o
 *    Sair separado; cada linha abre a sua tela; o que a empresa não usa (Loja de Módulos, permissão) não aparece;
 *  - os valores à direita: a receber, pendente, estado do checklist de hoje, app de rota;
 *  - as pontas soltas do mesmo tipo (nome do dia da Agenda, 2 linhas no máximo para cliente e equipamento).
 * Dados fictícios.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Car } from "lucide-react";
import type { EstadoSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { permissoesTotais, montarPermissoes } from "@/lib/permissoes";
import type { DespesaTela } from "@/lib/tecnico/despesas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const ler = (f: string) => readFileSync(join(process.cwd(), f), "utf8");
const json = (c: unknown) => new Response(JSON.stringify(c), { status: 200, headers: { "content-type": "application/json" } });

let root: Root | undefined; let caixa: HTMLDivElement;
let comissao: unknown = { ativo: false };
beforeEach(async () => {
  (await import("@/lib/push")).esquecerChaveDoServidor(); // a chave fica guardada na página; cada teste troca a do servidor
  comissao = { ativo: false };
  try { localStorage.clear(); } catch { /* sem armazenamento */ }
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (String(url) === "/api/perfil/comissoes") return json(comissao);
    return json({});
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; caixa?.remove(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 3)); }); };
const texto = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => caixa.querySelector<HTMLElement>(sel);
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const montar = async (el: any) => { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); await act(async () => { root!.render(el); }); await esperar(); };

const estado = (): EstadoSync => ({ situacao: "sincronizado", pendentes: 0, erros: 0, ultimoSync: null, versao: 0 });
const motorFalso = (guardadas: DespesaTela[] = []) => ({
  assinar: (fn: (e: EstadoSync) => void) => { fn(estado()); return () => {}; },
  baixarLista: async () => ({ dados: { despesas: guardadas } }),
  banco: { fila: async () => [], retratos: async () => [], ler: async () => ({ dados: { despesas: guardadas } }) },
}) as any;
const perfilInicial = { nome: "Ana Lima", email: "ana@ficticia.test", avatar: null, empresaNome: "Clima Fictícia", perfilNome: "Técnica de campo", cargo: "Técnico" } as any;

async function abrirPerfil({ usuario = {}, config = {}, permissoes = permissoesTotais(), erroChecklist = null, despesas = [] as DespesaTela[], url = "/tecnico?ver=perfil" }: {
  usuario?: Record<string, unknown>; config?: Record<string, unknown>; permissoes?: any; erroChecklist?: string | null; despesas?: DespesaTela[]; url?: string;
} = {}) {
  window.history.replaceState(null, "", url);
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { PerfilTecnico } = await import("@/components/tecnico/perfil");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  await montar(createElement(PermissoesProvider, {
    role: "OPERADOR", permissoes,
    children: createElement(ProvedorTecnico, {
      usuario: { id: "uT", nome: "Ana Lima", email: "ana@ficticia.test", empresaNome: "Clima Fictícia", podeGravar: true, ...usuario } as any,
      config: { ...CONFIG_APP_PADRAO, ...config }, motorPronto: motorFalso(despesas),
      children: createElement(PerfilTecnico, { perfilInicial, erroChecklist }),
    }),
  }));
}
const grupos = () => [...caixa.querySelectorAll("[data-grupo-perfil]")].map((g) => [g.getAttribute("data-grupo-perfil"), [...g.querySelectorAll("[data-rotulo-linha]")].map((l) => texto(l))]);
const valor = (id: string) => texto($(`[data-linha-perfil='${id}'] [data-valor-linha]`));
const despesa = (o: Partial<DespesaTela>): DespesaTela => ({ id: "s1", clientId: "c1", categoria: "COMBUSTIVEL", valor: 10, data: "2026-12-04", pagamento: "PROPRIO", descricao: null, osNumero: null, situacao: "PENDENTE", motivoRecusa: null, ...o });

/* ───────── a grade ───────── */
describe("grade do app: um padrão só", () => {
  it("LinhaApp: ícone à esquerda, rótulo, valor (com legenda) à direita e a seta; 56 px de altura e alvo de 44 px", async () => {
    const { LinhaApp } = await import("@/components/tecnico/grade");
    const clique = vi.fn();
    await montar(createElement(LinhaApp, { Icone: Car, rotulo: "Checklist do veículo", valor: "Feito hoje", legendaValor: "hoje", apoio: "Dá para corrigir", onClick: clique, "data-x": "" }));
    const b = $("[data-x]")!;
    expect(b.tagName).toBe("BUTTON");
    expect(b.className).toContain("touch-target");
    expect(b.className).toContain("min-h-[56px]");
    const filhos = [...b.children];
    expect(filhos[0].tagName.toLowerCase()).toBe("svg"); // o ícone primeiro
    expect(filhos.at(-1)!.tagName.toLowerCase()).toBe("svg"); // a seta por último
    expect(texto(b.querySelector("[data-rotulo-linha]"))).toBe("Checklist do veículo");
    expect(texto(b.querySelector("[data-apoio-linha]"))).toBe("Dá para corrigir");
    expect([...b.querySelector("[data-valor-linha]")!.children].map((c) => texto(c))).toEqual(["Feito hoje", "hoje"]);
    await clicar(b);
    expect(clique).toHaveBeenCalledTimes(1);
  });

  it("LinhaApp sem valor não deixa espaço vazio; com href vira link", async () => {
    const { LinhaApp } = await import("@/components/tecnico/grade");
    await montar(createElement("div", null,
      createElement(LinhaApp, { Icone: Car, rotulo: "Sem valor", valor: "", "data-a": "" }),
      createElement(LinhaApp, { Icone: Car, rotulo: "Link", href: "/veiculos/checklist", "data-b": "" })));
    expect($("[data-a] [data-valor-linha]")).toBeNull();
    expect($("[data-b]")!.tagName).toBe("A");
    expect($("[data-b]")!.getAttribute("href")).toBe("/veiculos/checklist");
  });

  it("GrupoApp: título e as linhas num card só; sem linhas, o grupo inteiro some", async () => {
    const { GrupoApp, LinhaApp } = await import("@/components/tecnico/grade");
    await montar(createElement("div", null,
      createElement(GrupoApp, { titulo: "Meu trabalho", "data-g1": "", children: [createElement(LinhaApp, { Icone: Car, rotulo: "Uma", key: "a" }), false] }),
      createElement(GrupoApp, { titulo: "Vazio", "data-g2": "", children: [false, null] })));
    expect(texto($("[data-g1] h2"))).toBe("Meu trabalho");
    expect($("[data-g1]")!.querySelectorAll("[data-rotulo-linha]")).toHaveLength(1);
    expect($("[data-g2]")).toBeNull();
    expect(texto(caixa)).not.toContain("Vazio");
  });

  it("TopoSubtela: o voltar no alto (com o nome de onde veio, 44 px) e o título embaixo", async () => {
    const { TopoSubtela } = await import("@/components/tecnico/grade");
    const voltar = vi.fn();
    await montar(createElement(TopoSubtela, { voltar: "Perfil", onVoltar: voltar, titulo: "App de rota" }));
    const topo = $("[data-topo-subtela]")!;
    expect(topo.firstElementChild!.hasAttribute("data-voltar-subtela")).toBe(true);
    expect(texto($("[data-voltar-subtela]"))).toBe("Perfil");
    expect($("[data-voltar-subtela]")!.className).toContain("touch-target");
    expect(texto(topo.querySelector("h1"))).toBe("App de rota");
    await clicar($("[data-voltar-subtela]"));
    expect(voltar).toHaveBeenCalledTimes(1);
  });

  // T1 (19): as telas internas da OS (a OS, o equipamento e o checklist dele) trocaram o BotaoVoltar pela barra fina
  // fixa do topo (BarraInterna: voltar, título ao rolar, sincronização e o chat); as demais seguem com o mesmo botão
  it("os voltar das telas do app usam o mesmo botão (O que levar, QR, despesas, Perfil) e a OS usa a barra fina", () => {
    for (const f of ["o-que-levar", "qr-equipamento"]) expect(ler(`components/tecnico/${f}.tsx`), f).toContain("<BotaoVoltar");
    for (const f of ["despesas", "perfil"]) expect(ler(`components/tecnico/${f}.tsx`), f).toContain("<TopoSubtela");
    for (const f of ["equipamento", "execucao", "os-moldura"]) expect(ler(`components/tecnico/${f}.tsx`), f).toContain("<BarraInterna");
  });
});

/* ───────── rotas do Perfil ───────── */
describe("Perfil: cada linha tem o seu endereço", () => {
  it("lerVista/urlDaVista: ?ver=perfil&sec=… para as telas conhecidas; seção desconhecida cai na lista do Perfil", async () => {
    const { lerVista, urlDaVista, SECOES_PERFIL } = await import("@/components/tecnico/contexto");
    // T1 (3): "localizacao" entrou (o detalhe da localização compartilhada, que antes era o modal da faixa do topo);
    // T2 (22): "assinatura" (Minha assinatura); A13: "acesso" (o status de cada item do primeiro acesso);
    // "documentos": os que a empresa enviou para assinar
    expect([...SECOES_PERFIL]).toEqual(["comissoes", "pagamento", "dados", "assinatura", "documentos", "avisos", "rota", "sincronizacao", "localizacao", "acesso"]);
    for (const sec of SECOES_PERFIL) {
      expect(lerVista(`?ver=perfil&sec=${sec}`)).toEqual({ ver: "perfil", sec });
      expect(urlDaVista({ ver: "perfil", sec })).toBe(`/tecnico?ver=perfil&sec=${sec}`);
    }
    expect(lerVista("?ver=perfil&sec=qualquer")).toEqual({ ver: "perfil" });
    expect(lerVista("?ver=perfil")).toEqual({ ver: "perfil" });
    expect(urlDaVista({ ver: "perfil" })).toBe("/tecnico?ver=perfil");
  });

  it("abrir pelo endereço mostra a tela com voltar; voltar leva à lista", async () => {
    await abrirPerfil({ url: "/tecnico?ver=perfil&sec=rota" });
    expect($("[data-perfil-sub]")!.getAttribute("data-perfil-sub")).toBe("rota");
    expect($("[data-faixa-perfil]")).toBeNull();
    await clicar($("[data-voltar-subtela]"));
    expect(window.location.search).toBe("?ver=perfil");
    expect($("[data-faixa-perfil]")).toBeTruthy();
  });
});

/* ───────── o Perfil por empresa (Loja de Módulos, permissão, configuração) ───────── */
describe("Perfil: o que a empresa não usa não aparece", () => {
  it("tudo ligado: Comissões, Despesas, Dados de pagamento · Inventário (quem conta) · Meus dados, Minha assinatura, Avisos, App de rota, Sincronização", async () => {
    comissao = { ativo: true, totais: { prevista: 30, liberada: 105, paga: 250 } };
    await abrirPerfil();
    await esperar();
    expect(grupos()).toEqual([
      ["dinheiro", ["Comissões", "Despesas", "Dados de pagamento"]],
      ["trabalho", ["Inventário"]],
      ["conta", ["Meus dados", "Minha assinatura", "Avisos", "App de rota", "Sincronização"]],
    ]);
    // A receber = prevista + liberada (a paga fica no extrato); o mesmo número do card do Meu dia
    expect(valor("comissoes")).toMatch(/^R\$\s135,00\s?a receber$/);
    expect(texto($("[data-cargo-perfil] [data-cargo]"))).toBe("Técnica de campo");
    expect(texto($("[data-cargo-perfil] [data-empresa]"))).toBe("Clima Fictícia");
    // Rótulo de grupo sem maiúsculas gritadas; nenhuma cadeia de "·" na lista
    for (const h of Array.from(caixa.querySelectorAll("[data-grupo-perfil] h2"))) expect(h.className).not.toMatch(/uppercase|tracking/);
    expect(texto(caixa)).not.toContain("·");
  });

  it("técnico que não conta estoque (ou sem o módulo Estoque): 'Meu trabalho' fica vazio e sai inteiro — Meu dinheiro, Conta e Sair", async () => {
    await abrirPerfil({ usuario: { estoque: false } });
    expect(grupos()).toEqual([
      ["dinheiro", ["Despesas", "Dados de pagamento"]],
      ["conta", ["Meus dados", "Minha assinatura", "Avisos", "App de rota", "Sincronização"]],
    ]);
    expect($("[data-grupo-perfil='trabalho']")).toBeNull();
    expect(texto(caixa)).not.toContain("Meu trabalho");
    act(() => root!.unmount()); root = undefined; caixa.remove();
    await abrirPerfil({ permissoes: montarPermissoes({ veiculos: ["checklist"] } as any) }); // sem "contar", mesmo com o módulo
    expect($("[data-contagens-app]")).toBeNull();
    expect($("[data-grupo-perfil='trabalho']")).toBeNull();
  });

  it("o checklist do veículo NÃO está no Perfil (é só a trava do Meu dia), com ou sem permissão de checklist", async () => {
    for (const permissoes of [permissoesTotais(), montarPermissoes({ veiculos: ["checklist"] } as any)]) {
      await abrirPerfil({ permissoes });
      expect(texto(caixa)).not.toMatch(/checklist/i);
      expect($("[data-linha-perfil='checklist']")).toBeNull();
      expect($("[data-corrigir-checklist]")).toBeNull();
      expect($("[data-fazer-checklist]")).toBeNull();
      expect(caixa.querySelector("a[href^='/veiculos']")).toBeNull();
      act(() => root!.unmount()); root = undefined; caixa.remove();
    }
    expect(ler("components/tecnico/perfil.tsx")).not.toMatch(/LinhaChecklist|\/veiculos\/checklist|porteiro\.corrigir/);
  });

  it("o envio do checklist recusado pelo servidor: o motivo fica em Sincronização (não some com a linha)", async () => {
    await abrirPerfil({ erroChecklist: "Veículo inativo." });
    expect($("[data-erro-envio-checklist]")).toBeNull(); // não na lista do Perfil
    await clicar($("[data-linha-perfil='sincronizacao']")); // P-24: pela linha Sincronização (a faixa não abre mais)
    expect(texto($("[data-erro-envio-checklist]"))).toBe("Checklist do veículo: Veículo inativo.");
    expect($("[data-erro-envio-checklist]")!.getAttribute("role")).toBe("alert");
  });

  // N2 (decisão do Edione): com o lançamento desligado, a linha Despesas FICA (a lista é só leitura: aprovação e
  // reembolso das que ele já lançou). Antes, a linha sumia e com ela o grupo Meu dinheiro.
  it("empresa que não lança despesas: Despesas fica (só leitura, N2), sem Dados de pagamento; sem comissão, Meu dinheiro só com Despesas", async () => {
    await abrirPerfil({ config: { lancarDespesas: false }, despesas: [despesa({ valor: 42.5 })] });
    expect(grupos().map(([g]) => g)).toEqual(["dinheiro", "trabalho", "conta"]);
    expect(grupos()[0]).toEqual(["dinheiro", ["Despesas"]]);
    expect($("[data-minhas-despesas]")).toBeTruthy();
    expect(valor("despesas")).toMatch(/^R\$\s42,50\s?aguardando aprovação$/);
    expect($("[data-abrir-dados-pagamento]")).toBeNull();
  });

  it("a página do app manda o que a Loja de Módulos libera (Estoque); nada de checklist para o Perfil", () => {
    const p = ler("app/tecnico/page.tsx");
    // (g1-08: lida junto com as outras, num Promise.all só)
    expect(p).toMatch(/\[porteiro, qrcodes, estoque, comMapa, noDesempenho, primeiroAcesso, comFinanceiro, comIa, documentos\] = await Promise\.all\(\[[\s\S]*?temModulo\(u\.empresaId, "estoque"\)/);
    expect(p).not.toContain("checklistVeiculo");
  });
});

/* ───────── Avisos: sempre com a linha dela em Conta ───────── */
describe("Perfil › Avisos (Escolher os avisos): entrada própria, nunca dentro de Meus dados", () => {
  it("sem push no servidor: a linha aparece mesmo assim ('Indisponíveis') e a tela explica", async () => {
    await abrirPerfil();
    await esperar();
    expect(valor("avisos")).toBe("Indisponíveis");
    await clicar($("[data-linha-perfil='avisos']"));
    expect(window.location.search).toBe("?ver=perfil&sec=avisos");
    await esperar();
    // Rótulo e valor, sem frase
    expect(Array.from($("[data-avisos-indisponiveis]")!.children).map((e) => texto(e))).toEqual(["Avisos com o app fechado", "Indisponíveis"]);
  });

  it("com push no servidor: a tela Avisos tem a parte de notificações (ativar e escolher os avisos)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url) === "/api/push/chave") return json({ ligado: true, chave: "BChaveFicticia" });
      if (String(url) === "/api/push/preferencias") return json([{ id: "osNova", rotulo: "Nova OS", dica: "", ligado: true, travado: false, previsto: false }]);
      return json({});
    }));
    await abrirPerfil({ url: "/tecnico?ver=perfil&sec=avisos" });
    await esperar(10);
    expect($("[data-notificacoes-aparelho]")).toBeTruthy();
    expect($("[data-avisos-indisponiveis]")).toBeNull();
    expect(texto($("[data-ver-tipos]"))).toBe("Escolher os avisos");
  });

  it("Meus dados não traz os avisos (cada um na sua tela)", async () => {
    await abrirPerfil({ url: "/tecnico?ver=perfil&sec=dados" });
    expect($("[data-meus-dados-app] [data-notificacoes-aparelho]")).toBeNull();
    expect($("[data-meus-dados-app] [data-ver-tipos]")).toBeNull();
  });
});

/* ───────── os valores à direita ───────── */
describe("Perfil: o valor de cada linha", () => {
  it("Despesas: o total pendente das que o aparelho conhece (com erro de envio não conta: ainda não chegou)", async () => {
    const { totalPendente } = await import("@/components/tecnico/despesas");
    expect(totalPendente([])).toBe(0);
    expect(totalPendente([
      despesa({ id: "1", valor: 10.1, situacao: "PENDENTE" }), despesa({ id: "2", valor: 20.2, situacao: "PENDENTE" }),
      despesa({ id: "3", valor: 50, situacao: "APROVADA" }), despesa({ id: "4", valor: 7, situacao: "PENDENTE", erroEnvio: "Sem OS" } as any),
    ])).toBe(30.3);
    await abrirPerfil({ despesas: [despesa({ id: "1", valor: 18, situacao: "PENDENTE" }), despesa({ id: "2", valor: 40, situacao: "APROVADA" })] });
    expect(valor("despesas")).toMatch(/^R\$\s18,00\s?aguardando aprovação$/);
  });

  it("App de rota: o app escolhido neste aparelho (ou Perguntar)", async () => {
    localStorage.setItem("frivo:app-rota", "google");
    await abrirPerfil();
    expect(valor("rota")).toBe("Google Maps");
  });
});

/* ───────── as pontas soltas do mesmo tipo ───────── */
describe("pontas soltas: textos e linhas", () => {
  it("Agenda: o nome do dia como o sistema escreve (sem 'Sexta-Feira, 4 De Dez' do capitalize), no título de grupo", () => {
    const m = ler("components/tecnico/meu-dia.tsx");
    // PR C: "Hoje"/"Amanhã" à frente, a data curta ("Sáb, 5 dez") e o número de OS, sem "·"
    expect(m).toContain('<h2 className={cn(TITULO_GRUPO, "flex items-center gap-2")} data-dia-agenda={g.dia}>');
    expect(m).toContain("data: dataCurtaDaChave(dia)");
    expect(m).not.toMatch(/capitalize">\{nomeDia/);
    expect(m).not.toMatch(/\{nomeDia\(g\.dia\)\} · /);
  });

  // T1 (defeito "cliente cortado numa OS e inteiro noutra"): o cliente na OS usa a identidade da OS (inteiro, o mesmo
  // tratamento da linha do Meu dia); o título do equipamento segue em até 2 linhas
  it("nome do cliente na OS inteiro (a identidade da OS); título do equipamento: A18, a sala inteira (sem reticências; o nome completo no title)", () => {
    // direção A: o topo da OS usa a mesma linha do cartão do Meu dia (cliente inteiro, a regra do #1156)
    expect(ler("components/tecnico/os-moldura.tsx")).toContain("<LocalDoCartao onde={onde} destaque />");
    expect(ler("components/tecnico/os-moldura.tsx")).not.toContain("data-cliente-topo");
    expect(ler("components/tecnico/equipamento.tsx")).toContain('break-words" title={e.equipamento.titulo} data-titulo-equipamento>{linha.sala}</button>');
    expect(ler("components/tecnico/equipamento.tsx")).not.toContain('line-clamp-2 break-words" title={e.equipamento.titulo}');
  });

  it("o aviso de 'onde trocar o app de rota' aponta para a linha nova", () => {
    expect(ler("components/tecnico/rota.tsx")).toContain("Troque em Perfil › App de rota.");
  });

  it("o indicador de sincronização do topo abre Perfil › Sincronização", () => {
    expect(ler("components/tecnico/app-tecnico.tsx")).toContain('irPara({ ver: "perfil", sec: "sincronizacao" })');
  });
});
