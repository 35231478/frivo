// @vitest-environment happy-dom
/**
 * Contas a Receber — gestão, num DOM de verdade:
 *  - menu ⋮ único com o que o status permite; o que não pode fica apagado com ⓘ do motivo (excluir conta
 *    de medição/nota fiscal, cancelar com boleto ativo, recibo antes do recebimento);
 *  - edição completa: conta bancária e centro de custo por cadastro (não texto livre), cliente/origem em
 *    leitura quando vem de orçamento/medição, valor travado com boleto emitido; manda só o que mudou;
 *  - informar recebimento (sem o campo "valor recebido" que era ignorado), cancelar exige motivo, excluir
 *    manda DELETE; toast e refresh;
 *  - gaveta de detalhes (origem com links, itens, documentos, histórico) e ?conta= abrindo direto;
 *  - celular: cartão por conta com o ⋮; vínculo "Conta a receber: CR-…" com Abrir.
 */
import { LINHA_VENCIDA } from "@/components/financeiro/linha-conta";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { escolherNaBusca } from "../util/busca-select";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-receber", useSearchParams: () => new URLSearchParams(nav.qs),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  // Um de cada vez, com os avisos primeiro: importar em paralelo cria duas cópias do módulo
  // simulado e o teste passaria a ler um `toast` que não é o da tela
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/financeiro/conta-receber-acoes"),
    () => import("@/components/financeiro/contas-receber-view"),
    () => import("@/components/providers/permissoes-provider"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.refresh.mockClear(); nav.push.mockClear(); avisos.toast.mockClear();
  try { localStorage.clear(); } catch { /* sem storage */ } // o painel de totais lembra o estado por localStorage
  respostas = {
    "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Inter PJ", ativo: true }, { id: "cb2", nome: "Itaú movimento", ativo: true }] },
    "GET /api/cadastros/centros-custo": { status: 200, corpo: [{ id: "cc1", nome: "Obra Shopping Norte", ativo: true }] },
    "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [] },
    // FIN-23: a troca de cliente pesquisa no cadastro (ClienteCombobox), não numa lista vinda da página
    "GET /api/clientes": { status: 200, corpo: CLIENTES },
    "GET /api/escolha-cadastro?papel=cliente": { status: 200, corpo: CLIENTES.map((c) => ({ valor: c.id, nome: c.nome, tipo: "Cliente", falta: false })) },
    "PUT /api/contas-receber/": { status: 200, corpo: { ok: true } },
    "DELETE /api/contas-receber/": { status: 200, corpo: { ok: true } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); // o painel do detalhe põe ?conta= no endereço
  document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  // O seletor de cadastro virou o campo COM BUSCA da casa: aqui o teste faz o que a pessoa
  // faz (abre a lista e clica). O <select> nativo (enum curto) continua sendo setado direto.
  if (!(el instanceof HTMLSelectElement)) { await escolherNaBusca(el, v); await esperar(); return; }
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
/** O campo de cliente com pesquisa: abre (o nome atual vira a busca) e clica no outro */
async function trocarCliente(nome: string) {
  const campo = $("[data-cliente-select]")!;
  expect(campo).not.toBeNull();
  await clicar(campo.querySelector("button"));
  const opcao = [...campo.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(nome));
  expect(opcao, `opção ${nome}`).toBeTruthy();
  await clicar(opcao!);
}
const enviados = (metodo: string) => chamadas.filter((c) => c.metodo === metodo);

const base = {
  id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção corretiva", valor: 1234.56, dataVencimento: "2026-11-20T00:00:00.000Z",
  status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Santa Luzia", whatsapp: "11999990000", email: "fin@hosp.com",
  interAtivo: true, boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
  categoriaId: null, categoria: null, formaPagamento: null, observacao: null, centroCustoId: null, contaBancariaId: null, notas: [],
};
const CLIENTES = [{ id: "c1", nome: "Hospital Santa Luzia" }, { id: "c2", nome: "Padaria Pão Dourado" }];
async function menu(conta: Record<string, unknown> = {}) {
  const { ContaReceberAcoes } = await import("@/components/financeiro/conta-receber-acoes");
  const onDetalhes = vi.fn();
  await montar(createElement(ContaReceberAcoes, { conta: { ...base, ...conta } as any, onDetalhes }));
  await clicar($("[data-acao=menu]"));
  return onDetalhes;
}
const itemMenu = (id: string) => $(`[data-menu-acoes] [data-item="${id}"]`);
const desabilitado = (id: string) => itemMenu(id)?.hasAttribute("data-desabilitado") ?? false;
const motivo = (id: string) => itemMenu(id)?.getAttribute("title") ?? null;

describe("A mensagem da cobrança fala do vencimento pela data, não pelo status", () => {
  const previa = async (conta: Record<string, unknown>) => { await menu(conta); await clicar(itemMenu("cobrar")); await clicar($("[data-canal=whatsapp]")); return txt($('[role="dialog"]')); };
  it("vencida com o status ainda Previsto: venceu e está em aberto", async () => {
    expect(await previa({ status: "PREVISTO" })).toContain("venceu em 20/11/2026 e está em aberto");
  });
  it("a vencer: vence em", async () => {
    expect(await previa({ status: "PREVISTO", dataVencimento: "2099-11-20T00:00:00.000Z" })).toContain("vence em 20/11/2099");
  });
  it("boleto que caiu em dia sem banco segue no prazo: vence em", async () => {
    expect(await previa({ status: "PREVISTO", semJuros: "sem juros até hoje" })).toContain("vence em 20/11/2026");
  });
});

