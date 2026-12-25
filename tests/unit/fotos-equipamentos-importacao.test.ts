/**
 * Importação "Fotos dos equipamentos" (Implantação) — a parte pura, sem banco:
 *  - colunas: url_foto obrigatória; numero_serie OU patrimonio; apelidos;
 *  - a chave é normalizada (sem hífen/espaço/ponto/barra, maiúsculas) e casa com o cadastro;
 *  - as 5 situações: achado, não achado, repetido (mesma foto na planilha, já importada, chave em 2 equipamentos),
 *    link com erro (http, IP interno; linha sem link é pulada), sem espaço (5 fotos, contando as que já tem);
 *  - chave em 2 equipamentos e só 1 ativo: é o ativo;
 *  - várias linhas, links diferentes, mesmo equipamento = várias fotos (até completar 5);
 *  - a etapa é opcional: aparece, mas não conta no progresso nem vira a "próxima".
 */
import { describe, expect, it } from "vitest";
import { analisarFotos, hashDoLink, lerRegistroDaFoto, modeloFotos, registroDaFoto, type ContextoFotos, type EquipamentoFoto } from "@/lib/importacao/fotos-equipamentos";
import type { Tabela } from "@/lib/folha/planilha";
import { ErroImportacao } from "@/lib/importacao/motor";
import { montarEtapas, progresso, type Contagens } from "@/lib/implantacao/etapas";

const eq = (id: string, o: Partial<EquipamentoFoto> = {}): EquipamentoFoto => ({ id, numeroSerie: null, patrimonio: null, ativo: true, nFotos: 0, rotulo: `Equip ${id}`, ...o });
const ctx = (equipamentos: EquipamentoFoto[], ja: [string, string][] = []): ContextoFotos => ({ equipamentos, jaImportadas: new Map(ja.map(([k, loteId]) => [k, { loteId }])) });
const analisar = (tabela: Tabela, c: ContextoFotos) => analisarFotos([{ nome: "Fotos", tabela }], c);
const L = (n: number) => `https://fotos.exemplo.com.br/${n}.jpg`;

