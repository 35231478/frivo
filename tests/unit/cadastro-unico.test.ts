/** Cadastro único com perfis (Frente F, item 5) — regras puras: perfis, selos, filtro, permissão e avisos. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { abriuLimpa, comNavegacao, filtroDeHoje, lembrado } from "@/lib/listagem/filtros-lembrados";
import { abaPerfil, abasVisiveis, NAVEGACAO_CLIENTES, abaTemFornecedoresAvulsos, avisoDoPerfil, etiquetasDe, hrefFornecedorAvulso, hrefNovoCadastro, PERFIS, perfisDoCliente, perfisDoFornecedor, podePerfilFornecedor, podeVerFornecedores, whereClientesDaAba } from "@/lib/clientes/perfis";
import { erroDocumentoCliente } from "@/lib/clientes/documento-server";
import { secoesDaFicha } from "@/lib/clientes/ficha";

describe("etiquetas do cadastro (tela única, 22/12: só Cliente e Fornecedor)", () => {
  it("Cliente pela coluna (todo cadastro atual é Cliente); Fornecedor pelo fornecedor ligado com a etiqueta", () => {
    expect(perfisDoCliente({})).toEqual({ cliente: true, fornecedor: false });
    expect(perfisDoCliente({ perfilCliente: false, fornecedor: { perfilFornecedor: true } })).toEqual({ cliente: false, fornecedor: true });
    // desmarcar Fornecedor mantém a ligação: a etiqueta sai, o fornecedor e as contas continuam
    expect(perfisDoCliente({ fornecedor: { perfilFornecedor: false } })).toEqual({ cliente: true, fornecedor: false });
    expect(perfisDoFornecedor({})).toEqual({ cliente: false, fornecedor: true });
    expect(etiquetasDe({ cliente: true, fornecedor: true })).toEqual(["Cliente", "Fornecedor"]);
    expect(PERFIS.map((p) => p.rotulo)).toEqual(["Cliente", "Fornecedor"]);
  });

  it("abas: Clientes por padrão; Todos e Fornecedores para quem vê os dois; o ?perfil=fornecedor antigo vale", () => {
    const ambos = { clientes: true, fornecedores: true };
    expect([abaPerfil(null, ambos), abaPerfil("x", ambos), abaPerfil("todos", ambos), abaPerfil("fornecedores", ambos), abaPerfil("fornecedor", ambos)])
      .toEqual(["clientes", "clientes", "todos", "fornecedores", "fornecedores"]);
    expect(abasVisiveis(ambos)).toEqual(["todos", "clientes", "fornecedores"]);
  });

  it("permissão: quem não vê fornecedores não passa a ver por causa da tela única", () => {
    const soClientes = { clientes: true, fornecedores: false };
    expect(abaPerfil("fornecedores", soClientes)).toBe("clientes");
    expect(abaPerfil("todos", soClientes)).toBe("clientes");
    expect(abasVisiveis(soClientes)).toEqual(["clientes"]);
    expect(whereClientesDaAba("todos", soClientes)).toEqual({ perfilCliente: { not: false } });
    expect(abaTemFornecedoresAvulsos("todos", soClientes)).toBe(false);
    const soFornecedores = { clientes: false, fornecedores: true };
    expect(abaPerfil(null, soFornecedores)).toBe("fornecedores");
    expect(abasVisiveis(soFornecedores)).toEqual(["fornecedores"]);
    expect(podeVerFornecedores((m, a) => m === "compras" && a === "visualizar")).toBe(true);
    expect(podeVerFornecedores((m) => m === "clientes")).toBe(false);
  });

  it("recorte de cada aba", () => {
    const ambos = { clientes: true, fornecedores: true };
    const comFornecedor = { fornecedor: { is: { perfilFornecedor: true } } };
    expect(whereClientesDaAba("clientes", ambos)).toEqual({ perfilCliente: { not: false } });
    expect(whereClientesDaAba("fornecedores", ambos)).toEqual(comFornecedor);
    expect(whereClientesDaAba("todos", ambos)).toEqual({ OR: [{ perfilCliente: { not: false } }, comFornecedor] });
    expect([abaTemFornecedoresAvulsos("clientes", ambos), abaTemFornecedoresAvulsos("todos", ambos), abaTemFornecedoresAvulsos("fornecedores", ambos)]).toEqual([false, true, true]);
    expect(hrefNovoCadastro("fornecedores")).toBe("/clientes/novo?perfil=fornecedor");
    expect(hrefNovoCadastro("clientes")).toBe("/clientes/novo");
    expect(hrefFornecedorAvulso("f1")).toBe("/clientes/fornecedor/f1");
  });

  it("perfil Fornecedor: só quem grava fornecedores", () => {
    expect(podePerfilFornecedor((m, a) => m === "financeiro" && a === "fluxoCaixa")).toBe(true);
    expect(podePerfilFornecedor((m, a) => m === "configuracoes" && a === "gerenciar")).toBe(true);
    expect(podePerfilFornecedor((m) => m === "clientes")).toBe(false);
  });

  it("avisos depois de salvar", () => {
    expect(avisoDoPerfil({ acao: "ligado-existente", fornecedorId: "f", nome: "Peças X" })).toBe("Já havia o fornecedor Peças X com este CPF/CNPJ: o cadastro foi ligado a ele, sem criar outro.");
    expect(avisoDoPerfil({ acao: "nada" })).toBeNull();
  });
});

describe("tipo Estrangeira", () => {
  it("documento livre (só o tamanho); CPF e CNPJ continuam conferidos", () => {
    expect(erroDocumentoCliente("ESTRANGEIRA", "PY-123")).toBeNull();
    expect(erroDocumentoCliente("ESTRANGEIRA", " a ")).toBe("Informe o documento do cadastro estrangeiro.");
    expect(erroDocumentoCliente("JURIDICA", "11.111.111/1111-11")).toBe("CNPJ inválido: confira os 14 dígitos.");
  });

  it("a ficha mostra o tipo, as etiquetas, o documento como foi digitado e o país", () => {
    const id = secoesDaFicha({ tipoPessoa: "ESTRANGEIRA", nome: "Importadora Sur", cpfCnpj: "PY-80012345", pais: "Paraguai", fornecedor: { id: "f", perfilFornecedor: true } })[0];
    expect(id.linhas).toEqual(expect.arrayContaining([
      { rotulo: "Tipo", valor: "Estrangeira" }, { rotulo: "Etiquetas", valor: "Cliente, Fornecedor" },
      { rotulo: "Documento", valor: "PY-80012345" }, { rotulo: "País", valor: "Paraguai" },
    ]));
  });
});

describe("a aba da lista não é lembrada (o menu Clientes abre sempre em Clientes)", () => {
  it("perfil é navegação: não é gravado, não impede restaurar o filtro e não volta sozinho", () => {
    const hoje = "2026-12-22";
    const guardado = lembrado("perfil=fornecedores&ativo=sim", hoje, NAVEGACAO_CLIENTES);
    // o que fica no navegador é só o filtro
    expect(filtroDeHoje(guardado, hoje)).toBe("ativo=sim");
    // /clientes (menu Clientes): abre limpa e restaura só o filtro, sem a aba Fornecedores
    expect(abriuLimpa("", NAVEGACAO_CLIENTES)).toBe(true);
    expect(comNavegacao(filtroDeHoje(guardado, hoje)!, "", NAVEGACAO_CLIENTES)).toBe("ativo=sim");
    // /clientes?perfil=fornecedores (menu Fornecedores): continua na aba pedida
    expect(abriuLimpa("perfil=fornecedores", NAVEGACAO_CLIENTES)).toBe(true);
    expect(new URLSearchParams(comNavegacao("ativo=sim", "perfil=fornecedores", NAVEGACAO_CLIENTES)).get("perfil")).toBe("fornecedores");
  });

  it("a lista passa a navegação para a ListaUrl", () => {
    expect(readFileSync("app/(dashboard)/clientes/page.tsx", "utf8")).toContain("navegacao={NAVEGACAO_CLIENTES}");
  });
});

// Tela única, ajustes de 22/12 (decisões do Edione)
describe("tela única: Mais opções do cadastro aberto, nome no menu e aviso da despesa para quem é só Cliente", () => {
  const ler = (f: string) => readFileSync(f, "utf8");
  it("Excluir sai da linha e fica em Mais opções, só sem histórico e com Clientes › Excluir", () => {
    const mais = ler("components/clientes/mais-acoes-cliente.tsx");
    expect(mais).toContain('const podeExcluir = !!excluivel && pode("clientes", "excluir");');
    expect(mais).toContain("<InativarRegistro");
    // a folha do cadastro, não a tela com abas e botões
    expect(mais).toContain("href={`/clientes/${id}/ficha`}");
    const ficha = ler("app/(dashboard)/clientes/[id]/page.tsx");
    expect(ficha).toContain('pode(u.permissoes, "clientes", "excluir", u.role) ? clientesExcluiveis(u.empresaId, [id])');
    expect(ler("components/forms/cliente-form.tsx")).toContain("<MaisAcoesCliente");
  });
  it("o menu e o caminho do topo dizem Clientes e fornecedores", () => {
    expect(ler("components/layout/sidebar.tsx")).toContain('{ href: "/clientes", icone: Users, label: "Clientes e fornecedores" }');
    expect(ler("components/layout/header.tsx")).toContain('clientes: "Clientes e fornecedores",');
  });
  it("Nova despesa: quem é só Cliente aparece no campo de fornecedor com o tipo e o aviso sai ao escolher (fase 2)", async () => {
    const { contraparteDaDespesa, valorDoCadastroCliente } = await import("@/lib/financeiro/lancamento");
    expect(contraparteDaDespesa(valorDoCadastroCliente("c9"))).toEqual({ fornecedorId: null, tecnicoId: null, cadastroClienteId: "c9" });
    expect(contraparteDaDespesa("f1")).toEqual({ fornecedorId: "f1", tecnicoId: null });
    // Fase 2 (22/12): o aviso deixou de ser uma pergunta no Salvar; sai ao escolher, no campo único, igual em toda tela
    const { avisoMarcarTipo } = await import("@/lib/clientes/escolha");
    expect(avisoMarcarTipo("Padaria", "fornecedor")).toEqual({
      titulo: "Padaria é só Cliente",
      mensagem: "Ao salvar, Padaria ganha também a etiqueta Fornecedor (fica no Histórico).",
      confirmarTexto: "Escolher e marcar Fornecedor",
    });
    const form = ler("components/financeiro/lancamento/form-lancamento.tsx");
    expect(form).toContain('<CampoCadastro papel="fornecedor"');
    expect(form).not.toContain("Outros cadastros (só Cliente)");
    const campo = ler("components/cadastros/campo-cadastro.tsx");
    expect(campo).toContain("confirmar(avisoMarcarTipo(rotuloDe(o), papel))");
  });
});

// Retorno do Edione (22/12): Cliente e Fornecedor discretos
describe("tela única discreta: coluna Tipo em texto e duas caixas pequenas no formulário", () => {
  const ler = (f: string) => readFileSync(f, "utf8");
  it("o texto do Tipo diz só o que vale", async () => {
    const { textoDoTipo } = await import("@/lib/clientes/perfis");
    expect(textoDoTipo({ cliente: true, fornecedor: false })).toBe("Cliente");
    expect(textoDoTipo({ cliente: false, fornecedor: true })).toBe("Fornecedor");
    expect(textoDoTipo({ cliente: true, fornecedor: true })).toBe("Cliente e fornecedor");
  });
  it("lista: coluna Tipo estreita, texto simples (sem chip, ícone nem '+ Cliente'); no celular, cinza abaixo do nome", () => {
    const pagina = ler("app/(dashboard)/clientes/page.tsx");
    expect(pagina).toContain('{ id: "perfis", titulo: "Tipo", largura: 150, classe: "truncate" }');
    expect(pagina).not.toContain("EtiquetasPerfil");
    expect(pagina).toContain('perfis: <span className={PLANILHA.apagado} data-tipo-cadastro>{textoDoTipo(l.perfis)}</span>');
    // No cartão do celular, o tipo só quando a aba não o diz: em Todos, e em quem é os dois
    expect(pagina).toContain('(aba === "todos" || (perfis.cliente && perfis.fornecedor) ? textoDoTipo(perfis) : null)');
    expect(pagina).toContain("<DadosDoCartao itens={[tipoNoCartao(l.perfis), formatarCpfCnpj(c.cpfCnpj)");
    expect(pagina).toContain("tipo={tipoNoCartao(l.perfis)}");
    // O só fornecedor tem o mesmo menu Ações dos outros
    expect(pagina).toContain("<AcoesComBotao><ClienteAcoes id={f.id} nome={f.nome} ativo={f.ativo} avulso /></AcoesComBotao>");
    // Vários de uma vez: em Mais opções da seleção
    const lote = ler("components/clientes/etiquetas-perfil.tsx");
    expect(lote).toContain('<MenuAcoes rotulo="Mais opções"');
    expect(lote).toContain("`Desmarcar ${o.rotulo}`");
    expect(lote).not.toContain("export function EtiquetasPerfil");
  });
  it("formulário: duas caixas pequenas do sistema, na linha de Tipo de pessoa e CPF/CNPJ, sem pílula", () => {
    const form = ler("components/forms/cliente-form.tsx");
    const linha = form.slice(form.indexOf("data-linha-identificacao"), form.indexOf("{achado && <AvisoCadastroAchado"));
    expect(linha).toContain('label="Tipo de pessoa"');
    expect(linha).toContain('name="cpfCnpj"');
    expect(linha).toContain("data-perfis-cadastro");
    expect(linha).toContain('className="w-4 h-4 shrink-0 accent-acento cursor-pointer disabled:cursor-not-allowed"');
    expect(linha).not.toContain("rounded-full");
    expect(linha).not.toContain("sr-only");
    expect(form).toContain('lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.3fr)_minmax(0,0.9fr)]');
  });
});