describe("Enviar cobrança por e-mail (prova 22/12)", () => {
  it("sem o e-mail da empresa: a prévia e só o Abrir e-mail", async () => {
    await menu();
    await clicar(itemMenu("cobrar"));
    await clicar($("[data-canal=email]"));
    expect($("[data-enviar-cobranca-email]")).toBeNull();
    expect($("[data-abrir-email]")).not.toBeNull();
    expect(txt($('[role="dialog"]'))).toContain("Prévia para fin@hosp.com");
  });
  it("com o e-mail da empresa: Enviar pelo sistema; o erro da rota fica na janela; deu certo, fecha", async () => {
    respostas["POST /api/contas-receber/cr1/cobrar-email"] = { status: 400, corpo: { erro: "O cliente não tem e-mail de cobrança." } };
    await menu({ remetente: { empresa: "Clima Total", pix: null, emailAtivo: true } });
    await clicar(itemMenu("cobrar"));
    await clicar($("[data-canal=email]"));
    expect(txt($("[data-cobranca-email-sistema]"))).toContain('Vai o modelo "Cobrança em atraso"');
    expect($("[data-abrir-email]")).not.toBeNull();
    await clicar($("[data-enviar-cobranca-email]"));
    expect(enviados("POST").map((c) => c.url)).toContain("/api/contas-receber/cr1/cobrar-email");
    expect(txt($("[data-erro-cobranca-email]"))).toBe("O cliente não tem e-mail de cobrança.");
    respostas["POST /api/contas-receber/cr1/cobrar-email"] = { status: 200, corpo: { ok: true, para: "fin@hosp.com", cc: [] } };
    await clicar($("[data-enviar-cobranca-email]"));
    expect($("[data-cobranca-email-sistema]")).toBeNull();
  });
});

describe("Cobrança sem forma de pagamento (empresa nova)", () => {
  const boleto = { boletoStatus: "EMITIDO", boletoLinhaDigitavel: "07790.00116 12345.678901" };
  // "Enviar cobrança" é um item só no menu: o canal se escolhe na janela
  const abrirCobranca = async (canal: string) => { await clicar(itemMenu("cobrar")); await clicar($(`[data-canal=${canal}]`)); };
  for (const canal of ["whatsapp", "email"]) {
    it(`${canal}: sem chave PIX nem boleto, avisa e leva a Dados da empresa`, async () => {
      await menu({ remetente: { empresa: "Clima Total", pix: null } });
      await abrirCobranca(canal);
      expect(txt($("[data-sem-forma-de-pagar]"))).toBe("Mensagem sem forma de pagamento. Informar chave PIX");
      expect($("[data-sem-forma-de-pagar] a")!.getAttribute("href")).toBe("/configuracoes?aba=empresa&secao=empresa#chave-pix");
    });
  }
  it("com a chave PIX, ou com o boleto emitido, nada de aviso", async () => {
    await menu({ remetente: { empresa: "Clima Total", pix: "contato@clima.com" } });
    await abrirCobranca("whatsapp");
    expect(txt($('[role="dialog"]'))).toContain("Chave PIX: contato@clima.com");
    expect($("[data-sem-forma-de-pagar]")).toBeNull();
    await menu({ remetente: { empresa: "Clima Total", pix: null }, ...boleto });
    await abrirCobranca("whatsapp");
    expect($("[data-sem-forma-de-pagar]")).toBeNull();
  });
});

