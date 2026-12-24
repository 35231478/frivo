"use client";

import { useEffect, useState } from "react";
import { Star, Trash2 } from "lucide-react";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { excluirSemUso } from "@/components/cadastros/excluir-sem-uso";
import { ItemMenu } from "@/components/ui/menu-acoes";
import { EditorModeloEncargos } from "@/components/cadastros/editores/editor-modelo-encargos";
import { REGIME_LABEL, somaPercentuais, type ItemEncargo, type Regime } from "@/lib/folha/calculo";
import { nomeModelo } from "@/lib/folha/nome-modelo";

const colaboradores = (n: number) => `${n} ${n === 1 ? "colaborador" : "colaboradores"}`;

/** Modelos de encargos no padrão: inativar/reativar (nunca apaga), impacto antes de inativar. */
export function ModelosEncargosTela({ titulo, voltar, ajuda }: { titulo?: string; voltar?: string; ajuda?: string }) {
  // FIN-105: "Em uso" conta também quem usa o padrão do tipo sem ter escolhido o modelo (a mesma regra do cálculo)
  const [uso, setUso] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch("/api/folha/modelos-uso")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && d?.uso && typeof d.uso === "object") setUso(d.uso); })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  return (
    <CadastroPadrao
      entidade="modelos-encargos" titulo={titulo} voltar={voltar} ajuda={ajuda}
      menuLinha={(item, fechar, recarregar) => ({
        depois: <ItemMenu id="excluir-sem-uso" icone={Trash2} perigo onClick={() => { fechar(); void excluirSemUso("modelos-encargos", item, recarregar); }} dados={{ "data-excluir-sem-uso": item.id }}>Excluir</ItemMenu>,
      })}
      Editor={EditorModeloEncargos}
      celula={(col, m) => {
        // FIN-106: o nome ("CLT") e a estrela; o "(padrão)" não se repete no nome nem no tipo de contrato
        if (col === "nome") return (
          <span className="flex items-center gap-1.5 font-medium">
            {nomeModelo(m.nome)}{m.padrao && <Star className="w-3.5 h-3.5 text-atencao-texto fill-atencao shrink-0" aria-label="Padrão do tipo de contrato" />}
          </span>
        );
        if (col === "regime") return REGIME_LABEL[m.regime as Regime] ?? m.regime;
        if (col === "total") return <span className="tabular-nums">{somaPercentuais((Array.isArray(m.itens) ? m.itens : []) as ItemEncargo[]).toLocaleString("pt-BR")}%</span>;
        if (col === "uso") {
          const n = uso ? (uso[m.id] ?? 0) : (m._count?.colaboradores ?? 0);
          return <span data-uso-modelo={m.id}>{n ? colaboradores(n) : "—"}</span>;
        }
        return undefined;
      }}
    />
  );
}
