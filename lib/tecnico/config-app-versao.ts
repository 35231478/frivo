/**
 * g4-02 (varredura do app): a "versão" da configuração do app que a página recebeu. A página (/tecnico) e o Meu dia
 * (/api/tecnico/meu-dia) calculam a mesma, do mesmo jeito, no servidor, sobre a configuração da empresa como foi lida
 * (antes de qualquer ajuste da página); o app compara depois de sincronizar e, se a empresa mudou uma chave do App do
 * colaborador, pede a página de novo (sem sair e entrar). Sem banco: só a conta.
 */
import type { ConfigApp } from "@/lib/tecnico/config-app";

/** JSON com as chaves em ordem (o mesmo conteúdo dá o mesmo texto, venha na ordem que vier) */
function ordenado(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenado);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, ordenado((v as Record<string, unknown>)[k])]));
  return v;
}

/** Uma impressão curta (FNV-1a de 32 bits, em base 36) da configuração como o app a usa */
export function versaoConfigApp(config: ConfigApp): string {
  const texto = JSON.stringify(ordenado(config));
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
