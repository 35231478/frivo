"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { JuntarCadastros } from "@/components/clientes/juntar-cadastros";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { textoDosMotivos } from "@/lib/clientes/parecidos";
import type { SugestaoDeFornecedor } from "@/lib/compras/fornecedor-parecido-server";

/** Na nota: outro fornecedor com o nome quase igual. Só sugere; juntar passa pela prévia e pela confirmação. */
export function FornecedorParecido({ sugestao: { daNota, parecido }, podeJuntar }: { sugestao: SugestaoDeFornecedor; podeJuntar: boolean }) {
  const router = useRouter();
  const [juntando, setJuntando] = useState(false);
  return (
    <>
      <div className="flex items-start gap-2 rounded-lg border border-atencao/20 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="status" data-fornecedor-parecido={parecido.chave}>
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-3">
          <span className="min-w-0 break-words">Fornecedor parecido no cadastro: <LinkSePode href={parecido.href} className="font-semibold underline">{parecido.nome}</LinkSePode> <span className="text-xs">{textoDosMotivos(parecido.motivos)}</span></span>
          {podeJuntar && <button type="button" onClick={() => setJuntando(true)} className="alvo-44 font-semibold underline underline-offset-2" data-juntar-fornecedor>Juntar cadastros</button>}
        </div>
      </div>
      {juntando && <JuntarCadastros este={daNota} outro={parecido} onFechar={() => setJuntando(false)} aoJuntar={() => { setJuntando(false); router.refresh(); }} />}
    </>
  );
}