describe("menu ⋮ por situação", () => {
  it("conta manual em aberto: só os do Conta Azul, sem ícone e na mesma cor; excluir liberado", async () => {
    await menu();
    expect($$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"))).toEqual([
      // PR 6: a ordem do Conta Azul (com "Marcar como perda" de volta ao ⋮; também continua no Editar);
      // Parcelar, Conferir boleto no banco, recibo e NF-e saíram da linha: ficam no detalhe da conta
      "boleto", "boleto-pdf", "cobrar", "cancelar", "receber", "editar", "perda", "detalhes", "clonar-lancamento", "excluir", "renegociar",
    ]);
    // Download e Cancelar ficam sempre no menu, apagados quando não servem
    expect(desabilitado("boleto-pdf")).toBe(true);
    expect(motivo("boleto-pdf")).toBe("Esta conta não tem boleto emitido.");
    expect(desabilitado("excluir")).toBe(false);
    for (const id of ["boleto", "cobrar", "receber", "excluir"]) {
      expect(itemMenu(id)!.querySelector("svg"), id).toBeNull();
      expect(itemMenu(id)!.className, id).toContain("text-ink");
      expect(itemMenu(id)!.className, id).not.toContain("text-atrasado");
    }
  });

  it("Enviar cobrança é um item só e pergunta o canal; sem WhatsApp, só o e-mail; sem nenhum, apagado com o motivo", async () => {
    await menu({ whatsapp: "11999990000", email: "fin@hosp.com" });
    expect(txt(itemMenu("cobrar"))).toBe("Enviar cobrança");
    await clicar(itemMenu("cobrar"));
    expect($$("[data-escolher-canal] [data-canal]").map((b) => (b as HTMLButtonElement).disabled)).toEqual([false, false]);
    await clicar($("[data-canal=whatsapp]"));
    expect(txt($('[role="dialog"] h3'))).toBe("Enviar cobrança por WhatsApp");
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await menu({ whatsapp: null, email: "fin@hosp.com" });
    await clicar(itemMenu("cobrar"));
    expect($$("[data-escolher-canal] [data-canal]").map((b) => (b as HTMLButtonElement).disabled)).toEqual([true, false]);
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await menu({ whatsapp: null, email: null });
    expect(desabilitado("cobrar")).toBe(true);
    expect(motivo("cobrar")).toBe("Cliente sem WhatsApp e sem e-mail no cadastro.");
  });

  it("conta de medição: excluir apagado com ⓘ 'use Cancelar'; com nota fiscal, o motivo é a nota", async () => {
    await menu({ medicaoId: "m1", medicaoNumero: "MED-1" });
    expect(desabilitado("excluir")).toBe(true);
    expect(motivo("excluir")).toBe("Conta de fatura: use Cancelar.");
    expect(desabilitado("cancelar")).toBe(false);
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await menu({ notas: [{ status: "CONCLUIDO" }] });
    expect(motivo("excluir")).toBe("Conta com nota fiscal: use Cancelar.");
  });

  it("boleto emitido: ver/baixar boleto; cancelar e excluir apagados com o motivo", async () => {
    await menu({ boletoStatus: "EMITIDO", boletoLinhaDigitavel: "0779" });
    expect(txt(itemMenu("boleto"))).toBe("Acessar cobrança"); // PR 6: o nome do Conta Azul
    expect(itemMenu("boleto-pdf")).not.toBeNull();
    expect(motivo("cancelar")).toBe("Cancele o boleto antes: o cliente ainda consegue pagá-lo.");
    expect(motivo("excluir")).toBe("Cancele o boleto antes de excluir.");
  });

  it("Conferir boleto no banco (do detalhe da conta): pago no banco dá baixa e avisa", async () => {
    respostas["POST /api/contas-receber/cr1/boleto/situacao"] = { status: 200, corpo: { conferencia: "PAGO", situacaoBanco: "RECEBIDO", mudou: true } };
    const { conferirBoletoNoBanco } = await import("@/components/financeiro/conta-receber-acoes");
    expect(await conferirBoletoNoBanco("cr1")).toBe(true);
    expect(chamadas.filter((c) => c.metodo === "POST").map((c) => c.url)).toEqual(["/api/contas-receber/cr1/boleto/situacao"]);
    expect(avisos.toast).toHaveBeenCalledWith("Pago no banco: a conta foi baixada.", "sucesso");
  });

  it("o menu da linha não tem 'Conferir boleto no banco'", async () => {
    await menu();
    expect(itemMenu("boleto-conferir")).toBeNull();
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await menu({ boletoStatus: "CANCELADO" });
    expect(itemMenu("boleto-conferir")).toBeNull();
  });

  it("recebida: sem receber nem cobrar; Cancelar apagado com o motivo; o recibo fica no detalhe", async () => {
    await menu({ status: "RECEBIDO" });
    const ids = $$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"));
    // A baixa antiga (sem histórico de recebimentos) pode ser estornada
    expect(ids).toEqual(["boleto-pdf", "cancelar", "editar", "detalhes", "clonar-lancamento", "excluir", "estornar"]);
    expect(desabilitado("cancelar")).toBe(true);
    expect(motivo("cancelar")).toBe("Conta recebida: estorne o recebimento antes de cancelar.");
  });

  it("Ver detalhes chama a gaveta; item apagado não faz nada", async () => {
    const onDetalhes = await menu({ medicaoId: "m1" });
    await clicar(itemMenu("excluir"));
    expect($("[data-excluir-conta]")).toBeNull();
    expect(itemMenu("detalhes")).not.toBeNull(); // o menu segue aberto
    await clicar(itemMenu("detalhes"));
    expect(onDetalhes).toHaveBeenCalledTimes(1);
  });
});

