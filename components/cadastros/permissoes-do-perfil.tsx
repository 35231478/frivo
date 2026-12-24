"use client";

import { useMemo } from "react";
import { useModulos } from "@/components/providers/modulos-provider";
import { Dica } from "@/components/ui/dica";
import { SecaoRecolhivel } from "@/components/ui/secao-recolhivel";
import { permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { EXPLICACAO_MODULO } from "@/lib/perfis/explicacoes";
import { resumoDoPerfil, secoesVisiveis } from "@/lib/perfis/matriz";
import type { Permissoes } from "@/lib/permissoes";

/**
 * O que o perfil escolhido libera, por seção (abre e fecha), só leitura: como o Novo usuário do Conta Azul. Módulo que a
 * empresa desligou não aparece. Mudar as permissões continua em Perfis de acesso.
 */
export function PermissoesDoPerfil({ nome, permissoes }: { nome: string; permissoes: Permissoes }) {
  const { desligados } = useModulos();
  const secoes = useMemo(() => {
    const conjunto = new Set(desligados);
    return secoesVisiveis((modulo, acao) => permissaoDeModuloDesligado(conjunto, modulo, acao))
      .map((s) => ({ label: s.label, modulos: resumoDoPerfil(permissoes, [s]).modulos })).filter((s) => s.modulos.length > 0);
  }, [desligados, permissoes]);
  return (
    <section className="border border-surface-border rounded-lg p-3 space-y-2" data-permissoes-do-perfil>
      <p className="text-sm font-semibold text-ink">Permissões do perfil {nome}</p>
      {!secoes.length && <p className="text-sm text-ink-muted">Este perfil não libera nenhuma tela.</p>}
      {secoes.map((s, i) => (
        <SecaoRecolhivel key={s.label} titulo={s.label} fechada={i > 0}>
          <ul className="space-y-1.5">
            {s.modulos.map((m) => (
              <li key={m.id} className="text-sm"><span className="text-ink">{m.label}{" "}<Dica rotulo={m.label} texto={EXPLICACAO_MODULO[m.id]} /></span><span className="block text-xs text-ink-muted">{m.acoes.join(", ")}{m.limitado ? " (só os próprios)" : ""}</span></li>
            ))}
          </ul>
        </SecaoRecolhivel>
      ))}
    </section>
  );
}
