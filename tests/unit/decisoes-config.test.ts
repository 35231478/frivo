/**
 * Decisões 05/12 (PR A, tema "decisoes-config"): regras puras.
 *  - D2 (C1): o cartão e a gaveta de Usuários só para quem tem a exigência da lista na API (gerenciar);
 *  - D3 (C15): categoria de produto só agrupa: sem campo nem coluna de comportamento, sem texto de cobrança, sem
 *    sugestão do Uso; o produto novo sem Uso é Material;
 *  - D4 (C16): tabela de preço sem o "Tipo" na tela; a API não exige; nova grava o padrão da coluna (Personalizada);
 *  - D5 (C17): WhatsApp e site do QR vazios usam o celular e o site dos Dados da empresa;
 *  - D12 (F17): o motivo do cancelamento de conta a pagar tem a mesma regra na conta e no lote.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { itemConfig, podeVerItemConfig, secoesVisiveis } from "@/lib/navegacao/configuracoes";
import { montarPermissoes, permissoesTotais, pode, type Permissoes } from "@/lib/permissoes";
import { CADASTROS, padraoAoCriar } from "@/lib/cadastros/registro";
import { contatoDaEmpresaQr, contatoDoQr, QR_CONFIG_PADRAO } from "@/lib/qr-config";
import { lerMotivoCancelamento, MAX_MOTIVO_CANCELAMENTO } from "@/lib/financeiro/motivo-cancelamento";
import { motivoPedidoInvalido } from "@/lib/financeiro/acoes-lote";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (arq: string) => readFileSync(path.join(RAIZ, arq), "utf8");

/* ───────────────────────── D2 ───────────────────────── */

describe("D2: Usuários só para quem gerencia (cartão = exigência da lista na API)", () => {
  const usuarios = itemConfig("usuarios")!;
  const listar = CADASTROS.usuarios.permissoes.listar!;
  const atendeLista = (p: Permissoes, role = "OPERADOR") => listar.some(([m, a]) => pode(p, m, a, role));
  const PERFIS: [string, Permissoes, string][] = [
    ["só visualiza Configurações", montarPermissoes({ configuracoes: ["visualizar"] }), "OPERADOR"],
    ["gerencia Configurações", montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }), "OPERADOR"],
    ["gerencia equipes", montarPermissoes({ equipes: ["visualizar", "gerenciar"], configuracoes: ["visualizar"] }), "OPERADOR"],
    ["sem permissão", montarPermissoes({}), "OPERADOR"],
    ["administrador", permissoesTotais(), "ADMIN"],
  ];

  it("a lista da API exige Configurações › gerenciar, e o cartão exige o mesmo", () => {
    expect(listar).toEqual([["configuracoes", "gerenciar"]]);
    expect([usuarios.modulo, usuarios.acao]).toEqual(["configuracoes", "gerenciar"]);
  });
  it.each(PERFIS)("%s: vê o cartão se e só se a API libera a lista (nenhum caminho para 'Sem permissão')", (_, p, role) => {
    expect(podeVerItemConfig(usuarios, p, role)).toBe(atendeLista(p, role));
  });
  it("quem só visualiza: Empresa e Usuários e acesso continuam (outros cartões) e Usuários não aparece", () => {
    const visiveis = secoesVisiveis(montarPermissoes({ configuracoes: ["visualizar"] }), "OPERADOR");
    expect(visiveis.find((s) => s.id === "empresa")).toBeTruthy();
    const conta = visiveis.find((s) => s.id === "pessoas")!;
    const ids = conta.subgrupos.flatMap((g) => g.itens.map((i) => i.id));
    expect(ids).toContain("perfis");
    expect(ids).not.toContain("usuarios");
  });
});

/* ───────────────────────── D3 ───────────────────────── */

