"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Paperclip, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { toast } from "@/components/ui/avisos";
import { MSG_CONCILIADO } from "@/lib/financeiro/lancamento-conciliado";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SEM_PERMISSAO_CONCILIAR } from "@/lib/financeiro/conciliacao-permissao";

export interface LancamentoConciliado {
  lista: "receber" | "pagar";
  /** A conta (receita ou despesa) por trás da linha */
  id: string;
  numero: string;
  descricao: string;
  /** Onde ficam os anexos da conta (o detalhe dela) */
  hrefAnexos: string;
}

/**
 * Editar um lançamento CONCILIADO, como no Conta Azul (docs/financeiro/paridade-demais-telas.md, Parte 1): o aviso, o
 * botão "Desfazer a conciliação" e só o que ainda muda, a descrição e os anexos. O servidor confere a mesma regra
 * (lib/financeiro/lancamento-conciliado): valor, datas, conta e categoria só depois de desfazer.
 */
export function EditarLancamentoConciliado({ l, onFechar, onSalvo, onDesfazer }: {
  l: LancamentoConciliado;
  onFechar: () => void;
  onSalvo: () => void;
  /** Desfazer a conciliação (o mesmo da linha); true = desfeita */
  onDesfazer: () => Promise<boolean>;
}) {
  // Conciliação PR5: desfazer pede Financeiro › Conciliar extrato
  const podeConc = usePermissoes().pode("financeiro", "conciliar");
  const [descricao, setDescricao] = useState(l.descricao);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    if (!descricao.trim()) { setErro("Informe a descrição."); return; }
    if (descricao.trim() === l.descricao.trim()) { onFechar(); return; }
    setSalvando(true);
    try {
      const rota = l.lista === "pagar" ? `/api/contas-pagar/${encodeURIComponent(l.id)}` : `/api/contas-receber/${encodeURIComponent(l.id)}`;
      const res = await gravarConferindoMudanca(rota, { descricao: descricao.trim(), antes: { descricao: l.descricao } }).catch(() => null);
      if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Descrição salva.");
      onSalvo();
    } finally { setSalvando(false); }
  };

  return (
    <form className="space-y-4" data-editar-conciliado={l.id} onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <div role="status" className="bg-atencao-claro border border-atencao/20 text-atencao-texto text-sm rounded-lg px-4 py-3 space-y-2" data-aviso-conciliado>
        <p className="flex items-start gap-2"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {MSG_CONCILIADO}</p>
        <Button type="button" variant="secondary" className="text-xs py-1.5 px-3" data-desfazer-no-editar
          disabled={!podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR}
          onClick={async () => { if (await onDesfazer()) onFechar(); }}>
          <Unlink className="w-3.5 h-3.5" /> Desfazer a conciliação
        </Button>
      </div>
      <FormField label="Descrição" required error={erro}>
        <Input value={descricao} maxLength={500} autoFocus onChange={(e) => { setDescricao(e.target.value); setErro(""); }} data-campo="descricao" />
      </FormField>
      <p className="text-sm">
        <Link href={l.hrefAnexos} className="inline-flex items-center gap-1 font-semibold text-acento hover:underline" data-anexos-conciliado>
          <Paperclip className="w-4 h-4" aria-hidden /> Anexos do lançamento
        </Link>
      </p>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
        <Button type="submit" loading={salvando} data-salvar-conciliado>Salvar</Button>
      </div>
    </form>
  );
}
