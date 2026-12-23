"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { toast } from "@/components/ui/avisos";
import type { GavetaImportacao as Gaveta } from "@/components/importacao/importar-planilha";

/**
 * A gaveta da importação por planilha, baixada só quando alguém abre. Antes ela vinha no JavaScript das listas de
 * clientes, equipamentos, estoque, veículos e colaboradores, com as colunas de todas as planilhas, as tabelas da NFS-e
 * e a lista de bancos. Depois de aberta uma vez fica montada, como antes. Não baixou (sem sinal, versão nova no ar):
 * avisa e fecha; abrir de novo tenta outra vez.
 */
export function GavetaImportacao(props: ComponentProps<typeof Gaveta>) {
  const { aberto, onFechar } = props;
  const [Conteudo, setConteudo] = useState<typeof Gaveta | null>(null);
  const fechar = useRef(onFechar);
  fechar.current = onFechar;
  useEffect(() => {
    if (!aberto || Conteudo) return;
    let vale = true;
    import("@/components/importacao/importar-planilha")
      .then((m) => { const g = m.GavetaImportacao; if (vale) setConteudo(() => g); })
      .catch(() => { if (vale) { toast("Não foi possível abrir a importação. Verifique a conexão ou recarregue a página.", "erro"); fechar.current(); } });
    return () => { vale = false; };
  }, [aberto, Conteudo]);
  return Conteudo ? <Conteudo {...props} /> : null;
}