describe("análise da planilha de fotos", () => {
  const base = ctx([
    eq("a", { numeroSerie: "LGX-0001" }),
    eq("b", { numeroSerie: "lgx 0002", nFotos: 4 }),
    eq("c", { patrimonio: "PAT/77" }),
    eq("d1", { numeroSerie: "DUP-1", ativo: false }), eq("d2", { numeroSerie: "DUP-1" }), // um ativo: é ele
    eq("x1", { numeroSerie: "AMB-9" }), eq("x2", { numeroSerie: "AMB 9" }), // dois ativos: ambíguo
    eq("cheio", { numeroSerie: "CHEIO", nFotos: 5 }),
  ]);

  it("as 5 situações, a chave normalizada e o equipamento achado", () => {
    const a = analisar([
      ["Nº de série", "Patrimônio", "Link"],
      ["lgx0001", "", L(1)],              // 2: achado (sem hífen, minúscula)
      ["LGX-0001", "", L(1)],             // 3: a mesma foto da linha 2
      ["LGX.0001", "", L(2)],             // 4: outra foto do mesmo equipamento
      ["NAO-EXISTE", "", L(3)],           // 5: não achado
      ["", "pat 77", L(4)],               // 6: pelo patrimônio
      ["dup1", "", L(5)],                 // 7: só um ativo → d2
      ["AMB.9", "", L(6)],                // 8: ambíguo (o exato "AMB-9" acharia o x1)
      ["LGX-0002", "", L(7)],             // 9: b tem 4 → cabe 1
      ["LGX-0002", "", L(8)],             // 10: b ficaria com 6
      ["CHEIO", "", L(9)],                // 11: já tem 5
      ["LGX-0001", "", "http://fotos.exemplo.com.br/x.jpg"], // 12: não é https
      ["LGX-0001", "", "https://192.168.0.10/x.jpg"],        // 13: IP interno
      ["LGX-0001", "", ""],               // 14: sem link: só é pulada
      ["", "", L(10)],                    // 15: sem chave
    ], base);
    const s = Object.fromEntries(a.linhas.map((l) => [l.linha, `${l.situacao}${l.equipamentoId ? `:${l.equipamentoId}` : ""}`]));
    expect(s).toEqual({
      2: "achado:a", 3: "repetido:a", 4: "achado:a", 5: "nao_achado", 6: "achado:c", 7: "achado:d2", 8: "repetido",
      9: "achado:b", 10: "sem_espaco:b", 11: "sem_espaco:cheio", 12: "link_erro:a", 13: "link_erro:a", 15: "nao_achado",
    });
    expect(a.resumo).toEqual({ total: 13, achado: 5, nao_achado: 2, repetido: 2, link_erro: 2, sem_espaco: 2 });
    expect(a.puladas).toBe(1);
    const motivo = (n: number) => a.linhas.find((l) => l.linha === n)!.motivo;
    expect(motivo(3)).toContain("linha 2");
    expect(motivo(8)).toMatch(/AMB.9.*2 equipamentos/);
    expect(motivo(12)).toContain("https");
    expect(motivo(13)).toContain("interno");
    expect(a.linhas.find((l) => l.linha === 2)!.hashLink).toBe(hashDoLink(L(1)));
  });

  it("foto já importada (e que continua no equipamento) = repetido", () => {
    const a = analisar([["numero_serie", "url_foto"], ["LGX-0001", L(1)], ["LGX-0001", L(2)]], ctx(base.equipamentos, [[`a|${hashDoLink(L(1))}`, "lote1"]]));
    expect(a.linhas.map((l) => l.situacao)).toEqual(["repetido", "achado"]);
    expect(a.linhas[0].motivo).toMatch(/já foi importada/);
  });

  it("série tem prioridade; sem série, usa o patrimônio; colunas a mais são ignoradas", () => {
    const c = ctx([eq("s", { numeroSerie: "S1", patrimonio: "P1" }), eq("p", { patrimonio: "S1" })]);
    const a = analisar([["numero_serie", "patrimonio", "url_foto", "observacao"], ["S1", "", L(1)], ["", "S1", L(2)]], c);
    expect(a.linhas.map((l) => l.equipamentoId)).toEqual(["s", "p"]);
    expect(a.colunasIgnoradas).toContain("observacao");
  });

  it("cabeçalho errado ou planilha vazia: erro claro", () => {
    expect(() => analisar([["numero_serie"], ["X"]], base)).toThrow(/url_foto/);
    expect(() => analisar([["url_foto"], [L(1)]], base)).toThrow(/numero_serie/);
    expect(() => analisar([["numero_serie", "url_foto"]], base)).toThrow(ErroImportacao);
    expect(() => analisar([], base)).toThrow(/vazia/);
  });

  it("registro do item do lote: ida e volta; lixo não passa", () => {
    const r = registroDaFoto("eq_1", "a".repeat(32), hashDoLink(L(1)));
    expect(lerRegistroDaFoto(r)).toEqual({ equipamentoId: "eq_1", idFoto: "a".repeat(32), hashLink: hashDoLink(L(1)) });
    expect(lerRegistroDaFoto("eq_1")).toBeNull();
    expect(lerRegistroDaFoto(`eq|${"z".repeat(32)}|${"0".repeat(16)}`)).toBeNull();
  });

  it("o modelo tem as 3 colunas e diz que a foto antiga continua", () => {
    const m = modeloFotos();
    expect(m.cabecalho).toEqual(["numero_serie", "patrimonio", "url_foto"]);
    expect(m.instrucoes.flat().join(" ")).toMatch(/a antiga continua/);
  });
});

describe("etapa opcional na Implantação", () => {
  const C: Contagens = { dadosEmpresa: true, logo: true, tiposOs: 3, usuarios: 4, clientes: 10, unidades: 12, contatos: 8, equipamentos: 40, produtosEstoque: 20, produtosComSaldo: 15, colaboradores: 6, veiculos: 2, contratos: 1, pmocs: 1 };
  it("sem foto: a etapa aparece a fazer, mas a implantação continua 100%", () => {
    const e = montarEtapas(C, () => true);
    const f = e.find((x) => x.id === "fotosEquipamentos")!;
    expect(f).toMatchObject({ opcional: true, feita: false, planilhaFotos: true });
    expect(progresso(e)).toMatchObject({ feitas: 7, total: 7, pct: 100, completa: true, proxima: null });
  });
  it("com foto: feita; sem o módulo de equipamentos: some", () => {
    expect(montarEtapas({ ...C, equipamentosComFoto: 3 }, () => true).find((x) => x.id === "fotosEquipamentos")!.feita).toBe(true);
    expect(montarEtapas(C, (m) => m !== "equipamentos").map((x) => x.id)).not.toContain("fotosEquipamentos");
  });
  it("faltando etapas obrigatórias: a próxima nunca é a opcional", () => {
    const e = montarEtapas({ ...C, produtosComSaldo: 0, colaboradores: 0, veiculos: 0, contratos: 0, pmocs: 0 }, () => true);
    expect(progresso(e).proxima?.id).toBe("estoque");
  });
});
