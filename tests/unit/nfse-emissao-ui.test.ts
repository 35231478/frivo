// @vitest-environment happy-dom
/**
 * NFS-e PR3 — tela: o card "Notas fiscais (NFS-e)" (medição e OS) e o modal "Emitir NFS-e", num DOM
 * de verdade:
 *  - cada nota com status, nº + código de verificação e PDF/XML (só autorizada), motivo da rejeição
 *    com o convite a reemitir, "Atualizar situação" enquanto processa, Homologação, conta a receber;
 *  - o botão só com Financeiro › Fiscal; OS sem medição explica o caminho;
 *  - o modal: ambiente, tomador, o que falta (com o link), item sem serviço → escolher o serviço,
 *    "vão sair N notas" (uma por código), discriminação editável com o limite, o envio e o 409;
 *  - a tela consulta sozinha enquanto alguma nota processa; a OS abre a emissão com origem OS.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";
import { escolherNaBusca } from "../util/busca-select";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/x", useSearchParams: () => new URLSearchParams(),
}));

const FISCAL = montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal"] });
const base = {
  ambiente: "HOMOLOGACAO", codigoLc116: "14.01", codigoTributacao: "140101", aliquotaIss: 5, issRetido: false, valorServicos: 400, valorDesconto: 40,
  discriminacao: "x", protocolo: "p-1", numero: null, codigoVerificacao: null, autorizadaEm: null, motivo: null, criadoEm: "2026-10-29T13:00:00Z",
  medicao: { id: "m1", numero: "MED-2026-0012" }, contaReceber: { id: "cr1", numero: "CR-0001" }, emitidaPor: { nome: "Ana" },
  itens: [{ descricao: "Higienização", valorTotal: 300 }, { descricao: "Manutenção", valorTotal: 100 }],
  eventos: [{ tipo: "ENVIO", status: "PROCESSANDO", mensagem: "Enviada ao PlugNotas (Homologação (testes)) · protocolo p-1.", criadoEm: "2026-10-29T13:00:00Z", usuario: { nome: "Ana" } }],
};
const AUTORIZADA = { ...base, id: "n1", status: "CONCLUIDO", statusLabel: "Emitida", numero: "1001", codigoVerificacao: "AB12-CD34" };
const REJEITADA = { ...base, id: "n2", status: "REJEITADO", statusLabel: "Falha na emissão", codigoTributacao: "140601", codigoLc116: "14.06", valorDesconto: 0, valorServicos: 600, motivo: "Código de tributação inválido para o município" };
const PROCESSANDO = { ...base, id: "n3", status: "PROCESSANDO", statusLabel: "Em transmissão", contaReceber: null };

const PREVIA = {
  medicao: { id: "m1", numero: "MED-2026-0012", status: "PC_RECEBIDO" }, ambiente: "HOMOLOGACAO", ambienteLabel: "Homologação (testes)",
  tomador: { nome: "Condomínio Jardim", cpfCnpj: "11222333000181" }, pendencias: [], itensSemServico: [], jaEmNota: 0, produtos: { quantidade: 1, valor: 100 },
  grupos: [
    { chave: "g1", rotulo: "Código 140101 (LC 116 14.01)", codigoLc116: "14.01", codigoTributacao: "140101", aliquota: 5, retido: false, valorServicos: 400, valorDesconto: 40, discriminacao: "Higienização | Ref.: Medição MED-2026-0012",
      itens: [{ id: "i1", descricao: "Higienização", quantidade: 2, valorTotal: 300, desconto: 30 }, { id: "i3", descricao: "Manutenção", quantidade: 1, valorTotal: 100, desconto: 10 }] },
    { chave: "g2", rotulo: "Código 140601 (LC 116 14.06)", codigoLc116: "14.06", codigoTributacao: "140601", aliquota: 2.5, retido: true, valorServicos: 600, valorDesconto: 0, discriminacao: "Instalação",
      itens: [{ id: "i2", descricao: "Instalação", quantidade: 1, valorTotal: 600, desconto: 0 }] },
  ],
};

let root: Root;
let caixa: HTMLDivElement;
let lista: any;
let previa: any;
let postEmitir: { status: number; corpo: any };
let numeracao: any;
let enviados: { url: string; corpo: any }[];
beforeEach(() => {
  lista = { medicaoId: "m1", podeEmitir: true, notas: [AUTORIZADA, REJEITADA, PROCESSANDO] };
  previa = structuredClone(PREVIA);
  postEmitir = { status: 201, corpo: { notas: [] } };
  enviados = []; numeracao = null;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = new URL(url, "http://localhost");
    const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
    if (init?.method === "POST") {
      enviados.push({ url: u.pathname, corpo: init.body ? JSON.parse(String(init.body)) : null });
      if (u.pathname === "/api/fiscal/notas") return json(postEmitir.status, postEmitir.corpo);
      return json(200, { ok: true });
    }
    if (u.pathname === "/api/cadastros/servicos") return json(200, [{ id: "sMan", nome: "Manutenção", codigo: "MAN", ativo: true }]);
    if (u.pathname === "/api/fiscal/notas") return json(200, u.searchParams.get("previa") === "1" ? { ...lista, previa } : lista);
    if (u.pathname === "/api/fiscal/numeracao" && numeracao) return json(200, numeracao);
    return json(404, {});
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => {
  // com relógio falso (teste da consulta automática), andar 0 ms resolve as promessas pendentes
  for (let i = 0; i < 10; i++) await (vi.isFakeTimers() ? vi.advanceTimersByTimeAsync(0) : new Promise((r) => setTimeout(r, 0)));
});
const texto = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function clicar(el: Element | null | undefined) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); }
async function digitar(el: HTMLElement, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
  await esperar();
}
const nota = (id: string) => document.querySelector(`[data-nota="${id}"]`) as HTMLElement;
const modal = () => document.querySelector("[data-emitir-nfse]") as HTMLElement | null;
const confirmar = () => document.querySelector('[data-acao="confirmar-emissao"]') as HTMLButtonElement;

async function montar(props: Record<string, unknown> = { medicaoId: "m1", origem: "MEDICAO" }, componente: "NotasFiscais" | "OsFinanceiro" = "NotasFiscais", permissoes = FISCAL) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const mod = componente === "NotasFiscais" ? await import("@/components/fiscal/nfse-notas") : await import("@/components/os/os-financeiro");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement((mod as any)[componente], props) })); });
  await esperar();
}
const abrirModal = async () => { await montar(); await clicar(document.querySelector('[data-acao="emitir-nfse"]')); };

describe("as notas da medição", () => {
  // Caçada, 39ª volta: a fatura cancelada na mesma tela continuava com "Emitir NFS-e" até recarregar a página
  it("a fatura foi cancelada com a tela aberta: o quadro busca de novo e o Emitir NFS-e sai", async () => {
    const { NotasFiscais } = await import("@/components/fiscal/nfse-notas");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    lista = { medicaoId: "m1", podeEmitir: true, medicaoCancelada: false, notas: [] };
    await montar({ medicaoId: "m1", origem: "MEDICAO", recarregarQuando: "PC_RECEBIDO" });
    expect(document.querySelector('[data-acao="emitir-nfse"]')).not.toBeNull();
    lista = { ...lista, medicaoCancelada: true };
    const filho = createElement(NotasFiscais, { medicaoId: "m1", origem: "MEDICAO", recarregarQuando: "CANCELADA" });
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: FISCAL, children: filho })); });
    await esperar();
    expect(document.querySelector('[data-acao="emitir-nfse"]')).toBeNull();
  });

  it("autorizada: nº, código de verificação, PDF/XML pelo nosso servidor; valor com desconto; Homologação; conta a receber", async () => {
    await montar();
    const n = nota("n1");
    expect(texto(n.querySelector("p"))).toBe("Código 140101 (LC 116 14.01)EmitidaHomologação");
    expect(texto(n.querySelector("[data-autorizada]"))).toContain("NFS-e nº 1001Código de verificação AB12-CD34");
    expect((n.querySelector('[data-baixar="pdf"]') as HTMLAnchorElement).getAttribute("href")).toBe("/api/fiscal/notas/n1/arquivo?tipo=pdf");
    expect((n.querySelector('[data-baixar="xml"]') as HTMLAnchorElement).getAttribute("href")).toBe("/api/fiscal/notas/n1/arquivo?tipo=xml");
    expect(texto(n)).toContain("R$ 360,00");
    expect(texto(n)).toContain("serviços R$ 400,00 − desconto R$ 40,00");
    expect((n.querySelector('a[href^="/financeiro/contas-receber"]') as HTMLAnchorElement).getAttribute("href")).toBe("/financeiro/contas-receber?q=CR-0001&periodo=todos"); // acha mesmo fora do mês
    expect(n.querySelector('[data-acao="atualizar-status"]')).toBeNull();
    expect(n.querySelector("[data-motivo]")).toBeNull();
    // itens e histórico
    expect(texto(n.querySelector("[data-historico]"))).toContain("Higienização");
    expect(texto(n.querySelector("[data-historico]"))).toContain("Ana — Enviada ao PlugNotas (Homologação (testes)) · protocolo p-1.");
  });

  it("rejeitada: o motivo e o convite a corrigir e emitir de novo; sem PDF", async () => {
    await montar();
    const n = nota("n2");
    expect(n.getAttribute("data-status")).toBe("REJEITADO");
    // Frente F, item 3a: o motivo vem com título, a dica de reemitir e o atalho para onde se corrige
    const motivo = n.querySelector("[data-motivo]")!;
    expect(texto(motivo.querySelector("p"))).toBe("A prefeitura recusou a nota");
    expect(texto(motivo)).toContain("Código de tributação inválido para o município");
    expect(texto(motivo)).toContain("Corrija e use “Emitir NFS-e” de novo: estes serviços voltaram a ficar livres.");
    expect(n.querySelector("[data-motivo]")!.getAttribute("role")).toBe("alert");
    expect(n.querySelector("[data-baixar]")).toBeNull();
    expect(texto(n)).toContain("Código 140601 (LC 116 14.06)");
  });

  it("processando: 'Atualizar situação' consulta o PlugNotas e recarrega", async () => {
    await montar();
    const antes = (fetch as any).mock.calls.length;
    lista = { ...lista, notas: [AUTORIZADA, REJEITADA, { ...PROCESSANDO, status: "CONCLUIDO", statusLabel: "Emitida", numero: "1003" }] };
    // processando: sem nº, sem PDF/XML e sem motivo
    expect(nota("n3").querySelector("[data-autorizada]")).toBeNull();
    expect(nota("n3").querySelector("[data-baixar]")).toBeNull();
    expect(nota("n3").querySelector("[data-motivo]")).toBeNull();
    await clicar(nota("n3").querySelector('[data-acao="atualizar-status"]'));
    expect(enviados.at(-1)).toEqual({ url: "/api/fiscal/notas/n3/consultar", corpo: null });
    expect((fetch as any).mock.calls.length - antes).toBe(2);
    expect(nota("n3").getAttribute("data-status")).toBe("CONCLUIDO");
    expect(texto(nota("n3"))).toContain("NFS-e nº 1003");
  });

  it("enquanto alguma nota processa, a tela consulta sozinha (a cada 6 s); resolvida, para", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await montar();
    await act(async () => { await vi.advanceTimersByTimeAsync(5_900); });
    expect(enviados).toEqual([]);
    lista = { ...lista, notas: [AUTORIZADA, { ...PROCESSANDO, status: "CONCLUIDO", statusLabel: "Emitida", numero: "1003" }] };
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    await esperar();
    expect(enviados.map((e) => e.url)).toEqual(["/api/fiscal/notas/n3/consultar"]);
    expect(nota("n3").getAttribute("data-status")).toBe("CONCLUIDO");
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(enviados).toHaveLength(1);
  });

  it("consulta sozinha por no máximo ~3 min (30 rodadas); depois avisa para usar o botão", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await montar();
    for (let i = 0; i < 31; i++) { await act(async () => { await vi.advanceTimersByTimeAsync(6_000); }); await esperar(); }
    expect(enviados).toHaveLength(30);
    expect(texto(document.querySelector("[data-nfse-notas]"))).toContain("A prefeitura ainda está processando. Use “Atualizar situação” daqui a pouco.");
    // o botão volta a contar do zero
    await clicar(nota("n3").querySelector('[data-acao="atualizar-status"]'));
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
    await esperar();
    expect(enviados).toHaveLength(32);
  });

  it("sem Financeiro › Fiscal: sem o botão e sem o convite a reemitir", async () => {
    lista = { ...lista, podeEmitir: false };
    await montar();
    expect(document.querySelector('[data-acao="emitir-nfse"]')).toBeNull();
    expect(texto(nota("n2").querySelector("[data-motivo]"))).toContain("Código de tributação inválido para o município");
    expect(texto(nota("n2").querySelector("[data-motivo]"))).not.toContain("Emitir NFS-e");
  });

  it("medição cancelada: sem o botão e sem o convite a reemitir (a emissão recusaria)", async () => {
    lista = { ...lista, medicaoCancelada: true };
    await montar({ medicaoId: "m1", origem: "MEDICAO", abrirEmissao: true });
    expect(document.querySelector('[data-acao="emitir-nfse"]')).toBeNull();
    expect(texto(document.querySelector("[data-nfse-notas]"))).not.toContain("use “Emitir NFS-e” de novo");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("OS ainda sem medição: explica que a nota sai da medição; sem botão", async () => {
    lista = { medicaoId: null, podeEmitir: true, notas: [] };
    await montar({ osId: "os1", origem: "OS" });
    expect((fetch as any).mock.calls[0][0]).toBe("/api/fiscal/notas?osId=os1");
    expect(texto(document.querySelector("[data-sem-medicao]"))).toBe("A NFS-e sai da medição (o documento de cobrança). Gere a medição desta OS e aprove-a para emitir a nota.");
    expect(document.querySelector('[data-acao="emitir-nfse"]')).toBeNull();
  });

  it("erro ao carregar (ou resposta sem a lista): mostra a mensagem, não quebra a tela", async () => {
    lista = { erro: "Sem permissão para esta ação. Fale com o administrador." } as any;
    await montar();
    expect(texto(caixa)).toBe("Sem permissão para ver as notas.O administrador da empresa libera o acesso em Configurações.");
    act(() => root.unmount()); caixa.remove();
    lista = {} as any;
    await montar();
    expect(texto(caixa)).toBe("Não foi possível carregar as notas. Tentar de novo");
  });

  it("medição sem notas: avisa", async () => {
    lista = { ...lista, notas: [] };
    await montar();
    expect(texto(document.querySelector("[data-nfse-notas]"))).toContain("Nenhuma nota emitida.");
  });
});

describe("o modal Emitir NFS-e", () => {
  it("homologação, tomador, 'vão sair 2 notas', cada nota com código, itens, valor, ISS e a discriminação", async () => {
    await abrirModal();
    expect(texto(document.querySelector('[role="dialog"] h3'))).toBe("Emitir NFS-e — medição MED-2026-0012");
    expect(texto(modal()!.querySelector("[data-ambiente]"))).toBe("Homologação (testes): nota de teste, sem valor fiscal.");
    // Informações do cliente (o tomador da nota), em campos como no Conta Azul
    expect(texto(modal()!.querySelector("[data-tomador-nome]"))).toBe("Cliente *Condomínio Jardim");
    expect(texto(modal()!.querySelector("[data-tomador]"))).toContain("CNPJ *11.222.333/0001-81");
    expect(modal()!.querySelector('[data-tipo-pessoa] [aria-pressed="true"]')!.textContent).toBe("Jurídica");
    expect([...modal()!.querySelectorAll("[data-bloco-nota]")].map((b) => b.getAttribute("data-bloco-nota"))).toEqual(["nota", "cliente", "servico", "iss", "retidos", "servico", "iss", "retidos"]);
    expect(texto(modal()!.querySelector("[data-varias-notas]"))).toBe("Vão sair 2 notas, uma por código de serviço e regra de ISS, como a prefeitura exige.");
    const g = [...modal()!.querySelectorAll("[data-grupo]")];
    expect(g.map((x) => x.getAttribute("data-grupo"))).toEqual(["140101", "140601"]);
    expect(texto(g[0].querySelector("[data-nota-de]"))).toBe("Nota 1 de 2");
    expect(texto(g[0])).toContain("Código 140101 (LC 116 14.01)");
    expect(texto(g[1].querySelector("[data-iss-aliquota]"))).toBe("ISS (%) *2,5%");
    expect(g.map((x) => x.querySelector("[data-recolhimento]")!.getAttribute("data-recolhimento"))).toEqual(["EMPRESA", "CLIENTE"]);
    // Totais de cada nota, ao lado: valor, desconto, ISS, o que sai da nota e o líquido
    const totais = [...modal()!.querySelectorAll("[data-totais-nota]")];
    expect(totais.map((x) => texto(x.querySelector("h3")))).toEqual(["Totais da nota 1 de 2", "Totais da nota 2 de 2"]);
    const tot = (i: number, k: string) => texto(totais[i].querySelector(`[data-total-nota="${k}"] span:last-child`));
    expect(["servico", "desconto", "iss", "subtraem", "liquido"].map((k) => tot(0, k))).toEqual(["R$ 400,00", "−R$ 40,00", "R$ 18,00", "R$ 0,00", "R$ 360,00"]);
    // Nada a subtrair: sem o sinal e sem o vermelho; com ISS retido, os dois voltam
    const cor = (i: number) => totais[i].querySelector('[data-total-nota="subtraem"] span:last-child')!.className;
    expect(cor(0)).not.toContain("text-atrasado-texto");
    expect(tot(1, "subtraem")).toMatch(/^−R\$\s?[1-9]/);
    expect(cor(1)).toContain("text-atrasado-texto");
    expect((g[0].querySelector("textarea") as HTMLTextAreaElement).value).toBe("Higienização | Ref.: Medição MED-2026-0012");
    expect(texto(modal())).toContain("Produtos (R$ 100,00) não entram na NFS-e.");
    expect(texto(confirmar())).toBe("Emitir 2 notas (homologação)");
    expect(confirmar().disabled).toBe(false);
  });

  it("uma nota só: sem o aviso de várias; texto do botão no singular", async () => {
    previa.grupos = [previa.grupos[0]];
    previa.produtos = { quantidade: 0, valor: 0 };
    previa.jaEmNota = 2;
    await abrirModal();
    expect(modal()!.querySelector("[data-varias-notas]")).toBeNull();
    expect(modal()!.querySelector("[data-nota-de]")).toBeNull();
    expect(texto(modal()!.querySelector("[data-totais-nota] h3"))).toBe("Totais da nota fiscal");
    expect(texto(confirmar())).toBe("Emitir a nota (homologação)");
    expect(texto(modal())).toContain("2 itens já estão em nota emitida ou em processamento.");
    expect(texto(modal())).not.toContain("Produtos");
  });

  it("emitir: manda a discriminação ajustada de cada nota e a origem; fecha e recarrega a lista", async () => {
    await abrirModal();
    await digitar(modal()!.querySelector('[data-discriminacao="g2"]') as HTMLTextAreaElement, "Instalação de split | conforme proposta");
    await clicar(confirmar());
    expect(enviados.at(-1)).toEqual({ url: "/api/fiscal/notas", corpo: {
      medicaoId: "m1", origem: "MEDICAO", ordemServicoId: null,
      discriminacoes: { g1: "Higienização | Ref.: Medição MED-2026-0012", g2: "Instalação de split | conforme proposta" },
      emails: [], // a prévia deste teste não sugere e-mails (vão só para o "Enviar por e-mail"; não ao PlugNotas)
    } });
    expect(modal()).toBeNull();
  });

  it("discriminação vazia ou acima de 2000: contador em vermelho e botão travado", async () => {
    await abrirModal();
    const t = modal()!.querySelector('[data-discriminacao="g1"]') as HTMLTextAreaElement;
    await digitar(t, "   ");
    expect(confirmar().disabled).toBe(true);
    expect(t.parentElement!.querySelector("span:last-child")!.className).toContain("text-atrasado-texto");
    await digitar(t, "x".repeat(2001));
    expect(texto(t.parentElement!.querySelector("span:last-child"))).toBe("2001 / 2000");
    expect(confirmar().disabled).toBe(true);
    await digitar(t, "x".repeat(2000));
    expect(confirmar().disabled).toBe(false);
  });

  it("cliente do exterior: o aviso sem o atalho de completar cadastro", async () => {
    previa.tomador = { ...previa.tomador, tipoPessoa: "ESTRANGEIRA", cpfCnpj: "AR30712345678" };
    previa.pendencias = [{ area: "tomador", texto: "Cliente estrangeiro.", link: "/financeiro/faturas/m1", rotuloLink: "Abrir a fatura" }];
    await abrirModal();
    expect(texto(modal()!.querySelector('[data-pendencia="tomador"]'))).toBe("• Cliente estrangeiro.");
  });

  it("o que falta: lista com o link para corrigir; item sem serviço → escolher o serviço liga e recarrega", async () => {
    previa.pendencias = [
      { area: "tomador", texto: "Endereço do cliente: CEP.", link: "/clientes/c1/editar", rotuloLink: "Editar o cliente" },
      { area: "item", itemId: "i9", texto: "Item “Visita”: escolha o serviço do catálogo (de onde vêm os dados fiscais)." },
      { area: "emitente", texto: "A emissão de NFS-e não está ligada. Fale com o suporte do Frivo." },
    ];
    previa.itensSemServico = [{ id: "i9", descricao: "Visita", valorTotal: 80 }];
    await abrirModal();
    const p = modal()!.querySelector("[data-pendencias]")!;
    expect([...p.querySelectorAll("[data-pendencia]")].map((li) => [li.getAttribute("data-pendencia"), texto(li)])).toEqual([
      ["tomador", "• Endereço do cliente: CEP.Exige a permissão Clientes › Editar."],
      ["emitente", "• A emissão de NFS-e não está ligada. Fale com o suporte do Frivo."],
    ]);
    expect(p.querySelector('[data-completar-sem-permissao]')).not.toBeNull(); // 22/12: o cliente se completa ali mesmo (completar-cliente-ui)
    expect(confirmar().disabled).toBe(true);
    // o serviço do item é o campo COM BUSCA da casa: escolher é abrir a lista e clicar
    const sel = p.querySelector('[data-item-sem-servico="i9"] [data-seletor-cadastro]')!;
    expect(texto(p.querySelector('[data-item-sem-servico="i9"]'))).toContain("Visita · R$ 80,00");
    previa.pendencias = []; previa.itensSemServico = [];
    await escolherNaBusca(sel, "sMan"); await esperar();
    expect(enviados.at(-1)).toEqual({ url: "/api/fiscal/notas/vincular-servico", corpo: { medicaoId: "m1", itemId: "i9", servicoId: "sMan" } });
    expect(modal()!.querySelector("[data-pendencias]")).toBeNull();
    expect(confirmar().disabled).toBe(false);
  });

  it("409 com o que falta (mudou entre a prévia e o envio): mostra a mensagem e a lista; o modal fica", async () => {
    postEmitir = { status: 409, corpo: { erro: "Falta corrigir alguns dados antes de emitir.", pendencias: [{ area: "medicao", texto: "A medição MED-2026-0012 está cancelada.", link: "/financeiro/faturas/m1", rotuloLink: "Abrir a medição" }] } };
    await abrirModal();
    const levados: Element[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) { levados.push(this); });
    await clicar(confirmar());
    // A janela volta ao topo, onde está o que falta (com a janela rolada, o aviso ficava fora da vista)
    expect(levados.some((e) => e.matches("[data-emitir-nfse]"))).toBe(true);
    // Frente F, item 3a: o erro do envio fica no topo da janela, com o título
    expect(texto(modal()!.querySelector("[data-erro-emissao]"))).toContain("Falta corrigir alguns dados antes de emitir.");
    expect(texto(modal()!.querySelector("[data-erro-emissao] p"))).toBe("Não foi possível emitir a NFS-e");
    expect(texto(modal()!.querySelector("[data-pendencias]"))).toContain("A medição MED-2026-0012 está cancelada.");
    expect(confirmar().disabled).toBe(true);
  });

  it("RPS, Série e Data do RPS: já vêm do emissor; só o que a pessoa muda vai no pedido", async () => {
    numeracao = { series: [{ serie: "900", numero: 102, nacional: false }], automatica: true, nacional: false };
    await abrirModal();
    const n = document.querySelector<HTMLInputElement>("[data-rps-numero]")!;
    const data = document.querySelector<HTMLInputElement>("[data-rps-data] input")!;
    const botao = () => document.querySelector<HTMLButtonElement>('[data-acao="confirmar-emissao"]')!;
    expect([n.value, texto(document.querySelector("[data-rps-serie]")), data.value]).toEqual(["102", "Série900", new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })]);
    await digitar(n, "");
    expect([botao().disabled, texto(document.querySelector('[data-erro-rps="numero"]'))]).toEqual([true, "O número vai de 1 a 999.999.999."]);
    await digitar(n, "90");
    expect(texto(document.querySelector("[data-rps-abaixo]"))).toBe("Abaixo do próximo (102). A prefeitura recusa número já usado.");
    await digitar(n, "110");
    expect(document.querySelector("[data-rps-abaixo]")).toBeNull();
    await clicar(botao());
    expect(enviados[0].corpo.rps).toEqual({ numero: 110 });
  });

  it("RPS com o emissor fora do ar: o número é do emissor e a emissão segue como antes", async () => {
    await abrirModal();
    expect([document.querySelector("[data-rps-numero]"), texto(document.querySelector("[data-rps-numero-lido]")), texto(document.querySelector("[data-rps-serie]"))]).toEqual([null, "RPSDado pelo emissor", "SérieDado pelo emissor"]);
    await clicar(document.querySelector('[data-acao="confirmar-emissao"]'));
    expect("rps" in enviados[0].corpo).toBe(false);
  });

  it("nada a emitir: avisa e trava", async () => {
    previa.grupos = [];
    await abrirModal();
    expect(texto(modal())).toContain("Os serviços desta medição já estão em notas.");
    expect(confirmar().disabled).toBe(true);
  });

  it("Produção: o aviso muda e o botão não diz homologação", async () => {
    previa.ambiente = "PRODUCAO"; previa.ambienteLabel = "Produção";
    await abrirModal();
    expect(texto(modal()!.querySelector("[data-ambiente]"))).toBe("Produção: nota com valor fiscal.");
    expect(texto(confirmar())).toBe("Emitir 2 notas");
  });
});

describe("pela central de notas (Corrigir e reemitir → ?nfse=emitir)", () => {
  it("a medição abre a emissão UMA vez: depois de emitir, a lista recarrega e o modal não volta", async () => {
    await montar({ medicaoId: "m1", origem: "MEDICAO", abrirEmissao: true });
    expect(modal()).toBeTruthy();
    await clicar(confirmar());
    expect(enviados.at(-1)!.corpo).toMatchObject({ medicaoId: "m1", origem: "MEDICAO" });
    expect(modal()).toBeNull();
    const listagens = (fetch as any).mock.calls.filter((c: any[]) => String(c[0]) === "/api/fiscal/notas?medicaoId=m1").length;
    expect(listagens).toBeGreaterThanOrEqual(2); // recarregou depois de emitir…
    expect(modal()).toBeNull(); // …e não reabriu
  });

  it("sem permissão de emitir, não abre (só a lista)", async () => {
    lista = { ...lista, podeEmitir: false };
    await montar({ medicaoId: "m1", origem: "MEDICAO", abrirEmissao: true });
    expect(modal()).toBeNull();
    expect(document.querySelector("[data-nfse-notas]")).toBeTruthy();
  });
});

describe("pela OS", () => {
  it("o botão do cabeçalho abre a emissão já na aba Financeiro, com origem OS e a OS no envio", async () => {
    const aoAbrir = vi.fn();
    await montar({ osId: "os1", medicoes: [], itensOrcamento: [], abrirNfse: true, onAbriuNfse: aoAbrir }, "OsFinanceiro");
    expect(aoAbrir).toHaveBeenCalledTimes(1);
    expect(modal()).toBeTruthy();
    await clicar(confirmar());
    expect(enviados.at(-1)!.corpo).toMatchObject({ medicaoId: "m1", origem: "OS", ordemServicoId: "os1" });
  });

  it("na OS, quem não vê Medições nem o Fiscal não vê o bloco de notas (nem chama a API); Medições basta para ver", async () => {
    await montar({ osId: "os1", medicoes: [], itensOrcamento: [] }, "OsFinanceiro", montarPermissoes({ ordens: ["visualizar"] }));
    expect(document.querySelector("[data-nfse-notas]")).toBeNull();
    expect((fetch as any).mock.calls.filter((c: any[]) => String(c[0]).startsWith("/api/fiscal"))).toEqual([]);
    act(() => root.unmount()); caixa.remove();
    lista = { ...lista, podeEmitir: false };
    await montar({ osId: "os1", medicoes: [], itensOrcamento: [] }, "OsFinanceiro", montarPermissoes({ financeiro: ["visualizar", "medicoes"] }));
    expect(document.querySelector("[data-nfse-notas]")).toBeTruthy();
  });

  it("sem pedir: o modal não abre sozinho", async () => {
    await montar({ osId: "os1", medicoes: [], itensOrcamento: [] }, "OsFinanceiro");
    expect(modal()).toBeNull();
    expect(document.querySelector('[data-acao="emitir-nfse"]')).toBeTruthy();
  });
});