describe("edição completa", () => {
  it("conta bancária e centro de custo vêm dos cadastros; manda só o que mudou; toast e refresh", async () => {
    await menu({ banco: "Itaú (texto antigo)", categoriaId: null });
    await clicar(itemMenu("editar"));
    const form = $("[data-editar-conta]")!;
    expect(form.querySelector('[data-seletor-cadastro="contas-bancarias"]')).not.toBeNull();
    expect(form.querySelector('[data-seletor-cadastro="centros-custo"]')).not.toBeNull();
    expect(txt($("[data-banco-antigo]"))).toBe("Banco informado antes: “Itaú (texto antigo)”.");
    expect(txt($("[data-origem-leitura]"))).toBe("Lançamento manual");
    await escolher(form.querySelector('[data-seletor-cadastro="contas-bancarias"]'), "cb1");
    await escolher(form.querySelector('[data-seletor-cadastro="centros-custo"]'), "cc1");
    await escolher(form.querySelector('select[aria-label="Forma de pagamento"]'), "PIX");
    await trocarCliente("Padaria Pão Dourado");
    await clicar($("[data-salvar-conta]"));
    const [put] = enviados("PUT");
    expect(put.url).toBe("/api/contas-receber/cr1");
    expect(put.corpo).toEqual({
      descricao: "Manutenção corretiva", valor: 1234.56, dataVencimento: "2026-11-20", formaPagamento: "PIX", observacao: null,
      clienteId: "c2", centroCustoId: "cc1", contaBancariaId: "cb1",
      antes: expect.objectContaining({ descricao: expect.any(String), valor: expect.anything() }),
    });
    expect(avisos.toast).toHaveBeenCalledWith("CR-2026-0042 atualizada.", "sucesso");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("de orçamento: cliente em leitura (com ⓘ) e a origem com link; boleto emitido trava valor e vencimento", async () => {
    await menu({ orcamentoId: "o1", orcamentoCodigo: "ORC-2026-0036", boletoStatus: "EMITIDO" });
    await clicar(itemMenu("editar"));
    expect(txt($("[data-cliente-leitura]"))).toBe("Hospital Santa Luzia");
    expect($("[data-cliente-select]")).toBeNull();
    expect($<HTMLAnchorElement>("[data-origem-leitura] a")!.getAttribute("href")).toBe("/orcamentos/o1");
    expect($<HTMLInputElement>('input[aria-label="Valor"]')!.disabled).toBe(true);
    expect(txt($("[data-trava-valor]"))).toBe("Boleto emitido: cancele o boleto para mudar.");
    expect(txt($("[data-trava-vencimento]"))).toBe("Boleto emitido: mude o vencimento na janela do boleto.");
    await clicar($("[data-salvar-conta]"));
    const [put] = enviados("PUT");
    expect(put.corpo).not.toHaveProperty("valor");
    expect(put.corpo).not.toHaveProperty("dataVencimento");
    expect(put.corpo).not.toHaveProperty("clienteId");
    // Vínculo que não mudou não vai no corpo (não apaga o texto antigo de quem não tem cadastro ligado)
    expect(put.corpo).not.toHaveProperty("contaBancariaId");
    expect(put.corpo).not.toHaveProperty("centroCustoId");
    expect(put.corpo).not.toHaveProperty("categoriaId");
  });

  it("erro do servidor fica no modal (sem toast nem refresh)", async () => {
    respostas["PUT /api/contas-receber/"] = { status: 409, corpo: { erro: "Valor da nota fiscal emitida." } };
    await menu();
    await clicar(itemMenu("editar"));
    await clicar($("[data-salvar-conta]"));
    expect(txt($("[data-erro-conta]"))).toBe("Valor da nota fiscal emitida.");
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});

describe("receber, cancelar, excluir", () => {
  it("informar recebimento (PR B, painel empilhado): o valor vem com o que falta (baixa total), data, forma, conta bancária e observação; encargos zerados", async () => {
    await menu();
    await clicar(itemMenu("receber"));
    const m = $("[data-painel-informar=receita]")!;
    expect(m).not.toBeNull();
    expect(m.querySelector<HTMLInputElement>("[data-valor-parcela]")!.value).toBe("1.234,56");
    expect(m.querySelector<HTMLInputElement>("[data-valor-parcela]")!.disabled).toBe(true);
    expect(m.querySelector<HTMLInputElement>("[data-valor-informar]")!.value).toBe("1.234,56");
    expect(m.querySelector("[data-aviso-parcial]")).toBeNull();
    await escolher(m.querySelector('select[aria-label="Forma de recebimento"]'), "PIX");
    await escolher(m.querySelector('[data-seletor-cadastro="contas-bancarias"]'), "cb1");
    await clicar(m.querySelector("[data-inserir-observacao-informar]"));
    await digitar(m.querySelector("[data-observacao-informar]"), "Comprovante no e-mail");
    expect($("[data-confirmar-informar]")!.getAttribute("aria-label")).toBe("Confirmar recebimento"); // no celular, "Confirmar"
    await clicar($("[data-confirmar-informar]"));
    const [post] = enviados("POST");
    expect(post.url).toBe("/api/contas-receber/cr1/recebimentos");
    expect(post.corpo).toMatchObject({ valor: 1234.56, formaPagamento: "PIX", contaBancariaId: "cb1", comentario: "Comprovante no e-mail", juros: 0, multa: 0, desconto: 0, tarifa: 0 });
    expect(post.corpo.data).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(avisos.toast).toHaveBeenCalledWith("CR-2026-0042 recebida.", "sucesso");
    expect($("[data-painel-informar]")).toBeNull(); // gravou: o painel fecha
  });

  it("QA-63: Cancelar e Confirmar ficam no rodapé fixo do painel (fora da área que rola); Cancelar fecha sem gravar", async () => {
    await menu();
    await clicar(itemMenu("receber"));
    const m = $("[data-painel-informar]")!;
    const rodape = m.querySelector("[data-rodape-detalhe]")!;
    expect(rodape).not.toBeNull();
    expect(rodape.querySelector("[data-confirmar-informar]")).not.toBeNull();
    expect(rodape.querySelector("[data-cancelar-informar]")).not.toBeNull();
    // o rodapé não está dentro da parte que rola: o botão principal não some abaixo da dobra
    expect(rodape.closest(".overflow-y-auto")).toBeNull();
    await clicar(rodape.querySelector("[data-cancelar-informar]"));
    expect($("[data-painel-informar]")).toBeNull();
    expect(enviados("POST")).toEqual([]);
  });

  it("juros, multa, desconto e tarifa: o total muda; vão no POST; desconto + tarifa acima do recebido trava", async () => {
    await menu({ contaBancariaId: "cb1" });
    await clicar(itemMenu("receber"));
    const m = $("[data-painel-informar]")!;
    await digitar(m.querySelector('[data-encargo="juros"]'), "10");
    await digitar(m.querySelector('[data-encargo="multa"]'), "5,44");
    await digitar(m.querySelector('[data-encargo="desconto"]'), "20");
    await digitar(m.querySelector('[data-encargo="tarifa"]'), "3,50");
    expect(txt(m.querySelector("[data-total-informar]"))).toMatch(/^Total Recebido\s?R\$\s?1\.226,50$/); // 1234,56 + 10 + 5,44 − 20 − 3,50
    await digitar(m.querySelector('[data-encargo="desconto"]'), "2000");
    expect(txt(m.querySelector("[data-motivo-informar]"))).toBe("Desconto e tarifa passam do valor recebido com juros e multa.");
    expect($<HTMLButtonElement>("[data-confirmar-informar]")!.disabled).toBe(true);
    await digitar(m.querySelector('[data-encargo="desconto"]'), "20");
    await clicar($("[data-confirmar-informar]"));
    expect(enviados("POST")[0].corpo).toMatchObject({ valor: 1234.56, juros: 10, multa: 5.44, desconto: 20, tarifa: 3.5 });
  });

  it("Outras ações ▾ > Confirmar e emitir recibo: na baixa total grava e abre o recibo; na parcial fica apagado com o motivo", async () => {
    respostas["POST /api/contas-receber/cr1/recebimentos"] = { status: 200, corpo: { ok: true, quitou: true } };
    const aba = { location: { href: "" }, close: vi.fn() };
    const abrir = vi.spyOn(window, "open").mockImplementation(() => aba as unknown as Window);
    await menu({ contaBancariaId: "cb1" });
    await clicar(itemMenu("receber"));
    await digitar($("[data-valor-informar]"), "100");
    await clicar($("[data-outras-acoes-informar]"));
    expect(motivo("confirmar-recibo")).toBe("O recibo sai quando a conta fica toda recebida. Confirme o recebimento parcial e emita o recibo depois.");
    await clicar(itemMenu("confirmar-recibo"));
    expect(enviados("POST")).toEqual([]);
    await clicar($("[data-outras-acoes-informar]")); // fecha o menu (o item apagado não fecha)
    await digitar($("[data-valor-informar]"), "1234,56");
    await clicar($("[data-outras-acoes-informar]"));
    expect(desabilitado("confirmar-recibo")).toBe(false);
    await clicar(itemMenu("confirmar-recibo"));
    expect(enviados("POST").map((c) => c.url)).toEqual(["/api/contas-receber/cr1/recebimentos"]);
    expect(abrir).toHaveBeenCalled();
    expect(aba.location.href).toBe("/financeiro/contas-receber/cr1/recibo");
    abrir.mockRestore();
  });

  it("cancelar exige motivo (sem chamar o servidor); com motivo, PUT CANCELADO", async () => {
    await menu();
    await clicar(itemMenu("cancelar"));
    await clicar($("[data-confirmar-cancelar]"));
    expect(enviados("PUT")).toEqual([]);
    expect(txt($("[data-erro-conta]"))).toBe("Informe o motivo do cancelamento.");
    await digitar($('textarea[aria-label="Motivo"]'), "Serviço não realizado");
    await clicar($("[data-confirmar-cancelar]"));
    expect(enviados("PUT")[0].corpo).toEqual({ status: "CANCELADO", motivoCancelamento: "Serviço não realizado" });
  });

  it("excluir: avisa que o registro fica e manda DELETE com o motivo", async () => {
    await menu();
    await clicar(itemMenu("excluir"));
    expect(txt($("[data-excluir-conta]"))).toContain("A conta sai da lista e dos totais. O registro e o histórico ficam guardados.");
    await digitar($('input[aria-label="Motivo"]'), "Duplicada");
    await clicar($("[data-confirmar-excluir]"));
    const [del] = enviados("DELETE");
    expect(del.url).toBe("/api/contas-receber/cr1");
    expect(del.corpo).toEqual({ motivo: "Duplicada" });
    expect(avisos.toast).toHaveBeenCalledWith("CR-2026-0042 excluída.", "sucesso");
  });
});

const DETALHE = {
  id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção corretiva", valor: 1234.56, status: "A_RECEBER",
  dataVencimento: "2026-11-20T00:00:00.000Z", dataRecebimento: null, criadoEm: "2026-11-01T12:00:00.000Z",
  formaPagamento: "PIX", banco: "Inter PJ", observacao: "Ligar antes", canceladaEm: null, motivoCancelamento: null,
  categoria: null, categoriaFinanceira: null, centroCusto: { nome: "Obra", ativo: true }, contaBancaria: { nome: "Inter PJ", ativo: true },
  cliente: { id: "c1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" }, origem: "MEDICAO",
  medicao: { id: "m1", numero: "MED-2026-0003", relatorios: [{ id: "r1", numero: "REL-2026-0001" }] }, orcamento: null, contrato: null,
  ordens: [{ id: "os1", numero: "OS-2026-0101" }],
  itens: [{ descricao: "Troca de compressor", quantidade: 1, valorUnitario: 1234.56, valorTotal: 1234.56 }],
  boleto: { status: "EMITIDO", emitidoEm: "2026-11-02T12:00:00.000Z", vencimento: "2026-11-20T00:00:00.000Z", linhaDigitavel: "0779", temPdf: true },
  notas: [{ id: "n1", numero: "123", status: "CONCLUIDO" }],
  eventos: [{ id: "e1", tipo: "EDITADA", detalhe: "Observações alteradas", criadoEm: "2026-11-03T12:00:00.000Z", usuario: "Ana" }],
};

describe("painel do detalhe (PR A; era a gaveta) e a lista", () => {
  const props = {
    contas: [{ ...base, medicaoId: "m1", medicaoNumero: "MED-2026-0003" }], clientes: CLIENTES, categorias: [], interAtivo: true,
    resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 0, q: 0 }, RECEBIDO: { v: 0, q: 0 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 0, q: 0 } },
    periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" },
    total: 1, totalFiltrado: 1234.56, pagina: 1, porPagina: 25,
    filtros: { q: "", card: "", clienteId: "", categoria: "", forma: "", banco: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "" },
  };

  it("?conta= abre o painel: origem com links (medição, OS) ao lado do título, itens, documentos e histórico (com a criação)", async () => {
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: DETALHE };
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, { ...props, filtros: { ...props.filtros, conta: "cr1" } } as any));
    const g = $("[data-detalhes-conta=cr1]")!;
    expect(g).not.toBeNull();
    expect($$("[data-detalhe-origem] [data-vinculo]").map((a) => [a.getAttribute("href"), txt(a)])).toEqual([
      ["/financeiro/faturas/m1", "Fatura 2026-0003"], ["/ordens/os1", "OS-2026-0101"],
    ]);
    expect(txt($("[data-detalhe-origem]"))).toContain("Relatório REL-2026-0001");
    expect(txt($("[data-detalhe-itens]"))).toContain("Troca de compressor");
    expect($("[data-detalhe-boleto=EMITIDO]")).not.toBeNull();
    // auditoria 05/12, F11: a central abre em todo o período e com as canceladas (a nota pode ser de outro mês)
    expect($("[data-detalhe-nota=CONCLUIDO]")!.getAttribute("href")).toBe("/financeiro/notas-fiscais?q=123&periodo=todos");
    expect($$("[data-detalhe-historico] [data-evento]").map((e) => e.getAttribute("data-evento"))).toEqual(["EDITADA", "CRIADA"]);
    expect(txt($("[data-detalhe-historico]"))).toContain("Editada — Observações alteradas");
  });

  it("gaveta: 'Conferir boleto no banco' com boleto emitido; a baixa relê a gaveta e atualiza a lista", async () => {
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: DETALHE };
    respostas["POST /api/contas-receber/cr1/boleto/situacao"] = { status: 200, corpo: { conferencia: "PAGO", situacaoBanco: "RECEBIDO", mudou: true } };
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, { ...props, filtros: { ...props.filtros, conta: "cr1" } } as any));
    const botao = $("[data-detalhe-conferir-boleto]");
    expect(txt(botao)).toBe("Conferir boleto no banco");
    const leiturasAntes = chamadas.filter((c) => c.metodo === "GET" && c.url === "/api/contas-receber/cr1").length;
    await clicar(botao);
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/contas-receber/cr1/boleto/situacao")).toBe(true);
    expect(avisos.toast).toHaveBeenCalledWith("Pago no banco: a conta foi baixada.", "sucesso");
    expect(chamadas.filter((c) => c.metodo === "GET" && c.url === "/api/contas-receber/cr1").length).toBe(leiturasAntes + 1);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("gaveta: boleto pago ou cancelado não mostra 'Conferir boleto no banco'", async () => {
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: { ...DETALHE, boleto: { ...DETALHE.boleto, status: "PAGO" } } };
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, { ...props, filtros: { ...props.filtros, conta: "cr1" } } as any));
    expect($("[data-detalhe-boleto=PAGO]")).not.toBeNull();
    expect($("[data-detalhe-conferir-boleto]")).toBeNull();
  });

  it("descrição abre a gaveta; a origem aparece com link na linha; celular tem cartão com ⋮", async () => {
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: DETALHE };
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, props as any));
    expect($("[data-detalhes-conta]")).toBeNull();
    expect($<HTMLAnchorElement>("[data-origem-conta]")!.getAttribute("href")).toBe("/financeiro/faturas/m1");
    const cartao = $("[data-cartao-conta=cr1]")!;
    expect(cartao.closest("[data-cartoes-receber]")!.className).toContain("md:hidden");
    expect(cartao.querySelector("[data-acao=menu]")).not.toBeNull();
    expect(txt(cartao)).toContain("Fatura 2026-0003");
    await clicar($("[data-abrir-detalhes=cr1]"));
    expect($("[data-detalhes-conta=cr1]")).not.toBeNull();
    expect(chamadas.some((c) => c.url === "/api/contas-receber/cr1")).toBe(true);
  });

  it("conta excluída/inexistente: a gaveta avisa em vez de quebrar", async () => {
    respostas["GET /api/contas-receber/cr1"] = { status: 404, corpo: { erro: "Registro não encontrado. Atualize a página." } };
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, { ...props, filtros: { ...props.filtros, conta: "cr1" } } as any));
    expect(txt($("[data-detalhes-conta] [role=alert]"))).toBe("Não foi possível carregar a conta.Conta não encontrada ou excluída. Tentar de novo");
  });
});

