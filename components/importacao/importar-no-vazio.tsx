"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GavetaImportacao } from "@/components/importacao/gaveta-importacao";
import type { EntidadeImportacao } from "@/lib/importacao/entidades";

/**
 * O "Importar …" da lista ainda sem nenhum registro, ao lado do criar. A lista só recarrega ao fechar a janela: recarregar
 * antes tira este botão da tela, e a janela com o resultado (e o Desfazer) some junto. Sem `onConcluido`, recarrega a página.
 */
export function ImportarNoVazio({ entidade, plural, onConcluido }: { entidade: EntidadeImportacao; plural: string; onConcluido?: () => void }) {
  const [aberto, setAberto] = useState(false);
  const roteador = useRouter();
  const gravou = useRef(false);
  function fechar() {
    setAberto(false);
    if (!gravou.current) return;
    gravou.current = false;
    if (onConcluido) onConcluido(); else roteador.refresh();
  }
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setAberto(true)} data-importar-vazio={entidade}><FileUp className="w-4 h-4" aria-hidden /> Importar {plural}</Button>
      <GavetaImportacao entidade={entidade} aberto={aberto} onFechar={fechar} onConcluido={() => { gravou.current = true; }} />
    </>
  );
}
