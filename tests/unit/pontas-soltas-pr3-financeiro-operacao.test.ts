/**
 * Pontas soltas do escritório, PR 3 (lógica e consistência): financeiro e operação, sem banco (dados fictícios).
 *  - F19: os textos da medição dizem o que o sistema faz (cancelar: contrato/orçamento voltam a previsto, as demais
 *    contas são canceladas; o desconto entra no próprio formulário, as retenções na ficha);
 *  - F20: um nome por coisa em contas a receber ("cobrança"; quitada é "Recebido");
 *  - F21: o convite "cole na edição da conta" só aparece em conta a pagar que ainda se edita;
 *  - O13: a ajuda da lista de orçamentos aponta a conversão onde ela está (a página do orçamento);
 *  - O14: a edição do cliente recebe as mesmas conversas de WhatsApp da ficha (mesma conferência).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const ler = (arq: string) => readFileSync(join(process.cwd(), arq), "utf8");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/modulos/servidor", () => ({ temModulo: vi.fn(async () => true) }));
const ficha = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/clientes/ficha-server", () => ({ carregarFichaCliente: vi.fn(async () => ficha.atual) }));
const whats = vi.hoisted(() => ({ conversas: vi.fn(async (..._a: unknown[]) => [] as unknown[]) }));
vi.mock("@/lib/whatsapp/os-server", () => ({ conversasDoCliente: (...a: unknown[]) => whats.conversas(...a) }));
// O histórico do cadastro (Excluir) tem o teste dele em cadastro-unico-pg: aqui não há banco
const exclusao = vi.hoisted(() => ({ atual: new Set<string>() as Set<string> | null }));
vi.mock("@/lib/clientes/exclusao-server", () => ({ clientesExcluiveis: vi.fn(async () => exclusao.atual) }));
const banco = vi.hoisted(() => ({ conta: null as any }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    contaPagar: { findFirst: vi.fn(async () => banco.conta) },
    categoriaFinanceira: { findMany: vi.fn(async () => []) },
    contaPagarAnexo: { findMany: vi.fn(async () => []) },
    // P0 do pagar: a ficha busca a conta padrão (a conta de pagamento que vem marcada no pagamento)
    contaBancaria: { findFirst: vi.fn(async () => null) },
  },
}));

/** Os hrefs de todos os elementos dentro de um nó */
function hrefs(no: ReactNode): string[] {
  if (Array.isArray(no)) return no.flatMap(hrefs);
  if (!isValidElement(no)) return [];
  const props = no.props as Record<string, any>;
  return [...(typeof props.href === "string" ? [props.href] : []), ...hrefs(props.children)];
}
/** O texto (só as strings) dentro de um nó */
function texto(no: ReactNode): string {
  if (typeof no === "string" || typeof no === "number") return String(no);
  if (Array.isArray(no)) return no.map(texto).join("");
  if (!isValidElement(no)) return "";
  return texto((no.props as any).children);
}

beforeEach(() => {
  sessao.atual = { user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } };
  whats.conversas.mockReset();
  whats.conversas.mockImplementation(async () => []);
});

describe("F19: os textos da medição dizem o que o sistema faz", () => {
  it("cancelar: a conta de contrato ou de orçamento volta a previsto; as demais (medição manual) são canceladas", () => {
    const acoes = ler("components/medicao/medicao-acoes.tsx");
    expect(acoes).toContain("A conta a receber de contrato ou de orçamento volta a previsto; as demais contas geradas são canceladas.");
    expect(acoes).not.toContain("As contas a receber geradas voltam a previsto");
    // e é o que o servidor faz: contrato e orçamento (com saldo) voltam a PREVISTO; sem contrato nem orçamento, CANCELADO
    const servidor = ler("lib/financeiro-server.ts");
    const desfazer = servidor.slice(servidor.indexOf("async function desfazerContasDaMedicaoSemTrava"));
    expect(desfazer).toMatch(/if \(c\.contratoId\)[\s\S]*status: "PREVISTO"[\s\S]*else if \(c\.orcamentoId\)[\s\S]*\} else \{[\s\S]*status: "CANCELADO"/);
  });

  it("nova medição: o desconto entra no formulário (nos totais); as retenções, na ficha", () => {
    const form = ler("components/medicao/medicao-form.tsx");
    const ajuda = form.match(/^const AJUDA_NOVA = "(.*)";$/m)![1];
    expect(ajuda).toContain("o desconto entra aqui, e as retenções, depois, na ficha.");
    expect(ajuda).not.toContain("O desconto e as retenções entram depois");
    // o formulário tem mesmo os campos de desconto
    expect(form).toContain('<FormField label="Desconto (R$)">');
    expect(form).toContain('<FormField label="Desconto (%)">');
  });
});

