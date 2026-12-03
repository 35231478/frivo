"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { MontadorEquipes, type ColabMontador, type EquipeMontador } from "@/components/equipes/montador-equipes";

/**
 * Anotações 01/12 (C): as equipes moram na tela de Colaboradores, numa gaveta lateral (saiu do menu). Dentro, o
 * montador de sempre: arrastar pessoas entre as equipes, definir o líder, criar equipe — também pelo teclado.
 * A ficha da equipe (veículos, observações) e a lista com as inativas continuam em /equipes (link no rodapé).
 */
export function GavetaEquipes({ aberto, onFechar, podeGerenciar }: { aberto: boolean; onFechar: () => void; podeGerenciar: boolean }) {
  const [dados, setDados] = useState<{ equipes: EquipeMontador[]; colaboradores: ColabMontador[] } | null>(null);
  const [erro, setErro] = useState("");
  const [alterado, setAlterado] = useState(false);

  useEffect(() => {
    if (!aberto) { setDados(null); setAlterado(false); return; }
    let vivo = true;
    setErro("");
    fetch("/api/equipes/montador")
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok || !d) { setErro(d?.erro ?? "Não foi possível carregar as equipes."); return; }
        setDados(d);
      })
      .catch(() => { if (vivo) setErro("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [aberto]);
  const aoAlterar = useCallback((a: boolean) => setAlterado(a), []);

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar} titulo="Equipes" alteracoesNaoSalvas={alterado}
      largura="w-full sm:w-[88vw] sm:min-w-[520px] sm:max-w-[1100px]"
      rodape={(
        <p className="text-xs text-ink-muted w-full" data-rodape-equipes>
          Veículos, observações e equipes inativas ficam na{" "}
          <Link href="/equipes" className="font-medium text-primary-600 underline" data-lista-equipes>lista de equipes</Link>.
        </p>
      )}
    >
      <div data-gaveta-equipes>
        {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-equipes>{erro}</p>}
        {!erro && !dados && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Carregando equipes…</p>}
        {dados && <MontadorEquipes equipesIniciais={dados.equipes} colaboradores={dados.colaboradores} podeGerenciar={podeGerenciar} onAlterado={aoAlterar} />}
      </div>
    </Drawer>
  );
}
