import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { problemaSenha } from "@/lib/acesso/senha";
import { VARIAVEL_SENHA_SEED, linhaDoLogin, senhaDoSeed } from "../../prisma/senha-seed";

describe("Seed: a senha dos usuários de exemplo não fica no repositório", () => {
  it("usa a variável quando ela existe e recusa a fraca", () => {
    expect(senhaDoSeed({ [VARIAVEL_SENHA_SEED]: "exemplo-local-9" })).toEqual({ senha: "exemplo-local-9", sorteada: false });
    expect(() => senhaDoSeed({ [VARIAVEL_SENHA_SEED]: "curta1" })).toThrow(/SEED_SENHA_ADMIN: .*8 caracteres/);
  });

  it("sem a variável, sorteia: forte e diferente a cada vez", () => {
    const senhas = Array.from({ length: 200 }, () => senhaDoSeed({ [VARIAVEL_SENHA_SEED]: "  " }));
    expect(new Set(senhas.map((s) => s.senha)).size).toBe(200);
    for (const s of senhas) {
      expect(s.sorteada).toBe(true);
      expect(s.senha).toHaveLength(16);
      expect(problemaSenha(s.senha)).toBeNull();
    }
  });

  it("o terminal mostra só a senha sorteada agora", () => {
    const p = { senha: "abc", sorteada: true, criado: true };
    expect(linhaDoLogin("a@b.c", p)).toContain("abc");
    expect(linhaDoLogin("a@b.c", { ...p, sorteada: false })).not.toContain("abc");
    expect(linhaDoLogin("a@b.c", { ...p, criado: false })).not.toContain("abc");
  });

  it("o seed não traz senha escrita", () => {
    const fonte = readFileSync("prisma/seed.ts", "utf8");
    expect(fonte).not.toMatch(/bcrypt\.hash\(\s*["'`]/);
    expect(fonte).not.toContain("admin123");
  });
});