describe("F20: um nome por coisa em contas a receber", () => {
  it("quitada é \"Recebido\" (como o card \"Recebidos\" e o \"Recebido em parte\"); a conta a pagar segue \"Pago\"", async () => {
    const { statusVisualReceber, statusVisualPagar } = await import("@/lib/financeiro-status");
    expect(statusVisualReceber("RECEBIDO", "2026-11-10T00:00:00Z")).toMatchObject({ chave: "PAGO", label: "Recebido" });
    expect(statusVisualPagar("PAGO_TOTAL", "2026-11-10T00:00:00Z")).toMatchObject({ chave: "PAGO", label: "Pago" });
    // Os chips de situação: desde o PR 8 os rótulos moram em lib/financeiro/lista-receber (a tela, o PDF e a impressão)
    const { ROTULO_SITUACAO_FILTRO } = await import("@/lib/financeiro/lista-receber");
    expect(ROTULO_SITUACAO_FILTRO.PAGO).toBe("Recebido");
    const view = ler("components/financeiro/contas-receber-view.tsx");
    expect(view).toContain("ROTULO_SITUACAO_FILTRO[s]");
    expect(view).not.toContain('PAGO: "Pago"');
  });

  it("a coisa é \"conta a receber\" (FIN-01): gaveta e lista; o botão e a página nova dizem \"Nova receita\", como no Conta Azul", () => {
    const view = ler("components/financeiro/contas-receber-view.tsx");
    // Contas a receber segue o Conta Azul (Edione, 09/12): o botão abre direto a receita diversa (pergunta 9)
    // Nova receita ▾ igual ao do Conta Azul (pergunta 9 corrigida, 09/12 23:25): o menu é o BotaoNovaReceita
    expect(view).toContain("{podeCobrar && <BotaoNovaReceita />}");
    // FIN-04: o botão de criar é o primário, como em Contas a pagar (verde é só para pago)
    expect(view).not.toContain("bg-success-500 hover:bg-success-600 text-white");
    // fora o botão (BotaoNovaReceita, com o menu), nenhum texto da lista diz "receita" (o "RECEITA" entre aspas é o
    // tipo da categoria no filtro, do plano de categorias: código, não texto da tela)
    expect(view.replace(/BotaoNovaReceita|botao-nova-receita/g, "").replace(/"RECEITA"/g, "")).not.toMatch(/receitas?/i);
    expect(view).toContain('unidade={["conta", "contas"]}');
    const nova = ler("app/(dashboard)/financeiro/contas-receber/nova/page.tsx");
    expect(nova).toContain('titulo="Nova receita"');
    // PR 6: a gaveta é a "Detalhes da receita" do Conta Azul; o número da conta vai logo no topo dela. PR A: o painel
    // do detalhe (o título vem de lib/financeiro/detalhe-lancamento, o número vai ao lado do título)
    const painel = ler("components/financeiro/detalhe/detalhe-conta-receber.tsx");
    expect(ler("lib/financeiro/detalhe-lancamento.ts")).toContain('titulo: "Detalhes da receita"');
    expect(painel).toContain('tituloDoDetalhe("receita", d)');
    expect(painel).toContain("data-detalhe-numero");
  });
});

