/**
 * Atalhos de teclado do menu Novo (lib/atalhos/novo): Alt+letra como no Conta Azul (pela tecla física: Option no Mac),
 * ou N e a letra; só o que a pessoa pode criar, nada com o foco num campo de texto nem com Ctrl/⌘/AltGr, e "?" abre a lista.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ATALHOS_NOVO, ESPERA_ATALHO_MS, focoEmCampoDeTexto, itensNovoPermitidos, lerTecla, letraComAlt, podeTransferir, TECLA_TRANSFERENCIA, teclaDaTela, textoAtalho, textoAtalhoDoisToques } from "@/lib/atalhos/novo";
import { HREF_NOVO } from "@/lib/dashboard/visao-geral";

const TODOS = ATALHOS_NOVO.map((a) => a.item);

describe("atalhos do Novo", () => {
  it("N e depois a letra abre o cadastro certo", () => {
    for (const a of ATALHOS_NOVO) {
      const n = lerTecla({ key: "n" }, null, 1000, TODOS);
      expect(n).toEqual({ esperando: 1000, acao: null });
      expect(lerTecla({ key: a.tecla.toUpperCase() }, n.esperando, 1500, TODOS)).toEqual({ esperando: null, acao: { tipo: "novo", item: a.item, href: HREF_NOVO[a.item] } });
    }
  });

  it("Alt+letra abre direto, pela tecla física (Option+R no Mac chega como ®), com as letras do Conta Azul", () => {
    for (const a of ATALHOS_NOVO) {
      const code = `Key${a.tecla.toUpperCase()}`;
      expect(lerTecla({ key: a.tecla, code, altKey: true }, null, 1000, TODOS)).toEqual({ esperando: null, acao: { tipo: "novo", item: a.item, href: HREF_NOVO[a.item] } });
    }
    expect(lerTecla({ key: "®", code: "KeyR", altKey: true }, null, 1000, TODOS).acao).toMatchObject({ item: "receber" });
    expect(Object.fromEntries(ATALHOS_NOVO.map((a) => [a.item, textoAtalho(a.item)]))).toEqual({
      os: "Alt+S", orcamento: "Alt+O", venda: "Alt+V", cliente: "Alt+L", contrato: "Alt+B", receber: "Alt+R", pagar: "Alt+D",
      fornecedor: "Alt+F", produto: "Alt+X", servico: "Alt+Q", compra: "Alt+P", equipamento: "Alt+E", colaborador: "Alt+C",
    });
    // Alt + letra sem atalho, ou sem permissão, não faz nada (e não segura a tecla do navegador)
    expect(lerTecla({ key: "z", code: "KeyZ", altKey: true }, null, 1000, TODOS).acao).toBeNull();
    expect(lerTecla({ key: "d", code: "KeyD", altKey: true }, null, 1000, ["os"]).acao).toBeNull();
  });

  it("a segunda tecla depois do tempo, ou uma letra sem atalho, não faz nada", () => {
    expect(lerTecla({ key: "s" }, 1000, 1000 + ESPERA_ATALHO_MS + 1, TODOS).acao).toBeNull();
    expect(lerTecla({ key: "z" }, 1000, 1200, TODOS)).toEqual({ esperando: null, acao: null });
    expect(lerTecla({ key: "s" }, null, 1200, TODOS).acao).toBeNull(); // S sozinho é só uma letra
  });

  it("só o que a pessoa pode criar: sem nenhum, nem o N espera", () => {
    expect(lerTecla({ key: "d" }, 1000, 1100, ["os"]).acao).toBeNull();
    expect(lerTecla({ key: "n" }, null, 1000, []).esperando).toBeNull();
  });

  it("Ctrl, ⌘ e AltGr (Ctrl+Alt, de digitar) são do navegador e do teclado (Ctrl+N abre janela)", () => {
    expect(lerTecla({ key: "n", ctrlKey: true }, null, 1000, TODOS).esperando).toBeNull();
    expect(lerTecla({ key: "s", metaKey: true }, 1000, 1100, TODOS).acao).toBeNull();
    expect(lerTecla({ key: "s", code: "KeyS", altKey: true, ctrlKey: true }, null, 1100, TODOS).acao).toBeNull();
    expect(lerTecla({ key: "s", code: "KeyS", altKey: true, metaKey: true }, null, 1100, TODOS).acao).toBeNull();
  });

  it("? abre a lista de atalhos", () => {
    expect(lerTecla({ key: "?" }, null, 1000, TODOS).acao).toEqual({ tipo: "ajuda" });
  });

  it("com o foco num campo de texto a letra é texto; caixa de seleção e botão não", () => {
    expect(focoEmCampoDeTexto({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "INPUT" })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "INPUT", type: "search" })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "TEXTAREA" })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "SELECT" })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(focoEmCampoDeTexto({ tagName: "BUTTON" })).toBe(false);
    expect(focoEmCampoDeTexto(null)).toBe(false);
  });

  it("as permissões são as do botão Novo (o pode da tela já nega gravação ao somente leitura)", () => {
    const pode = (lista: string[]) => (m: string, a?: string) => lista.includes(`${m}.${a}`);
    expect(itensNovoPermitidos(pode(["ordens.criar", "orcamentos.criar"]), () => true)).toEqual(["os", "orcamento"]);
    expect(itensNovoPermitidos(pode(["clientes.criar", "contratos.criar"]), () => true)).toEqual(["cliente", "contrato"]);
    expect(itensNovoPermitidos(pode(["clientes.criar", "contratos.criar"]), (m) => m !== "contratos")).toEqual(["cliente"]);
    expect(itensNovoPermitidos(pode(["ordens.criar", "orcamentos.criar"]), (m) => m !== "orcamentos")).toEqual(["os"]);
    expect(itensNovoPermitidos(pode(["financeiro.contasReceber", "financeiro.fluxoCaixa"]), () => true)).toEqual(["fornecedor", "receber", "pagar"]);
    // produto e serviço são de Configurações; a compra pede o módulo; o fornecedor, quem grava fornecedores
    expect(itensNovoPermitidos(pode(["configuracoes.gerenciar"]), () => true)).toEqual(["fornecedor", "produto", "servico"]);
    expect(itensNovoPermitidos(pode(["compras.gerenciar"]), () => true)).toEqual(["compra"]);
    expect(itensNovoPermitidos(pode(["compras.gerenciar"]), (m) => m !== "compras")).toEqual([]);
    // Equipamento e Colaborador (os cadastros da primeira hora) seguem a exigência da tela de cada um
    expect(itensNovoPermitidos(pode(["equipamentos.criar", "equipes.gerenciar"]), () => true)).toEqual(["equipamento", "colaborador"]);
    expect(itensNovoPermitidos(pode(["equipamentos.criar"]), (m) => m !== "equipamentos")).toEqual([]);
    expect(podeTransferir(pode(["financeiro.fluxoCaixa"]), () => true)).toBe(true);
    expect(podeTransferir(pode(["financeiro.contasReceber"]), () => true)).toBe(false);
    expect(itensNovoPermitidos(pode([]), () => true)).toEqual([]);
  });

  it("cada item abre o cadastro dele, já em branco", () => {
    expect(HREF_NOVO).toMatchObject({
      produto: "/configuracoes?aba=operacao&secao=produtos&novo=1", servico: expect.stringMatching(/secao=servicos&novo=1$/),
      compra: "/compras/pedidos/novo?movimento=COMPRA", fornecedor: "/clientes/novo?perfil=fornecedor",
    });
  });

  it("receita e despesa têm no menu o nome da tela que abrem (Nova receita, Nova despesa)", () => {
    const rotulo = (item: string) => ATALHOS_NOVO.find((a) => a.item === item)!.rotulo;
    expect([rotulo("receber"), rotulo("pagar")]).toEqual(["Receita", "Despesa"]);
    expect(readFileSync("app/(dashboard)/financeiro/contas-receber/nova/page.tsx", "utf8")).toContain('titulo="Nova receita"');
    expect(readFileSync("app/(dashboard)/financeiro/contas-pagar/nova/page.tsx", "utf8")).toContain('titulo="Nova despesa"');
  });

  it("letras distintas, e o menu Novo e o layout do painel usam os atalhos", () => {
    expect(new Set(ATALHOS_NOVO.map((a) => a.tecla)).size).toBe(ATALHOS_NOVO.length);
    for (const t of ["n", TECLA_TRANSFERENCIA]) expect(ATALHOS_NOVO.map((a) => a.tecla)).not.toContain(t);
    expect(textoAtalhoDoisToques("os")).toBe("N S");
    expect(readFileSync("components/dashboard/novo-registro.tsx", "utf8")).toMatch(/textoAtalho\(id\)/);
    expect(readFileSync("app/(dashboard)/layout.tsx", "utf8")).toMatch(/<AtalhosTeclado \/>/);
  });

  it("o Nova ▾ do extrato segue as mesmas travas (prova de 22/12: Alt+R na busca abria a Nova receita)", () => {
    const doc = (activeElement: unknown, modal = false) => ({ activeElement, querySelector: () => (modal ? {} : null) }) as unknown as Pick<Document, "activeElement" | "querySelector">;
    const busca = { tagName: "INPUT", type: "search" };
    expect(teclaDaTela({}, doc(busca))).toBe(true);
    expect(teclaDaTela({}, doc({ tagName: "BUTTON" }))).toBe(false);
    expect(teclaDaTela({}, doc({ tagName: "BODY" }, true))).toBe(true);
    expect(teclaDaTela({ repeat: true }, doc({ tagName: "BODY" }))).toBe(true);
    // Pela tecla física: Option+R no Mac digita ®
    expect(letraComAlt({ key: "®", code: "KeyR", altKey: true })).toBe("r");
    expect(letraComAlt({ key: "r", code: "KeyR", altKey: true, ctrlKey: true })).toBe("");
    expect(letraComAlt({ key: "r", code: "KeyR" })).toBe("");
    const menu = readFileSync("components/financeiro/menu-novo-lancamento.tsx", "utf8");
    expect(menu).toMatch(/const k = letraComAlt\(e\);\s*if \(!k \|\| teclaDaTela\(e, document\)\) return;/);
    expect(readFileSync("components/layout/atalhos-teclado.tsx", "utf8")).toMatch(/if \(teclaDaTela\(e, document\)\) return;/);
  });
});