describe("D3: categoria de produto só agrupa", () => {
  const def = CADASTROS["categorias-produto"];
  it("sem o campo e a coluna do comportamento; o cartão e a ajuda não prometem cobrança", () => {
    expect(def.campos.map((c) => c.key)).toEqual(["nome"]);
    expect(def.colunas.map((c) => c.key)).toEqual(["nome", "uso"]);
    expect(itemConfig("categorias-produto")!.dica).not.toMatch(/cobran|venda à parte|incluso/i);
    const tela = fonte("components/cadastros/telas/categorias-produto.tsx");
    expect(tela).not.toMatch(/Define como o produto entra na cobrança|PilulaComportamento/);
    expect(tela).toContain("A cobrança segue o campo Uso de cada produto.");
  });
  it("a API não exige mais o comportamento (a coluna grava o padrão); um valor errado continua recusado", () => {
    expect(def.schemaCriar.safeParse({ nome: "Consumíveis" })).toMatchObject({ success: true, data: { nome: "Consumíveis" } });
    expect((def.schemaCriar.parse({ nome: "Consumíveis" }) as Record<string, unknown>).comportamento).toBeUndefined();
    expect(def.schemaCriar.safeParse({ nome: "X", comportamento: "GRATIS" }).success).toBe(false);
  });
  it("produto: o Uso não tem mais 'Pela categoria'; o novo começa em Material, qualquer que seja a categoria", () => {
    const prod = CADASTROS.produtos;
    const uso = prod.campos.find((c) => c.key === "uso")!;
    expect(uso.opcoes!.map((o) => o.value)).toEqual(["MATERIAL", "PECA"]);
    expect(padraoAoCriar(prod, "uso")).toBe("MATERIAL");
    expect((prod.schemaCriar.parse({ nome: "Compressor", categoriaProdutoId: "cat-pecas" }) as Record<string, unknown>).uso).toBe("MATERIAL");
    // editar sem Uso não muda o gravado
    expect((prod.schemaEditar.parse({ nome: "Compressor" }) as Record<string, unknown>).uso).toBeUndefined();
    expect(prod.campos.find((c) => c.key === "categoriaProdutoId")!.ajuda).toBe("Só agrupa os produtos nas listas, filtros e contagens. Quem decide a cobrança é o campo Uso.");
    expect(fonte("lib/cadastros/especificos.ts")).not.toContain("usoSugeridoPelaCategoria");
  });
  it("os textos do kit e da composição falam do Uso, não da categoria", () => {
    // O kit agora é um formato do produto (Produtos, como no Conta Azul)
    expect(CADASTROS.produtos.campos.find((c) => c.key === "itensKit")).toBeTruthy();
    expect(fonte("lib/estoque/composicao.ts")).toContain("O comportamento de um kit vem do Uso de cada produto dele.");
  });
});

/* ───────────────────────── D4 ───────────────────────── */

