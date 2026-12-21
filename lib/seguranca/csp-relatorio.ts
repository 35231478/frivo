/**
 * SEG-16 (varredura de segurança 18/12): leitura dos avisos da CSP em Report-Only que o navegador manda para
 * /api/csp-relatorio (a política está em next.config.ts, politicaDeConteudo).
 *
 * A rota é pública (o portal e os links com token também mandam aviso). Por isso:
 * - lê no máximo 16 KB do corpo (a leitura para ali);
 * - do endereço da página fica só a primeira parte do caminho: em /orcamento/<token>, /relatorio/<token>... o resto
 *   é o token do link público, que não pode ir para o log; do que foi bloqueado, só a origem.
 */
export const MAX_CORPO_CSP = 16 * 1024;

export type AvisoCsp = { pagina: string; diretiva: string; bloqueado: string };

/** O corpo como texto, ou null se passar de MAX_CORPO_CSP (pelo Content-Length ou lendo) */
export async function lerCorpoCsp(req: Request): Promise<string | null> {
  const tamanho = Number(req.headers.get("content-length") ?? "0");
  if (tamanho > MAX_CORPO_CSP || !req.body) return null;
  const leitor = req.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_CORPO_CSP) {
      await leitor.cancel().catch(() => {});
      return null;
    }
    partes.push(value);
  }
  return Buffer.concat(partes).toString("utf8");
}

/** Só a primeira parte do caminho ("https://app/orcamento/abc123?x" vira "/orcamento") */
export function paginaSemToken(endereco: unknown): string {
  if (typeof endereco !== "string" || !endereco) return "?";
  try {
    const primeiro = new URL(endereco, "https://frivo.invalid").pathname.split("/").filter(Boolean)[0];
    return primeiro ? `/${primeiro.slice(0, 40)}` : "/";
  } catch {
    return "?";
  }
}

/** Só a origem do que foi bloqueado ("inline", "eval", "data" ficam como vieram) */
export function origemBloqueada(endereco: unknown): string {
  if (typeof endereco !== "string" || !endereco) return "?";
  if (/^[a-z-]+$/i.test(endereco)) return endereco.slice(0, 20);
  try {
    const url = new URL(endereco);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin.slice(0, 120) : url.protocol;
  } catch {
    return "?";
  }
}

/** Os dois formatos: report-uri ({"csp-report": {...}}) e a Reporting API ([{type: "csp-violation", body: {...}}]) */
export function avisosDoCorpo(json: unknown): AvisoCsp[] {
  const brutos: Record<string, unknown>[] = [];
  if (Array.isArray(json)) {
    for (const r of json.slice(0, 20)) {
      const corpo = (r as { body?: unknown } | null)?.body;
      if (corpo && typeof corpo === "object") brutos.push(corpo as Record<string, unknown>);
    }
  } else if (json && typeof json === "object" && "csp-report" in json) {
    const r = (json as Record<string, unknown>)["csp-report"];
    if (r && typeof r === "object") brutos.push(r as Record<string, unknown>);
  }
  return brutos.map((r) => ({
    pagina: paginaSemToken(r["document-uri"] ?? r.documentURL),
    diretiva: String(r["effective-directive"] ?? r.effectiveDirective ?? r["violated-directive"] ?? "?").slice(0, 40),
    bloqueado: origemBloqueada(r["blocked-uri"] ?? r.blockedURL),
  }));
}
