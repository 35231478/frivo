// ROBÔ DE VARREDURA — travas de segurança (tests/robo/README.md).
// O robô clica em tudo e, nos formulários, grava de verdade: só pode rodar contra um servidor NESTE computador e um banco
// de teste NESTE computador. Qualquer outra coisa é recusada antes de abrir o navegador ou subir o servidor.

/**
 * As empresas dos cenários difíceis (tests/robo/seed-cenarios.ts): a vazia e a sem módulos, cada uma com os quatro perfis.
 * Domínios .exemplo (nenhum e-mail sai para fora); senha: a de demonstração.
 */
export const CENARIOS_EMPRESA = {
  vazia: {
    nome: "Robô Empresa Vazia", emailEmpresa: "contato@robo-vazia.exemplo",
    usuarios: { admin: "admin@robo-vazia.exemplo", financeiro: "financeiro@robo-vazia.exemplo", supervisor: "supervisor@robo-vazia.exemplo", tecnico: "tecnico@robo-vazia.exemplo" },
  },
  modulos: {
    nome: "Robô Sem Módulos", emailEmpresa: "contato@robo-semmodulos.exemplo",
    usuarios: { admin: "admin@robo-semmodulos.exemplo", financeiro: "financeiro@robo-semmodulos.exemplo", supervisor: "supervisor@robo-semmodulos.exemplo", tecnico: "tecnico@robo-semmodulos.exemplo" },
  },
};

/** Os perfis que o tests/robo/seed-robo.ts acrescenta à empresa de demonstração (senha: a de demonstração). */
export const ROBO_FINANCEIRO = { nome: "Fernanda Financeiro (robô)", email: "financeiro.robo@polarclima.exemplo" };
/** Gestor só do operacional (perfil Supervisor) e o usuário com o mínimo (só o painel): app do gestor (tests/robo/app-gestor.mjs). */
export const ROBO_GESTOR = { nome: "Gustavo Gestor Operacional (robô)", email: "gestor.robo@polarclima.exemplo" };
export const ROBO_MINIMO = { nome: "Mirela Mínimo (robô)", email: "minimo.robo@polarclima.exemplo" };
export const ROBO_PORTAL_ADMIN = { nome: "Paulo Portal (robô)", email: "portal.admin.robo@cliente-demo.exemplo" };
export const ROBO_PORTAL_LOCAL = { nome: "Lúcia Local (robô)", email: "portal.local.robo@cliente-demo.exemplo" };
// App do técnico (tests/robo/seed-tecnico.ts): o perfil completo, o parceiro da mesma equipe e o perfil mínimo
export const ROBO_TECNICO_COMPLETO = { nome: "Carla Completa (robô)", email: "tecnico.completo.robo@polarclima.exemplo" };
export const ROBO_TECNICO_PARCEIRO = { nome: "Paulo Parceiro (robô)", email: "tecnico.parceiro.robo@polarclima.exemplo" };
export const ROBO_TECNICO_MINIMO = { nome: "Marcos Mínimo (robô)", email: "tecnico.minimo.robo@polarclima.exemplo" };

const HOSTS_LOCAIS = ["localhost", "127.0.0.1", "::1", "[::1]"];

/** Nome de banco aceito: precisa dizer que é de teste (qa, ci, teste, test, demo, robo, e2e), como palavra do nome. */
export const BANCO_DE_TESTE = /(^|[_-])(qa|ci|teste|test|demo|robo|e2e)([_-]|$)/i;

/** host e nome do banco de uma URL do Postgres ("" quando não dá para ler). */
export function lerBanco(url) {
  try {
    const u = new URL(url ?? "");
    const host = u.hostname || (u.searchParams.get("host")?.startsWith("/") ? "localhost" : "");
    return { host, nome: decodeURIComponent(u.pathname.replace(/^\//, "")) };
  } catch {
    return { host: "", nome: "" };
  }
}

/** Motivo para recusar o banco, ou null se é um banco de teste local. */
export function motivoBanco(url) {
  if (!url) return "DATABASE_URL não definida";
  const { host, nome } = lerBanco(url);
  if (!HOSTS_LOCAIS.includes(host)) return `o banco não é local (host "${host || "?"}")`;
  if (!BANCO_DE_TESTE.test(nome)) return `o banco "${nome || "?"}" não tem nome de banco de teste (qa, ci, teste, demo, robo, e2e)`;
  return null;
}

/** Motivo para recusar o endereço do sistema, ou null se é http://localhost[:porta]. */
export function motivoEndereco(base) {
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(base ?? "")) return `o endereço "${base ?? ""}" não é http://localhost:porta`;
  return null;
}

export function exigirBancoDeTeste(url = process.env.DATABASE_URL) {
  const m = motivoBanco(url);
  if (m) throw new Error(`Robô recusado: ${m}. Ele só roda contra a base de QA local.`);
}

export function exigirEnderecoDeTeste(base) {
  const m = motivoEndereco(base);
  if (m) throw new Error(`Robô recusado: ${m}. Ele só roda contra o sistema local.`);
}

/** Um host que o navegador e o servidor podem acessar (o resto é bloqueado). */
export const hostLocal = (host) => HOSTS_LOCAIS.includes(String(host ?? "").toLowerCase());

/**
 * Variáveis que ligam serviços de fora. O servidor do robô sobe com todas vazias (vazias, e não ausentes: assim nenhum
 * arquivo .env as traz de volta). Com elas vazias o sistema cai no caminho "não configurado"; o bloqueio de rede
 * (bloquear-rede.cjs) pega o que sobrar, inclusive as credenciais que ficam no banco, por empresa.
 */
export const VARIAVEIS_EXTERNAS = [
  "ANTHROPIC_API_KEY", // IA
  "META_APP_ID", "META_APP_SECRET", "META_ES_CONFIG_ID", "WHATSAPP_VERIFY_TOKEN", // WhatsApp (Meta)
  "TERMOFRIO_EMPRESA_ID", "TERMOFRIO_WHATSAPP", "TERMOFRIO_EMAIL_NOTIFICACAO", // avisos da TermoFrio
  "SITE_API_TOKEN", // integração com o site
  "NFSE_EMISSAO_PRODUCAO", // vazia = NFS-e em homologação
  "BLOB_READ_WRITE_TOKEN", // anexos na Vercel Blob
  "VAPID_SUBJECT", // push
  "CRON_SECRET",
];