describe("D4: tabela de preço sem o Tipo na tela", () => {
  const def = CADASTROS["tabelas-preco"];
  it("sem campo, coluna nem ordem pelo Tipo", () => {
    expect(def.campos.map((c) => c.key)).not.toContain("tipo");
    expect(def.colunas.map((c) => c.key)).not.toContain("tipo");
    expect(def.ordem).toEqual([{ nome: "asc" }]);
    const editor = fonte("components/cadastros/editores/editor-tabela-preco.tsx");
    expect(editor).not.toMatch(/LABELS_TIPO_TABELA_PRECO|setTipo\(item|<FormField label="Tipo"/);
    expect(fonte("components/cadastros/telas/tabelas-preco.tsx")).not.toContain("LABELS_TIPO_TABELA_PRECO");
  });
  it("a API não exige: a nova grava Personalizada (o padrão da coluna); a edição sem o Tipo não mexe no gravado", () => {
    expect((def.schemaCriar.parse({ nome: "Contrato Belma" }) as Record<string, unknown>).tipo).toBe("PERSONALIZADA");
    expect((def.schemaEditar.parse({ nome: "Contrato Belma" }) as Record<string, unknown>).tipo).toBeUndefined();
  });
});

/* ───────────────────────── D5 ───────────────────────── */

describe("D5: WhatsApp e site do QR com os Dados da empresa como padrão", () => {
  const empresa = contatoDaEmpresaQr({ celular: " (11) 98888-7777 ", site: "www.climaexemplo.com.br" });
  it("dados da empresa: celular e site, sem espaços; empresa sem dados = vazio", () => {
    expect(empresa).toEqual({ whatsapp: "(11) 98888-7777", site: "www.climaexemplo.com.br" });
    expect(contatoDaEmpresaQr(null)).toEqual({ whatsapp: "", site: "" });
    expect(contatoDaEmpresaQr({ celular: null, site: null })).toEqual({ whatsapp: "", site: "" });
  });
  it("campo do QR vazio: vale o da empresa (o site ganha https://)", () => {
    expect(contatoDoQr(QR_CONFIG_PADRAO, empresa)).toEqual({ whatsapp: "(11) 98888-7777", site: "https://www.climaexemplo.com.br" });
    expect(contatoDoQr({ whatsappNumero: "   ", linkSite: "" }, empresa).whatsapp).toBe("(11) 98888-7777");
  });
  it("campo do QR preenchido: vale o do QR (editável)", () => {
    expect(contatoDoQr({ whatsappNumero: "(21) 97777-6666", linkSite: "https://qr.exemplo.com" }, empresa))
      .toEqual({ whatsapp: "(21) 97777-6666", site: "https://qr.exemplo.com" });
  });
  it("nada nos dois: sem botão (vazio)", () => {
    expect(contatoDoQr(QR_CONFIG_PADRAO, contatoDaEmpresaQr(null))).toEqual({ whatsapp: "", site: "" });
  });
});

/* ───────────────────────── D12 ───────────────────────── */

describe("D12: motivo do cancelamento da conta a pagar", () => {
  it("a mesma regra do lote: pelo menos 3 letras; até 500", () => {
    expect(lerMotivoCancelamento({ motivo: "  Lançada em duplicidade " })).toEqual({ motivo: "Lançada em duplicidade" });
    expect(lerMotivoCancelamento({ motivo: "ok" }).erro).toBe(motivoPedidoInvalido("cancelar", { motivo: "ok" }));
    expect(lerMotivoCancelamento(null).erro).toBe("Informe o motivo do cancelamento.");
    expect(lerMotivoCancelamento({ motivo: 42 }).erro).toBe("Informe o motivo do cancelamento.");
    expect(lerMotivoCancelamento({ motivo: "x".repeat(MAX_MOTIVO_CANCELAMENTO + 1) }).erro).toBe("O motivo vai até 500 caracteres.");
    expect(lerMotivoCancelamento({ motivo: "x".repeat(MAX_MOTIVO_CANCELAMENTO) }).motivo).toHaveLength(500);
  });
  it("o lote grava o motivo na conta a pagar; a conta e a que se repete mandam o motivo", () => {
    expect(fonte("lib/financeiro/lote-server.ts")).toContain('data: { status: "CANCELADO", motivoCancelamento: p.motivo!.trim() }');
    expect(fonte("components/financeiro/conta-pagar-acoes.tsx")).toContain("JSON.stringify({ motivo: motivo.trim() })");
    // A que se repete tem dois caminhos, e os dois levam o motivo: só esta (pular) e esta e as próximas (encerrar)
    const recorrencia = fonte("components/financeiro/recorrencia-da-conta.tsx");
    expect(recorrencia).toContain("/pular`, { motivo: motivo.trim() }]");
    expect(recorrencia).toContain('acao: "ENCERRAR", contaId: conta.id, motivoCancelamento: motivo.trim()');
  });
  it("o SQL é aditivo e idempotente (coluna nova, sem UPDATE/DELETE)", () => {
    const sql = fonte("prisma/sql/2027-04-10_conta_pagar_motivo_cancelamento.sql").replace(/^--.*$/gm, "");
    expect(sql).toContain('ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "motivo_cancelamento" TEXT;');
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|DROP|ALTER TYPE)\b/i);
    expect(fonte("prisma/schema.prisma")).toContain('motivoCancelamento String?          @map("motivo_cancelamento")');
  });
});
