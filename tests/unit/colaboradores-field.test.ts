import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { lerDemissao, textoDemitido, MOTIVO_DEMISSAO_MAX } from "@/lib/colaborador/demissao";
import { lerFiltrosColaboradores, WHERE_STATUS_COLABORADOR } from "@/lib/colaborador-listagem";

const fonte = (p: string) => readFileSync(p, "utf8");

/** Equipes › Colaboradores iguais ao Field (docs/os-field/cliques-cadastros.md): painel sobre a lista e Demitir. */
describe("Colaboradores como no Field: Demitir", () => {
  it("a data é o dia (AAAA-MM-DD), não antes da admissão; o motivo é opcional e limitado", () => {
    const ok = lerDemissao({ data: "2027-03-05", motivo: "  Pedido de demissão " });
    expect(ok).toMatchObject({ ok: true, motivo: "Pedido de demissão" });
    expect(ok.ok && textoDemitido(ok.data)).toBe("Demitido em 05/03/2027");
    expect(lerDemissao({ data: "2027-03-05", motivo: "" })).toMatchObject({ ok: true, motivo: null });
    expect(lerDemissao({ data: "" })).toMatchObject({ ok: false, campo: "data" });
    expect(lerDemissao({ data: "05/03/2027" })).toMatchObject({ ok: false, campo: "data" });
    expect(lerDemissao({ data: "2027-02-30" })).toMatchObject({ ok: false, campo: "data" });
    expect(lerDemissao({ data: "2027-03-04" }, new Date("2027-03-05T00:00:00Z"))).toMatchObject({ ok: false, erro: "A demissão não pode ser antes da admissão. Confira as datas." });
    expect(lerDemissao({ data: "2027-03-05" }, new Date("2027-03-05T00:00:00Z"))).toMatchObject({ ok: true });
    expect(lerDemissao({ data: "2027-03-05", motivo: "x".repeat(MOTIVO_DEMISSAO_MAX + 1) })).toMatchObject({ ok: false, campo: "motivo" });
  });

  it("a rota usa a permissão e as travas do Inativar e só depois grava a demissão", () => {
    const r = fonte("app/api/tecnicos/[id]/demitir/route.ts");
    expect(r).toMatch(/exigirPermissao\("equipes", "excluir"\)/);
    expect(r).toMatch(/empresaId: u\.empresaId/);
    expect(r.indexOf("inativarColaborador(")).toBeGreaterThan(0);
    expect(r.indexOf("inativarColaborador(")).toBeLessThan(r.indexOf("dataDemissao: lido.data"));
    expect(r).not.toMatch(/\.delete\(/);
  });

  it("reativar é readmitir: a demissão sai", () => {
    expect(fonte("lib/acoes-massa/regras.ts")).toMatch(/data: \{ ativo: true, statusColaborador: "ATIVO", dataDemissao: null, motivoDemissao: null \}/);
  });

  it("EQ-09: o link antigo ?aviso=tecnicos vira o filtro Função com as funções técnicas", () => {
    const f = lerFiltrosColaboradores({ aviso: "tecnicos" });
    expect(f.funcoes).toEqual(expect.arrayContaining(["TECNICO_CAMPO", "RESPONSAVEL_TECNICO"]));
    expect(f.aviso).toBeFalsy();
  });

  it("o demitido sai da lista padrão e dos inativos, e volta pelo filtro Demitidos", () => {
    expect(lerFiltrosColaboradores({ status: "demitido" }).status).toBe("demitido");
    expect(lerFiltrosColaboradores({}).status).toBe("ativo");
    expect(WHERE_STATUS_COLABORADOR.ativo).toEqual({ ativo: true });
    expect(WHERE_STATUS_COLABORADOR.inativo).toEqual({ ativo: false, dataDemissao: null });
    expect(WHERE_STATUS_COLABORADOR.demitido).toEqual({ dataDemissao: { not: null } });
    const lista = fonte("app/(dashboard)/colaboradores/colaboradores-lista-client.tsx");
    expect(lista).toMatch(/id: "demitidos", rotulo: "Demitidos"/);
    expect(lista).toMatch(/\{ value: "demitido", label: "Demitidos" \}/);
    expect(lista).toMatch(/DEMITIDO: \{ txt: "Demitido"/);
    // Readmitir fica no topo da ficha (a linha só tem o Editar, como no Field)
    expect(fonte("components/colaborador/cabecalho-colaborador.tsx")).toMatch(/rotuloReativar: "Readmitir"/);
  });

  it("o SQL é só aditivo e idempotente", () => {
    const sql = fonte("prisma/sql/2027-05-31_colaborador_demissao.sql").replace(/^--.*$/gm, "");
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "data_demissao"/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "motivo_demissao"/);
    expect(sql).not.toMatch(/\b(DROP|DELETE|UPDATE|INSERT|TRUNCATE|RENAME)\b/i);
  });
});

describe("Colaboradores como no Field: a ficha por cima da lista", () => {
  const raiz = "app/(dashboard)/colaboradores";
  it("as rotas da camada: a ficha sobre a lista pela lista e por link direto", () => {
    for (const f of ["layout.tsx", "@camada/default.tsx", "@camada/page.tsx", "@camada/novo/page.tsx", "@camada/(.)[id]/editar/page.tsx", "@camada/[id]/editar/page.tsx"]) {
      expect(existsSync(`${raiz}/${f}`), f).toBe(true);
    }
    expect(fonte(`${raiz}/layout.tsx`)).toMatch(/MemoriaDaLista/);
    expect(fonte(`${raiz}/@camada/(.)[id]/editar/page.tsx`)).toMatch(/<SobreLista>/);
    expect(fonte(`${raiz}/[id]/editar/page.tsx`)).toMatch(/<PainelSobreLista titulo=\{colaborador\.nome\} rotaLista="\/colaboradores">/);
  });

  it("o topo: Inativar, Demitir e X (no painel); salvar e cancelar voltam à lista pelo painel", () => {
    const c = fonte("components/colaborador/cabecalho-colaborador.tsx");
    expect(c).toMatch(/<InativarRegistro /);
    expect(c).toMatch(/data-demitir-colaborador/);
    expect(c).toMatch(/pode\("equipes", "excluir"\)/);
    expect(c).toMatch(/onClick=\{painel\.fechar\}/);
    const f = fonte("components/forms/colaborador-form.tsx");
    expect(f).toMatch(/if \(painel\) painel\.fechar\(\); else router\.push\(preencher && !isEditing \? "\/dashboard" : "\/colaboradores"\)/);
    expect(f).toMatch(/label: "Habilidades"/);
  });
});
