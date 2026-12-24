/**
 * Opções de Configurações que não tinham prova do efeito: cada uma mudada nos dois sentidos, lida por quem age (Prisma real).
 *  - portal: cor, logo e boas-vindas; tipos de problema, motivos de urgência e motivos de pausa (ordem e ativo);
 *  - e-mail: ativo, remetente, nome, e-mail de resposta, modelo ativo e texto do modelo (provedor falso);
 *  - envio do relatório: modo e mensagem.
 *   PG_TESTE_URL="postgresql://postgres@localhost/frivo_qa_r1" npx vitest run tests/unit/opcoes-dois-sentidos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { MENSAGEM_PADRAO, montarMensagem } from "@/lib/relatorio-envio/regras";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_opcoes_2s_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const provedor = vi.hoisted(() => ({ saiu: [] as any[] }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { provedor.saiu.push(m); return { data: { id: "r1" } }; } }; } }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/portal-auth", () => ({ portalAuth: vi.fn() }));

describe.skipIf(!URL_PG)("opções nos dois sentidos (PostgreSQL real)", () => {
  let prisma: any;
  const configurar = (data: object) => prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", ...data }, update: data });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia Ltda", nomeFantasia: "Clima Fictícia", cnpj: "45.723.174/0001-10", email: "contato@ficticio.test", logo: "logo-da-empresa" } });
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("portal: cor, logo e boas-vindas; vazios, os da empresa e do sistema", async () => {
    const { getPortalBranding } = await import("@/lib/portal-server");
    const { acento } = await import("@/lib/ui/tokens");
    const ler = async () => { const { cor, logo, boasVindas } = await getPortalBranding("e1"); return { cor, logo, boasVindas }; };
    expect(await ler()).toEqual({ cor: acento.DEFAULT, logo: "logo-da-empresa", boasVindas: null });
    await configurar({ portalCorPrimaria: "#113355", portalLogo: "logo-do-portal", portalBoasVindas: "Chamados e relatórios." });
    expect(await ler()).toEqual({ cor: "#113355", logo: "logo-do-portal", boasVindas: "Chamados e relatórios." });
    await configurar({ portalCorPrimaria: null, portalLogo: null, portalBoasVindas: null });
    expect(await ler()).toEqual({ cor: acento.DEFAULT, logo: "logo-da-empresa", boasVindas: null });
  });

  it("tipos de problema, motivos de urgência e de pausa: a ordem manda, e o inativo sai e volta", async () => {
    const { tiposProblemaDaEmpresa, motivosUrgenciaDaEmpresa } = await import("@/lib/portal/chamado-urgencia-server");
    const { motivosDaEmpresa } = await import("@/lib/pausas/servidor");
    const casos = [
      { tabela: prisma.tipoProblema, extra: {}, ler: () => tiposProblemaDaEmpresa("e1") },
      { tabela: prisma.motivoUrgencia, extra: { nivel: "URGENTE" }, ler: () => motivosUrgenciaDaEmpresa("e1") },
      { tabela: prisma.motivoPausa, extra: {}, ler: () => motivosDaEmpresa("e1") },
    ];
    for (const c of casos) {
      await c.tabela.createMany({ data: [{ empresaId: "e1", nome: "Alfa", ordem: 2, ...c.extra }, { empresaId: "e1", nome: "Beta", ordem: 1, ...c.extra }] });
      const nomes = async () => (await c.ler()).map((x: { nome: string }) => x.nome);
      const mudar = (nome: string, data: object) => c.tabela.updateMany({ where: { empresaId: "e1", nome }, data });
      expect(await nomes()).toEqual(["Beta", "Alfa"]);
      await mudar("Beta", { ordem: 3 });
      expect(await nomes()).toEqual(["Alfa", "Beta"]);
      await mudar("Alfa", { ativo: false });
      expect(await nomes()).toEqual(["Beta"]);
      await mudar("Alfa", { ativo: true });
      expect(await nomes()).toEqual(["Alfa", "Beta"]);
    }
  });

  it("e-mail: ativo, remetente, nome, resposta e o modelo", async () => {
    const { enviarEmail } = await import("@/lib/email");
    const { criptografar } = await import("@/lib/crypto");
    const mandar = async () => {
      provedor.saiu = [];
      const r = await enviarEmail("e1", { tipo: "OS_COMENTARIO", para: "cliente@ficticio.test", variaveis: { cliente_nome: "Cliente", numero_os: "12", autor_comentario: "Ana", mensagem_comentario: "Texto", anexos_comentario: "", link_portal: "" } });
      return { r, m: provedor.saiu[0] };
    };
    const cfg = (data: object) => prisma.emailConfig.update({ where: { empresaId: "e1" }, data });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: false, apiKey: criptografar("chave-falsa"), remetente: "envio@ficticio.test", nomeRemetente: "Atendimento" } });
    expect(await mandar()).toMatchObject({ r: { ok: false, erro: "E-mail não configurado ou inativo." }, m: undefined });

    await cfg({ ativo: true });
    const a = (await mandar()).m;
    expect(a.from).toContain("Atendimento");
    expect(a.from).toContain("envio@ficticio.test");
    expect(a.replyTo).toBe("contato@ficticio.test"); // sem e-mail de resposta, o do cadastro da empresa

    await cfg({ remetente: "avisos@ficticio.test", nomeRemetente: null, replyTo: "resposta@ficticio.test" });
    const b = (await mandar()).m;
    expect(b.from).toContain("avisos@ficticio.test");
    expect(b.from).not.toContain("Atendimento");
    expect(b.replyTo).toBe("resposta@ficticio.test");

    const modelo = { empresaId: "e1", tipo: "OS_COMENTARIO", nome: "Comentário", assunto: "Recado da OS {{numero_os}}", corpo: "<p>Corpo próprio</p>" };
    await prisma.emailTemplate.create({ data: { ...modelo, ativo: true } });
    const c = (await mandar()).m;
    expect(c.subject).toBe("Recado da OS 12");
    expect(c.html).toContain("Corpo próprio");
    await prisma.emailTemplate.updateMany({ where: { empresaId: "e1" }, data: { ativo: false } });
    expect(await mandar()).toMatchObject({ r: { ok: false }, m: undefined });
    await prisma.emailTemplate.deleteMany({ where: { empresaId: "e1" } });
    expect((await mandar()).m.subject).not.toBe("Recado da OS 12"); // de volta ao texto do sistema
  });

  it("envio do relatório: o modo e a mensagem gravados são os que o envio lê", async () => {
    const { configDoEnvio, salvarConfigEnvio } = await import("@/lib/relatorio-envio/server");
    const dados = { contato_nome: "Rita", servico: "Limpeza", quantidade_equipamentos: "2", localizacao: "Matriz", numero_os: "OS-12", link_relatorio: "https://ficticio.test/r/x", empresa_nome: "Clima Fictícia" };
    const texto = async () => montarMensagem((await configDoEnvio("e1")).mensagem, dados);
    const deFabrica = montarMensagem(MENSAGEM_PADRAO, dados);
    expect(await texto()).toBe(deFabrica);
    await salvarConfigEnvio("e1", { modo: "AUTOMATICO", mensagem: "Relatório da {{numero_os}}: {{link_relatorio}}" });
    expect(await texto()).toBe("Relatório da OS-12: https://ficticio.test/r/x");
    expect((await configDoEnvio("e1")).modo).toBe("AUTOMATICO");
    await salvarConfigEnvio("e1", { modo: "CONFERIR", mensagem: null });
    expect([(await configDoEnvio("e1")).modo, await texto()]).toEqual(["CONFERIR", deFabrica]);
  });
});
