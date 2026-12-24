"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { partesDoUso, usoEmDespesa, usoEmReceita, type CategoriaPlano, type TipoCategoria, type UsoCategoria } from "@/lib/financeiro/plano-categorias";

/**
 * Excluir uma categoria em uso, como no Conta Azul: pede a Nova categoria e "Alterar e excluir categoria" leva os
 * lançamentos e contratos para ela. A que é padrão de uma operação só avisa e abre Configurar categorias financeiras
 * padrão. "Só inativar" é do Frivo: a categoria sai dos seletores e os lançamentos continuam com ela.
 */
export function ExcluirCategoriaEmUso({ categoria, itens, onFechar, aoConcluir, abrirPadrao }: {
  categoria: CategoriaPlano; itens: CategoriaPlano[]; onFechar: () => void; aoConcluir: () => Promise<void>; abrirPadrao: () => void;
}) {
  const [dados, setDados] = useState<{ uso: UsoCategoria; operacoes: string[] } | null>(null);
  const [nova, setNova] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState<"trocar" | "inativar" | null>(null);
  const url = `/api/categorias-financeiras/plano/${categoria.id}`;

  useEffect(() => {
    void (async () => {
      const r = await fetch(`${url}/excluir`, { cache: "no-store" }).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (r?.ok && d?.uso) setDados(d); else setErro(d?.erro ?? "Não deu para conferir o uso agora. Tente de novo.");
    })();
  }, [url]);

  const gravar = async (acao: "trocar" | "inativar") => {
    if (acao === "trocar" && !nova) { setErro("Escolha a nova categoria."); return; }
    setOcupado(acao); setErro("");
    try {
      const r = await fetch(acao === "trocar" ? `${url}/excluir` : url, acao === "trocar"
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ novaId: nova }) } : { method: "DELETE" });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível concluir. Tente de novo."); return; }
      toast(acao === "trocar" ? `Categoria excluída. Os lançamentos passaram para ${d.nova}.` : "Categoria inativada.");
      await aoConcluir();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(null); }
  };

  const padrao = !!dados?.operacoes.length;
  // A categoria sem tipo aceita a nova do lado em que é usada
  const tipo = (categoria.tipo as TipoCategoria | null) ?? (dados && usoEmDespesa(dados.uso) && !usoEmReceita(dados.uso) ? "DESPESA" : "RECEITA");
  const opcoes = itens.filter((c) => c.id !== categoria.id) as ItemCadastro[];
  return (
    <Modal aberto onFechar={onFechar} titulo="Excluir categoria" tamanho="media">
      <div className="space-y-4 pb-5" data-excluir-em-uso={categoria.id}>
        {!dados ? !erro && <p className="text-sm text-ink-muted">Conferindo onde ela é usada…</p> : padrao ? (
          <div className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2.5" data-aviso-padrao>
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
            <p>“{categoria.nome}” é a categoria padrão de <strong>{dados.operacoes.join(", ")}</strong>. Para excluir, desvincule antes em Configurar categorias financeiras padrão.</p>
          </div>
        ) : (
          <>
            <p className="text-sm text-ink">“{categoria.nome}” está em uso: <span data-uso-categoria>{partesDoUso(dados.uso).join(", ")}</span>. O que está nela passa para a nova categoria.</p>
            <FormField label="Nova categoria" required>
              <SeletorCategoria tipo={tipo} valor={nova} itens={opcoes} onChange={(v) => { setNova(v); setErro(""); }} placeholder="Selecione a categoria" semCriar />
            </FormField>
          </>
        )}
        {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-excluir>{erro}</p>}
      </div>
      <RodapeJanela>
        <Button variant="secondary" onClick={onFechar} data-cancelar-janela>Cancelar</Button>
        {dados && !padrao && categoria.ativo !== false && <Button variant="secondary" loading={ocupado === "inativar"} disabled={!!ocupado} onClick={() => void gravar("inativar")} data-so-inativar>Só inativar</Button>}
        {padrao
          ? <Button onClick={abrirPadrao} data-abrir-padrao>Configurar categorias padrão</Button>
          : <Button variant="danger" loading={ocupado === "trocar"} disabled={!dados || !!ocupado} onClick={() => void gravar("trocar")} data-alterar-e-excluir>Alterar e excluir categoria</Button>}
      </RodapeJanela>
    </Modal>
  );
}
