// @vitest-environment happy-dom
/**
 * Anotação do Edione (16/12): em Nova receita "o filtro de busca não funciona".
 *  - 16/12: a busca de cliente diferenciava acento: "clinica" não achava "Clínica Vitta" e "hotel ipe" não achava
 *    "Hotel Ipê Real";
 *  - 17/12, o que ainda fazia a busca parecer quebrada:
 *    - com uma letra a lista não mudava;
 *    - as palavras só valiam na ordem do nome;
 *    - setas e Enter não faziam nada (o Enter ia para o formulário);
 *    - sem busca, ela mostrava 8 sem dizer que havia mais.
 *   npx vitest run tests/unit/cliente-combobox-acento
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CLIENTES_SEM_BUSCA, ClienteCombobox, filtrarClientes, semAcento, type ClienteOpcao } from "@/components/ui/cliente-combobox";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const CLIENTES: ClienteOpcao[] = [
  { id: "c1", nome: "Academia Movimento Ltda", nomeFantasia: "Academia Movimento", cpfCnpj: "11987011000124" },
  { id: "c2", nome: "Casa & Estilo Móveis", nomeFantasia: null, cpfCnpj: "22143099000114" },
  { id: "c3", nome: "Clínica Vitta Diagnósticos Ltda", nomeFantasia: "Clínica Vitta", cpfCnpj: "88712044000196" },
  { id: "c4", nome: "Hotel Ipê Real", nomeFantasia: null, cpfCnpj: null },
  { id: "c5", nome: "Condomínio Bosque dos Ipês", nomeFantasia: null, cpfCnpj: "33444555000166" },
  ...Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, nome: `Zeta Cliente ${i + 1}`, nomeFantasia: null, cpfCnpj: null })),
];
const ids = (l: ClienteOpcao[]) => l.map((c) => c.id);

describe("busca de cliente sem acento", () => {
  it("tira acento e caixa dos dois lados", () => {
    expect(semAcento("Clínica Vitta")).toBe("clinica vitta");
    expect(semAcento("Hotel Ipê Real").includes(semAcento("hotel ipe"))).toBe(true);
    expect(semAcento("Condomínio Bosque dos Ipês").includes(semAcento("IPÊS"))).toBe(true);
    expect(semAcento("Ação & Cia")).toBe("acao & cia");
  });
});

describe("o filtro (17/12)", () => {
  it("filtra já da primeira letra; quem começa com ela vem primeiro", () => {
    expect(ids(filtrarClientes(CLIENTES, "c").lista).slice(0, 3)).toEqual(["c2", "c3", "c5"]);
    expect(ids(filtrarClientes(CLIENTES, "h").lista)).toEqual(["c4"]);
  });
  it("cada palavra em qualquer ordem, no fantasia ou na razão social, sem acento", () => {
    expect(ids(filtrarClientes(CLIENTES, "vitta clinica").lista)).toEqual(["c3"]);
    expect(ids(filtrarClientes(CLIENTES, "diagnosticos").lista)).toEqual(["c3"]);
    expect(ids(filtrarClientes(CLIENTES, "ipe").lista)).toEqual(["c4", "c5"]);
    expect(ids(filtrarClientes(CLIENTES, "ipe hotel").lista)).toEqual(["c4"]);
    expect(filtrarClientes(CLIENTES, "vitta hotel").lista).toEqual([]);
  });
  it("número procura no CPF/CNPJ, com ou sem pontuação; sem número, o documento não conta", () => {
    expect(ids(filtrarClientes(CLIENTES, "88.712.044/0001-96").lista)).toEqual(["c3"]);
    expect(ids(filtrarClientes(CLIENTES, "88712").lista)).toEqual(["c3"]);
    expect(ids(filtrarClientes(CLIENTES, "clinica 88712").lista)).toEqual(["c3"]);
    expect(ids(filtrarClientes(CLIENTES, "academia 88712").lista)).toEqual([]);
    expect(ids(filtrarClientes(CLIENTES, "cliente 1").lista)).toContain("x0"); // "1" no nome também vale
  });
  it("sem busca: os primeiros e quantos ficaram de fora", () => {
    const r = filtrarClientes(CLIENTES, "  ");
    expect(r.lista).toHaveLength(CLIENTES_SEM_BUSCA);
    expect(r.restantes).toBe(CLIENTES.length - CLIENTES_SEM_BUSCA);
  });
});

describe("o campo: digitar, setas e Enter", () => {
  let root: Root | null = null;
  let host: HTMLDivElement;
  afterEach(() => { act(() => root?.unmount()); root = null; host?.remove(); vi.unstubAllGlobals(); });

  async function montar(onChange = vi.fn(), onSubmit = vi.fn(), telefones: Record<string, string[]> = {}) {
    // Fase 2: o campo lê /api/escolha-cadastro (uma opção por cadastro, com o tipo)
    const opcoesEscolha = CLIENTES.map((c) => ({ valor: c.id, nome: c.nome, nomeFantasia: c.nomeFantasia, cpfCnpj: c.cpfCnpj, tipo: "Cliente", falta: false, ...(telefones[c.id] ? { telefones: telefones[c.id] } : {}) }));
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => opcoesEscolha })));
    host = document.createElement("div");
    document.body.appendChild(host);
    const form = createElement("form", { onSubmit: (e: any) => { e.preventDefault(); onSubmit(); } }, createElement(ClienteCombobox, { value: "", onChange }));
    await act(async () => { root = createRoot(host); root.render(form); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    return { onChange, onSubmit, campo: host.querySelector<HTMLInputElement>('input[aria-label="Pesquisar cliente"]')! };
  }
  const digitar = async (el: HTMLInputElement, v: string) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  /** Devolve o evento: Enter com preventDefault é o que impede o navegador de enviar o formulário */
  const tecla = async (el: HTMLElement, key: string) => {
    const ev = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    await act(async () => { el.dispatchEvent(ev); });
    return ev;
  };
  const opcoes = () => [...host.querySelectorAll<HTMLElement>("[data-cliente-opcao]")];

  it("sem busca mostra os primeiros e avisa quantos faltam; uma letra já filtra", async () => {
    const { campo } = await montar();
    await act(async () => { campo.focus(); campo.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
    await tecla(campo, "ArrowDown");
    expect(opcoes()).toHaveLength(CLIENTES_SEM_BUSCA);
    expect(host.querySelector("[data-clientes-restantes]")?.textContent).toBe(`Mais ${CLIENTES.length - CLIENTES_SEM_BUSCA} cadastros. Digite o nome ou o CNPJ para achar.`);
    await digitar(campo, "h");
    expect(opcoes().map((o) => o.dataset.clienteOpcao)).toEqual(["c4"]);
    await digitar(campo, "xyz");
    expect(host.querySelector("[data-clientes-vazio]")?.textContent).toBe("Nenhum cadastro encontrado.");
  });

  it("setas destacam, Enter escolhe a destacada e não envia o formulário", async () => {
    const { campo, onChange, onSubmit } = await montar();
    await digitar(campo, "ipe");
    expect(opcoes().map((o) => o.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    await tecla(campo, "ArrowDown");
    expect(opcoes()[1].getAttribute("aria-selected")).toBe("true");
    expect(campo.getAttribute("aria-activedescendant")).toBe(opcoes()[1].id);
    expect((await tecla(campo, "Enter")).defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith("c5", expect.objectContaining({ id: "c5" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("com o cliente na ligação: o fim do número acha e o número aparece ao lado do documento", async () => {
    const { campo, onChange } = await montar(vi.fn(), vi.fn(), { c3: ["(62) 98888-0001", "(62) 90000-1040"] });
    expect(campo.placeholder).toBe("Nome, CNPJ ou telefone do cliente");
    await digitar(campo, "1040");
    expect(opcoes().map((o) => o.dataset.clienteOpcao)).toEqual(["c3"]);
    expect(opcoes()[0].querySelector("[data-detalhe-opcao]")?.textContent).toBe("88.712.044/0001-96 · (62) 98888-0001 · (62) 90000-1040");
    await tecla(campo, "Enter");
    expect(onChange).toHaveBeenCalledWith("c3", expect.objectContaining({ id: "c3" }));
  });

  it("ArrowUp do primeiro vai para o último; Enter sem nenhuma opção não faz nada", async () => {
    const { campo, onChange, onSubmit } = await montar();
    await digitar(campo, "ipe");
    await tecla(campo, "ArrowUp");
    expect(opcoes()[1].getAttribute("aria-selected")).toBe("true");
    await digitar(campo, "xyz");
    expect((await tecla(campo, "Enter")).defaultPrevented).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("campo que já está com o foco (primeira hora)", () => {
  it("o foco da tela recém-aberta não abre a lista; o clique nele abre", async () => {
    const div = document.body.appendChild(document.createElement("div"));
    const r = createRoot(div);
    await act(async () => { r.render(createElement(ClienteCombobox, { value: "", onChange: vi.fn() })); });
    const campo = div.querySelector<HTMLInputElement>("input[role=combobox]")!;
    campo.setAttribute("data-foco-inicial", "");
    await act(async () => { campo.focus(); });
    expect(campo.getAttribute("aria-expanded")).toBe("false");
    await act(async () => { campo.click(); });
    expect(campo.getAttribute("aria-expanded")).toBe("true");
    await act(async () => { r.unmount(); }); div.remove();
  });
});
