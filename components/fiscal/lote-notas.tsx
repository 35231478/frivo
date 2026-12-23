"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, MoreHorizontal, Settings } from "lucide-react";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { PARAMS_PERIODO } from "@/lib/periodo";
import { MSG_LOTE_VAZIO } from "@/lib/nfse/lote";

/** Os parâmetros de período da URL da tela (o lote é do mesmo período que a lista mostra) */
export function paramsDoPeriodo(sp: Pick<URLSearchParams, "get">): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const chave of Object.keys(PARAMS_PERIODO)) {
    const v = sp.get(chave);
    if (v) saida[chave] = v;
  }
  return saida;
}

const BOTAO_MAIS = "inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-surface-border text-ink hover:bg-surface-alt whitespace-nowrap";
const notas = (q: number) => (q === 1 ? "1 nota" : `${q} notas`);

/**
 * Frente F, item 2: "Mais ações" da central de notas. "Baixar as NFS-e do período" baixa um zip com o PDF e o XML de
 * cada nota de produção autorizada ou cancelada do período da tela, e um resumo.csv (lib/nfse/lote-server). O
 * contador (somente leitura) também baixa; "Dados fiscais e certificado" não aparece para ele (a tela não abre).
 */
export function LoteNotas({ vazio = false }: { vazio?: boolean } = {}) {
  const searchParams = useSearchParams();
  const qs = useMemo(() => new URLSearchParams(paramsDoPeriodo(searchParams)).toString(), [searchParams]);
  const { somenteLeitura } = usePermissoes();
  const [baixando, setBaixando] = useState(false);

  async function baixar() {
    setBaixando(true);
    try {
      const r = await fetch(`/api/fiscal/notas/lote?${qs}`);
      if (!r.ok) { const d = await r.json().catch(() => ({})); toast(d.erro ?? "Não foi possível montar o zip.", "erro"); return; }
      const nome = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "notas-fiscais.zip";
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = nome;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const q = Number(r.headers.get("X-Notas") ?? 0);
      const faltando = Number(r.headers.get("X-Arquivos-Faltando") ?? 0);
      toast(faltando ? `${notas(q)} no zip. Faltou ${faltando === 1 ? "1 arquivo" : `${faltando} arquivos`}: veja o resumo.csv.` : `${notas(q)} no zip.`, faltando ? "info" : "sucesso");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setBaixando(false); }
  }

  return (
    <div className="ml-auto shrink-0">
      <MenuAcoes rotulo="Mais ações" largura="min-w-64" ocupado={baixando}
        gatilho={<><MoreHorizontal className="w-4 h-4" aria-hidden /> Mais ações</>}
        classeGatilho={BOTAO_MAIS} dadosGatilho={{ "data-mais-acoes-notas": "" }}>
        {(fechar) => (
          <>
            <ItemMenu id="baixar-periodo" icone={Download} dados={{ "data-lote-baixar": "" }} desabilitado={baixando || vazio} motivo={baixando ? "Montando o zip…" : vazio ? MSG_LOTE_VAZIO : null}
              onClick={() => { fechar(); void baixar(); }}>
              Baixar as NFS-e do período
            </ItemMenu>
            {!somenteLeitura && (
              <ItemMenu id="dados-fiscais" icone={Settings} href="/financeiro/fiscal" onClick={fechar} dados={{ "data-dados-fiscais": "" }}>
                Dados fiscais e certificado
              </ItemMenu>
            )}
          </>
        )}
      </MenuAcoes>
    </div>
  );
}
