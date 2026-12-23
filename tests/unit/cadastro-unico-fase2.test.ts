/**
 * CADASTRO ÚNICO, FASE 2 (22/12): as regras puras do valor do campo e a conferência de que as telas pedidas usam o
 * componente único (components/cadastros/campo-cadastro.tsx) e gravam pela resolução do servidor.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { avisoMarcarTipo, clienteDaEscolha, escolhaMarcaTipo, lembreteMarcarTipo, lerEscolha } from "@/lib/clientes/escolha";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

describe("o valor do campo", () => {
  it("lê o id direto e os prefixos de quem ainda não tem o tipo", () => {
    expect(lerEscolha("cliente", "c1")).toEqual({ tipo: "direto", id: "c1" });
    expect(lerEscolha("cliente", "cadastro:c1")).toEqual({ tipo: "cadastro", clienteId: "c1" });
    expect(lerEscolha("cliente", "fornecedor:f1")).toEqual({ tipo: "so-fornecedor", fornecedorId: "f1" });
    expect(lerEscolha("fornecedor", "cadastro:c1")).toEqual({ tipo: "cadastro", clienteId: "c1" });
    // `fornecedor:` só vale no campo de cliente; no de fornecedor é um id como outro (a rota confere)
    expect(lerEscolha("fornecedor", "fornecedor:f1")).toEqual({ tipo: "direto", id: "fornecedor:f1" });
    expect(lerEscolha("cliente", "")).toEqual({ tipo: "vazio" });
    expect(lerEscolha("cliente", "cadastro:")).toEqual({ tipo: "vazio" });
    expect(lerEscolha("cliente", null)).toEqual({ tipo: "vazio" });
  });

  it("marca o tipo só com prefixo; o cliente que já existe por trás do valor", () => {
    expect(escolhaMarcaTipo("cliente", "c1")).toBe(false);
    expect(escolhaMarcaTipo("cliente", "fornecedor:f1")).toBe(true);
    expect(escolhaMarcaTipo("fornecedor", "cadastro:c1")).toBe(true);
    expect(clienteDaEscolha("c1")).toBe("c1");
    expect(clienteDaEscolha("cadastro:c1")).toBe("c1");
    expect(clienteDaEscolha("fornecedor:f1")).toBe("");
  });

  it("o mesmo aviso em toda tela, no tom do sistema", () => {
    expect(avisoMarcarTipo("Clínica Vitta", "fornecedor")).toEqual({
      titulo: "Clínica Vitta é só Cliente",
      mensagem: "Ao salvar, Clínica Vitta ganha também a etiqueta Fornecedor (fica no Histórico).",
      confirmarTexto: "Escolher e marcar Fornecedor",
    });
    expect(avisoMarcarTipo("Frigelar", "cliente").titulo).toBe("Frigelar é só Fornecedor");
    expect(lembreteMarcarTipo("cliente")).toBe("Ao salvar, ganha também a etiqueta Cliente.");
    for (const t of [avisoMarcarTipo("X", "cliente").mensagem, lembreteMarcarTipo("fornecedor")]) {
      expect(t).not.toMatch(/você|!|sucesso|por favor/i);
    }
  });
});

describe("as telas pedidas usam o componente único", () => {
  const TELAS: [string, string][] = [
    ["conta a receber e a pagar", "components/financeiro/lancamento/form-lancamento.tsx"],
    ["conta a receber (editar)", "components/financeiro/conta-receber-acoes.tsx"],
    ["conciliação", "components/financeiro/conciliacao/par-conciliacao.tsx"],
    ["conciliação (editar em lote)", "components/financeiro/conciliacao/editar-em-lote.tsx"],
    ["contrato", "components/forms/contrato-form.tsx"],
    ["orçamento", "components/forms/orcamento-form.tsx"],
    ["contratante do orçamento", "components/orcamento/marcadores-contratante.tsx"],
    ["OS", "app/(dashboard)/ordens/nova/page.tsx"],
    ["compra", "components/compras/editor-pedido.tsx"],
    ["recorrência de compra", "components/compras/editor-recorrencia.tsx"],
  ];
  it.each(TELAS)("%s: CampoCadastro ou ClienteCombobox, sem o seletor antigo de fornecedor nem a lista própria de clientes", (_, f) => {
    const s = ler(f);
    expect(s).toMatch(/<CampoCadastro\b|<ClienteCombobox\b/);
    expect(s).not.toContain('entidade="fornecedores"');
    expect(s).not.toMatch(/opcoes=\{clientes\.map\(CLIENTE\.opcao\)\}/);
  });

  it("ClienteCombobox é o mesmo componente (papel cliente)", () => {
    expect(ler("components/ui/cliente-combobox.tsx")).toContain('<CampoCadastro papel="cliente"');
  });

  const ROTAS = [
    "app/api/contas-receber/route.ts", "app/api/contas-receber/[id]/route.ts", "app/api/contas-pagar/[id]/route.ts",
    "app/api/contratos/route.ts", "app/api/orcamentos/route.ts", "app/api/orcamentos/[id]/route.ts",
    "app/api/orcamentos/[id]/contratante/route.ts", "app/api/ordens/route.ts", "app/api/pedidos-compra/route.ts",
    "app/api/pedidos-compra/[id]/route.ts", "app/api/compras/recorrentes/route.ts", "app/api/compras/recorrentes/[id]/route.ts",
  ];
  it.each(ROTAS)("%s: confere sem gravar e só marca depois das conferências (prepararEscolha)", (f) => {
    expect(ler(f)).toContain("prepararEscolha(");
  });

  it("contrato salvo: o cliente não muda (como no Conta Azul); não há etiqueta para marcar", () => {
    expect(ler("app/api/contratos/[id]/route.ts")).toContain("campoTravadoMudou(");
  });

  it("conciliação marca na mesma transação da conta; a despesa nova segue com marcarFornecedorAoLancar", () => {
    const c = ler("lib/financeiro/conciliacao-server.ts");
    expect(c).toContain("conferirEscolhaSemGravar(");
    expect(c.indexOf("resolverEscolha(tx")).toBeGreaterThan(c.indexOf("linhaParaConciliar(tx"));
    expect(ler("app/api/contas-pagar/route.ts")).toContain("marcarFornecedorAoLancar(");
  });

  it("nota, notas recebidas, importação e Frivo IA também acham todos os cadastros", () => {
    expect(ler("lib/compras/notas.ts")).toContain("fornecedorDoClienteComDocumento(");
    expect(ler("lib/notas-recebidas/lancar-server.ts")).toContain("fornecedorDoClienteComDocumento(");
    expect(ler("lib/importacao/receitas-server.ts")).toContain("PREFIXO_SO_FORNECEDOR");
    expect(ler("lib/importacao/despesas-server.ts")).toContain("PREFIXO_CADASTRO_CLIENTE");
    expect(ler("lib/ia/ferramentas-acoes.ts")).toContain("avisoMarcarTipo(");
  });

  it("as telas fora da lista ficam só com quem já tem o tipo (a gravação delas não marca)", () => {
    for (const f of ["components/config/regua-cobranca-config.tsx", "components/equipamentos/cadastro-por-foto.tsx", "components/projetos/projeto-gaveta.tsx",
      "components/ocorrencias/painel-ocorrencias.tsx", "components/documentacao/novo-envio.tsx", "components/financeiro/conciliacao/janelas.tsx"]) {
      for (const uso of ler(f).match(/<(ClienteCombobox|CampoCadastro)\b[\s\S]*?\/>/g) ?? []) expect(uso, f).toContain("soDoTipo");
    }
  });
});

// Retorno dos prints em 390 (23/12): o cartão da conciliação passava da tela e os botões do aviso saíam em linhas tortas
describe("no celular", () => {
  it("o nome escolhido não alarga o cartão: o campo encolhe e corta com reticências, e a conciliação tem coluna que encolhe", () => {
    const campo = ler("components/cadastros/campo-cadastro.tsx");
    expect(campo).toContain('"w-0 min-w-full flex items-center justify-between');
    expect(campo).toContain('<span className="truncate text-ink">{rotuloEscolhido}</span>');
    const grades = ler("components/financeiro/conciliacao/par-conciliacao.tsx").match(/className="grid [^"]*(sm|lg):grid-cols-\[?[^"]*"/g)!.filter((g) => !g.includes("hidden"));
    expect(grades.length).toBeGreaterThanOrEqual(3);
    for (const g of grades) expect(g).toContain("grid-cols-1");
  });
  it("a janela de confirmação põe os dois botões na largura toda, a ação em cima", () => {
    const css = ler("app/globals.css");
    const regra = css.slice(css.indexOf("@media (max-width: 639px) {\n  [data-confirmacao]"));
    expect(regra).toMatch(/^@media \(max-width: 639px\) \{\s*\[data-confirmacao\] \[data-rodape-janela\] \{ flex-direction: column; flex-wrap: nowrap; align-items: stretch; \}/);
    expect(regra).toContain("[data-confirmacao] [data-rodape-janela] > [data-cancelar-janela] { order: 1; margin-right: 0; }");
  });
});
