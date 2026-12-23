/**
 * F11 (docs/fluxo-extrato/proposta.md, Parte 7): as regras puras do resto da conciliação bancária, sem banco.
 *  - Buscar lançamento: Valor do lançamento bancário, Valor selecionado e Diferença; só fecha com a soma igual;
 *  - a sugestão: a automação (o mesmo lado e o texto contido, sem acento, maiúsculas e números) ganha; a mais
 *    específica ganha; sem automação, a categoria da última conciliação da mesma descrição;
 *  - o extrato: o movimento que pode ter conciliação e o filtro "Situação da conciliação";
 *  - as telas: a seleção em lote, Desvincular, Buscar lançamento e o Desfazer conciliação do extrato existem.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  automacaoCasa, chaveDaDescricao, contaDaBusca, DIAS_BUSCA, movimentoDoExtrato, SITUACOES_CONCILIACAO, sugestaoDaLinha, type Automacao,
} from "@/lib/financeiro/conciliacao";
import { linhaPassa, type LinhaExtrato } from "@/lib/financeiro/extrato";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const aut = (a: Partial<Automacao>): Automacao => ({ id: "a", tipo: "DESPESA", nome: null, texto: "", condicoes: [], ordem: 0, conciliar: false, descricao: null, categoriaId: null, contraparteId: null, centroCustoId: null, ativo: true, ...a });

describe("F11: Buscar lançamento", () => {
  it("3 dias antes e depois, como o Conta Azul", () => expect(DIAS_BUSCA).toBe(3));

  it("a diferença zerada libera; nada escolhido não fecha; o lado da linha não importa", () => {
    expect(contaDaBusca({ valor: -10 }, [{ valor: 6.5 }, { valor: 3.5 }])).toEqual({ banco: 10, selecionado: 10, diferenca: 0, fecha: true });
    expect(contaDaBusca({ valor: -10 }, [{ valor: 6.5 }])).toEqual({ banco: 10, selecionado: 6.5, diferenca: 3.5, fecha: false });
    expect(contaDaBusca({ valor: 0.3 }, [{ valor: 0.1 }, { valor: 0.2 }]).fecha).toBe(true); // sem erro de centavo
    expect(contaDaBusca({ valor: 50 }, [])).toMatchObject({ diferenca: 50, fecha: false });
    expect(contaDaBusca({ valor: 50 }, [{ valor: 60 }])).toMatchObject({ diferenca: -10, fecha: false });
  });
});

describe("F11: a sugestão do Novo lançamento", () => {
  it("a descrição do banco para comparar: sem acento, maiúsculas, sem números nem símbolos", () => {
    expect(chaveDaDescricao("Pix recebido - João 12/2026 #8812")).toBe("PIX RECEBIDO JOAO");
    expect(chaveDaDescricao("TARIFA PACOTE 01/2027")).toBe(chaveDaDescricao("tarifa  pacote 12/2026"));
  });

  it("a automação vale só no mesmo lado, ativa e com o texto contido", () => {
    const posto = aut({ texto: "posto" });
    expect(automacaoCasa(posto, { valor: -80, descricao: "COMPRA POSTO SHELL 123" })).toBe(true);
    expect(automacaoCasa(posto, { valor: 80, descricao: "ESTORNO POSTO SHELL" })).toBe(false);
    expect(automacaoCasa({ ...posto, ativo: false }, { valor: -80, descricao: "POSTO" })).toBe(false);
    expect(automacaoCasa(aut({ texto: "123" }), { valor: -80, descricao: "POSTO 123" })).toBe(false); // só número: nada a casar
    expect(automacaoCasa(aut({ tipo: "RECEITA", texto: "pix" }), { valor: 10, descricao: "PIX MARIA" })).toBe(true);
  });

  it("a mais específica ganha; sem automação, a última conciliação da mesma descrição (mesmo lado)", () => {
    const regras = [aut({ id: "1", texto: "POSTO", categoriaId: "geral" }), aut({ id: "2", texto: "POSTO SHELL", categoriaId: "shell", descricao: "Combustível" })];
    const hist = new Map([["TARIFA PACOTE", { categoriaId: "tarifas", entrada: false }], ["PIX MARIA", { categoriaId: "servicos", entrada: true }]]);
    expect(sugestaoDaLinha({ valor: -80, descricao: "POSTO SHELL 9" }, regras, hist)).toEqual({ origem: "AUTOMACAO", descricao: "Combustível", categoriaId: "shell", contraparteId: null, centroCustoId: null });
    expect(sugestaoDaLinha({ valor: -80, descricao: "POSTO IPIRANGA" }, regras, hist)?.categoriaId).toBe("geral");
    expect(sugestaoDaLinha({ valor: -4, descricao: "TARIFA PACOTE 01/2027" }, regras, hist)).toEqual({ origem: "HISTORICO", descricao: null, categoriaId: "tarifas", contraparteId: null, centroCustoId: null });
    expect(sugestaoDaLinha({ valor: 4, descricao: "TARIFA PACOTE" }, regras, hist)).toBeNull(); // o histórico era de saída
    expect(sugestaoDaLinha({ valor: -1, descricao: "OUTRA COISA" }, regras, hist)).toBeNull();
    // A automação ganha do histórico
    expect(sugestaoDaLinha({ valor: -4, descricao: "TARIFA PACOTE" }, [aut({ texto: "TARIFA", categoriaId: "regra" })], hist)?.origem).toBe("AUTOMACAO");
  });
});

describe("F11: o extrato", () => {
  it("só o recebimento, o pagamento e a transferência (com o lado) podem ter conciliação", () => {
    expect(movimentoDoExtrato("r-abc")).toEqual({ recebimentoId: "abc" });
    expect(movimentoDoExtrato("p-abc")).toEqual({ pagamentoId: "abc" });
    expect(movimentoDoExtrato("ts-t1")).toEqual({ transferenciaId: "t1", lado: "SAIDA" });
    expect(movimentoDoExtrato("te-t1")).toEqual({ transferenciaId: "t1", lado: "ENTRADA" });
    for (const id of ["ar-x", "ap-x", "a-x", "saldo", ""]) expect(movimentoDoExtrato(id)).toBeNull();
  });

  it("o filtro Situação da conciliação: Conciliados e Não conciliados", () => {
    expect(SITUACOES_CONCILIACAO.map((s) => s.l)).toEqual(["Conciliados", "Não conciliados"]);
    const l = (conciliada?: boolean) => ({ id: "r-1", tipo: "RECEITA", dia: "2026-12-01", valor: 10, realizada: true, situacao: "RECEBIDO", descricao: "x", nome: "", conciliada }) as unknown as LinhaExtrato;
    expect(linhaPassa(l(true), { conciliacao: "CONCILIADO" })).toBe(true);
    expect(linhaPassa(l(false), { conciliacao: "CONCILIADO" })).toBe(false);
    expect(linhaPassa(l(undefined), { conciliacao: "NAO_CONCILIADO" })).toBe(true);
    expect(linhaPassa(l(true), { conciliacao: "NAO_CONCILIADO" })).toBe(false);
  });

  it("a tela do extrato: o ícone, o filtro e o Desfazer conciliação", () => {
    const s = ler("components/financeiro/extrato-view.tsx");
    expect(s).toMatch(/data-conciliada/);
    expect(s).toMatch(/Situação da conciliação/);
    expect(s).toMatch(/Desfazer conciliação/);
    // PR2: a janela com as 3 opções do Conta Azul (components/financeiro/conciliacao/desfazer-conciliacao)
    expect(s).toMatch(/<DesfazerConciliacao movimento=/);
    expect(ler("components/financeiro/conciliacao/desfazer-conciliacao.tsx")).toMatch(/\/api\/financeiro\/conciliacao\/desfazer/);
    for (const f of ["app/(dashboard)/financeiro/extrato/page.tsx", "app/(dashboard)/financeiro/contas-financeiras/[id]/page.tsx"]) {
      expect(ler(f), f).toMatch(/conciliada: l\.conciliada/);
      // Os filtros vão pela lista da URL do extrato (PARAMS_FILTRO_EXTRATO), que tem o "conciliacao"
      expect(ler(f), f).toContain("filtros={filtrosDaTela(sp)}");
    }
    expect(ler("lib/financeiro/extrato-server.ts")).toMatch(/PARAMS_FILTRO_EXTRATO = \[[^\]]*"conciliacao"/);
  });
});

describe("F11: as telas da conciliação", () => {
  it("Conciliações pendentes: a seleção em lote, Desvincular, Buscar lançamento e a sugestão", () => {
    const s = ler("components/financeiro/conciliacao/aba-pendentes.tsx") + ler("components/financeiro/conciliacao/par-conciliacao.tsx");
    for (const d of ["data-selecionar-todos", "data-lote-conciliar", "data-lote-desvincular", "data-lote-arquivar", "data-desvincular", "data-buscar-outro", "data-buscar-lancamento", "data-sugestao"]) expect(s).toContain(d);
    expect(s).toMatch(/\/api\/financeiro\/conciliacao\/lote/);
    expect(ler("app/(dashboard)/financeiro/contas-financeiras/[id]/page.tsx")).toMatch(/sugestoes=\{tela\?\.sugestoes/);
  });

  it("Buscar lançamento concilia com as chaves escolhidas e mostra a diferença", () => {
    const s = ler("components/financeiro/conciliacao/buscar-lancamento.tsx");
    expect(s).toMatch(/\/buscar\?/);
    expect(s).toMatch(/chaves/);
    expect(s).toContain("data-diferenca");
  });

  it("Configuração da conciliação automática: Automações (com condições) e Preferências", () => {
    const s = ler("components/financeiro/conciliacao/configurar-conciliacao.tsx");
    expect(s).toMatch(/\["automacoes", "Automações"\], \["preferencias", "Preferências"\]/);
    expect(s).toMatch(/Adicionar condição/);
    expect(s).toMatch(/\/api\/financeiro\/conciliacao\/automacoes/);
  });
});
