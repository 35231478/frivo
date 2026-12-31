/**
 * Leva 8A — Financeiro (pagar e receber): guardas de FONTE.
 *
 * O que não pode voltar com um "refactor distraído":
 *  - o que mexe em dinheiro (registrar pagamento, editar, cancelar, criar conta, criar cobrança) só
 *    aparece para quem tem a permissão — na ficha, no ⋮ da lista e na própria rota da tela;
 *  - quando o servidor recusa, a tela NÃO muda: o cancelamento lê a resposta antes de atualizar;
 *  - toda gravação confirma por toast; o erro de validação fica na tela;
 *  - ⓘ no título das telas desta leva, e nenhuma instrução solta em parágrafo;
 *  - conta é razão: nenhuma tela ou rota apaga conta ou pagamento — cancelar deixa a conta no
 *    histórico, e o que foi pago continua registrado;
 *  - os seletores de fornecedor, categoria e centro de custo criam e editam no contexto.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

// PR C: a ficha virou o painel "Detalhes da despesa" (a página [id] só redireciona para a lista com ?conta=)
const FICHA = "components/financeiro/detalhe/detalhe-conta-pagar.tsx";
const EDITAR = "app/(dashboard)/financeiro/contas-pagar/[id]/editar/page.tsx";
const NOVA = "app/(dashboard)/financeiro/contas-pagar/nova/page.tsx";
const COBRANCA = "app/(dashboard)/financeiro/contas-receber/nova/page.tsx";
// O fluxo de caixa virou o diário do Conta Azul no F4 (sem o ⓘ da tela antiga; o ⓘ fica na coluna Saldo final)
// O Painel financeiro virou a Visão geral do Conta Azul (18/12): sem o ⓘ da tela antiga; cada número abre a lista
const TELAS = [EDITAR, NOVA, COBRANCA];

const ACOES = "components/financeiro/conta-pagar-acoes.tsx";
// O Editar da despesa é o formulário comum (P9): os encaixes do Editar ficam em editar-despesa.tsx
const FORM = "components/financeiro/lancamento/editar-despesa.tsx";
const COBRANCA_FORM = "components/financeiro/lancamento/form-lancamento.tsx";

const ROTA_CONTAS = "app/api/contas-pagar/route.ts";
const ROTA_CONTA = "app/api/contas-pagar/[id]/route.ts";
const ROTA_PAGAMENTOS = "app/api/contas-pagar/[id]/pagamentos/route.ts";
const ROTA_RECEBER = "app/api/contas-receber/route.ts";

describe("o ⓘ e o vocabulário", () => {
  it("as telas explicam no ⓘ, não em parágrafo de instrução", () => {
    for (const arq of TELAS) {
      const src = ler(arq);
      expect(src, arq).toMatch(/^const AJUDA =/m);
      // (a Nova despesa passa o cabeçalho para dentro do formulário: `cabecalho={{ …, dica: AJUDA }}`)
      expect(src, arq).toMatch(/<Dica texto=\{AJUDA\}|dica=\{AJUDA\}|dica: AJUDA\b/);
    }
  });

  it("o ⓘ do valor no painel conta a regra do dinheiro: parcial é aceito e conta não se apaga", () => {
    expect(ler(FICHA)).toContain("dica={AJUDA}");
    const ajuda = ler(FICHA).match(/^const AJUDA = "(.*)";$/m)![1];
    expect(ajuda).toMatch(/parcial/i);
    expect(ajuda).toMatch(/não se apaga/i);
    expect(ajuda).toMatch(/cancel/i);
  });

  it("nenhuma tela desta leva usa emoji nem plural abreviado", () => {
    const abreviado = /(conta|pagamento|parcela|cobrança|fornecedor|boleto)\((s|ns|es|is)\)/i;
    for (const arq of [...TELAS, ACOES, FORM, COBRANCA_FORM]) {
      const src = ler(arq);
      expect(src, arq).not.toMatch(abreviado);
      expect(src, arq).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2700}-\u{27BF}]/u);
    }
  });
});

describe("prioridade 1: o que mexe em dinheiro só aparece para quem pode", () => {
  it("a ficha e o ⋮ da lista escondem pagar, editar e cancelar sem Financeiro › fluxo de caixa", () => {
    const src = ler(ACOES);
    expect(src).toContain('import { usePermissoes } from "@/components/providers/permissoes-provider";');
    expect(src).toContain('const podeMexer = usePermissoes().pode("financeiro", "fluxoCaixa");');
    // PR C: o ⋮ da lista e o Outras ações ▾ do painel saem dos MESMOS itens (useAcoesContaPagar().itens); no painel,
    // pagar é o botão do rodapé. Atrás da permissão: pagar no ⋮ da lista (com `o.comPagar &&` na frente), editar,
    // (P7) marcar/desmarcar como agendado, adicionar boleto, repetir, clonar, reabrir (CE-04)
    // e cancelar; na paga, Editar e Cancelar desligados, com o motivo (CE-06); excluir a parcela cancelada, o
    // lançamento avulso e o parcelado inteiro.
    expect(src.match(/\{podeMexer &&/g) ?? []).toHaveLength(11);
    expect(src).toContain("{o.comPagar && podeMexer && !finalizada && <ItemMenu icone={DollarSign}");
    // o rodapé do painel só mostra Informar pagamento com a mesma permissão (acoes.podeMexer)
    expect(ler(FICHA)).toMatch(/acoes\.podeMexer/);
    // histórico e "ver detalhes" são leitura: continuam para quem só visualiza
    expect(src).toMatch(/<ItemMenu icone=\{Eye\}/);
    expect(src).toMatch(/<ItemMenu icone=\{History\} onClick=\{\(\) => \{ f\(\); abrir\("historico"\); \}\} id="historico">/);
  });

  it("o botão de criar conta na lista também depende da permissão (e não leva a um beco sem saída)", () => {
    const src = ler("components/financeiro/contas-pagar-view.tsx");
    expect(src).toMatch(/\{podeLote && \(\s*<Link href="\/financeiro\/contas-pagar\/nova"/);
    expect(src).toContain("data-nova-conta");
    expect(src).toContain("Nova despesa"); // o nome do Conta Azul (P1), em caixa de frase
  });

  it("criar conta, editar conta e criar cobrança barram na própria rota da tela", () => {
    expect(ler(NOVA)).toContain('if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");');
    expect(ler(EDITAR)).toContain('if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");');
    expect(ler(COBRANCA)).toContain('if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");');
  });

  it("cada rota de dinheiro exige a mesma permissão que a tela", () => {
    for (const [arq, marca] of [
      [ROTA_CONTAS, 'exigirPermissao("financeiro", "fluxoCaixa")'],
      [ROTA_CONTA, 'exigirPermissao("financeiro", "fluxoCaixa")'],
      [ROTA_PAGAMENTOS, 'exigirPermissao("financeiro", "fluxoCaixa")'],
      [ROTA_RECEBER, 'exigirPermissao("financeiro", "contasReceber")'],
    ] as const) {
      expect(ler(arq), arq).toContain(marca);
    }
  });
});

describe("quando o servidor recusa, a tela não muda", () => {
  it("cancelar lê a resposta antes de atualizar a tela (403 não vira refresh)", () => {
    const src = ler(ACOES);
    // D12 (05/12): o cancelamento virou um modal com o motivo (CancelarConta); o erro do servidor fica nele
    const cancelar = src.slice(src.indexOf("function CancelarConta"), src.indexOf("function InformarPagamento"));
    expect(cancelar).toMatch(/if \(!res\.ok\)/);
    // a atualização (onPronto → refresh) vem DEPOIS do if, nunca antes
    expect(cancelar.indexOf("if (!res.ok)")).toBeLessThan(cancelar.indexOf("onPronto()"));
    expect(cancelar).toMatch(/setErro\(d\.erro \?\? "Não foi possível cancelar a conta\. Tente de novo\."\)/);
  });

  it("o pagamento mostra o erro na tela e não confirma nada", () => {
    // PR C: o InformarPagamento devolve o erro ao PainelInformar, que o mostra e não fecha
    expect(ler(ACOES)).toMatch(/if \(!res\.ok\) \{ (?:janela\?\.close\(\); )?const e = await res\.json\(\)[^;]*; return fraseDoErro\(e, "Não foi possível registrar o pagamento\. Tente de novo\."\); \}/);
    expect(ler("components/financeiro/detalhe/painel-informar.tsx")).toContain("if (e) setErro(e);");
  });
});

describe("toda gravação confirma por toast", () => {
  it("pagamento: toast com o valor e o saldo que fica", () => {
    const src = ler(ACOES);
    expect(src).toMatch(/import \{[^}]*\btoast\b[^}]*\} from "@\/components\/ui\/avisos";/);
    expect(src).toMatch(/Pagamento de \$\{formatarMoeda\(corpo\.valor\)\} registrado\. Saldo de/);
    expect(src).toMatch(/Conta quitada\./);
  });

  it("cancelar, conta nova/editada e receita nova também confirmam por toast", () => {
    expect(ler(ACOES)).toMatch(/toast\(`Conta \$\{conta\.numero\} cancelada\.`\)/);
    // o caminho de sempre continua igual; o ramo novo é o da conta de despesa recorrente editada
    // com alcance "esta e as próximas", que diz quantas ocorrências foram junto
    expect(ler(FORM)).toMatch(/return `Conta \$\{n\} atualizada\.`;/);
    expect(ler(FORM)).toMatch(/const ocorrencias = outras === 1 \? "ocorrência" : "ocorrências";/);
    expect(ler(FORM)).toMatch(/A regra e \$\{outras\} \$\{ocorrencias\} em aberto acompanharam\./);
    // Nova receita e Nova despesa (Conta Azul), no formulário comum: "Receita criada." / "Despesa criada." ou "N parcelas criadas."
    expect(ler(COBRANCA_FORM)).toMatch(/toast\(parcelado \? avisoParcelas\(plano\.length\) : avisoUma\)/);
    expect(ler("lib/financeiro/lancamento.ts")).toMatch(/avisoUma: "Receita criada\."/);
    expect(ler("lib/financeiro/lancamento.ts")).toMatch(/avisoUma: "Despesa criada\."/);
  });
});

describe("conta é razão: não há porta de saída", () => {
  it("cancelar não apaga: a rota faz update de status, e nenhuma rota tem DELETE de pagamento", () => {
    const conta = ler(ROTA_CONTA);
    expect(conta).toMatch(/data: \{ status: "CANCELADO", motivoCancelamento \}|data: \{ status: "CANCELADO", motivoCancelamento: lido\.motivo \}/);
    expect(conta).not.toMatch(/contaPagar\.delete/);
    const pag = ler(ROTA_PAGAMENTOS);
    expect(pag).not.toMatch(/export async function (DELETE|PUT|PATCH)/);
    expect(pag).not.toMatch(/pagamentoContaPagar\.delete/);
  });

  it("excluir só no menu das ações (a parcela cancelada, o avulso e o parcelado inteiro), e a exclusão não apaga o registro", () => {
    for (const arq of [FICHA, FORM]) expect(ler(arq), arq).not.toMatch(/Excluir lançamento/i);
    const itens = ler(ACOES).split("\n").filter((l) => l.includes("<ItemMenu") && l.includes("Excluir"));
    expect(itens).toHaveLength(3);
    expect(itens[0]).toContain('{podeMexer && conta.ehParcela && conta.status === "CANCELADO" &&');
    // O avulso (o mesmo Excluir do Extrato): atrás da permissão e desligado, com o motivo, quando já tem pagamento
    expect(ler(ACOES)).toMatch(/\{podeMexer && !conta\.ehParcela && \(\s*<ItemMenu icone=\{Trash2\}/);
    expect(itens[1]).toContain("desabilitado={!!naoExcluir} motivo={naoExcluir}");
    expect(itens[2]).toContain("{podeMexer && conta.ehParcela &&");
    expect(ler("lib/financeiro/excluir-lancamento-server.ts")).not.toMatch(/\.delete(Many)?\(|DELETE FROM/i);
  });

  it("nenhuma tela desta leva oferece excluir pagamento", () => {
    for (const arq of [FICHA, ACOES, FORM]) {
      const src = ler(arq);
      expect(src, arq).not.toMatch(/Excluir (conta|pagamento)/i);
      expect(src, arq).not.toMatch(/\bapagar\b/i);
    }
    // o botão perigoso da ficha é "Cancelar conta", e ele diz o que acontece
    expect(ler(ACOES)).toMatch(/A conta fica no histórico como cancelada/);
  });

  it("o painel mostra os pagamentos já feitos, também os estornados (é o histórico que não se perde)", () => {
    const src = ler(FICHA);
    expect(src).toContain('dados: { "data-pagamento": p.id, ...(estornado ? { "data-estornado": "" } : {}) }');
    expect(src).toContain("movimentosDoPagar(");
  });
});

describe("cadastro inline e editar no contexto", () => {
  // Desde o plano de categorias (PR 2 de contas a receber), a categoria usa o SeletorCategoria: só o lado certo
  // (despesa ou receita), em seções por grupo, com "Nova categoria…" (cadastro rápido, já no lado certo). Editar a
  // categoria é na tela do plano, por isso ela não tem o lápis.
  it("fornecedor e centro de custo abrem o cadastro rápido e o lápis; a categoria é a de despesa, com cadastro rápido", () => {
    // Nova e Editar despesa são o formulário comum (P1 e P9): o fornecedor tem o lápis fora da conta travada
    const src = ler(COBRANCA_FORM);
    // Cadastro único, fase 2: o fornecedor é o campo único, com o mesmo lápis
    const fornecedor = src.match(/<CampoCadastro papel="fornecedor"[\s\S]*?\/>/)?.[0] ?? "";
    expect(fornecedor).toContain("editavel={!edicao?.contraparteTravada}");
    expect(src.match(/<SeletorCadastro entidade="centros-custo"[^>]*>/)?.[0]).toContain(" editavel ");
    expect(src).not.toMatch(/<SeletorCadastro entidade="categorias-financeiras"/);
    expect(ler("lib/financeiro/lancamento.ts")).toMatch(/despesa: \{[\s\S]*?tipoCategoria: "DESPESA"/);
  });

  it("a cobrança nova também edita no contexto (conta bancária, centro de custo); a categoria é a de receita", () => {
    const src = ler(COBRANCA_FORM);
    const seletores = [...src.matchAll(/<SeletorCadastro entidade="(contas-bancarias|centros-custo)"[^>]*>/g)];
    expect(seletores).toHaveLength(2);
    for (const [tag, entidade] of seletores) expect(tag, entidade).toContain(" editavel ");
    expect(src).not.toMatch(/<SeletorCadastro entidade="categorias-financeiras"/);
    const categoria = src.match(/<SeletorCategoria [^>]*>/)?.[0] ?? "";
    // o formulário é o comum de receita e despesa: o lado da categoria vem do tipo do lançamento
    expect(categoria).toContain("tipo={cfg.tipoCategoria}");
    expect(categoria).not.toContain("semCriar");
    const cfg = ler("lib/financeiro/lancamento.ts");
    expect(cfg).toMatch(/receita: \{[\s\S]*?tipoCategoria: "RECEITA"/);
    expect(cfg).toMatch(/despesa: \{[\s\S]*?tipoCategoria: "DESPESA"/);
  });
});

describe("o ⓘ do card não fica por cima do ícone do card", () => {
  it("com ⓘ, o ícone do card abre espaço para ele (nos dois estados do card)", () => {
    // O ⓘ é posicionado no canto (absolute top-1.5 right-2); sem a margem, os dois se sobrepõem.
    // O estado "ativo" (X) já reservava o espaço — faltava o estado normal.
    const src = ler("components/listagem/periodo-cards.tsx");
    const linha = src.split("\n").find((l) => l.includes("ativo ?") && l.includes("<Icone"))!;
    expect(linha).toContain('dica && "mr-5"');
    expect(linha.match(/dica && "mr-5"/g)).toHaveLength(2);
    expect(src).toContain('<span className="absolute top-1.5 right-2">');
  });
});

describe("os números na cara da casa", () => {
  it("valor da conta e do pagamento usam os tokens PLANILHA", () => {
    // o valor da conta é o campo de dinheiro da casa, no formulário comum (Nova e Editar)
    expect(ler(COBRANCA_FORM)).toContain("<InputDinheiro comCaixa valor={f.valor}");
    // PR C: no painel do detalhe, os valores são os blocos comuns (tabular-nums no valor grande e nas linhas)
    expect(ler("components/financeiro/detalhe/painel-detalhe.tsx")).toContain('const num = "md:text-right tabular-nums";');
  });
});