describe("F21: \"cole na edição da conta\" só em conta a pagar aberta", () => {
  const CONTA = {
    id: "cp1", empresaId: "e1", numero: "CP-0101", descricao: "Gás R-410A", fornecedor: "Distribuidora Fictícia",
    valorTotal: 800, valorPago: 0, saldoRestante: 800, status: "PENDENTE", dataVencimento: new Date("2026-12-20T00:00:00Z"),
    linhaDigitavel: null, codigoBarrasBoleto: null, pagamentos: [], pedidoCompra: null, notaCompra: null, centroCusto: null,
    projeto: null, fornecedorCadastro: null, recorrencia: null, tecnico: null, categoria: null, observacao: null, criadoEm: new Date("2026-12-01T00:00:00Z"),
    // P3: a ficha lê as linhas do rateio junto (sem rateio, lista vazia)
    rateios: [],
  };
  // FIN-35: sem boleto não há mais card; o convite virou "Adicionar boleto" no ⋮ das ações (semBoleto).
  // PR C: a ficha virou o painel do detalhe; o servidor manda naoEditar (motivoNaoEditarContaPagar) e o painel
  // monta as ações com acoesDoDetalhePagar
  async function ficha(status: string, valorPago = 0) {
    const { motivoNaoEditarContaPagar } = await import("@/lib/cadastros/regras-arquivar");
    const { acoesDoDetalhePagar } = await import("@/components/financeiro/detalhe/detalhe-conta-pagar");
    const conta = { ...CONTA, status, valorPago, saldoRestante: 800 - valorPago };
    const d = { ...conta, saldo: conta.saldoRestante, fornecedor: { nome: conta.fornecedor }, naoEditar: motivoNaoEditarContaPagar(conta as never) };
    return { semBoleto: acoesDoDetalhePagar(d as never).semBoleto };
  }

  it("em aberto (ou paga em parte): as ações oferecem Adicionar boleto", async () => {
    for (const [status, pago] of [["PENDENTE", 0], ["PAGO_PARCIAL", 300], ["VENCIDO", 0]] as const) {
      expect((await ficha(status, pago)).semBoleto, status).toBe(true);
    }
  });

  it("paga ou cancelada (a edição volta para o detalhe): sem Adicionar boleto", async () => {
    for (const [status, pago] of [["PAGO_TOTAL", 800], ["CANCELADO", 0]] as const) {
      expect((await ficha(status, pago)).semBoleto, status).toBe(false);
    }
  });

  it("o detalhe usa a MESMA regra da edição (motivoNaoEditarContaPagar)", () => {
    expect(ler("lib/financeiro/conta-pagar-detalhe-server.ts")).toContain("naoEditar: motivoNaoEditarContaPagar(c)");
    expect(ler("components/financeiro/detalhe/detalhe-conta-pagar.tsx")).toContain("semBoleto: !d.linhaDigitavel && !d.naoEditar");
    // PR E: a página e o Editar empilhado leem a MESMA função, que recusa a conta cancelada e abre a paga só com a classificação
    expect(ler("lib/financeiro/conta-pagar-editar-server.ts")).toContain("const fechada = motivoNaoAbrirEditarPagar(conta);");
    expect(ler("app/(dashboard)/financeiro/contas-pagar/[id]/editar/page.tsx")).toContain("dadosDoEditarPagar(u.empresaId, id, u)");
  });
});

describe("O13: a ajuda da lista de orçamentos", () => {
  it("aponta a conversão onde ela está: na página do orçamento (Gerar OS, Gerar contrato)", () => {
    const ajuda = ler("app/(dashboard)/orcamentos/page.tsx").match(/^const AJUDA = "(.*)";$/m)![1];
    expect(ajuda).not.toContain("pelas ações da linha");
    // CO-10: o orçamento comum vira contrato em "Gerar contrato"; "Converter em contrato" é só da proposta de contrato
    expect(ajuda).toContain("Aprovado vira OS ou contrato em Gerar OS ou Gerar contrato.");
    expect(ajuda).not.toContain("Converter em contrato");
    // os botões existem com esses nomes na página do orçamento, e não nas ações da linha
    expect(ler("components/orcamento/gerar-os.tsx")).toContain("Gerar OS");
    expect(ler("components/orcamento/gerar-contrato.tsx")).toContain("Gerar contrato");
    const linha = ler("components/orcamento/acoes-linha-orcamento.tsx");
    expect(linha).not.toMatch(/Gerar OS|Converter em/);
  });
});

