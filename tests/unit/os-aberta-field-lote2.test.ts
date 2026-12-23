/**
 * Diferenças do Field, lote 2 (docs/os-field/diferencas-field.csv, linhas 37 a 60 e 118 a 121) — as regras puras e o que
 * precisa ficar nas fontes: o ponto da aba explica o que falta; o tipo e o dado técnico de cada registro do Histórico;
 * a empresa nova nasce com os horários no relatório; o esqueleto das listas sem `loading.tsx`.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { faltaNaAba } from "@/lib/os/abas";
import { dadoTecnico, tipoDoRegistro } from "@/lib/os/ficha/historico-field";
import { FILTROS_SITUACAO } from "@/lib/os/ficha/geral-field";
import { CONFIG_RELATORIO_EMPRESA_NOVA, CONFIG_RELATORIO_PADRAO, mesclarConfigRelatorio } from "@/lib/relatorio-os/config";
import { despesaOsEscritorioSchema } from "@/lib/execucao/despesa-escritorio";
import { despesaSchema } from "@/lib/tecnico/despesas";

const ler = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");

describe("OS aberta igual ao Field, lote 2", () => {
  it("40: o ponto da aba diz o que falta nela, e só nela", () => {
    const falta = [
      { chave: "conferir", aba: "materiais", texto: "Conferir o material e os valores antes de faturar" },
      { chave: "aceite", aba: "resumo", texto: "Aguardando a confirmação do cliente (aceite do serviço)" },
    ];
    expect(faltaNaAba(falta, "movimentacoes")).toBe("Pendente: Conferir o material e os valores antes de faturar");
    expect(faltaNaAba(falta, "historico")).toBe("");
  });
  it("44: o filtro das atividades usa o nome do cartão, da lista e do mapa", () => {
    expect(FILTROS_SITUACAO.find((f) => f.valor === "EM_ANDAMENTO")?.rotulo).toBe("Em andamento");
  });
  it("59 e 60: cada registro do Histórico tem um ícone e o dado técnico", () => {
    expect(["Anexo adicionado", "Anexo excluído", "OS criada", "Vínculo adicionado", "Atividade reagendada", "Descrição alterada"].map(tipoDoRegistro))
      .toEqual(["anexo", "exclusao", "criacao", "vinculo", "agenda", "edicao"]);
    const d = JSON.parse(dadoTecnico({ id: "h1", acao: "Status alterado", criadoEm: new Date("2026-12-10T12:00:00Z"), usuario: { nome: "Ana" }, usuarioId: "u1", detalhes: null, alteracoes: { mudancas: [] } } as never));
    expect(d).toMatchObject({ id: "h1", acao: "Status alterado", usuario: "Ana", usuarioId: "u1", criadoEm: "2026-12-10T12:00:00.000Z" });
  });
  it("50: a observação longa vale no escritório; no app o limite continua", () => {
    const corpo = { atividadeId: "a", tecnicoId: "t", categoria: "PEDAGIO", valor: 1, data: "2026-12-10", pagamento: "PROPRIO", descricao: "x".repeat(5000) };
    expect(despesaOsEscritorioSchema.safeParse(corpo).success).toBe(true);
    expect(despesaOsEscritorioSchema.safeParse({ ...corpo, descricao: "x".repeat(5001) }).success).toBe(false);
    expect(despesaOsEscritorioSchema.safeParse({ ...corpo, categoria: "OUTROS", descricao: "" }).success).toBe(false);
    expect(despesaOsEscritorioSchema.safeParse({ ...corpo, status: "APROVADA" }).success).toBe(false);
    expect(despesaSchema.safeParse({ clientId: "c", categoria: "PEDAGIO", valor: 1, data: "2026-12-10", pagamento: "PROPRIO", descricao: "x".repeat(201) }).success).toBe(false);
  });
  it("119: só a empresa nova nasce com os horários para o cliente; sem nada gravado, tudo como antes", () => {
    expect(CONFIG_RELATORIO_PADRAO.tempos.cliente).toBe(false);
    expect(mesclarConfigRelatorio(null).tempos.cliente).toBe(false);
    expect(mesclarConfigRelatorio(CONFIG_RELATORIO_EMPRESA_NOVA).tempos).toEqual({ ativo: true, cliente: true });
    expect(ler("lib/empresa/criar-empresa.ts")).toContain("relatorioOsConfig: { tempos: { ...CONFIG_RELATORIO_EMPRESA_NOVA.tempos } }");
  });
  it("120: as cinco listas mostram o esqueleto pelo layout", () => {
    for (const r of ["atividades", "orcamentos", "equipamentos", "colaboradores", "clientes"]) {
      expect(ler(`app/(dashboard)/${r}/layout.tsx`), r).toContain("<CarregandoLista>{children}</CarregandoLista>");
    }
  });
  it("37 e 41: Imprimir no Mais opções; o selo de garantia com linha própria no celular", () => {
    const f = ler("components/os/ficha/cabecalho-ficha.tsx");
    expect(f).toContain("/relatorio?imprimir=1");
    expect(f).toContain("data-selo-garantia-celular");
  });
});
