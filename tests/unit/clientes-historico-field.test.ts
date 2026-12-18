import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { diferencasDoCliente, fraseDaAlteracao, textoDoValor } from "@/lib/clientes/alteracoes";

const fonte = (p: string) => readFileSync(p, "utf8");

describe("Histórico do cadastro do cliente (de e para, como no Field)", () => {
  it("só o que mudou, com o rótulo da tela", () => {
    const d = diferencasDoCliente(
      { nome: "Casa", observacoes: "Portaria fecha às 17h.", cidade: "Goiânia", senha: "x" },
      { nome: "Casa", observacoes: "Portaria fecha às 19h.", cidade: "Goiânia", senha: "y" },
    );
    expect(d).toEqual([{ campo: "observacoes", rotulo: "Observações", de: "Portaria fecha às 17h.", para: "Portaria fecha às 19h." }]);
  });

  it("vazio e espaço contam como nada; campo que não veio no depois não entra", () => {
    expect(diferencasDoCliente({ email: "" }, { email: "  " })).toEqual([]);
    expect(diferencasDoCliente({ email: "a@b.c" }, {})).toEqual([]);
  });

  it("a situação vira Ativo e Inativo (IN-20); a foto mostra só que mudou", () => {
    expect(diferencasDoCliente({ ativo: true }, { ativo: false })).toEqual([{ campo: "ativo", rotulo: "Situação", de: "Ativo", para: "Inativo" }]);
    expect(diferencasDoCliente({ logo: "data:a" }, { logo: "data:b" })).toEqual([{ campo: "logo", rotulo: "Foto", de: "Imagem do cliente", para: "Imagem do cliente" }]);
    expect(diferencasDoCliente({ logo: "data:a" }, { logo: null })[0]).toMatchObject({ de: "Imagem do cliente", para: null });
    expect(textoDoValor("tipoPessoa", "JURIDICA")).toBe("Pessoa jurídica");
  });

  it("a criação lista os campos preenchidos, sem o de", () => {
    const d = diferencasDoCliente(null, { nome: "Novo", cpfCnpj: "", cidade: "Anápolis" });
    expect(d.map((x) => [x.campo, x.de, x.para])).toEqual([["nome", null, "Novo"], ["cidade", null, "Anápolis"]]);
  });

  it("a frase do cartão", () => {
    expect(fraseDaAlteracao("CRIADO", "Marina Duarte")).toBe("Cliente criado por Marina Duarte");
    expect(fraseDaAlteracao("CRIADO", null)).toBe("Cliente criado");
    expect(fraseDaAlteracao("ATUALIZADO", "Marina Duarte")).toBe("Marina Duarte atualizou o cliente");
    // IN-20: na tela, inativou e reativou (o código gravado continua ARQUIVADO/DESARQUIVADO)
    expect(fraseDaAlteracao("ARQUIVADO", "Marina Duarte")).toBe("Marina Duarte inativou o cliente");
    expect(fraseDaAlteracao("ARQUIVADO", null)).toBe("Cliente inativado");
    expect(fraseDaAlteracao("DESARQUIVADO", "Marina Duarte")).toBe("Marina Duarte reativou o cliente");
    expect(fraseDaAlteracao("DESARQUIVADO", " ")).toBe("Cliente reativado");
  });

  it("a rota é só leitura e mostra a criação do cliente de antes do histórico", () => {
    const r = fonte("app/api/clientes/[id]/alteracoes/route.ts");
    expect(r).toMatch(/export async function GET/);
    expect(r).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
    expect(r).toMatch(/exigirPermissao\("clientes", "visualizar"\)/);
    expect(r).toMatch(/empresaId: u\.empresaId/);
    expect(r).toMatch(/acao: "CRIADO", quem: null/);
  });

  it("cada gravação do cadastro registra a alteração", () => {
    expect(fonte("app/api/clientes/route.ts")).toMatch(/registrarAlteracaoClienteFora\(cliente\.id, "CRIADO"/);
    expect(fonte("app/api/clientes/[id]/route.ts")).toMatch(/"ARQUIVADO" : !existente\.ativo && atualizado\.ativo \? "DESARQUIVADO" : "ATUALIZADO"/);
    expect(fonte("app/api/clientes/[id]/logo/route.ts").match(/registrarAlteracaoClienteFora/g)?.length).toBe(3);
    expect(fonte("lib/acoes-massa/regras.ts")).toMatch(/registrarAlteracaoClienteFora\(id, ativo \? "DESARQUIVADO" : "ARQUIVADO"/);
  });

  it("sem a tabela, o cadastro grava assim mesmo", () => {
    const s = fonte("lib/clientes/alteracoes-server.ts");
    expect(s).toMatch(/try \{/);
    expect(s).toMatch(/catch/);
  });

  it("o SQL é só aditivo e idempotente", () => {
    const sql = fonte("prisma/sql/2027-05-29_cliente_alteracoes.sql").replace(/^--.*$/gm, "").replace(/ON (DELETE|UPDATE) CASCADE/g, "");
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS "cliente_alteracoes"/);
    expect(sql).not.toMatch(/\b(DROP|DELETE|UPDATE|INSERT|TRUNCATE|RENAME)\b/i);
    expect(sql).toMatch(/conname = 'cliente_alteracoes_cliente_id_fkey'/);
  });

  it("a aba Histórico usa o histórico do cadastro, com o de sempre ao lado", () => {
    const f = fonte("components/forms/cliente-form.tsx");
    expect(f).toMatch(/HistoricoCadastroCliente/);
    const h = fonte("components/clientes/historico-cadastro.tsx");
    expect(h).toMatch(/Tudo o que aconteceu/);
    expect(h).toMatch(/HistoricoCliente/);
    expect(h).toMatch(/\/api\/clientes\/\$\{clienteId\}\/alteracoes/);
  });
});
