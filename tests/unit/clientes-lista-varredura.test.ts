/**
 * Varredura do operacional, lista de clientes (anotações do Edione, CLI-09 e CLI-10): as regras puras e o que a tela
 * mostra. O comportamento com banco está em clientes-lista-varredura-pg.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { telefoneDaLista } from "@/lib/clientes/lista";
import { whereClientes } from "@/lib/listas/filtros";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");

describe("telefone da lista", () => {
  it("o WhatsApp do contato abre o WhatsApp, mesmo com telefone", () => {
    expect(telefoneDaLista({ nome: "Rita", telefone: "1133334444", whatsapp: "11987654321" }, {}))
      .toEqual({ texto: "(11) 98765-4321", href: "https://wa.me/5511987654321", whatsapp: true, contato: "Rita" });
  });
  it("celular abre o WhatsApp; fixo abre a ligação", () => {
    expect(telefoneDaLista({ telefone: "(11) 91234-5678" }, {})?.href).toBe("https://wa.me/5511912345678");
    expect(telefoneDaLista({ telefone: "(11) 3333-4444" }, {})).toMatchObject({ href: "tel:1133334444", whatsapp: false, texto: "(11) 3333-4444" });
  });
  it("sem número no contato, vale o do cliente (celular antes do telefone); sem nenhum, nada", () => {
    expect(telefoneDaLista({ nome: "Sem número" }, { telefone: "1133334444", celular: "11912345678" })).toMatchObject({ whatsapp: true, contato: null });
    expect(telefoneDaLista(undefined, { telefone: "1133334444" })).toMatchObject({ href: "tel:1133334444" });
    expect(telefoneDaLista(null, {})).toBeNull();
    expect(telefoneDaLista({ telefone: "123" }, {})).toBeNull();
  });
});

describe("filtro da lista de clientes", () => {
  it("padrão: só os ativos; \"Mostrar inativos\": só os inativos", () => {
    // e a aba (tela única, lib/clientes/perfis): Clientes por padrão, com a etiqueta Cliente
    expect(whereClientes("e1", {}).where).toEqual({ empresaId: "e1", ativo: true, AND: [{ perfilCliente: { not: false } }] });
    expect(whereClientes("e1", { inativos: "1" }).where).toEqual({ empresaId: "e1", ativo: false, AND: [{ perfilCliente: { not: false } }] });
    expect(whereClientes("e1", { perfil: "todos" }).where.AND).toEqual([{ OR: [{ perfilCliente: { not: false } }, { fornecedor: { is: { perfilFornecedor: true } } }] }]);
  });
  it("\"Só inadimplentes\" vai para o banco (parcela vencida em aberto)", () => {
    const w = whereClientes("e1", { inadimplentes: "1" }).where;
    expect(w.contasReceber.some.status.in).toEqual(["PREVISTO", "A_RECEBER", "ATRASADO"]);
    expect(w.contasReceber.some.dataVencimento.lt).toBeInstanceOf(Date);
  });
  it("o ?status= dos links antigos continua valendo; valor inventado é ignorado", () => {
    expect(whereClientes("e1", { status: "SEM_HISTORICO" }).where.contasReceber).toEqual({ none: {} });
    expect(whereClientes("e1", { status: "ADIMPLENTE" }).where.contasReceber.none).toBeTruthy();
    expect(whereClientes("e1", { status: "QUALQUER" }).where).not.toHaveProperty("contasReceber");
  });
  it("filtros.ts não puxa o banco (é usado por telas no navegador)", () => {
    expect(fonte("lib/listas/filtros.ts")).not.toMatch(/from "@\/lib\/prisma"|from "@\/lib\/status-financeiro"/);
    expect(fonte("lib/clientes/status-financeiro-regra.ts")).not.toMatch(/prisma/);
  });
});

describe("tela da lista de clientes", () => {
  const pagina = fonte("app/(dashboard)/clientes/page.tsx");
  it("sem a coluna e o filtro de status financeiro; com \"Só inadimplentes\" e o aviso ao lado do nome", () => {
    expect(pagina).not.toContain('titulo: "Status financeiro"');
    expect(pagina).not.toContain('param="status"');
    // Cadastros iguais ao Field: o filtro foi para a gaveta "Filtros" (components/clientes/topo-lista-clientes.tsx)
    expect(fs.readFileSync(path.resolve(process.cwd(), "components/clientes/topo-lista-clientes.tsx"), "utf8")).toContain('opcao("inadimplentes", "1", "Só inadimplentes');
    expect(pagina).toContain("<SeloInadimplente />");
    // Nada de ler todos os clientes para filtrar em memória: só id e nomes, e só para ordenar (pelo nome exibido, VO-04,
    // ou pelas colunas de visita); as linhas inteiras vêm só para a página
    // Tela única (22/12): com os cadastros só de fornecedor na aba, a junção também só lê id e nomes
    // 23/12: a ordem por documento, e-mail, telefone e situação lê também o valor da coluna (clientes e fornecedores juntos)
    expect(pagina.match(/prisma\.cliente\.findMany\(\{ where, select:/g)?.length ?? 0).toBe(2);
    expect(pagina).toContain("prisma.cliente.findMany({ where, select: { id: true, nome: true, nomeFantasia: true }");
    expect(pagina).toMatch(/if \(total && \(porNome \|\| ehOrdemDeVisita\(ordem\.campo\) \|\| comAvulsos\)\) \{/);
    // Abertura em duas ondas (docs/performance-abertura-telas.md): o que depende só da página sai numa leitura só
    // Tela única (22/12): o "Excluir" saiu da linha (vai em Mais ações do cadastro aberto): a lista não calcula mais
    expect(pagina).toMatch(/const \[visitas, statusFinanceiroMap, satisfacao\] = await Promise\.all\(\[/);
    expect(pagina).not.toContain("clientesExcluiveis");
  });
  it("Locais (só os ativos), Telefone, CPF/CNPJ com copiar e OS com link", () => {
    expect(pagina).toContain('{ id: "unidades", titulo: "Locais"');
    expect(pagina).toContain("unidades: { where: { ativo: true } }");
    expect(pagina).toContain('{ id: "telefone", titulo: "Telefone"');
    expect(pagina).toContain("<CopiarDocumento");
    expect(pagina).toContain("href={hrefOsDoCliente(c.id)}");
  });
  it("lista vazia com \"Novo cliente\" (CLI-10)", () => {
    expect(pagina).toContain("data-vazio-novo-cliente");
  });
  // Tela única (22/12, decisão do Edione): na linha fica só Editar; a visualização rápida saiu da linha (o componente fica)
  it("a linha tem só Editar; a visualização rápida continua pronta para outro lugar", () => {
    expect(fonte("components/clientes/cliente-acoes.tsx")).not.toContain("<VisualizacaoRapidaCliente");
    const rapida = fonte("components/clientes/visualizacao-rapida.tsx");
    expect(rapida).toContain("/api/clientes/${id}/resumo");
    expect(rapida).toContain("Abrir ficha");
  });
});
