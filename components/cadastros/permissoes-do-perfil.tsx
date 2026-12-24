"use client";

import { useMemo } from "react";
import { useModulos } from "@/components/providers/modulos-provider";
import { SecaoRecolhivel } from "@/components/ui/secao-recolhivel";
import { permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { marcarAcao, resumoDoPerfil, secoesVisiveis } from "@/lib/perfis/matriz";
import { ACOES_LABEL, type Permissoes } from "@/lib/permissoes";

/**
 * O que o perfil escolhido libera, por seção (abre e fecha), como o Novo usuário do Conta Azul. Com `onMudar`, cada
 * permissão é uma caixa que se marca ali mesmo; sem ele, só a lista do que está liberado. Módulo que a empresa desligou
 * não aparece.
 */
export function PermissoesDoPerfil({ nome, permissoes, onMudar, aviso }: {
  nome: string; permissoes: Permissoes;
  onMudar?: (p: Permissoes) => void;
  /** O que acontece com o perfil ao salvar uma mudança */
  aviso?: string | null;
}) {
  const { desligados } = useModulos();
  const secoes = useMemo(() => {
    const conjunto = new Set(desligados);
    return secoesVisiveis((modulo, acao) => permissaoDeModuloDesligado(conjunto, modulo, acao));
  }, [desligados]);
  const liberadas = secoes.map((s) => ({ label: s.label, modulos: resumoDoPerfil(permissoes, [s]).modulos })).filter((s) => s.modulos.length > 0);
  return (
    <section className="border border-surface-border rounded-lg p-3 space-y-2" data-permissoes-do-perfil={onMudar ? "editar" : "ler"}>
      <p className="text-sm font-semibold text-ink">Permissões do perfil {nome}</p>
      {onMudar ? secoes.map((s, i) => (
        <SecaoRecolhivel key={s.id} titulo={s.label} fechada={i > 0}>
          <ul className="space-y-3">
            {s.modulos.map((m) => (
              <li key={m.id} className="text-sm">
                <p className="text-ink">{m.label}</p>
                <div className="flex flex-wrap gap-x-4">
                  {m.acoes.map((a) => (
                    <label key={a} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
                      <input type="checkbox" className="h-4 w-4 accent-acento" checked={permissoes[m.id]?.[a] === true} data-permissao={`${m.id}.${a}`}
                        onChange={(e) => onMudar(marcarAcao(permissoes, m.id, a, e.target.checked))} />
                      {ACOES_LABEL[a]}
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </SecaoRecolhivel>
      )) : (
        <>
          {!liberadas.length && <p className="text-sm text-ink-muted">Este perfil não libera nenhuma tela.</p>}
          {liberadas.map((s, i) => (
            <SecaoRecolhivel key={s.label} titulo={s.label} fechada={i > 0}>
              <ul className="space-y-1.5">
                {s.modulos.map((m) => (
                  <li key={m.id} className="text-sm"><span className="text-ink">{m.label}</span><span className="block text-xs text-ink-muted">{m.acoes.join(", ")}{m.limitado ? " (só os próprios)" : ""}</span></li>
                ))}
              </ul>
            </SecaoRecolhivel>
          ))}
        </>
      )}
      {aviso && <p className="text-xs text-atencao-texto" role="note" data-aviso-perfil-proprio>{aviso}</p>}
    </section>
  );
}