describe("O14: a aba Atendimento da edição do cliente traz as conversas do WhatsApp da ficha", () => {
  const CONVERSAS = [{ id: "w1", titulo: "Maria (Recepção)", situacao: "ABERTA", ultimaMensagemEm: "2026-12-04T13:00:00.000Z", previa: "Bom dia" }];
  const args = { params: Promise.resolve({ id: "c1" }), searchParams: Promise.resolve({}) };
  const propsDe = (el: any): any => (el.props.initialData ? el.props : propsDe(el.props.children)); // a edição está dentro da tela cheia e do aviso de sair

  beforeEach(() => {
    ficha.atual = { dados: { id: "c1" }, valorEmAtraso: 0, totalProximos30Dias: 0, perdas12m: { quantidade: 0, valor: 0 }, satisfacao: null };
  });

  it("ficha e edição: a mesma busca (quem, empresa, cliente) e as mesmas conversas", async () => {
    whats.conversas.mockImplementation(async () => CONVERSAS);
    const ficha$ = (await import("@/app/(dashboard)/clientes/[id]/page")).default;
    const editar$ = (await import("@/app/(dashboard)/clientes/[id]/editar/page")).default;
    const naFicha = propsDe(await ficha$(args)).conversasWhatsapp;
    const naEdicao = propsDe(await editar$(args)).conversasWhatsapp;
    expect(naEdicao).toEqual(CONVERSAS);
    expect(naEdicao).toEqual(naFicha);
    expect(whats.conversas).toHaveBeenCalledTimes(2);
    expect(whats.conversas.mock.calls[1]).toEqual(whats.conversas.mock.calls[0]);
    expect(whats.conversas.mock.calls[1].slice(1)).toEqual(["e1", "c1"]);
  });

  it("Excluir na ficha: com histórico não aparece, sem histórico aparece, e sem resposta da consulta confere no clique", async () => {
    whats.conversas.mockImplementation(async () => []);
    const ficha$ = (await import("@/app/(dashboard)/clientes/[id]/page")).default;
    const excluivel = async (r: Set<string> | null) => { exclusao.atual = r; return propsDe(await ficha$(args)).excluivel; };
    expect(await excluivel(new Set())).toBe(false);
    expect(await excluivel(new Set(["c1"]))).toBe(true);
    expect(await excluivel(null)).toBe("conferir");
    exclusao.atual = new Set();
  });

  it("sem o módulo ou sem permissão do atendimento (a conferência devolve vazio): a edição também não mostra nada", async () => {
    sessao.atual = { user: { id: "u2", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ clientes: ["visualizar", "editar"] }) } };
    whats.conversas.mockImplementation(async () => []);
    const editar$ = (await import("@/app/(dashboard)/clientes/[id]/editar/page")).default;
    expect(propsDe(await editar$(args)).conversasWhatsapp).toEqual([]);
  });

  it("a busca falhou: a edição abre do mesmo jeito, sem as conversas (como a ficha)", async () => {
    whats.conversas.mockImplementation(async () => { throw new Error("fora do ar"); });
    const editar$ = (await import("@/app/(dashboard)/clientes/[id]/editar/page")).default;
    expect(propsDe(await editar$(args)).conversasWhatsapp).toEqual([]);
  });

  it("a conferência de módulo e de permissão é a de conversasDoCliente (não é refeita na página)", () => {
    const os = ler("lib/whatsapp/os-server.ts");
    const fn = os.slice(os.indexOf("export async function conversasDoCliente"));
    expect(fn).toMatch(/if \(!\(await temModulo\(empresaId, "whatsapp"\)\)\) return \[\];/);
    expect(fn).toMatch(/if \(!papel\.atender && !papel\.verTodas\) return \[\];/);
    for (const arq of ["app/(dashboard)/clientes/[id]/page.tsx", "app/(dashboard)/clientes/[id]/editar/page.tsx"]) {
      expect(ler(arq), arq).toContain("conversasDoCliente(u, u.empresaId, id).catch(() => [])");
    }
  });
});
