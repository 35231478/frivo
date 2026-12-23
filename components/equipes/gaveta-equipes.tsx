"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, Loader2 } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { MontadorEquipes, type ColabMontador, type EquipeMontador } from "@/components/equipes/montador-equipes";
import type { EquipeInativa } from "@/lib/equipes/montador-dados";
import { cn } from "@/lib/utils";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/** O que a gaveta abre já preenchido (decisão D19: vem do endereço antigo `/equipes`, ver lib/equipes/endereco). */
export interface InicioGaveta { buscaEquipe: string; buscaPessoa: string; inativas: boolean }

/**
 * Anotações 01/12 (C): as equipes moram na tela de Colaboradores, numa gaveta lateral (saiu do menu). Dentro, o
 * montador de sempre: arrastar pessoas entre as equipes, definir o líder, criar equipe — também pelo teclado.
 * Decisão D19 (auditoria 05/12, E12): a gaveta é o único lugar das equipes; `/equipes` redireciona para cá. As
 * equipes inativas aparecem aqui (abrir a ficha para reativar), e veículos e observações ficam na ficha de cada equipe.
 */
export function GavetaEquipes({ aberto, onFechar, podeGerenciar, inicio }: { aberto: boolean; onFechar: () => void; podeGerenciar: boolean; inicio?: InicioGaveta }) {
  const [dados, setDados] = useState<{ equipes: EquipeMontador[]; colaboradores: ColabMontador[]; inativas?: EquipeInativa[] } | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [alterado, setAlterado] = useState(false);
  const [verInativas, setVerInativas] = useState(!!inicio?.inativas);

  useEffect(() => {
    if (!aberto) { setDados(null); setAlterado(false); return; }
    let vivo = true;
    setErro("");
    fetch("/api/equipes/montador")
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok || !d) { setErro(d?.erro ?? "Não foi possível carregar as equipes. Tente de novo."); return; }
        setDados(d);
      })
      .catch(() => { if (vivo) setErro("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [aberto, tentativa]);
  const aoAlterar = useCallback((a: boolean) => setAlterado(a), []);
  const inativas = dados?.inativas ?? [];

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar} titulo="Equipes" alteracoesNaoSalvas={alterado}
      largura="w-full sm:w-[88vw] sm:min-w-[520px] sm:max-w-[1100px]"
      rodape={(
        <p className="text-xs text-ink-muted w-full" data-rodape-equipes>
          Veículos e observações ficam na ficha de cada equipe.
        </p>
      )}
    >
      <div data-gaveta-equipes>
        {erro && <ErroAoCarregar oque="as equipes" motivo={erro} onTentar={() => setTentativa((n) => n + 1)} data-erro-equipes />}
        {!erro && !dados && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Carregando equipes…</p>}
        {dados && (
          <MontadorEquipes
            equipesIniciais={dados.equipes} colaboradores={dados.colaboradores} podeGerenciar={podeGerenciar} onAlterado={aoAlterar}
            buscaInicial={inicio?.buscaPessoa} buscaEquipeInicial={inicio?.buscaEquipe}
          />
        )}
        {dados && inativas.length > 0 && (
          <section className="mt-6 border-t border-surface-border pt-4" data-equipes-inativas>
            <button
              type="button" onClick={() => setVerInativas((v) => !v)} aria-expanded={verInativas} data-ver-inativas
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:text-primary-600"
            >
              <ChevronDown className={cn("w-4 h-4 transition-transform", !verInativas && "-rotate-90")} aria-hidden />
              Equipes inativas ({inativas.length})
            </button>
            {verInativas && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {inativas.map((e) => (
                  <li key={e.id} data-equipe-inativa={e.id}>
                    {podeGerenciar ? (
                      <Link
                        href={`/equipes/${e.id}/editar`} title="Abrir a ficha para reativar" data-ficha-equipe={e.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-surface-border text-sm text-ink-muted hover:border-primary-300 hover:text-primary-600"
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: e.cor }} aria-hidden />{e.nome}
                      </Link>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-surface-border text-sm text-ink-muted">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: e.cor }} aria-hidden />{e.nome}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </Drawer>
  );
}
