/**
 * TELA INICIAL (anotações 02/12) — a regra pura (lib/inicio/tela-inicial): a escolha da pessoa → o padrão da empresa →
 * a tela de sempre, só o que a pessoa pode ver (permissão e módulo ligado); escritório × app de campo pelo modo
 * técnico; o catálogo bate com o portão do middleware; a leitura e a validação do que é gravado.
 * E os pontos que levavam ao "/dashboard" fixo: o middleware manda o logado ao /inicio, o técnico pode abrir /inicio,
 * o login sem destino e o app instalado começam no /inicio.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PRESETS, montarPermissoes, permissoesTotais, permissoesVazias, portaoBarra, type Permissoes } from "@/lib/permissoes";
import { destinoModoTecnico } from "@/lib/tecnico/modo";
import {
  OPCOES_TELA_INICIAL, PADRAO_EMPRESA, ROTA_INICIO, TELA_DE_SEMPRE, aplicarPreferenciaInicio, alteracaoPreferenciaInicioSchema,
  configTelaInicialSchema, contextoDoUsuario, lerPreferenciaInicio, opcoesVisiveis, resolverTelaInicial, rotaDeSempre,
  type QuemInicia,
} from "@/lib/inicio/tela-inicial";
import { destinoPosLogin } from "@/components/auth/login-form";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (p: string) => fs.readFileSync(path.join(RAIZ, p), "utf8");

const admin: QuemInicia = { role: "ADMIN", permissoes: permissoesTotais() };
const operador = (p: Record<string, string[]>): QuemInicia => ({ role: "OPERADOR", permissoes: montarPermissoes(p as never) });
const comCalendario = operador({ calendario: ["visualizar"], ordens: ["visualizar"] });
const semCalendario = operador({ ordens: ["visualizar"], clientes: ["visualizar"] });
const tecnico: QuemInicia = { role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" };
const rota = (e: Parameters<typeof resolverTelaInicial>[0]) => resolverTelaInicial(e).rota;

describe("a decisão (resolverTelaInicial)", () => {
  it("sem nada gravado: o padrão da empresa — Calendário no escritório, Meu dia no app", () => {
    expect(PADRAO_EMPRESA).toEqual({ escritorio: "calendario", campo: "meu-dia" });
    expect(resolverTelaInicial({ quem: admin, empresa: null, preferencia: null })).toEqual({ contexto: "escritorio", id: "calendario", rota: "/calendario", origem: "empresa" });
    expect(resolverTelaInicial({ quem: comCalendario, empresa: null, preferencia: null }).rota).toBe("/calendario");
    expect(resolverTelaInicial({ quem: tecnico, empresa: null, preferencia: null })).toEqual({ contexto: "campo", id: "meu-dia", rota: "/tecnico", origem: "empresa" });
  });

  it("sem permissão de calendário: cai na tela inicial de antes (/dashboard), não na sem-permissão", () => {
    expect(resolverTelaInicial({ quem: semCalendario, empresa: { escritorio: "calendario" }, preferencia: null }))
      .toEqual({ contexto: "escritorio", id: "dashboard", rota: "/dashboard", origem: "sempre" });
    // perfil vazio (só o dashboard) e sem quem
    expect(rota({ quem: { role: "OPERADOR", permissoes: permissoesVazias() }, empresa: null, preferencia: null })).toBe("/dashboard");
    expect(rota({ quem: null, empresa: null, preferencia: null })).toBe("/dashboard");
  });

  it("a empresa escolhe (nada fixo): Dashboard, Pendências, OS, Estoque, Financeiro; Agenda no app", () => {
    expect(rota({ quem: admin, empresa: { escritorio: "dashboard" }, preferencia: null })).toBe("/dashboard");
    expect(rota({ quem: semCalendario, empresa: { escritorio: "pendencias" }, preferencia: null })).toBe("/pendencias");
    expect(rota({ quem: semCalendario, empresa: { escritorio: "ordens" }, preferencia: null })).toBe("/ordens");
    expect(rota({ quem: admin, empresa: { escritorio: "estoque" }, preferencia: null })).toBe("/estoque");
    expect(rota({ quem: admin, empresa: { escritorio: "financeiro" }, preferencia: null })).toBe("/financeiro");
    expect(rota({ quem: tecnico, empresa: { escritorio: "dashboard", campo: "agenda" }, preferencia: null })).toBe("/tecnico?ver=agenda");
  });

  it("a escolha da pessoa vence a da empresa; cada contexto lê só a sua", () => {
    expect(resolverTelaInicial({ quem: admin, empresa: { escritorio: "calendario" }, preferencia: { escritorio: "pendencias" } }))
      .toMatchObject({ rota: "/pendencias", origem: "usuario" });
    expect(rota({ quem: tecnico, empresa: { campo: "meu-dia" }, preferencia: { campo: "agenda" } })).toBe("/tecnico?ver=agenda");
    // a escolha do escritório não vale no app (e vice-versa)
    expect(rota({ quem: tecnico, empresa: null, preferencia: { escritorio: "pendencias" } })).toBe("/tecnico");
    expect(rota({ quem: admin, empresa: null, preferencia: { campo: "agenda" } })).toBe("/calendario");
  });

  it("a escolha da pessoa que ela não pode mais ver: vale a da empresa; nem essa → a de sempre", () => {
    const estoquista = operador({ estoque: ["visualizar"] });
    // perdeu o Financeiro: volta à da empresa (Estoque, que ela vê)
    expect(resolverTelaInicial({ quem: estoquista, empresa: { escritorio: "estoque" }, preferencia: { escritorio: "financeiro" } }))
      .toMatchObject({ rota: "/estoque", origem: "empresa" });
    // nem a da empresa (Calendário): Dashboard
    expect(resolverTelaInicial({ quem: estoquista, empresa: { escritorio: "calendario" }, preferencia: { escritorio: "financeiro" } }))
      .toMatchObject({ rota: "/dashboard", origem: "sempre" });
  });

  it("módulo desligado na empresa: a tela dele não abre para ninguém (nem para o administrador)", () => {
    const desligados = new Set(["estoque"]);
    expect(rota({ quem: admin, empresa: { escritorio: "estoque" }, preferencia: null, desligados })).toBe("/dashboard");
    expect(rota({ quem: admin, empresa: { escritorio: "calendario" }, preferencia: { escritorio: "estoque" }, desligados })).toBe("/calendario");
    expect(opcoesVisiveis("escritorio", admin, desligados).map((o) => o.id)).not.toContain("estoque");
    // o núcleo não desliga (nem por uma linha torta na tabela)
    expect(rota({ quem: admin, empresa: null, preferencia: null, desligados: new Set(["calendario", "dashboard"]) })).toBe("/calendario");
  });

  it("id que saiu do catálogo (gravado por fora) não quebra: é ignorado", () => {
    expect(rota({ quem: admin, empresa: { escritorio: "relatorios" }, preferencia: { escritorio: "x" } as never })).toBe("/dashboard");
    expect(rota({ quem: tecnico, empresa: { campo: "calendario" }, preferencia: null })).toBe("/tecnico");
  });

  it("app de campo = modo técnico (o mesmo que trava o técnico no app), não o aparelho", () => {
    expect(contextoDoUsuario(tecnico)).toBe("campo");
    expect(contextoDoUsuario({ role: "OPERADOR", permissoes: PRESETS.TECNICO, tecnicoId: "t1" })).toBe("campo");
    // Pacote F: o perfil de Técnico sem ficha ligada vai ao app, que avisa "não está ligado a um técnico ativo"
    expect(contextoDoUsuario({ role: "OPERADOR", permissoes: PRESETS.TECNICO, tecnicoId: null })).toBe("campo");
    // perfil só de consulta (menos que o de Técnico) sem ficha: segue no escritório
    expect(contextoDoUsuario(comCalendario)).toBe("escritorio");
    expect(contextoDoUsuario(admin)).toBe("escritorio");
    expect(contextoDoUsuario(null)).toBe("escritorio");
    // o técnico com permissão de calendário NÃO vai ao Calendário do escritório: o app de campo dele é Meu dia
    expect(PRESETS.TECNICO.calendario?.visualizar).toBe(true);
    expect(rota({ quem: tecnico, empresa: { escritorio: "calendario" }, preferencia: null })).toBe("/tecnico");
  });

  it("a tela de sempre (banco fora do ar): /dashboard no escritório, /tecnico no app", () => {
    expect(TELA_DE_SEMPRE).toEqual({ escritorio: "dashboard", campo: "meu-dia" });
    expect(rotaDeSempre(admin)).toBe("/dashboard");
    expect(rotaDeSempre(tecnico)).toBe("/tecnico");
  });
});

describe("o catálogo", () => {
  it("ids únicos; padrão e tela de sempre estão no catálogo; a tela de sempre não pede permissão nem módulo desligável", () => {
    for (const c of ["escritorio", "campo"] as const) {
      const ids = OPCOES_TELA_INICIAL[c].map((o) => o.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(PADRAO_EMPRESA[c]);
      expect(ids).toContain(TELA_DE_SEMPRE[c]);
    }
    expect(OPCOES_TELA_INICIAL.escritorio.find((o) => o.id === "dashboard")!.permissao).toBeUndefined();
  });

  it("quem pode ver a opção passa no portão do middleware daquela rota (nada de cair em /sem-permissao)", () => {
    const perfis: Permissoes[] = [permissoesVazias(), PRESETS.TECNICO, montarPermissoes({ calendario: ["visualizar"] }), montarPermissoes({ estoque: ["visualizar"] }), montarPermissoes({ financeiro: ["visualizar"] }), montarPermissoes({ ordens: ["visualizar"] })];
    for (const permissoes of perfis) {
      const quem = { role: "OPERADOR", permissoes };
      for (const o of opcoesVisiveis("escritorio", quem)) expect(portaoBarra(o.rota.split("?")[0], permissoes, "OPERADOR"), `${o.id}`).toBe(false);
    }
    // e quem não pode ver, o portão barraria (a regra é a mesma)
    expect(portaoBarra("/calendario", permissoesVazias(), "OPERADOR")).toBe(true);
    expect(opcoesVisiveis("escritorio", { role: "OPERADOR", permissoes: permissoesVazias() }).map((o) => o.id)).toEqual(["dashboard", "pendencias"]);
  });

  it("o Perfil só mostra o que a pessoa vê: técnico vê Meu dia e Agenda; perfil sem OS não vê nada no app", () => {
    expect(opcoesVisiveis("campo", tecnico).map((o) => o.id)).toEqual(["meu-dia", "agenda"]);
    expect(opcoesVisiveis("campo", { role: "OPERADOR", permissoes: permissoesVazias() })).toEqual([]);
    // Frivo IA é módulo contratado à parte (desligado por padrão): sem a linha ligada, fica fora; ligado, entra
    expect(opcoesVisiveis("escritorio", admin).map((o) => o.id)).toEqual(OPCOES_TELA_INICIAL.escritorio.map((o) => o.id).filter((id) => id !== "frivo-ia"));
    expect(opcoesVisiveis("escritorio", admin, new Set()).map((o) => o.id)).toEqual(OPCOES_TELA_INICIAL.escritorio.map((o) => o.id));
  });
});

describe("Frivo IA como tela inicial (Fase 1, PR4)", () => {
  const ligado = new Set<string>();
  const frivo = OPCOES_TELA_INICIAL.escritorio.find((o) => o.id === "frivo-ia")!;

  it("é uma opção do escritório que abre a página cheia /frivo-ia, presa ao módulo frivoIa; não existe no app de campo", () => {
    expect(frivo).toMatchObject({ rotulo: "Frivo IA", rota: "/frivo-ia", modulo: "frivoIa" });
    expect(OPCOES_TELA_INICIAL.campo.map((o) => o.id)).not.toContain("frivo-ia");
    expect(ler("lib/navegacao/paginas-painel.ts")).toMatch(/"\/frivo-ia"/);
  });

  it("só aparece com o módulo ligado E alguma permissão que o Frivo IA consulta", () => {
    expect(opcoesVisiveis("escritorio", admin, new Set(["frivoIa"])).map((o) => o.id)).not.toContain("frivo-ia");
    expect(opcoesVisiveis("escritorio", { role: "OPERADOR", permissoes: permissoesVazias() }, ligado).map((o) => o.id)).not.toContain("frivo-ia");
    expect(opcoesVisiveis("escritorio", operador({ financeiro: ["visualizar"] }), ligado).map((o) => o.id)).toContain("frivo-ia");
    expect(opcoesVisiveis("escritorio", operador({ pmoc: ["visualizar"] }), ligado).map((o) => o.id)).toContain("frivo-ia");
  });

  it("escolhida pela empresa e o módulo desligado depois: cai na tela de sempre, nada quebra", () => {
    expect(rota({ quem: admin, empresa: { escritorio: "frivo-ia" }, preferencia: null, desligados: ligado })).toBe("/frivo-ia");
    expect(rota({ quem: admin, empresa: { escritorio: "frivo-ia" }, preferencia: null, desligados: new Set(["frivoIa"]) })).toBe("/dashboard");
    expect(rota({ quem: admin, empresa: { escritorio: "calendario" }, preferencia: { escritorio: "frivo-ia" }, desligados: new Set(["frivoIa"]) })).toBe("/calendario");
  });

  it("as permissões da opção são as mesmas que liberam alguma ferramenta do Frivo IA (sem opção que abre página vazia)", () => {
    const fonte = ler("lib/ia/ferramentas.ts") + ler("lib/ia/ferramentas-fase1.ts");
    const modulosDasFerramentas = new Set([...fonte.matchAll(/exige:\s*\[\s*\[\s*"(\w+)",\s*"visualizar"/g)].map((m) => m[1]));
    expect(modulosDasFerramentas.size).toBeGreaterThan(0);
    expect(new Set(frivo.algumaPermissao!.map(([m]) => m))).toEqual(modulosDasFerramentas);
    expect(frivo.algumaPermissao!.every(([, a]) => a === "visualizar")).toBe(true);
  });
});

describe("o que é gravado", () => {
  it("configuração da empresa: as duas telas, só do catálogo, nada além", () => {
    expect(configTelaInicialSchema.safeParse({ escritorio: "dashboard", campo: "agenda" }).success).toBe(true);
    for (const ruim of [{ escritorio: "agenda", campo: "agenda" }, { escritorio: "dashboard", campo: "dashboard" }, { escritorio: "dashboard" }, { escritorio: "dashboard", campo: "meu-dia", x: 1 }, null, "calendario"]) {
      expect(configTelaInicialSchema.safeParse(ruim).success, JSON.stringify(ruim)).toBe(false);
    }
  });

  it("preferência pessoal: só do catálogo do contexto; null = voltar ao padrão; corpo vazio recusado", () => {
    expect(alteracaoPreferenciaInicioSchema.safeParse({ escritorio: "pendencias" }).success).toBe(true);
    expect(alteracaoPreferenciaInicioSchema.safeParse({ campo: null }).success).toBe(true);
    for (const ruim of [{}, { escritorio: "meu-dia" }, { campo: "calendario" }, { escritorio: "/admin" }, { outra: "x" }, null]) {
      expect(alteracaoPreferenciaInicioSchema.safeParse(ruim).success, JSON.stringify(ruim)).toBe(false);
    }
    expect(aplicarPreferenciaInicio({ escritorio: "ordens", campo: "agenda" }, { escritorio: null })).toEqual({ campo: "agenda" });
    expect(aplicarPreferenciaInicio({ campo: "agenda" }, { escritorio: "pendencias" })).toEqual({ campo: "agenda", escritorio: "pendencias" });
  });

  it("lerPreferenciaInicio: o que veio torto do banco vira 'usar o padrão da empresa'", () => {
    expect(lerPreferenciaInicio({ escritorio: "ordens", campo: "agenda" })).toEqual({ escritorio: "ordens", campo: "agenda" });
    expect(lerPreferenciaInicio({ escritorio: "meu-dia", campo: 3 })).toEqual({});
    for (const v of [null, "x", [], 7]) expect(lerPreferenciaInicio(v)).toEqual({});
  });
});

describe("os pontos de entrada vão ao /inicio", () => {
  it("o técnico pode abrir /inicio (o modo técnico não manda para o aviso de área restrita)", () => {
    expect(ROTA_INICIO).toBe("/inicio");
    expect(destinoModoTecnico("/inicio")).toBeNull();
    expect(destinoModoTecnico("/dashboard")).toBe("/tecnico?aviso=restrito");
  });

  it("login sem destino (ou com destino de fora) começa no /inicio; com destino local, vai ao destino", () => {
    expect(destinoPosLogin(null)).toBe("/inicio");
    expect(destinoPosLogin("https://evil.example")).toBe("/inicio");
    expect(destinoPosLogin("/ordens/1")).toBe("/ordens/1");
  });

  it("o app instalado abre no /inicio; nenhum 'Início' aponta para /dashboard fixo", () => {
    expect(JSON.parse(ler("public/manifest.json")).start_url).toBe("/inicio");
    expect(ler("middleware.ts")).not.toMatch(/"\/dashboard"/);
    for (const f of ["components/layout/mobile-bottom-nav.tsx", "components/layout/header.tsx", "app/(dashboard)/sem-permissao/page.tsx", "app/(dashboard)/instalar/page.tsx", "app/(auth)/trocar-senha/page.tsx"]) {
      expect(ler(f), f).not.toMatch(/href="\/dashboard"|backHref="\/dashboard"|: "\/dashboard"/);
      expect(ler(f), f).toContain("ROTA_INICIO");
    }
  });
});
