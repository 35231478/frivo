"use client";

import { useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useFiltrosLembrados } from "@/components/listagem/use-filtros-lembrados";
import { padraoDoRelatorio } from "@/lib/financeiro/relatorios";
import { chaveHojeBR } from "@/lib/fuso";

/**
 * O relatório lembra o período, as pílulas, o agrupamento e a busca, como as listas (useFiltrosLembrados): por pessoa e
 * empresa, no mesmo dia. Cada relatório do catálogo tem o seu, mesmo os que dividem a tela (Recebimentos e Pagamentos).
 * O personalizado aberto ou em edição não entra: os filtros dele são os que foram salvos com o nome.
 */
export function useRelatorioLembrado(id: string) {
  const sp = useSearchParams(), pathname = usePathname();
  const ano = Number(chaveHojeBR().slice(0, 4));
  const alvo = useMemo(() => padraoDoRelatorio(id, ano), [id, ano]);
  const daTela = !!alvo && alvo.caminho === pathname && Object.entries(alvo.fixos).every(([k, v]) => (sp?.get(k) ?? v) === v);
  const pessoal = !!sp && (sp.has("personalizado") || sp.has("editar"));
  useFiltrosLembrados(`relatorio:${id}`, daTela && !JA_LEMBRAM.has(id), alvo?.chavesFixas ?? NENHUMA, pessoal, { padrao: alvo?.padrao, semTamanho: true });
}
const NENHUMA: readonly string[] = [];
/** As telas que já lembram pela lista delas */
const JA_LEMBRAM = new Set(["custo-pessoal", "faturamento-contratos", "posicao-estoque", "cumprimento-prazos"]);
