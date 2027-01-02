"use client";

import { useState } from "react";
import Link from "next/link";
import { Building2, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import type { CobrancaDoOrcamento } from "@/lib/projetos/troca-da-cobranca";
import { ProjetoGaveta, type ProjetoFormDados } from "@/components/projetos/projeto-gaveta";

const AJUDA = "Abre o cadastro da obra com o cliente, o local, o título e o valor deste orçamento, para conferir e salvar.";

/**
 * PRJ-09: o orçamento aprovado vira obra, já preenchida. Com a obra criada, mostra o vínculo e nunca oferece outra.
 * Aparece só com o módulo Projetos ligado; o botão, só com Projetos › Criar (a mesma exigência do POST /api/projetos).
 */
export function GerarObra({ obra, inicial, usuarios, podeCriar, podeVer, cobranca }: {
  obra: { id: string; numero: string } | null;
  /** O cadastro da obra preenchido com o orçamento (título, cliente, local, valor e o orçamento de origem) */
  inicial: ProjetoFormDados;
  usuarios: { id: string; nome: string }[];
  podeCriar: boolean;
  podeVer: boolean;
  /** A cobrança que o orçamento já tem; a janela oferece trocar pelo plano da obra, ou diz por que ela fica */
  cobranca?: CobrancaDoOrcamento | null;
}) {
  const [aberto, setAberto] = useState(false);

  if (obra) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-obra-do-orcamento={obra.id}>
        <Building2 className="w-4 h-4 text-acento shrink-0" aria-hidden />
        <p className="text-sm text-ink">Obra gerada a partir deste orçamento: <strong className="font-mono">{obra.numero}</strong></p>
        {podeVer && (
          <Link href={`/projetos/${obra.id}`} className="btn-secondary inline-flex items-center gap-1.5 text-sm sm:ml-auto" data-abrir-obra>
            Abrir obra <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          </Link>
        )}
      </div>
    );
  }
  if (!podeCriar) return null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-sm text-ink flex items-center gap-1">
          Sem obra.
          <Dica texto={AJUDA} rotulo="Gerar obra" lado="direita" />
        </p>
        <Button type="button" variant="secondary" onClick={() => setAberto(true)} className="w-full sm:w-auto sm:ml-auto" data-gerar-obra>
          <Building2 className="w-4 h-4" aria-hidden /> Gerar obra
        </Button>
      </div>
      <ProjetoGaveta aberto={aberto} onFechar={() => setAberto(false)} inicial={inicial} usuarios={usuarios} cobranca={cobranca} />
    </>
  );
}
