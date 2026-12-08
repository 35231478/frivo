"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { GavetaArt } from "@/components/arts/gaveta-art";
import type { RtOpcao } from "@/components/arts/form-art";

/**
 * Anotação do Edione (varredura operacional, PR 4): a ART cadastrada no contrato e no PMOC. O toque abre a ART na
 * mesma gaveta da tela de ARTs (dados, arquivo, itens, envio da renovação, Editar e Encerrar), sem sair da tela.
 * Ver é Clientes › Visualizar; editar e excluir seguem Clientes › Editar e Excluir, como na tela de ARTs.
 * É um link de verdade para a ART (abre em outra aba com Ctrl ou o botão do meio) e não é desligado pelo
 * `fieldset disabled` da tela só de leitura, como a do PMOC para quem não edita.
 * Sem `onAlterada`, a página recarrega os dados do servidor ao alterar (a situação e o término da ART).
 */
export function AbrirArt({ artId, children, className, onAlterada, ...resto }: {
  artId: string; children: React.ReactNode; className?: string; onAlterada?: () => void;
} & Record<`data-${string}`, string | boolean | undefined>) {
  const { pode } = usePermissoes();
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [rts, setRts] = useState<RtOpcao[]>([]);

  async function abrir(e: React.MouseEvent<HTMLAnchorElement>) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    setAberta(true);
    if (pode("clientes", "editar") && rts.length === 0) {
      const r = await fetch("/api/arts?rts=1").catch(() => null);
      setRts(r?.ok ? await r.json() : []);
    }
  }

  return (
    <>
      <a href={`/arts?art=${encodeURIComponent(artId)}`} onClick={(e) => void abrir(e)} className={className} {...resto}>{children}</a>
      <GavetaArt artId={aberta ? artId : null} onFechar={() => setAberta(false)} onAlterada={() => (onAlterada ? onAlterada() : router.refresh())}
        clientes={[]} rts={rts} clienteFixo podeEditar={pode("clientes", "editar")} podeExcluir={pode("clientes", "excluir")} />
    </>
  );
}
