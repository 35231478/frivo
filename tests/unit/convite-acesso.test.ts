/**
 * CONVITE DE ACESSO — a regra pura (lib/acesso/convite-estado) e o token (lib/acesso/convite-acesso):
 *  - a situação que a tela mostra (sem acesso, convite enviado, expirado, ativo, bloqueado) a partir do login e dos convites;
 *  - "aguardando senha" só para quem foi convidado e nunca criou a senha (login antigo, com senha do gestor, não);
 *  - o link só volta para quem convida enquanto a pessoa nunca entrou;
 *  - a mensagem do WhatsApp leva o link e a validade — nunca uma senha;
 *  - o token: 256 bits aleatórios, guardado só como hash (sha256), e não se confunde com o link assinado antigo.
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  aguardandoSenha, conviteValendo, mensagemDoConvite, podeReceberLink, situacaoDoAcesso, VALIDADE_CONVITE_HORAS,
} from "@/lib/acesso/convite-estado";
import { ehTokenDeConvite, hashDoToken, linkDoConvite, novoTokenConvite } from "@/lib/acesso/convite-acesso";

const H = 3600_000;
const AGORA = Date.parse("2026-12-03T15:00:00.000Z");
const convite = (o: Partial<{ criadoEm: number; expiraEm: number; encerradoMotivo: string | null; emailEnviado: boolean; enviadoPorNome: string }> = {}) => ({
  criadoEm: new Date(o.criadoEm ?? AGORA - H), expiraEm: new Date(o.expiraEm ?? AGORA + 71 * H),
  encerradoEm: o.encerradoMotivo ? new Date(AGORA - 1000) : null, encerradoMotivo: o.encerradoMotivo ?? null,
  emailEnviado: o.emailEnviado ?? true, enviadoPorNome: o.enviadoPorNome ?? "Ana Fictícia",
});
const novo = { ativo: true, ultimoAcesso: null };
const veterano = { ativo: true, ultimoAcesso: new Date(AGORA - 24 * H) };

describe("situação do acesso", () => {
  it("sem login: sem acesso, e pode convidar", () => {
    expect(situacaoDoAcesso(null, [], AGORA)).toEqual({ situacao: "SEM_ACESSO", convite: null, podeConvidar: true });
  });

  it("convite valendo: convite enviado — quando, por quem, expira em, se o e-mail saiu", () => {
    const e = situacaoDoAcesso(novo, [convite()], AGORA);
    expect(e.situacao).toBe("CONVITE_ENVIADO");
    expect(e.convite).toEqual({ enviadoEm: new Date(AGORA - H).toISOString(), enviadoPor: "Ana Fictícia", expiraEm: new Date(AGORA + 71 * H).toISOString(), emailEnviado: true });
    expect(e.podeConvidar).toBe(true);
  });

  it("o convite mais novo é o que aparece (o anterior foi substituído)", () => {
    const e = situacaoDoAcesso(novo, [convite({ criadoEm: AGORA - 10 * H, encerradoMotivo: "SUBSTITUIDO", enviadoPorNome: "Velho" }), convite({ enviadoPorNome: "Bia" })], AGORA);
    expect(e.convite?.enviadoPor).toBe("Bia");
  });

  it("venceu sem uso: convite expirado (mostra o último)", () => {
    const e = situacaoDoAcesso(novo, [convite({ criadoEm: AGORA - 80 * H, expiraEm: AGORA - 8 * H })], AGORA);
    expect(e.situacao).toBe("CONVITE_EXPIRADO");
    expect(e.convite?.expiraEm).toBe(new Date(AGORA - 8 * H).toISOString());
  });

  it("usou o link: ativo; bloqueado depois: bloqueado", () => {
    expect(situacaoDoAcesso(novo, [convite({ encerradoMotivo: "USADO" })], AGORA).situacao).toBe("ATIVO");
    expect(situacaoDoAcesso({ ativo: false, ultimoAcesso: null }, [convite({ encerradoMotivo: "USADO" })], AGORA).situacao).toBe("BLOQUEADO");
  });

  it("convite cancelado antes de criar a senha (login inativo): sem acesso", () => {
    expect(situacaoDoAcesso({ ativo: false, ultimoAcesso: null }, [convite({ encerradoMotivo: "CANCELADO" })], AGORA).situacao).toBe("SEM_ACESSO");
  });

  it("login antigo (senha do gestor, sem convite): ativo / bloqueado, nunca 'aguardando'", () => {
    expect(situacaoDoAcesso(novo, [], AGORA).situacao).toBe("ATIVO");
    expect(situacaoDoAcesso({ ativo: false, ultimoAcesso: null }, [], AGORA).situacao).toBe("BLOQUEADO");
    expect(aguardandoSenha(novo, [])).toBe(false);
  });

  it("senha definida pelo gestor (Avançado) ou pelo 'Esqueci minha senha' conta como senha criada", () => {
    expect(aguardandoSenha(novo, [{ encerradoMotivo: "SENHA_MANUAL" }])).toBe(false);
    expect(aguardandoSenha(novo, [{ encerradoMotivo: "SENHA_DEFINIDA" }])).toBe(false);
    expect(aguardandoSenha(novo, [{ encerradoMotivo: "SUBSTITUIDO" }, { encerradoMotivo: null }])).toBe(true);
    expect(situacaoDoAcesso(novo, [convite({ encerradoMotivo: "SENHA_MANUAL" })], AGORA).situacao).toBe("ATIVO");
  });

  it("quem já entrou: nunca aguardando, e o link não volta para quem convida", () => {
    expect(aguardandoSenha(veterano, [convite()])).toBe(false);
    expect(podeReceberLink(veterano)).toBe(false);
    expect(podeReceberLink(novo)).toBe(true);
    expect(podeReceberLink(null)).toBe(true);
    expect(situacaoDoAcesso(veterano, [], AGORA)).toMatchObject({ situacao: "ATIVO", podeConvidar: false });
  });

  it("quem criou a senha pelo link (ou pelo “Esqueci”) e ainda não entrou: o link também não volta para quem convida", () => {
    expect(podeReceberLink(novo, [{ encerradoMotivo: "USADO" }])).toBe(false);
    expect(podeReceberLink(novo, [{ encerradoMotivo: "SENHA_DEFINIDA" }])).toBe(false);
    // a senha manual o gestor já sabia; convite substituído/cancelado não criou senha
    expect(podeReceberLink(novo, [{ encerradoMotivo: "SENHA_MANUAL" }, { encerradoMotivo: "SUBSTITUIDO" }, { encerradoMotivo: "CANCELADO" }])).toBe(true);
    expect(situacaoDoAcesso(novo, [convite({ encerradoMotivo: "USADO" })], AGORA)).toMatchObject({ situacao: "ATIVO", podeConvidar: false });
  });

  it("valendo = não encerrado e antes da validade (a validade é exclusiva)", () => {
    expect(conviteValendo({ encerradoEm: null, expiraEm: new Date(AGORA + 1) }, AGORA)).toBe(true);
    expect(conviteValendo({ encerradoEm: null, expiraEm: new Date(AGORA) }, AGORA)).toBe(false);
    expect(conviteValendo({ encerradoEm: new Date(AGORA - 1), expiraEm: new Date(AGORA + H) }, AGORA)).toBe(false);
  });
});

describe("mensagem do convite (WhatsApp)", () => {
  it("leva o primeiro nome, a empresa, o link e a validade — nada de senha", () => {
    const m = mensagemDoConvite({ nome: "João Fictício Silva", empresa: "Clima Fictícia", link: "https://app.exemplo/definir-senha?token=abc", expiraEm: "2026-12-06T15:00:00.000Z" });
    expect(m).toContain("João, o acesso ao sistema");
    expect(m).toContain("sistema de Clima Fictícia");
    expect(m).toContain("https://app.exemplo/definir-senha?token=abc");
    expect(m).toContain("06/12");
    expect(m.toLowerCase()).not.toMatch(/senha:|senha provis/);
  });
  it("a validade é de 72 horas", () => { expect(VALIDADE_CONVITE_HORAS).toBe(72); });
});

describe("token do convite", () => {
  it("aleatório, 256 bits, base64url sem ponto; o hash é sha256 (o token não sai do hash)", () => {
    const a = novoTokenConvite(); const b = novoTokenConvite();
    expect(a).not.toBe(b);
    expect(Buffer.from(a, "base64url")).toHaveLength(32);
    expect(a).not.toContain(".");
    expect(ehTokenDeConvite(a)).toBe(true);
    expect(hashDoToken(a)).toBe(createHash("sha256").update(a).digest("base64url"));
    expect(hashDoToken(a)).not.toContain(a);
  });
  it("o link assinado antigo (corpo.assinatura) e lixo não passam por token de convite", () => {
    expect(ehTokenDeConvite("eyJ1IjoieCJ9.assinatura")).toBe(false);
    expect(ehTokenDeConvite("")).toBe(false);
    expect(ehTokenDeConvite("a".repeat(500))).toBe(false);
    expect(ehTokenDeConvite("../../etc/passwd")).toBe(false);
  });
  it("o link aponta para /definir-senha com o token codificado (sem barra dupla)", () => {
    expect(linkDoConvite("https://app.exemplo/", "tok_en-1")).toBe("https://app.exemplo/definir-senha?token=tok_en-1");
  });
});
