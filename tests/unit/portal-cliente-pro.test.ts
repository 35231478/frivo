/**
 * Leva PORTAL DO CLIENTE PROFISSIONAL — as regras puras:
 *  - o rótulo do equipamento em todo o sistema é o NOME (sem nome: tipo + marca + capacidade); o modelo só aparece
 *    quando é um código diferente do nome (o modelo da Termofrio é cópia do nome);
 *  - a situação do equipamento no portal (atrasada > ocorrência aberta > em dia > sem programação), a próxima prevista,
 *    a busca, os filtros, o agrupamento por local e a contagem.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  fabricanteDistinto, modeloDistinto, nomeComFabricante, nomeDoEquipamento, rotuloEquipamentoCoberto,
} from "@/lib/equipamento-descricao";
import {
  agruparPorLocal, combinaBuscaPortal, contarSituacoes, filtrarEquipamentosPortal, opcoesFiltrosPortal, proximaPrevista,
  situacaoDoEquipamento, type EquipamentoPortal,
} from "@/lib/portal/equipamentos";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

describe("rótulo do equipamento: o NOME, nunca marca + modelo repetido", () => {
  const copia = { nome: "Split Recepção 12k", marca: "Frescor", modelo: "Split Recepção 12k", capacidade: "12000", tipo: "AR_CONDICIONADO_SPLIT" };

  it("com nome: o nome; o modelo igual ao nome (sem acento, caixa e pontuação) não aparece", () => {
    expect(nomeDoEquipamento(copia)).toBe("Split Recepção 12k");
    expect(modeloDistinto(copia)).toBeNull();
    expect(modeloDistinto({ ...copia, modelo: "split recepcao 12K." })).toBeNull();
    expect(fabricanteDistinto(copia)).toBe("Frescor");
    expect(nomeComFabricante(copia)).toBe("Split Recepção 12k — Frescor");
  });

  it("o modelo que é um código diferente aparece ao lado da marca", () => {
    const e = { ...copia, modelo: "FS-12i" };
    expect(modeloDistinto(e)).toBe("FS-12i");
    expect(fabricanteDistinto(e)).toBe("Frescor FS-12i");
    expect(nomeComFabricante(e)).toBe("Split Recepção 12k — Frescor FS-12i");
    // o modelo igual à marca também não se repete
    expect(modeloDistinto({ ...copia, modelo: "FRESCOR" })).toBeNull();
  });

  it("sem nome: tipo + marca + capacidade (nunca marca + modelo)", () => {
    const semNome = { ...copia, nome: "  ", modelo: "FS-12i" };
    expect(nomeDoEquipamento(semNome)).toBe("Split Hi-Wall (parede) Frescor — 12.000 BTU/h");
    expect(nomeDoEquipamento({ nome: null, tipo: "X", tipoEquipamento: { nome: "Cortina de ar" }, capacidade: null })).toBe("Cortina de ar");
    // sem nada além do modelo: o modelo identifica; sem nada: "Equipamento"
    expect(nomeDoEquipamento({ modelo: "ABC-1" })).toBe("ABC-1");
    expect(nomeDoEquipamento({})).toBe("Equipamento");
    // no seletor do escritório, sem nome, o modelo distinto entra uma vez
    expect(nomeComFabricante(semNome)).toBe("Split Hi-Wall (parede) Frescor — 12.000 BTU/h — FS-12i");
  });

  it("proposta (equipamentos cobertos): nome, série e local", () => {
    expect(rotuloEquipamentoCoberto({ ...copia, numeroSerie: "SN-1", unidade: { nome: "Matriz" } })).toBe("Split Recepção 12k (série SN-1) — Matriz");
    expect(rotuloEquipamentoCoberto({ ...copia, numeroSerie: null, unidade: null })).toBe("Split Recepção 12k");
  });

  it("as telas do item (4) usam o rótulo único (portal, orçamento público, termo de obra, chamados)", () => {
    expect(ler("components/forms/orcamento-form.tsx")).toContain("rotuloEquipamentoCoberto(");
    // Documento do orçamento e da proposta (02/01/2027): agrupados por tipo e capacidade, com o ambiente, sem marca nem modelo
    expect(ler("components/orcamento/proposta-documento.tsx")).toContain("agruparEquipamentos(equipamentos)");
    for (const f of ["app/(publico)/orcamento/[token]/page.tsx", "app/(publico)/orcamento/[token]/imprimir/page.tsx", "app/(dashboard)/orcamentos/[id]/page.tsx"])
      expect(ler(f), f).toContain("equipamentosDoDocumento(");
    expect(ler("lib/orcamentos/equipamentos-do-documento.ts")).not.toMatch(/\bmarca\b|\bmodelo\b/);
    expect(ler("lib/projetos/entrega-server.ts")).toContain("nome: nomeDoEquipamento(e), fabricante: fabricanteDistinto(e)");
    expect(ler("lib/solicitacoes-server.ts")).toContain("nomeDoEquipamento(s.equipamento)");
    // Rodada 3 (PR 1): a lista de chamados lê as OS por lib/portal/inicio-server.ts (o mesmo do Início)
    expect(ler("app/(portal)/portal/(protegido)/chamados/page.tsx")).toContain("osDoPortal(");
    for (const f of ["lib/portal/inicio-server.ts", "app/(portal)/portal/(protegido)/chamados/[id]/page.tsx", "app/(portal)/portal/(protegido)/chamados/novo/page.tsx"]) {
      // Decisão 9 (jornada 20/12): no portal, nomeNoPortal (o cadastrado; sem ele, a sala; sem sala, nomeDoEquipamento)
      expect(ler(f), f).toContain("nomeNoPortal(");
      expect(ler(f), f).not.toMatch(/marca.{0,40}modelo\]\.filter/);
    }
  });
});

const equip = (over: Partial<EquipamentoPortal>): EquipamentoPortal => ({
  id: "e", nome: "Equipamento", modelo: null, marca: null, tipo: "Split", capacidade: null, numeroSerie: null, tag: null,
  localId: "u1", local: "Sede", setor: null, etiqueta: null, foto: null, ultima: null, proxima: null, ocorrenciasAbertas: 0, situacao: "EM_DIA", pmoc: null,
  ...over,
});

describe("situação do equipamento no portal", () => {
  const HOJE = "2027-03-10";
  it("fora do prazo vence ocorrência; ocorrência vence em dia; nunca atendido nem previsto: sem programação", () => {
    // Rodada 3 (PR 3): a visita marcada fora do PMOC que passou do dia vira "A agendar" (não mais "Atrasada")
    expect(situacaoDoEquipamento({ pendentes: ["2027-03-09"], ultima: null, ocorrenciasAbertas: 2 }, HOJE)).toBe("A_AGENDAR");
    expect(situacaoDoEquipamento({ pendentes: ["2027-03-10"], ultima: null, ocorrenciasAbertas: 1 }, HOJE)).toBe("OCORRENCIA");
    expect(situacaoDoEquipamento({ pendentes: ["2027-03-10"], ultima: null, ocorrenciasAbertas: 0 }, HOJE)).toBe("EM_DIA");
    expect(situacaoDoEquipamento({ pendentes: [], ultima: "2027-01-02", ocorrenciasAbertas: 0 }, HOJE)).toBe("EM_DIA");
    expect(situacaoDoEquipamento({ pendentes: [], ultima: null, ocorrenciasAbertas: 0 }, HOJE)).toBe("SEM_PROGRAMACAO");
  });
  it("o PMOC decide pela competência: a preventiva fora do prazo vence a ocorrência; no PMOC e em dia, mesmo sem atendimento", () => {
    expect(situacaoDoEquipamento({ pmoc: { estado: "REAGENDADA" }, pendentes: [], ultima: null, ocorrenciasAbertas: 1 }, HOJE)).toBe("REAGENDADA");
    expect(situacaoDoEquipamento({ pmoc: { estado: "A_AGENDAR" }, pendentes: [], ultima: null, ocorrenciasAbertas: 0 }, HOJE)).toBe("A_AGENDAR");
    expect(situacaoDoEquipamento({ pmoc: { estado: "EM_DIA" }, pendentes: [], ultima: null, ocorrenciasAbertas: 0 }, HOJE)).toBe("EM_DIA");
  });
  it("a próxima prevista é o dia mais cedo de hoje em diante", () => {
    expect(proximaPrevista(["2027-05-01", "2027-02-01", null, "2027-04-01"], HOJE)).toBe("2027-04-01");
    expect(proximaPrevista(["2027-03-10"], HOJE)).toBe("2027-03-10");
    expect(proximaPrevista([], HOJE)).toBeNull();
  });
});

describe("busca, filtros, agrupamento e contagem", () => {
  const lista = [
    equip({ id: "a", nome: "Split Recepção", marca: "Frescor", capacidade: "12.000 BTU/h", localId: "u2", local: "Filial Norte", tipo: "Split", situacao: "A_AGENDAR" }),
    equip({ id: "b", nome: "Cassete Auditório", marca: "Ventis", localId: "u1", local: "Sede", tipo: "Cassete", etiqueta: "EQ-0042", situacao: "OCORRENCIA" }),
    equip({ id: "c", nome: "Bebedouro", localId: "u1", local: "Sede", tipo: "Bebedouro", setor: "Térreo › Copa", situacao: "EM_DIA" }),
  ];
  it("busca sem acento, por todas as palavras, inclusive etiqueta, setor e capacidade sem ponto", () => {
    expect(combinaBuscaPortal(lista[0], "recepcao frescor")).toBe(true);
    expect(combinaBuscaPortal(lista[0], "12000")).toBe(true);
    expect(combinaBuscaPortal(lista[1], "eq-0042")).toBe(true);
    expect(combinaBuscaPortal(lista[2], "copa")).toBe(true);
    expect(combinaBuscaPortal(lista[2], "copa norte")).toBe(false);
  });
  it("filtra por local, tipo e situação", () => {
    expect(filtrarEquipamentosPortal(lista, { local: "u1" }).map((e) => e.id)).toEqual(["b", "c"]);
    expect(filtrarEquipamentosPortal(lista, { tipo: "Split" }).map((e) => e.id)).toEqual(["a"]);
    expect(filtrarEquipamentosPortal(lista, { situacao: "OCORRENCIA", busca: "auditorio" }).map((e) => e.id)).toEqual(["b"]);
  });
  it("agrupa por local (ordem do nome do local e, dentro, do equipamento); opções só do que existe; contagem", () => {
    expect(agruparPorLocal(lista).map((g) => [g.local, g.itens.map((e) => e.id)])).toEqual([["Filial Norte", ["a"]], ["Sede", ["c", "b"]]]);
    expect(opcoesFiltrosPortal(lista)).toEqual({
      locais: [{ value: "u2", label: "Filial Norte" }, { value: "u1", label: "Sede" }],
      tipos: [{ value: "Bebedouro", label: "Bebedouro" }, { value: "Cassete", label: "Cassete" }, { value: "Split", label: "Split" }],
    });
    expect(contarSituacoes(lista)).toEqual({ A_AGENDAR: 1, REAGENDADA: 0, OCORRENCIA: 1, EM_DIA: 1, SEM_PROGRAMACAO: 0 });
  });
});

describe("o QR gerado na tela saiu do portal; a foto passa por um único ponto", () => {
  it("nenhuma tela do portal gera QR; só o código da etiqueta emitida", () => {
    for (const f of ["app/(portal)/portal/(protegido)/equipamentos/page.tsx", "app/(portal)/portal/(protegido)/equipamentos/[id]/page.tsx", "components/portal/equipamentos-portal.tsx"]) {
      expect(ler(f), f).not.toMatch(/gerarQrDataUrl|qrcode/i);
    }
  });
  it("a foto: um componente na tela; o endereço sai do leitor do #365 (lib/arquivos/foto-equipamento-ref)", () => {
    const srv = ler("lib/portal/equipamentos-server.ts");
    expect(srv).toContain('from "@/lib/arquivos/foto-equipamento-ref"');
    expect(srv).toContain("srcDaFoto(inicio, ROTA_FOTO.portal(id))");
    // a lista nunca traz as imagens do banco: só o começo do texto, para saber o formato
    expect(srv).toContain("left(fotos[1], ${INICIO_FOTO}::int)");
    for (const f of ["components/portal/equipamentos-portal.tsx", "app/(portal)/portal/(protegido)/equipamentos/[id]/page.tsx"]) {
      expect(ler(f), f).toContain("<FotoEquipamento");
      expect(ler(f), f).not.toMatch(/<img/);
    }
  });
  it("os dois formatos: referência de arquivo pelo id da foto; data URL antiga pela posição (sem ir inteira para a página)", async () => {
    const { fotoDoEquipamentoPortal } = await import("@/lib/portal/equipamentos-server");
    const quando = new Date("2027-03-01T12:00:00Z");
    const ref = `arquivo:e1/equipamento-foto/2027/03/${"a".repeat(32)}.jpg`;
    expect(fotoDoEquipamentoPortal("eq 1", ref, quando)).toBe(`/api/portal/equipamentos/eq%201/foto?f=${"a".repeat(32)}`);
    // a lista lê só o começo da data URL: o cabeçalho basta para o formato
    expect(fotoDoEquipamentoPortal("eq1", "data:image/jpeg;base64,/9j/4AAQSkZJRgABA", quando)).toBe(`/api/portal/equipamentos/eq1/foto?i=0&v=${quando.getTime()}`);
    expect(fotoDoEquipamentoPortal("eq1", "https://exemplo.test/foto.jpg", quando)).toBeNull();
    expect(fotoDoEquipamentoPortal("eq1", null, quando)).toBeNull();
  });
});
