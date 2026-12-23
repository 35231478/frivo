"use client";

import { useState } from "react";
import { PainelDetalhe } from "@/components/financeiro/detalhe/painel-detalhe";
import { DetalheContaReceber } from "@/components/financeiro/detalhe/detalhe-conta-receber";
import { DetalheContaPagar } from "@/components/financeiro/detalhe/detalhe-conta-pagar";
import { FormLancamento, type CamposDaConta } from "@/components/financeiro/lancamento/form-lancamento";
import type { PainelEmpilhado } from "@/lib/financeiro/detalhe-lancamento";
import { lerChave, type CandidatoFrivo } from "@/lib/financeiro/conciliacao";

/**
 * O formulário inteiro da Nova receita ou da Nova despesa por cima da conciliação, já preenchido (Completar
 * informações no cartão e Nova receita / Nova despesa no Pesquisar lançamento). Salvar devolve o id da conta criada.
 */
export function NovoLancamentoNoPainel({ entrada, campos, onVoltar, onCriada }: {
  entrada: boolean;
  /** null = fechado */
  campos: CamposDaConta | null;
  onVoltar: () => void;
  onCriada: (id: string) => void;
}) {
  return (
    <PainelDetalhe aberto={!!campos} onFechar={onVoltar} titulo={entrada ? "Nova receita" : "Nova despesa"} dados={{ "data-novo-no-painel": entrada ? "receita" : "despesa" }}>
      {campos && <FormLancamento tipo={entrada ? "receita" : "despesa"} copia={campos} noPainelNova={{ onVoltar, onCriada }} />}
    </PainelDetalhe>
  );
}

/** Editar o lançamento encontrado sem sair da conciliação: o mesmo painel do Contas a receber e do Contas a pagar */
export function EditarEncontrado({ candidato, onFechar, onAlterada }: { candidato: CandidatoFrivo | null; onFechar: () => void; onAlterada: () => void }) {
  const [painel, setPainel] = useState<PainelEmpilhado | null>("editar");
  const origem = candidato && lerChave(candidato.chave)?.origem;
  const id = candidato?.lancamentoId ?? null;
  const fechar = () => { setPainel("editar"); onFechar(); };
  const comum = { onFechar: fechar, onAbrirConta: fechar, onAlterada, painel, onAbrirPainel: setPainel, onFecharPainel: fechar };
  if (!id) return null;
  return origem === "RECEBIMENTO" || origem === "RECEBER_ABERTA" ? <DetalheContaReceber id={id} {...comum} /> : <DetalheContaPagar id={id} {...comum} />;
}
