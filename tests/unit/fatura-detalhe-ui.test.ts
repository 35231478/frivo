// @vitest-environment happy-dom
/**
 * Faturar o mês (PR2), o detalhe da fatura num DOM de verdade (happy-dom), API simulada:
 *  - o próximo passo é o único botão; as outras ações ficam no "Mais opções" (ajustes, ponto 4); sem `proximo`, o
 *    passo do status; com `null` (nota a caminho da prefeitura), só o menu;
 *  - o "Emitir NFS-e" do quadro de notas fica travado, com o motivo, enquanto a fatura espera a aprovação (ponto 2);
 *  - "Emitir nota" abre a emissão no quadro da NFS-e (o mesmo modal do "Emitir NFS-e"), quantas vezes for clicado;
 *  - a situação mostra a linha do tempo (feito e o que falta) e o que está dentro tem o link de cada item; o cliente
 *    sem aprovação fica "Liberada", sem os passos de envio e aprovação (ponto 1).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { conteudoDaFatura, linhaDoTempo } from "@/lib/faturamento/fatura-detalhe";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }) }));
const perguntas = vi.hoisted(() => [] as { titulo?: string; mensagem: string }[]);
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: () => {}, confirmar: async (o: { titulo?: string; mensagem: string }) => { perguntas.push(o); return true; },
}));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: string[] = [];
const corpos: unknown[] = [];

beforeEach(() => {
  chamadas.length = 0; corpos.length = 0; perguntas.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push(url); corpos.push(init?.body ? JSON.parse(String(init.body)) : null);
    // O quadro da NFS-e: pode emitir, nenhuma nota ainda; a prévia da emissão responde vazia
    const corpo = url.startsWith("/api/fiscal/notas") ? { medicaoId: "m1", podeEmitir: true, medicaoCancelada: false, notas: [], previa: null } : { ok: true };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

async function montar(filhos: React.ReactNode) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: filhos })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const $ = <T extends Element = HTMLElement>(sel: string) => (caixa.querySelector(sel) ?? document.body.querySelector(sel)) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** O botão do próximo passo (fora do menu) */
const principal = () => caixa.querySelector("[data-acao-principal]");
/** Abre o "Mais opções" e devolve o texto de cada item, na ordem */
async function itensDoMenu() {
  await act(async () => { caixa.querySelector<HTMLElement>("[data-mais-acoes]")!.click(); });
  return [...document.querySelectorAll("[data-menu-acoes] [role=menuitem]")].map((i) => txt(i));
}

async function acoes(props: Record<string, unknown>) {
  const { MedicaoAcoes } = await import("@/components/medicao/medicao-acoes");
  return createElement(MedicaoAcoes, { medicaoId: "m1", numero: "MED-21", tokenPublico: "tok", status: "PC_RECEBIDO", ...props } as any);
}

