import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import {
  diferencasDoEquipamento, fraseDaAlteracaoEquipamento, textoDoValorEquipamento, CAMPOS_DO_HISTORICO_EQUIPAMENTO,
} from "@/lib/equipamento/historico-cadastro";
import { ehIdDeEquipamento, PAGINAS_FIXAS_EQUIPAMENTOS } from "@/lib/equipamento/painel";

const fonte = (p: string) => readFileSync(p, "utf8");

/** Equipamentos iguais ao Field (docs/os-field/cliques-cadastros.md): gaveta sobre a lista, Geral, Anexos, Atendimento e Histórico. */
describe("Equipamentos como no Field: o histórico do cadastro (de e para)", () => {
  it("só o que mudou, com o rótulo da tela (Ambiente, TAG, Local)", () => {
    const d = diferencasDoEquipamento(
      { localizacao: "Consultórios", patrimonio: "PAT-102", marca: "Frigotec", local: "Clínica · Matriz" },
      { localizacao: "Consultório 1", patrimonio: "PAT-102", marca: "Frigotec", local: "Clínica · Filial" },
    );
    expect(d).toEqual([
      { campo: "local", rotulo: "Local", de: "Clínica · Matriz", para: "Clínica · Filial" },
      { campo: "localizacao", rotulo: "Ambiente", de: "Consultórios", para: "Consultório 1" },
    ]);
    expect(CAMPOS_DO_HISTORICO_EQUIPAMENTO.patrimonio).toBe("TAG");
  });

  it("vazio conta como nada; campo que não veio no depois não entra", () => {
    expect(diferencasDoEquipamento({ setor: "" }, { setor: "  " })).toEqual([]);
    expect(diferencasDoEquipamento({ setor: "Térreo" }, {})).toEqual([]);
  });

  it("situação, datas e fotos em texto de gente; trocar a ordem das fotos conta", () => {
    expect(diferencasDoEquipamento({ ativo: true }, { ativo: false })).toEqual([{ campo: "ativo", rotulo: "Situação", de: "Ativo", para: "Inativo" }]);
    expect(textoDoValorEquipamento("dataInstalacao", new Date("2026-03-05T00:00:00Z"))).toBe("05/03/2026");
    expect(textoDoValorEquipamento("garantiaAte", "2027-01-28T00:00:00.000Z")).toBe("28/01/2027");
    expect(diferencasDoEquipamento({ fotos: ["a", "b"] }, { fotos: ["b", "a"] })).toHaveLength(1);
    expect(diferencasDoEquipamento({ fotos: ["a", "b"] }, { fotos: ["a", "b"] })).toEqual([]);
  });

  it("a frase do cartão", () => {
    expect(fraseDaAlteracaoEquipamento("CRIADO", "Marina Duarte")).toBe("Equipamento cadastrado por Marina Duarte");
    expect(fraseDaAlteracaoEquipamento("ATUALIZADO", "Marina Duarte")).toBe("Marina Duarte atualizou o equipamento");
    expect(fraseDaAlteracaoEquipamento("INATIVADO", "Marina Duarte")).toBe("Marina Duarte inativou o equipamento");
    expect(fraseDaAlteracaoEquipamento("REATIVADO", "Marina Duarte")).toBe("Marina Duarte reativou o equipamento");
    expect(fraseDaAlteracaoEquipamento("CAMPO", "Rafael")).toBe("Rafael corrigiu o cadastro em campo");
  });

  it("cada gravação do cadastro registra (criar, editar, editar o contexto, inativar e reativar, também em massa)", () => {
    expect(fonte("app/api/equipamentos/route.ts")).toMatch(/registrarAlteracaoEquipamento\(equipamento\.id, "CRIADO"/);
    expect(fonte("app/api/equipamentos/[id]/route.ts").match(/registrarAlteracaoEquipamento\(/g)?.length).toBe(2);
    expect(fonte("lib/acoes-massa/regras.ts")).toMatch(/registrarAlteracaoEquipamento\(id, ativo \? "REATIVADO" : "INATIVADO"/);
    const s = fonte("lib/equipamento/historico-cadastro-server.ts");
    expect(s).toMatch(/try \{/);
    expect(s).toMatch(/catch/);
  });

  it("o SQL é só aditivo e idempotente", () => {
    const sql = fonte("prisma/sql/2027-05-30_equipamento_alteracoes.sql").replace(/^--.*$/gm, "").replace(/ON (DELETE|UPDATE) CASCADE/g, "");
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS "equipamento_alteracoes"/);
    expect(sql).not.toMatch(/\b(DROP|DELETE|UPDATE|INSERT|TRUNCATE|RENAME)\b/i);
    expect(sql).toMatch(/conname = 'equipamento_alteracoes_equipamento_id_fkey'/);
  });
});

describe("Equipamentos como no Field: Histórico e Anexos são só leitura, dos registros reais", () => {
  it("o Histórico junta o escritório e as correções de campo que valeram; sem a tabela, só as de campo", () => {
    const r = fonte("app/api/equipamentos/[id]/historico-cadastro/route.ts");
    expect(r).toMatch(/export async function GET/);
    expect(r).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
    expect(r).toMatch(/exigirPermissao\("equipamentos", "visualizar"\)/);
    expect(r).toMatch(/empresaId: u\.empresaId/);
    expect(r).toMatch(/\.catch\(\(\) => \[\]\)/);
    expect(r).toMatch(/situacao: \{ not: "VOLTOU" \}/);
  });

  it("os Anexos respeitam 'Ver só os próprios' e a permissão de ver OS", () => {
    const r = fonte("app/api/equipamentos/[id]/anexos/route.ts");
    expect(r).toMatch(/export async function GET/);
    expect(r).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
    expect(r).toMatch(/filtroOrdens\(u\)/);
    expect(r).toMatch(/pode\(u\.permissoes, "ordens", "visualizar", u\.role\)/);
    expect(r).toMatch(/veOs\s*\?\s*prisma\.osAnexo/);
  });
});

describe("Equipamentos como no Field: a gaveta sobre a lista", () => {
  const raiz = "app/(dashboard)/equipamentos";
  it("as rotas da camada: a ficha e a edição sobre a lista; Novo e Conferir no lugar dela", () => {
    for (const f of ["layout.tsx", "@camada/default.tsx", "@camada/page.tsx", "@camada/[...resto]/page.tsx", "@camada/[id]/page.tsx", "@camada/(.)[id]/page.tsx", "@camada/(.)[id]/editar/page.tsx"]) {
      expect(existsSync(`${raiz}/${f}`), f).toBe(true);
    }
    expect(fonte(`${raiz}/layout.tsx`)).toMatch(/MemoriaDaLista/);
    const c = fonte(`${raiz}/@camada/(.)[id]/page.tsx`);
    expect(c).toMatch(/SobreLista/);
    expect(c).toMatch(/PaginaFixaNoLugarDaLista/);
    expect([...PAGINAS_FIXAS_EQUIPAMENTOS]).toEqual(["novo", "conferir"]);
    expect(ehIdDeEquipamento("novo")).toBe(false);
    expect(ehIdDeEquipamento("cmxiwla5100aa7dvbgzmlt7hn")).toBe(true);
  });

  it("a ficha: abas na ordem do Field, X no painel, o bloco Geral com setor, ambiente e QR code", () => {
    const f = fonte("components/equipamentos/equipamento-perfil.tsx");
    expect(f).toMatch(/data-fechar-equipamento/);
    expect(f).toMatch(/onClick=\{painel\.fechar\}/);
    for (const c of ["imagem", "cliente", "local", "setor", "ambiente", "serie", "tipo", "modelo", "qrcode", "tag", "capacidade"]) {
      expect(f).toContain(c === "imagem" ? `data-campo-equipamento="imagem"` : `["${c}", `);
    }
    expect(f).toMatch(/<AnexosEquipamento /);
    expect(f).toMatch(/<HistoricoCadastroEquipamento /);
  });

  it("editar na gaveta volta à gaveta; fora dela, recarrega a página", () => {
    const f = fonte("components/forms/equipamento-form.tsx");
    expect(f).toMatch(/usePainelSobreLista\(\)/);
    expect(f).toMatch(/isEditing && !painel\) window\.location\.assign\(destino\)/);
  });
});
