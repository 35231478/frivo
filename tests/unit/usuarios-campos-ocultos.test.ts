/**
 * Cadastro de usuários (Configurações › Usuários): a resposta da API nunca leva o que é segredo da pessoa ou da sessão.
 * Antes saía só sem o hash da senha; o segredo da verificação em duas etapas (cifrado), os hashes dos códigos de
 * recuperação, o passo usado e as marcas de sessão (aparelho ativo, "Sair") iam junto para quem gerencia usuários.
 *
 * Além da lista, o teste lê o schema do Prisma: coluna nova do usuário com senha, totp ou sessão no nome tem que entrar
 * nos ocultos (ou o teste falha e avisa).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CADASTROS } from "@/lib/cadastros/registro";
import { limpar } from "@/lib/cadastros/servidor";

const SEGREDOS = ["senha", "totpSegredo", "totpUltimoPasso", "totpRecuperacao", "sessaoAtiva", "sessoesEncerradas"];

const camposDoUsuario = () => {
  const schema = readFileSync(path.join(__dirname, "../../prisma/schema.prisma"), "utf8");
  const bloco = schema.match(/^model Usuario \{([\s\S]*?)^\}/m)![1];
  return bloco.split("\n").map((l) => l.trim().split(/\s+/)[0]).filter((c) => /^[a-z]\w*$/.test(c));
};

describe("a API de usuários não devolve segredos", () => {
  it("a resposta sai sem senha, sem o 2FA e sem as marcas de sessão; o resto continua", () => {
    const bruto = {
      id: "u1", nome: "Marina", email: "marina@exemplo.com", role: "OPERADOR", ativo: true, perfilAcessoId: "p1",
      senha: "$2a$12$hash", totpSegredo: "cifrado", totpAtivadoEm: new Date("2026-12-01"), totpUltimoPasso: 123,
      totpRecuperacao: ["hash1", "hash2"], sessaoAtiva: "nonce", sessoesEncerradas: ["s1"],
    };
    const limpo = limpar(CADASTROS.usuarios, bruto);
    for (const k of SEGREDOS) expect(limpo).not.toHaveProperty(k);
    expect(limpo).toMatchObject({ id: "u1", nome: "Marina", email: "marina@exemplo.com", perfilAcessoId: "p1", totpAtivadoEm: bruto.totpAtivadoEm });
  });

  it("toda coluna do usuário com senha, totp ou sessão no nome está nos ocultos (menos a data em que o 2FA ligou)", () => {
    const sensiveis = camposDoUsuario().filter((c) => /senha|totp|sess/i.test(c) && c !== "totpAtivadoEm" && c !== "trocarSenha");
    expect(sensiveis.sort()).toEqual([...SEGREDOS].sort());
    expect([...(CADASTROS.usuarios.ocultos ?? [])].sort()).toEqual([...SEGREDOS].sort());
  });
});