describe("vínculo do outro lado (orçamento, medição, OS)", () => {
  it("'Conta a receber: CR-… (valor · situação)' com Abrir; sem permissão de Contas a receber, sem o link; vazio não aparece", async () => {
    const { ContasReceberVinculadas } = await import("@/components/financeiro/contas-receber-vinculadas");
    const contas = [{ id: "cr1", numero: "CR-2026-0042", valor: 1234.56, status: "PREVISTO", dataVencimento: null }];
    await montar(createElement(ContasReceberVinculadas, { contas, podeAbrir: true }));
    expect(txt($("[data-conta-vinculada=cr1]"))).toMatch(/^Conta a receber: CR-2026-0042 \(R\$\s?1\.234,56 · Previsto\)\s?Abrir$/);
    expect($("[data-abrir-conta=cr1]")!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr1");
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(ContasReceberVinculadas, { contas, podeAbrir: false }));
    expect($("[data-abrir-conta]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(ContasReceberVinculadas, { contas: [], podeAbrir: true }));
    expect($("[data-contas-vinculadas]")).toBeNull();
  });
});

describe("período + cards do período + cara de planilha (padrão da casa)", () => {
  const resumo = {
    VENCIDO: { v: 400, q: 1 }, VENCE_HOJE: { v: 500, q: 1 }, A_VENCER: { v: 1300, q: 2 }, RECEBIDO: { v: 300, q: 1 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 2500, q: 5 },
  };
  const props = (o: Record<string, unknown> = {}) => ({
    contas: [base, { ...base, id: "cr2", numero: "CR-2026-0043", valor: 98765.4, status: "ATRASADO", dataVencimento: "2026-11-02T00:00:00.000Z", orcamentoId: "o1", orcamentoCodigo: "ORC-2026-0007", categoria: "Manutenção preventiva de contratos grandes" }],
    clientes: CLIENTES, categorias: [], interAtivo: false, resumo,
    periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" },
    total: 2, totalFiltrado: 99999.96, pagina: 1, porPagina: 25,
    filtros: { q: "", card: "", clienteId: "", categoria: "", forma: "", banco: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "" },
    ...o,
  });
  const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");
  // "Hoje" = 15/11/2026 (só o relógio: o resto do DOM roda normal)
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z")); });
  afterEach(() => { vi.useRealTimers(); });
  const montarTela = async (o: Record<string, unknown> = {}) => {
    if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
    nav.replace.mockClear();
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, props(o) as any));
  };

  it("5 cards do período (sem Perdas: ver perdas = filtro de status), na ordem, com R$ e quantidade; clicar filtra (card na URL) e clicar de novo tira", async () => {
    await montarTela();
    expect($$("[data-card]").map((c) => c.getAttribute("data-card"))).toEqual(["VENCIDO", "VENCE_HOJE", "A_VENCER", "RECEBIDO", "TOTAL"]);
    // "Perdas" saiu do topo E do cabeçalho: ver perdas = filtro de status "Perda"; o total segue no painel
    expect($("[data-card=PERDA]")).toBeNull();
    expect($("[data-link-perdas]")).toBeNull();
    const vencidos = $("[data-card=VENCIDO]")!;
    // PR 6: uma faixa só, o "(R$)" no rótulo e o valor sem a moeda
    expect(txt(vencidos)).toBe("Vencidos (R$)400,00");
    expect(txt($("[data-card=TOTAL]"))).toBe("Total do período (R$)2.500,00");
    // ⓘ fora do botão do card (botão dentro de botão quebra a hidratação — React #418), com a quantidade do quadro
    expect($("[data-card=TOTAL] [data-dica]")).toBeNull();
    expect($("[data-card-caixa=TOTAL] [data-dica]")).not.toBeNull();
    expect($$("[data-card-caixa] [data-dica]")).toHaveLength(5);
    await clicar(vencidos);
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?card=VENCIDO");
    await montarTela({ filtros: { ...props().filtros, card: "VENCIDO" } });
    expect($("[data-card=VENCIDO]")!.getAttribute("aria-pressed")).toBe("true");
    await clicar($("[data-card=VENCIDO]"));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber");
  });

  it("período: ‹ › trocam o mês na URL; o mês vai explícito na URL; o menu tem todo o período e o personalizado", async () => {
    await montarTela();
    expect(txt($("[data-mes-rotulo]"))).toBe("Novembro de 2026");
    await clicar($("[data-mes-anterior]"));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?mes=2026-10");
    await clicar($("[data-mes-seguinte]"));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?mes=2026-12");
    await clicar($("[data-periodo-menu]"));
    await clicar($("[data-todo-periodo]"));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?periodo=todos");
    await clicar($("[data-periodo-menu]"));
    await clicar($("[data-alternar-periodo]"));
    expect($("[data-intervalo]")).not.toBeNull();
    // Em "todo o período" (URL atual com periodo=todos): as setas somem; "Este mês" tira o período da URL e mantém a busca
    nav.qs = "periodo=todos&q=hospital";
    try {
      await montarTela({ periodo: { tipo: "todos", mes: null, de: null, ate: null, rotulo: "Todo o período" } });
      expect(txt($("[data-mes-rotulo]"))).toBe("Todo o período");
      expect(($("[data-mes-anterior]") as HTMLButtonElement).disabled).toBe(true);
      await clicar($("[data-periodo-menu]"));
      await clicar($("[data-periodo-opcao=mes]"));
      expect(ultimaUrl()).toMatch(/^\/financeiro\/contas-receber\?q=hospital&mes=\d{4}-\d{2}$/); // o mês vai explícito na URL
    } finally { nav.qs = ""; }
  });

  it("\"Mais filtros\" tem \"Mostrar cancelados\" (padrão da casa): marca liga ?cancelados=1, desmarca tira", async () => {
    await montarTela();
    await clicar($("[data-mais-filtros]"));
    expect($$("[data-filtro-opcao]").map((o) => o.getAttribute("data-filtro-opcao"))).toContain("cancelados");
    await clicar($("[data-filtro-opcao=cancelados]"));
    const check = $<HTMLInputElement>("[data-check-cancelados]")!;
    expect(check.checked).toBe(false);
    await clicar(check);
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?cancelados=1");
  });

  it("desktop em cara de planilha: cabeçalho compacto, Valor (R$) à direita com números tabulares, sem \"R$\" na célula", async () => {
    await montarTela();
    const tabela = $("[data-tabela-receber] table[data-tabela-planilha]")!;
    expect(tabela.className).toContain("text-[13px]");
    expect(tabela.className).toContain("table-fixed"); // colunas cabem na tela: Valor nunca some para a direita
    // FIN-30: Categoria nasce oculta (a pessoa liga em "Colunas"); o resto cabe sem cortar Valor
    // PR 6: as colunas do Conta Azul; Nº, Categoria, Centro, Competência e Previsão ficam no "Colunas"
    // 22/12: a Parcela (3/12, ou só o número sem fim definido) fica à vista, antes do resumo
    expect($$("[data-tabela-receber] th").map(txt)).toEqual(["Selecionar a página", "Vencimento", "Recebimento", "Parcela", "Resumo do lançamento", "Total (R$)", "A receber (R$)", "Situação", "Forma de recebimento", "Ações"]);
    // a categoria vem embaixo do resumo do lançamento (como no Conta Azul); a coluna própria fica desligada
    expect($("[data-linha-conta=cr2] [data-resumo-lancamento] [data-categoria]")).not.toBeNull();
    expect($$("[data-linha-conta=cr2] [data-categoria]")).toHaveLength(1);
    // ligada pela pessoa no menu Colunas, a Categoria volta
    await clicar(document.querySelector("[data-tabela-receber] [data-colunas-menu]"));
    await clicar(document.querySelector('[data-coluna-opcao="categoria"]'));
    expect($$("[data-tabela-receber] th").map(txt)).toContain("Categoria");
    expect($$("[data-linha-conta=cr2] [data-categoria]")).toHaveLength(2);
    const linha = $("[data-linha-conta=cr2]")!;
    expect(linha.className).toContain("border-surface-linha");
    await clicar(document.querySelector('[data-coluna-opcao="numero"]'));
    expect(linha.querySelector("[data-numero-conta]")!.className).toContain("font-mono");
    const cat = linha.querySelector<HTMLElement>("[data-categoria]")!; // uma linha só, com o nome inteiro no title
    expect(cat.className).toContain("truncate");
    expect(cat.title).toContain("Categoria antiga");
    expect(linha.className).toContain(LINHA_VENCIDA); // vencida: a barra vermelha, sem fundo rosa
    expect(linha.className).not.toContain("bg-atrasado-claro");
    const valor = linha.querySelector("[data-valor]")!;
    expect(txt(valor)).toBe("98.765,40");
    expect(valor.className).toContain("text-right");
    expect(valor.className).toContain("tabular-nums");
    expect(txt(linha)).toContain("02/11/2026");
    expect(linha.querySelector("[data-origem-conta]")!.getAttribute("href")).toBe("/orcamentos/o1");
    // celular continua em cartões
    expect($("[data-cartoes-receber]")!.className).toContain("md:hidden");
    expect($("[data-tabela-receber] table[data-tabela-planilha]")!.closest(".md\\:block")!.className).toContain("hidden md:block");
  });

  it("nada no período: mensagem do mês + \"Ver todo o período\"; em todo o período, só a mensagem", async () => {
    await montarTela({ contas: [], total: 0, totalFiltrado: 0 });
    expect(txt($("[data-tabela-receber] [data-lista-vazia]"))).toContain("Nenhuma conta em novembro de 2026");
    await clicar($("[data-tabela-receber] [data-ver-todo-periodo]"));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?periodo=todos");
    await montarTela({ contas: [], total: 0, totalFiltrado: 0, periodo: { tipo: "todos", mes: null, de: null, ate: null, rotulo: "Todo o período" } });
    expect($("[data-ver-todo-periodo]")).toBeNull();
  });

  it("seleção parcial (3 de 6) e o painel de totais: sem seleção o período; marcadas, só a soma delas (pelo saldo, como os cards), realce na linha e no cartão; recalcula ao desmarcar", async () => {
    const seis = [
      base,                                                                                                                   // 1.234,56 a vencer (20/11)
      { ...base, id: "cr2", numero: "CR-2", valor: 98765.4, status: "ATRASADO", dataVencimento: "2026-11-02T00:00:00.000Z" },  // vencida
      { ...base, id: "cr3", numero: "CR-3", valor: 500, dataVencimento: "2026-11-15T00:00:00.000Z" },                          // vence hoje
      { ...base, id: "cr4", numero: "CR-4", valor: 800, status: "RECEBIDO", dataVencimento: "2026-11-01T00:00:00.000Z" },      // recebida
      { ...base, id: "cr5", numero: "CR-5", valor: 400, valorRecebido: 100, valorPerda: 300, status: "PERDA" },               // perda
      { ...base, id: "cr6", numero: "CR-6", valor: 300, valorRecebido: 100, dataVencimento: "2026-11-25T00:00:00.000Z" },      // a vencer, recebida em parte: falta 200
    ];
    await montarTela({ contas: seis, total: 6 });
    const valor = (k: string) => txt($(`[data-painel-linha=${k}] [data-painel-valor]`));
    const qtd = (k: string) => txt($(`[data-painel-linha=${k}] [data-painel-qtd]`));
    expect($("[data-painel-totais]")!.getAttribute("data-modo")).toBe("periodo");
    expect(txt($("[data-painel-titulo]"))).toBe("Totais do período");
    expect(txt($("[data-painel-total]"))).toBe("R$ 2.500,00");
    // Recolhido por padrão: a quebra só aparece ao expandir pelo chevron
    expect($$("[data-painel-linha]").length).toBe(0);
    await clicar($("[data-painel-alternar]"));
    expect($$("[data-painel-linha]").map((l) => l.getAttribute("data-painel-linha"))).toEqual(["VENCIDO", "VENCE_HOJE", "A_VENCER", "RECEBIDO", "PERDA"]);
    expect([valor("A_VENCER"), qtd("A_VENCER")]).toEqual(["R$ 1.300,00", "2 contas"]);

    await clicar($("[data-tabela-receber] [data-selecao-linha=cr2]"));
    await clicar($("[data-tabela-receber] [data-selecao-linha=cr3]"));
    await clicar($("[data-cartoes-receber] [data-selecao-linha=cr6]"));
    expect($("[data-painel-totais]")!.getAttribute("data-modo")).toBe("selecao");
    expect(txt($("[data-painel-titulo]"))).toBe("Total das 3 contas selecionadas");
    expect(txt($("[data-painel-total]"))).toBe("R$ 99.565,40"); // 98.765,40 + 500 + 300 (o valor das receitas)
    expect([valor("VENCIDO"), qtd("VENCIDO")]).toEqual(["R$ 98.765,40", "1 conta"]);
    expect([valor("VENCE_HOJE"), qtd("VENCE_HOJE")]).toEqual(["R$ 500,00", "1 conta"]);
    expect([valor("A_VENCER"), qtd("A_VENCER")]).toEqual(["R$ 200,00", "1 conta"]); // em aberto é pelo saldo
    expect([valor("RECEBIDO"), valor("PERDA")]).toEqual(["R$ 100,00", "R$ 0,00"]); // o que já entrou da recebida em parte
    expect($$("[data-tabela-receber] tr[data-selecionada]").map((tr) => tr.getAttribute("data-linha-conta"))).toEqual(["cr2", "cr3", "cr6"]);
    expect($$("[data-cartoes-receber] li[data-selecionada]").map((li) => li.getAttribute("data-cartao-conta"))).toEqual(["cr2", "cr3", "cr6"]);
    expect($("[data-tabela-receber] [data-linha-conta=cr2]")!.className).toContain("bg-primary-50");
    expect($("[data-tabela-receber] [data-linha-conta=cr2]")!.className).not.toMatch(/(^| )bg-atrasado-claro( |$)/);

    await clicar($("[data-tabela-receber] [data-selecao-linha=cr2]"));
    expect(txt($("[data-painel-titulo]"))).toBe("Total das 2 contas selecionadas");
    expect(txt($("[data-painel-total]"))).toBe("R$ 800,00");
    expect([valor("VENCIDO"), qtd("VENCIDO")]).toEqual(["R$ 0,00", "0 contas"]);
    // A recebida e a perda marcadas entram na quebra delas
    await clicar($("[data-tabela-receber] [data-selecao-linha=cr4]"));
    await clicar($("[data-tabela-receber] [data-selecao-linha=cr5]"));
    expect([valor("RECEBIDO"), valor("PERDA"), txt($("[data-painel-total]"))]).toEqual(["R$ 1.000,00", "R$ 300,00", "R$ 2.000,00"]); // 500 + 200 + 1.000 + 300 = 2.000
  });
});
