"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { acessoMudou } from "@/lib/acesso/acesso-atual";
import { comMarcaDoCampo, type Permissoes } from "@/lib/permissoes";
import { useTecnico } from "@/components/tecnico/contexto";

/** No máximo uma conferência a cada 30 s (a sincronização roda a cada gravação). */
export const INTERVALO_CONFERIR_ACESSO_MS = 30_000;

type SessaoLida = { user?: { role?: unknown; permissoes?: unknown; acessoMudou?: unknown } } | null | undefined;

/**
 * A página precisa ser montada de novo com o acesso de agora?
 *  - `acessoMudou`: o cookie estava velho (o servidor acabou de regravá-lo);
 *  - papel ou permissões da sessão diferentes dos que a página recebeu (a página veio da cópia guardada pelo
 *    service worker, com o acesso de quando foi guardada). A assinatura em atraso (ou paga) também muda: a marca vai nelas.
 * Sessão encerrada (null) não recarrega: o indicador do topo já leva ao login, e a fila continua no aparelho.
 */
export function precisaRecarregar(sessao: SessaoLida, pagina: { role?: string; permissoes?: Permissoes }): boolean {
  const u = sessao?.user;
  if (!u) return false;
  if (u.acessoMudou === true) return true;
  if (typeof u.role !== "string") return false;
  return acessoMudou({ role: pagina.role, permissoes: pagina.permissoes ?? {} }, { role: u.role, permissoes: comMarcaDoCampo((u.permissoes ?? {}) as Permissoes) ?? {}, perfilNome: null, somenteLeitura: false });
}

/** As versões da configuração que já pediram a página de novo (uma vez cada: nunca fica recarregando) */
const versoesPedidas = new Set<string>();
/** Testes: começa do zero */
export function esquecerVersoesPedidas() { versoesPedidas.clear(); }

/**
 * g4-02: a configuração do app mudou no escritório? A versão do Meu dia guardado no aparelho (a mais nova que o
 * servidor mandou) é diferente da que a página recebeu, e essa versão ainda não pediu a página de novo.
 * Sem uma das duas (página ou Meu dia antigos): não confere.
 */
export function configMudou(daPagina: string | undefined, doMeuDia: unknown): boolean {
  if (!daPagina || typeof doMeuDia !== "string" || !doMeuDia) return false;
  return doMeuDia !== daPagina && !versoesPedidas.has(doMeuDia);
}

/**
 * g4-01: permissão concedida ou retirada no escritório vale no app sem sair e entrar. A cada sincronização que deu
 * certo (o motor marca `ultimoSync`), lê a sessão (o que também regrava o cookie) e, se o acesso mudou, pede a página
 * de novo ao servidor: as permissões, o "pode gravar" e a configuração chegam sem perder o que está na tela.
 * g4-02: na mesma conferência, a configuração do app (Equipes › App do colaborador) — comparada com a do Meu dia
 * guardado, sem ir ao servidor.
 */
export function AcessoNaSincronizacao() {
  const router = useRouter();
  const { role, permissoes } = usePermissoes();
  const { estado, motor, usuario } = useTecnico();
  const ultima = useRef(0);
  const pagina = useRef({ role, permissoes, configVersao: usuario.configVersao });
  pagina.current = { role, permissoes, configVersao: usuario.configVersao };
  const montado = useRef(true);
  useEffect(() => { montado.current = true; return () => { montado.current = false; }; }, []);

  useEffect(() => {
    if (estado.ultimoSync === null) return;
    if (Date.now() - ultima.current < INTERVALO_CONFERIR_ACESSO_MS) return;
    ultima.current = Date.now();
    void (async () => {
      try {
        const guardado = await motor?.banco.ler<{ dados?: { configVersao?: unknown } }>("meuDia").catch(() => null);
        const versao = guardado?.dados?.configVersao;
        if (montado.current && configMudou(pagina.current.configVersao, versao)) {
          versoesPedidas.add(versao as string);
          router.refresh();
          return;
        }
        const r = await fetch("/api/auth/session", { cache: "no-store", credentials: "same-origin" });
        if (!r.ok || !montado.current) return;
        const sessao = (await r.json().catch(() => undefined)) as SessaoLida;
        if (montado.current && precisaRecarregar(sessao, pagina.current)) router.refresh();
      } catch {
        // sem sinal: confere na próxima sincronização
      }
    })();
  }, [estado.ultimoSync, router, motor]);

  return null;
}
