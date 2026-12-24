/**
 * F9 (docs/fluxo-extrato/proposta.md, Parte 6): Contas financeiras, sem banco.
 *  - a regra do cadastro em passos: os oito tipos na ordem do Conta Azul, os campos de cada tipo, as mensagens, o
 *    saldo até hoje e o que não vale para o tipo gravado vazio;
 *  - o schema do cadastro aceita os campos novos e recusa o que está fora das listas;
 *  - as telas: a lista, o detalhe com a aba Movimentações (o extrato travado na conta), o endereço antigo que leva
 *    à lista nova, as permissões e a empresa em cada busca; o SQL só aditivo.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  CAMPOS_DO_TIPO, MSG, ROTULO_TIPO, TIPOS_CONTA, TIPOS_DESTAQUE, TIPOS_OUTRAS, errosDaConta, errosDoSaldo, errosDosDados,
  limparParaTipo, resumoDosDados, rotuloNome, tipoNaLista, tipoSugerido,
} from "@/lib/financeiro/contas-financeiras";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const HOJE = "2026-12-10";

describe("Passo 1: o tipo de conta", () => {
  it("os oito tipos do Conta Azul, três em destaque e cinco em Outras opções, na ordem dele", () => {
    expect(TIPOS_DESTAQUE.map((t) => ROTULO_TIPO[t])).toEqual(["Conta corrente", "Conta Caixinha", "Cartão de crédito"]);
    expect(TIPOS_OUTRAS.map((t) => ROTULO_TIPO[t])).toEqual(["Investimento", "Conta poupança", "Conta recebimento", "Aplicação automática", "Outras contas"]);
    expect(new Set([...TIPOS_DESTAQUE, ...TIPOS_OUTRAS])).toEqual(new Set(TIPOS_CONTA));
  });

  it("na lista, o nome curto; conta antiga sem tipo fica com a célula vazia", () => {
    expect(tipoNaLista("CORRENTE")).toBe("Corrente");
    expect(tipoNaLista("CARTAO_CREDITO")).toBe("Cartão de crédito");
    expect(tipoNaLista(null)).toBe("");
    expect(tipoNaLista("QUALQUER")).toBe("");
  });
});

describe("Passo 2: os dados de cada tipo", () => {
  it("sem tipo, só pede o tipo", () => {
    expect(errosDosDados({ nome: "X" })).toEqual({ tipo: MSG.tipo });
  });

  it("conta corrente: banco, agência, conta, nome e modalidade obrigatórios", () => {
    expect(errosDosDados({ tipo: "CORRENTE" })).toEqual({
      nome: "Informe o nome da conta.", codigoBanco: MSG.codigoBanco, agencia: MSG.agencia, conta: MSG.conta, modalidade: MSG.modalidade,
    });
    expect(errosDosDados({ tipo: "CORRENTE", nome: "Inter PJ", codigoBanco: "077", agencia: "0001", conta: "12345-6", modalidade: "PJ" })).toEqual({});
    expect(errosDosDados({ tipo: "CORRENTE", nome: "Inter PJ", codigoBanco: "077", agencia: "0001", conta: "12345-6", modalidade: "XX" })).toEqual({ modalidade: MSG.modalidade });
  });

  it("Caixinha: só o nome da conta caixinha", () => {
    expect(rotuloNome("CAIXINHA")).toBe("Nome da conta caixinha");
    expect(errosDosDados({ tipo: "CAIXINHA" })).toEqual({ nome: "Informe o nome da conta caixinha." });
    expect(errosDosDados({ tipo: "CAIXINHA", nome: "Caixa da loja" })).toEqual({});
  });

  it("cartão de crédito: os sete campos do Conta Azul; 4 dígitos e dias de 1 a 31", () => {
    expect(Object.keys(errosDosDados({ tipo: "CARTAO_CREDITO" })).sort()).toEqual(
      ["cartaoBandeira", "cartaoFinal", "codigoBanco", "contaPagamentoId", "diaFechamento", "diaVencimento", "nome"]);
    const ok = { tipo: "CARTAO_CREDITO", nome: "Cartão Inter", cartaoFinal: "1234", cartaoBandeira: "VISA", codigoBanco: "077", contaPagamentoId: "k1", diaFechamento: 3, diaVencimento: "10" };
    expect(errosDosDados(ok)).toEqual({});
    expect(errosDosDados({ ...ok, cartaoFinal: "12a4" })).toEqual({ cartaoFinal: MSG.cartaoFinal });
    expect(errosDosDados({ ...ok, diaFechamento: 32, diaVencimento: 0 })).toEqual({ diaFechamento: MSG.diaFechamento, diaVencimento: MSG.diaVencimento });
    expect(errosDosDados({ ...ok, codigoBanco: "" })).toEqual({ codigoBanco: MSG.emissor });
  });

  it("os outros tipos: só o nome; o banco é opcional", () => {
    for (const t of TIPOS_OUTRAS) expect(errosDosDados({ tipo: t, nome: "Reserva" })).toEqual({});
    expect(errosDosDados({ tipo: "INVESTIMENTO" })).toEqual({ nome: "Informe o nome da conta." });
  });

  it("o que não vale para o tipo é gravado vazio; o padrão só muda na conta corrente", () => {
    const corrente = { tipo: "CORRENTE", nome: "X", codigoBanco: "077", agencia: "1", conta: "2", modalidade: "PJ", padrao: true, cartaoFinal: "1234", diaFechamento: 5 };
    expect(limparParaTipo("CORRENTE", corrente)).toMatchObject({ codigoBanco: "077", agencia: "1", conta: "2", modalidade: "PJ", padrao: true, cartaoFinal: null, diaFechamento: null });
    const caixinha = limparParaTipo("CAIXINHA", corrente);
    expect(caixinha).toMatchObject({ codigoBanco: null, banco: null, agencia: null, conta: null, modalidade: null, cartaoFinal: null });
    // Caçada FI4-3: fora da conta corrente o padrão grava "não" (a corrente padrão trocada para cartão deixa de ser padrão)
    expect(caixinha.padrao).toBe(false);
    expect(limparParaTipo("CARTAO_CREDITO", corrente).padrao).toBe(false);
    expect(limparParaTipo("INVESTIMENTO", corrente)).toMatchObject({ codigoBanco: "077", agencia: null, conta: null });
    expect(CAMPOS_DO_TIPO.CARTAO_CREDITO).toContain("codigoBanco");
  });

  it("o resumo do passo feito", () => {
    expect(resumoDosDados({ tipo: "CORRENTE", nome: "Inter PJ", bancoNome: "Banco Inter", agencia: "0001", conta: "12-3", modalidade: "PJ" })).toBe("Inter PJ · Banco Inter · 0001 / 12-3 · PJ");
    expect(resumoDosDados({ tipo: "CARTAO_CREDITO", nome: "Cartão", cartaoFinal: "4321", bancoNome: "Nubank" })).toBe("Cartão · final 4321 · Nubank");
  });
});

describe("Passo 3: Informe o saldo", () => {
  it("a data de início é obrigatória e vai até hoje; o saldo do dia anterior é obrigatório (zero e negativo valem)", () => {
    expect(errosDoSaldo({}, HOJE)).toEqual({ saldoInicialEm: MSG.saldoInicialEm, saldoInicial: MSG.saldoInicial });
    expect(errosDoSaldo({ saldoInicialEm: "2026-12-11", saldoInicial: 0 }, HOJE)).toEqual({ saldoInicialEm: MSG.saldoInicialFuturo });
    expect(errosDoSaldo({ saldoInicialEm: HOJE, saldoInicial: -250.1 }, HOJE)).toEqual({});
    expect(errosDoSaldo({ saldoInicialEm: new Date("2026-11-01T00:00:00Z"), saldoInicial: 0 }, HOJE)).toEqual({});
    expect(Object.keys(errosDaConta({ tipo: "CAIXINHA", nome: "Caixa" }, HOJE)).sort()).toEqual(["saldoInicial", "saldoInicialEm"]);
  });
});

describe("Schema do cadastro (lib/cadastros/registro)", async () => {
  const { CADASTROS } = await import("@/lib/cadastros/registro");
  const def = CADASTROS["contas-bancarias"];

  it("aceita os campos novos e recusa o que está fora das listas", () => {
    const r = def.schemaCriar.safeParse({ nome: "C", tipo: "CARTAO_CREDITO", cartaoFinal: "1234", cartaoBandeira: "ELO", contaPagamentoId: "k1", diaFechamento: "5", diaVencimento: 12 });
    expect(r.success).toBe(true);
    expect((r.data as any).diaFechamento).toBe(5);
    expect(def.schemaCriar.safeParse({ nome: "C", tipo: "OUTRO" }).success).toBe(false);
    expect(def.schemaCriar.safeParse({ nome: "C", modalidade: "PX" }).success).toBe(false);
    expect(def.schemaCriar.safeParse({ nome: "C", cartaoBandeira: "VISAX" }).success).toBe(false);
    expect(def.schemaCriar.safeParse({ nome: "C", cartaoFinal: "123" }).success).toBe(false);
    expect(def.schemaCriar.safeParse({ nome: "C", diaVencimento: 40 }).success).toBe(false);
    // Conta antiga (sem tipo) segue aceita
    expect(def.schemaCriar.safeParse({ nome: "C" }).success).toBe(true);
  });

  it("o nome e o endereço novos", () => {
    expect([def.singular, def.plural, def.rota]).toEqual(["conta financeira", "contas financeiras", "/financeiro/contas-financeiras"]);
  });
});

describe("As telas", () => {
  it("o servidor confere os três passos com o tipo, limpa o que não vale e confere a conta que paga o cartão na empresa", () => {
    const e = ler("lib/cadastros/especificos.ts");
    // caçada FI2-2: sem o tipo, a conta que paga o cartão não passa mais sem conferência
    expect(e).toMatch(/if \(!ehTipoConta\(dados\.tipo\)\) \{/);
    expect(e).toMatch(/const erro = await conferirContaPagamento\(String\(dados\.contaPagamentoId\), empresaId, existente\);/);
    expect(e).toMatch(/const d = limparParaTipo\(dados\.tipo, dados\);/);
    expect(e).toMatch(/errosDaConta\(d as DadosConta, hojeBR\(\)\)/);
    expect(e).toMatch(/prisma\.contaBancaria\.findFirst\(\{ where: \{ id, empresaId \}, select: \{ tipo: true, ativo: true \} \}\)/);
    expect(e).toMatch(/A fatura é paga por uma conta, não por outro cartão\./);
  });

  it("a conta que paga um cartão não se exclui", () => {
    const s = ler("lib/financeiro/contas-bancarias-server.ts");
    expect(s).toMatch(/db\.contaBancaria\.count\(\{ where: \{ empresaId, contaPagamentoId: id \} \}\)/);
    expect(s).toMatch(/cartão tem a fatura paga/);
  });

  it("a lista: colunas do Conta Azul, o saldo (pergunta 7), os lançamentos sem conta e o saldo de todas as contas; o detalhe pelo clique", () => {
    const v = ler("components/financeiro/contas-financeiras-view.tsx");
    const titulos = [...v.matchAll(/\{ id: "(\w+)", titulo: "([^"]+)"/g)].map((m) => m[2]);
    expect(titulos).toEqual(["Banco", "Nome da conta", "Tipo de conta", "Situação", "Conciliações", "Extrato bancário", "Saldo atual", "Ações"]);
    expect(v).toMatch(/Pesquise pelo nome da conta/);
    expect(v).toMatch(/Nova conta financeira/);
    expect(v).toMatch(/podeVerDetalhe \? `\/financeiro\/contas-financeiras\/\$\{c\.id\}` : undefined/);
    const pg = ler("app/(dashboard)/financeiro/contas-financeiras/page.tsx");
    expect(pg).toMatch(/contasFinanceirasDaEmpresa\(u\.empresaId, agora\)/);
    expect(pg).toMatch(/podeVerDetalhe=\{p\("financeiro", "fluxoCaixa"\)\}/);
    expect(ler("lib/financeiro/contas-financeiras-server.ts")).toMatch(/prisma\.contaBancaria\.findMany\(\{\s*where: \{ empresaId \},/);
  });

  it("o endereço antigo leva à lista nova; o menu mostra Contas financeiras", () => {
    expect(ler("app/(dashboard)/financeiro/contas-bancarias/page.tsx")).toMatch(/redirect\("\/financeiro\/contas-financeiras"\)/);
    expect(ler("components/layout/sidebar.tsx")).toMatch(/href: "\/financeiro\/contas-financeiras", icone: Landmark, label: "Contas financeiras"/);
    expect(existsSync(path.join(RAIZ, "components/cadastros/telas/contas-bancarias.tsx"))).toBe(false);
  });

  it("o detalhe: Fluxo de caixa, a conta da empresa (senão 404) e a aba Movimentações com o extrato travado na conta", () => {
    const pg = ler("app/(dashboard)/financeiro/contas-financeiras/[id]/page.tsx");
    expect(pg).toMatch(/if \(!p\("financeiro", "fluxoCaixa"\)\) redirect\("\/sem-permissao"\)/);
    expect(pg).toMatch(/extratoDaEmpresa\(empresaId, sp, agora, undefined, \{ contaTravada: id, semFolha: semFolhaPara\(u\), marcasDepois: true \}\)/);
    expect(pg).toMatch(/if \(!conta\) notFound\(\);/);
    expect(pg).toMatch(/<ExtratoView\s+contaTravada=\{\{ id, ver, dias:/);
    expect(pg).toMatch(/Movimentações/);
    const srv = ler("lib/financeiro/extrato-server.ts");
    expect(srv).toMatch(/opts\.contaTravada \? new Set\(contas\.some\(\(c\) => c\.id === opts\.contaTravada\) \? \[opts\.contaTravada\] : \[\]\)/);
    const v = ler("components/financeiro/extrato-view.tsx");
    expect(v).toMatch(/periodo=\{travada \? undefined : <BarraPeriodo/);
    expect(v).toMatch(/campos=\{travada \? undefined : <SeletorContas/);
    expect(v).toMatch(/sp\.set\("travada", travada\);/);
  });

  it("o topo do detalhe: seletor de conta, Ações da conta com as duas do F9, o mês e o Saldo atual no Frivo", () => {
    const t = ler("components/financeiro/conta-financeira-topo.tsx");
    expect(t).toMatch(/Editar conta e integração/);
    expect(t).toMatch(/Editar saldo da conta/);
    expect(t).toMatch(/Saldo atual no Frivo/);
    expect(t).toMatch(/<BarraPeriodo periodo=\{periodo\} navegar=\{navegar\} somenteMes rotulo="Mês" \/>/);
    expect(t).toMatch(/foco=\{editando === "saldo" \? "saldo" : undefined\}/);
  });

  it("o cadastro: os três passos, Salvar só no fim, os rótulos do Conta Azul com o nome do Frivo", () => {
    const g = ler("components/cadastros/editores/editor-conta-financeira.tsx");
    for (const t of ["Escolha o tipo de conta", "Preencha os dados", "Informe o saldo", "Defina a forma de cadastro", "Outras opções:", "Início dos lançamentos no Frivo",
      "Saldo final da conta no dia anterior", "Use esta conta como padrão ao criar receitas e despesas.", "Agência (sem dígito)", "Conta (com dígito)",
      "Modalidade da conta", "Últimos 4 números do cartão", "Bandeira do cartão", "Emissor do cartão", "Conta padrão para pagamento", "Dia do fechamento", "Dia do vencimento"]) {
      expect(g).toContain(t);
    }
    expect(g).toMatch(/const podeSalvar = feitos\.has\(1\) && feitos\.has\(2\) && formaOk && saldoOk && !salvando;/);
    expect(g).toMatch(/limparParaTipo\(tipo, \{ \.\.\.dados\(\), saldoInicial, saldoInicialEm \}\)/);
  });

  it("SQL só aditivo, idempotente, sem UPDATE/INSERT/DELETE; o rascunho saiu da pasta de documentos", () => {
    for (const f of ["prisma/sql/2027-05-20_contas_financeiras.sql", "prisma/sql/2027-05-20_contas_financeiras_cartao.sql"]) {
      const sql = ler(f).replace(/--.*$/gm, "").replace(/ON (DELETE|UPDATE) (RESTRICT|CASCADE)/g, "");
      expect(sql).not.toMatch(/\b(UPDATE|INSERT|DELETE|DROP|TRUNCATE)\b/i);
      expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS/);
    }
    expect(existsSync(path.join(RAIZ, "docs/fluxo-extrato/sql/F9-contas-financeiras.sql"))).toBe(false);
  });
});

describe("Conta antiga (sem tipo)", () => {
  it("na edição vem com o tipo sugerido: corrente se tem banco, senão outras; o tipo gravado sempre vence", () => {
    expect(tipoSugerido({ tipo: null, codigoBanco: "341" })).toBe("CORRENTE");
    expect(tipoSugerido({ tipo: null, codigoBanco: "" })).toBe("OUTRAS");
    expect(tipoSugerido({ tipo: "CAIXINHA", codigoBanco: "341" })).toBe("CAIXINHA");
    const ed = readFileSync(path.join(RAIZ, "components/cadastros/editores/editor-conta-financeira.tsx"), "utf8");
    expect(ed).toContain("tipoSugerido(");
    expect(ed).toMatch(/dadosOk \? \[1, 2, 3\] : \[1\]/);
  });
});
