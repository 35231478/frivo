/**
 * Assinatura do Frivo: o SOMENTE LEITURA por falta de pagamento (depois da carência), no middleware. Regra pura e segura
 * para o Edge: sem banco e sem node:crypto.
 *
 * Como o perfil Contador (lib/acesso/somente-leitura), mas por um motivo que não é do perfil:
 *  - o token traz `assinaturaBloqueada`, do cadastro de agora (lib/sessao-ativa, a cada leitura da sessão no servidor);
 *    quando a situação muda, o cookie é regravado (SincronizarAcesso), sem derrubar a sessão de ninguém;
 *  - todo pedido que grava (POST, PUT, PATCH, DELETE) é recusado com 403, menos o que é da própria conta e a assinatura
 *    (ver as faturas e pagar), que destrava o resto;
 *  - o app do colaborador continua gravando a OS em andamento (ROTAS_DO_CAMPO): o técnico nunca fica preso no meio da OS;
 *  - as telas abrem todas: consultar e exportar continua valendo (também as exportações que saem por POST). Nada é apagado.
 */
import { LIBERADOS_SOMENTE_LEITURA } from "@/lib/acesso/somente-leitura";
import { MENSAGEM_ASSINATURA_BLOQUEADA, MENSAGEM_ASSINATURA_CANCELADA_BLOQUEIO } from "@/lib/assinatura/regras";

export { MENSAGEM_ASSINATURA_BLOQUEADA, MENSAGEM_ASSINATURA_CANCELADA_BLOQUEIO };

/** A frase da recusa: "cancelada" para quem cancelou; "pendente" para a fatura em atraso. */
export const mensagemDoBloqueio = (user: unknown) =>
  !!user && typeof user === "object" && (user as { assinaturaCancelada?: unknown }).assinaturaCancelada === true
    ? MENSAGEM_ASSINATURA_CANCELADA_BLOQUEIO : MENSAGEM_ASSINATURA_BLOQUEADA;

const METODOS_DE_LEITURA = new Set(["GET", "HEAD", "OPTIONS"]);

/** O que grava mesmo com a assinatura em atraso: a própria conta, a assinatura (para pagar e trocar a forma) e encerrar a conta. */
export const LIBERADOS_ASSINATURA_BLOQUEADA = [...LIBERADOS_SOMENTE_LEITURA, "/api/assinatura", "/api/configuracoes/encerrar-conta"] as const;

/**
 * Exportações que saem por POST (por desenho): o somente leitura é "ler e exportar", então passam. A exportação de dados
 * da empresa inteira (SEG-33: POST com a senha) e, nas ações em massa, só as ações que leem (a ação vem no corpo).
 * A cobrança em lote (boletos) NÃO está aqui: emite cobrança, grava.
 */
export const EXPORTACOES_POR_POST = ["/api/configuracoes/exportar-dados", "/api/configuracoes/exportar-dados/baixar"] as const;
export const ACOES_DE_LEITURA_EM_MASSA = { rota: "/api/acoes-massa", acoes: ["exportar", "ids-do-filtro"] } as const;

/**
 * O app do colaborador: a fila do aparelho, a presença, as ajudas da execução e o checklist do veículo sobem mesmo com a
 * assinatura em atraso. Cada rota confere as permissões (lib/permissoes-server › sessaoDoCampo). Quem não começa OS nova é
 * a tela do app (lib/tecnico/assinatura-pendente); criar OS pelo app (/api/tecnico/ordens) fica de fora.
 */
export const ROTAS_DO_CAMPO = ["sync", "posicao", "sessao", "metricas", "atividades", "equipamentos", "checklist-diario", "assinatura", "estoque", "conversas"].map((r) => `/api/tecnico/${r}`);

/** O middleware só lê o corpo quando precisa: bloqueado, gravando, nas ações em massa. */
export const precisaDaAcaoDoCorpo = (pathname: string, metodo: string, user: unknown) =>
  assinaturaBloqueadaNoToken(user) && metodo.toUpperCase() === "POST" && pathname === ACOES_DE_LEITURA_EM_MASSA.rota;

const sob = (pathname: string, r: string) => pathname === r || pathname.startsWith(`${r}/`);

export function assinaturaBloqueadaNoToken(user: unknown): boolean {
  return !!user && typeof user === "object" && (user as { assinaturaBloqueada?: unknown }).assinaturaBloqueada === true;
}

/** null = segue; "grava" = recusar com 403 (API em JSON; página, que só seria um POST de server action, em texto). */
export function decisaoAssinatura(pathname: string, metodo: string, user: unknown, acaoDoCorpo?: unknown): { tipo: "grava"; api: boolean } | null {
  if (!assinaturaBloqueadaNoToken(user)) return null;
  if (METODOS_DE_LEITURA.has(metodo.toUpperCase())) return null;
  if (LIBERADOS_ASSINATURA_BLOQUEADA.some((r) => sob(pathname, r)) || ROTAS_DO_CAMPO.some((r) => sob(pathname, r))) return null;
  if ((EXPORTACOES_POR_POST as readonly string[]).includes(pathname)) return null;
  if (pathname === ACOES_DE_LEITURA_EM_MASSA.rota && (ACOES_DE_LEITURA_EM_MASSA.acoes as readonly unknown[]).includes(acaoDoCorpo)) return null;
  return { tipo: "grava", api: pathname === "/api" || pathname.startsWith("/api/") };
}