describe("próximo passo: um botão só; o resto no Mais opções", () => {
  it("boleto já emitido por Contas a receber: não oferece emitir nem registrar outro; o botão é o recebimento", async () => {
    await montar(await acoes({ status: "NF_EMITIDA", bancoAtivo: true, proximo: "RECEBIMENTO", comBoleto: true, boletosEmAberto: 1 }));
    expect(txt(principal())).toBe("Informar recebimento");
    const itens = await itensDoMenu();
    expect(itens).toContain("Cancelar fatura");
    expect(itens.filter((t) => t.includes("oleto"))).toEqual([]);
    act(() => root.unmount()); caixa.remove();
    await montar(await acoes({ status: "NF_EMITIDA", bancoAtivo: true, proximo: "BOLETO" }));
    expect(txt(principal())).toBe("Emitir boleto");
  });

  it("fatura da OS sem nota: o boleto fica no menu, pergunta com o aviso e manda a confirmação; a nota segue como o passo", async () => {
    const aviso = "A nota ainda não foi emitida. O boleto sai pelo líquido: R$ 905,00.";
    await montar(await acoes({ bancoAtivo: true, proximo: "NOTA", emiteNota: true, boletoSemNota: { aviso, valor: 905 } }));
    expect(txt(principal())).toBe("Emitir nota");
    expect(await itensDoMenu()).toContain("Emitir boleto");
    await act(async () => { $("[data-emitir-boleto-fatura=sem-nota]")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(perguntas).toEqual([expect.objectContaining({ titulo: "Emitir o boleto sem a nota?", mensagem: `${aviso} O cliente recebe por e-mail.` })]);
    expect([chamadas.at(-1), corpos.at(-1)]).toEqual(["/api/medicoes/m1/boleto", { semNota: { valor: 905 } }]);
    // Contrato (sem o aviso da página) e banco desligado: nada muda
    for (const props of [{ bancoAtivo: true }, { bancoAtivo: false, boletoSemNota: { aviso, valor: 905 } }]) {
      act(() => root.unmount()); caixa.remove();
      await montar(await acoes({ proximo: "NOTA", emiteNota: true, ...props }));
      expect(await itensDoMenu()).not.toContain("Emitir boleto");
    }
  });

  it("nota a emitir: 'Emitir nota' é o botão e abre a emissão da NFS-e; o resto fica no Mais opções", async () => {
    const { NotasFiscais } = await import("@/components/fiscal/nfse-notas");
    await montar(createElement(Fragment, null,
      await acoes({ proximo: "NOTA", emiteNota: true }),
      createElement("div", { id: "nfse" }, createElement(NotasFiscais, { medicaoId: "m1", origem: "MEDICAO" }))));
    expect(txt(principal())).toBe("Emitir nota");
    expect(principal()!.hasAttribute("data-proximo-emitir-nota")).toBe(true);
    // O rodapé da tela cheia: Voltar à esquerda, Outras ações e, por último, um botão cheio só, o próximo passo
    expect([...caixa.querySelectorAll("[data-acoes-medicao] button")].map((e) => txt(e))).toEqual(["Voltar", "Outras ações", "Emitir nota"]);
    expect(await itensDoMenu()).toEqual(["Enviar ao cliente", "Registrar NF emitida", "Informar recebimento", "Cancelar fatura"]);

    await act(async () => { $("[data-proximo-emitir-nota]")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    // O mesmo modal do "Emitir NFS-e": abre e pede a prévia da emissão
    expect(txt(document.querySelector("[role=dialog]"))).toContain("Emitir NFS-e");
    expect(chamadas.some((u) => u.startsWith("/api/fiscal/notas") && u.includes("previa=1"))).toBe(true);
  });

  it("'Emitir nota' clicado antes de as notas carregarem: a emissão abre quando o quadro carrega", async () => {
    let liberar: () => void = () => {};
    const segura = new Promise<void>((r) => { liberar = r; });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      chamadas.push(url);
      if (url.startsWith("/api/fiscal/notas") && !url.includes("previa=1")) await segura;
      return new Response(JSON.stringify({ medicaoId: "m1", podeEmitir: true, medicaoCancelada: false, notas: [], previa: null }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const { NotasFiscais } = await import("@/components/fiscal/nfse-notas");
    await montar(createElement(Fragment, null,
      await acoes({ proximo: "NOTA", emiteNota: true }),
      createElement("div", { id: "nfse" }, createElement(NotasFiscais, { medicaoId: "m1", origem: "MEDICAO" }))));
    await act(async () => { $("[data-proximo-emitir-nota]")!.click(); });
    expect(document.querySelector("[role=dialog]")).toBeNull();
    await act(async () => { liberar(); await new Promise((r) => setTimeout(r, 0)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(txt(document.querySelector("[role=dialog]"))).toContain("Emitir NFS-e");
  });

  it("sem NFS-e aqui: não há 'Emitir nota' e o registro da nota é o botão", async () => {
    await montar(await acoes({ proximo: "NOTA", emiteNota: false }));
    expect($("[data-proximo-emitir-nota]")).toBeNull();
    expect(principal()!.hasAttribute("data-registrar-nf")).toBe(true);
  });

  it("empresa que ainda não configurou a NFS-e: receber é o botão, a forma é Pix e o quadro leva a configurar", async () => {
    const { NotasFiscais } = await import("@/components/fiscal/nfse-notas");
    await montar(createElement(Fragment, null,
      await acoes({ proximo: "RECEBIMENTO", emiteNota: true, bancoAtivo: false }),
      createElement(NotasFiscais, { medicaoId: "m1", origem: "MEDICAO", abrirEmissao: false, configurarEm: "/configuracoes/dados-fiscais#emitente-nfse" })));
    expect(txt(principal())).toBe("Informar recebimento");
    expect(txt(caixa)).toContain("Emissão de NFS-e não configurada.");
    expect($("[data-configurar-nfse]")!.getAttribute("href")).toBe("/configuracoes/dados-fiscais#emitente-nfse");
    expect(document.querySelector("[role=dialog]")).toBeNull();
    await act(async () => { (principal() as HTMLButtonElement).click(); });
    expect([...caixa.querySelectorAll("select")].map((e) => (e as HTMLSelectElement).value)).toContain("PIX");
  });

  it("boleto gerado: 'Informar recebimento' é o botão; aguardando o cliente, reenviar o link (a aprovação manual no menu)", async () => {
    await montar(await acoes({ status: "BOLETO_GERADO", proximo: "RECEBIMENTO" }));
    expect(principal()!.hasAttribute("data-registrar-pagamento")).toBe(true);
    act(() => root.unmount()); caixa.remove();
    await montar(await acoes({ status: "AGUARDANDO_APROVACAO", proximo: "AGUARDA_CLIENTE" }));
    expect(txt(principal())).toBe("Reenviar / copiar link");
    expect(caixa.querySelector("[data-aprovar-manual]")).toBeNull();
    // Aguardando aprovação, o recebimento fica no menu, indisponível, com o motivo
    expect(await itensDoMenu()).toEqual(["Registrar aprovação manual", "Informar recebimento", "Ver página do cliente", "Cancelar fatura"]);
    expect(document.querySelector("[data-menu-acoes] [data-pagamento-indisponivel]")!.hasAttribute("data-desabilitado")).toBe(true);
    act(() => root.unmount()); caixa.remove();
    // Sem o próximo passo: o passo do status
    await montar(await acoes({ status: "AGUARDANDO_APROVACAO" }));
    expect(txt(principal())).toBe("Reenviar / copiar link");
  });

  it("nota a caminho da prefeitura (próximo passo null): nenhum botão principal, tudo no Mais opções", async () => {
    await montar(await acoes({ proximo: null, emiteNota: true }));
    expect(principal()).toBeNull();
    expect(await itensDoMenu()).toEqual(["Enviar ao cliente", "Emitir nota", "Registrar NF emitida", "Informar recebimento", "Cancelar fatura"]);
  });

  it("fatura paga: a página do cliente e o Cancelar desligado, com o motivo, no Mais opções", async () => {
    await montar(await acoes({ status: "PAGO", proximo: null }));
    await act(async () => { caixa.querySelector<HTMLElement>("[data-mais-acoes]")!.click(); });
    expect(txt(document.querySelector("[data-pagina-cliente]"))).toBe("Ver página do cliente");
    expect(document.querySelector("[data-cancelar-medicao]")!.getAttribute("title")).toMatch(/Estorne o recebimento/);
  });
});

describe("o Emitir NFS-e espera a aprovação (ponto 2)", () => {
  it("aguardando aprovação: o botão do quadro fica travado, com o motivo, e o pedido de emissão não abre nada", async () => {
    const { NotasFiscais } = await import("@/components/fiscal/nfse-notas");
    const { motivoNaoEmitirNota } = await import("@/lib/faturamento/fatura");
    const motivo = motivoNaoEmitirNota({ status: "AGUARDANDO_APROVACAO" });
    await montar(createElement(NotasFiscais, { medicaoId: "m1", origem: "MEDICAO", secundario: true, motivoTravado: motivo }));
    const b = $<HTMLButtonElement>("[data-acao=emitir-nfse]")!;
    expect([b.disabled, b.title]).toEqual([true, "A nota sai depois da aprovação do cliente."]);
    expect(txt($("[data-motivo-nfse]"))).toBe("A nota sai depois da aprovação do cliente.");
    const { EVENTO_EMITIR_NOTA } = await import("@/lib/faturamento/fatura-detalhe");
    await act(async () => { window.dispatchEvent(new Event(EVENTO_EMITIR_NOTA)); await new Promise((r) => setTimeout(r, 0)); });
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  it("aprovada (pedido recebido): o botão volta, sem motivo", async () => {
    const { NotasFiscais } = await import("@/components/fiscal/nfse-notas");
    const { motivoNaoEmitirNota } = await import("@/lib/faturamento/fatura");
    await montar(createElement(NotasFiscais, { medicaoId: "m1", origem: "MEDICAO", secundario: true, motivoTravado: motivoNaoEmitirNota({ status: "PC_RECEBIDO" }) }));
    expect($<HTMLButtonElement>("[data-acao=emitir-nfse]")!.disabled).toBe(false);
    expect($("[data-motivo-nfse]")).toBeNull();
  });
});

// Mês dos enganos (rodada 11): com a nota emitida, "Cancelar fatura" parava e a fatura não tinha como cancelar a nota
describe("cancelar a nota pela fatura", () => {
  const nota = (o: Record<string, unknown>) => ({
    id: "n1", status: "CONCLUIDO", statusLabel: "Emitida", ambiente: "PRODUCAO", codigoLc116: "14.01", codigoTributacao: null, aliquotaIss: 2, issRetido: false,
    valorServicos: 100, valorDesconto: 0, discriminacao: "x", protocolo: null, numero: "900", codigoVerificacao: null, autorizadaEm: null, motivo: null,
    criadoEm: "2026-12-08T12:00:00Z", medicao: null, contaReceber: null, emitidaPor: null, itens: [], eventos: [], ...o,
  });
  const comNotas = (notas: unknown[]) => vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    chamadas.push(url);
    const corpo = url.endsWith("/cancelamento") ? { erro: "Resposta de teste" } : { medicaoId: "m1", podeEmitir: true, medicaoCancelada: false, notas, previa: null };
    return new Response(JSON.stringify(corpo), { status: url.endsWith("/cancelamento") ? 500 : 200, headers: { "Content-Type": "application/json" } });
  }));

  it("a nota autorizada tem o botão, que abre a mesma janela da central", async () => {
    comNotas([nota({})]);
    const { NotasFiscais } = await import("@/components/fiscal/nfse-notas");
    await montar(createElement(NotasFiscais, { medicaoId: "m1", origem: "MEDICAO" }));
    await act(async () => { $("[data-acao=cancelar-nota]")!.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(document.querySelectorAll("[role=dialog]")).toHaveLength(1);
    expect(chamadas).toContain("/api/fiscal/notas/n1/cancelamento");
  });

  it("nota cancelada ou recusada não tem o botão", async () => {
    comNotas([nota({ status: "CANCELADO" }), nota({ id: "n2", status: "REJEITADO" })]);
    const { NotasFiscais } = await import("@/components/fiscal/nfse-notas");
    await montar(createElement(NotasFiscais, { medicaoId: "m1", origem: "MEDICAO" }));
    expect($("[data-acao=cancelar-nota]")).toBeNull();
  });
});

describe("situação, linha do tempo e o que está dentro", () => {
  it("mostra a situação, os valores, os passos feitos e os links do que a fatura cobra", async () => {
    const { FaturaSituacao, FaturaConteudo } = await import("@/components/faturamento/fatura-situacao");
    const passos = linhaDoTempo({ status: "PC_RECEBIDO", criadoEm: "2026-12-08T12:00:00Z", dataEnvio: "2026-12-08T12:00:00Z", dataAprovacao: "2026-12-08T12:00:00Z" });
    const itens = conteudoDaFatura({ contas: [{ contrato: { id: "c1", numero: "CT-40" } }], itens: [{ ordemServico: { id: "o1", numero: "OS-1215" }, orcamento: null }] });
    await montar(createElement(Fragment, null,
      createElement(FaturaSituacao, { status: "PC_RECEBIDO", total: 1000, aReceber: 980, vencimento: "2026-12-20T12:00:00Z", cliente: { id: "cl1", nome: "Hotel Exemplo" }, passos, children: createElement("span", { "data-acoes": "" }) }),
      createElement(FaturaConteudo, { itens })));
    expect(txt($("[data-situacao-fatura]"))).toBe("Pedido recebido");
    expect(txt($("[data-total-fatura]"))).toContain("1.000,00");
    expect(txt($("[data-a-receber-fatura]"))).toContain("980,00");
    const feitos = [...caixa.querySelectorAll("[data-passo][data-feito]")].map((p) => p.getAttribute("data-passo"));
    expect(feitos).toEqual(["GERADA", "ENVIADA", "APROVADA"]);
    expect(caixa.querySelectorAll("[data-passo]").length).toBe(6);
    // No celular (390 px) os seis nomes e datas não cabem lado a lado (antes, "Aprovada" e as datas ficavam por cima do
    // passo vizinho): um passo por linha, todos à vista (#1402); de sm para cima, dividem a linha
    const linha = $("[data-linha-do-tempo]")!;
    expect(linha.className).toMatch(/\bflex-col\b.*\bsm:flex-row\b/);
    expect(linha.getAttribute("aria-label")).toBe("Andamento");
    for (const p of caixa.querySelectorAll("[data-passo]")) expect(p.className).toContain("sm:min-w-0");
    expect($("[data-fatura-situacao] [data-acoes]")).not.toBeNull();
    expect([...caixa.querySelectorAll("[data-item-conteudo]")].map((a) => [a.getAttribute("href"), txt(a)])).toEqual([
      ["/contratos/c1", "Contrato CT-40"], ["/ordens/o1", "OS-1215"],
    ]);
  });

  it("cliente sem aprovação: 'Liberada' e a linha do tempo sem envio e aprovação", async () => {
    const { FaturaSituacao } = await import("@/components/faturamento/fatura-situacao");
    const { faturaSemAprovacao } = await import("@/lib/faturamento/fatura-detalhe");
    const { rotuloStatusMedicao } = await import("@/lib/faturamento/fatura");
    const { LABELS_STATUS_MEDICAO } = await import("@/lib/utils");
    const f = { status: "PC_RECEBIDO", criadoEm: "2026-12-08T12:00:00Z", dataEnvio: "2026-12-08T12:00:00Z", dataAprovacao: "2026-12-08T12:00:01Z", tipoFaturamento: "AUTOMATICO" };
    const semAprovacao = faturaSemAprovacao(f);
    expect(semAprovacao).toBe(true);
    await montar(createElement(FaturaSituacao, {
      status: "PC_RECEBIDO", rotuloSituacao: rotuloStatusMedicao({ ...f, semAprovacao }, LABELS_STATUS_MEDICAO), total: 1000, aReceber: 1000,
      vencimento: null, cliente: { id: "cl1", nome: "Casa Exemplo" }, passos: linhaDoTempo({ ...f, semAprovacao }), children: null,
    }));
    expect(txt($("[data-situacao-fatura]"))).toBe("Liberada");
    expect([...caixa.querySelectorAll("[data-passo]")].map((p) => p.getAttribute("data-passo"))).toEqual(["GERADA", "NOTA", "BOLETO", "PAGA"]);
  });
});
