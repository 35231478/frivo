import type { Metadata } from "next";
import Link from "next/link";
import { Lock, House, PowerOff } from "lucide-react";
import { moduloCatalogo } from "@/lib/modulos/catalogo";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { portaoBarra, portaoDecide, rotaInternaSegura } from "@/lib/permissoes";
import { LiberarAcesso } from "@/components/acesso/liberar-acesso";
import { ROTA_INICIO } from "@/lib/inicio/rota";

export const metadata: Metadata = { title: "Sem permissão" };

/**
 * Duas recusas diferentes, com a mesma porta de saída:
 *  - SEM PERMISSÃO: o perfil do usuário não alcança a área (RBAC) — peça ao administrador;
 *  - MÓDULO DESLIGADO: a EMPRESA desligou o módulo (`?modulo=`) — é uma decisão da empresa, não
 *    uma falta de acesso da pessoa, e quem resolve é Configurações. Dizer "sem permissão" num
 *    caso desses mandaria a pessoa pedir à toa um acesso que ela já tem.
 *
 * E um terceiro caso, que não é recusa: o ACESSO FOI CONCEDIDO DEPOIS DO LOGIN. O portão do
 * middleware só lê o cookie (o acesso antigo); esta página confere no cadastro (`auth()` já traz o
 * acesso de agora) se o endereço de onde a pessoa veio (`de`) está liberado — e, se está, regrava o
 * cookie e volta para lá, sem pedir que ela saia e entre.
 */
export default async function SemPermissaoPage({ searchParams }: { searchParams: Promise<{ modulo?: string; de?: string }> }) {
  const { modulo, de } = await searchParams;
  const def = modulo ? moduloCatalogo(modulo) : null;

  const destino = def ? null : rotaInternaSegura(de);
  let liberado = false;
  const caminho = destino?.split("?")[0] ?? "";
  if (destino && portaoDecide(caminho)) {
    const u = (await exigirSessao()).user;
    liberado = !!u && !portaoBarra(caminho, u.permissoes, u.role);
  }

  const recusa = (
    <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-6">
      <div className={`w-20 h-20 rounded-card flex items-center justify-center mb-6 ${def ? "bg-previsto-claro" : "bg-atrasado-claro"}`}>
        {def
          ? <PowerOff className="w-9 h-9 text-previsto-texto" aria-hidden />
          : <Lock className="w-9 h-9 text-atrasado" aria-hidden />}
      </div>
      <h1 className="text-2xl font-bold text-ink" data-titulo-recusa>
        {def ? `Módulo ${def.nome} desligado` : "Sem permissão para esta área"}
      </h1>
      <p className="text-sm text-ink-muted mt-2 max-w-md" data-explicacao-recusa>
        {def ? def.descricao : "O perfil de acesso não inclui esta seção. Solicite o acesso ao administrador."}
      </p>
      {def && (
        <p className="text-sm text-ink-muted mt-1 max-w-md" data-nada-apagado>
          A empresa desligou este módulo. Nada foi apagado: religando, tudo volta como estava.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
        <Link
          href={ROTA_INICIO}
          data-ir-inicio
          className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors"
        >
          <House className="w-4 h-4" aria-hidden /> Ir para o Início
        </Link>
        {def && (
          <Link
            href="/configuracoes?aba=empresa&secao=modulos"
            className="inline-flex items-center gap-2 bg-white border border-surface-border text-ink hover:bg-surface-alt px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors"
            data-ir-modulos
          >
            Ver os módulos
          </Link>
        )}
      </div>
    </div>
  );

  return liberado && destino ? <LiberarAcesso destino={destino}>{recusa}</LiberarAcesso> : recusa;
}
