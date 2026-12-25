"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FileUp } from "lucide-react";
import { ImportacoesLotes } from "@/components/implantacao/importacoes-lotes";
import { ImportarEtiquetasEquipamentos, ImportarFotosEquipamentos } from "@/components/implantacao/importar-fotos-equipamentos";
import { ImportarPlanilha } from "@/components/importacao/importar-planilha";
import { VariosArquivos } from "@/components/importacao/varios-arquivos";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { assuntosLiberados } from "@/lib/importacao/reconhecer";
import { planilhasDaCentral } from "@/lib/importacao/central";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import type { LoteLista } from "@/lib/importacao/lotes";

/** Uma linha por planilha, com o botão que abre o assistente (modelo, conferência e importação) de cada uma */
export function ImportarDadosClient() {
  const { pode } = usePermissoes();
  const modulos = useModulos();
  const grupos = planilhasDaCentral(pode, modulos.tem);
  const fotos = pode("equipamentos", "editar") && modulos.tem("equipamentos");
  const etiquetas = fotos && modulos.tem("qrcodes");
  // O que já entrou, com o Desfazer: quem configura a empresa (a mesma permissão da rota)
  const veLotes = pode("configuracoes", "gerenciar");
  const [lotes, setLotes] = useState<LoteLista[]>([]);
  const carregar = useCallback(async () => {
    if (!veLotes) return;
    const r = await fetch("/api/importacao/lotes").catch(() => null);
    if (r?.ok) setLotes((await r.json()).lotes ?? []);
  }, [veLotes]);
  useEffect(() => { void carregar(); }, [carregar]);
  if (!grupos.length) return <p className="card p-4 text-sm text-ink-muted" data-sem-planilha>Nenhuma planilha liberada para este perfil de acesso.</p>;
  const linha = "flex items-center justify-between gap-3 px-4 py-3";
  return (
    <div className="space-y-5" data-importar-dados>
      <VariosArquivos liberados={assuntosLiberados(pode, modulos.tem)} />
      {grupos.map((g) => (
        <section key={g.titulo}>
          <h2 className="text-sm font-semibold text-ink mb-2">{g.titulo}</h2>
          <ul className="bg-white rounded-card border border-surface-border divide-y divide-surface-linha">
            {g.planilhas.map((p) => {
              const nome = IMPORTACOES[p.entidade].plural;
              return (
                <li key={p.entidade} className={linha} data-planilha={p.entidade}>
                  <span className="text-sm text-ink first-letter:uppercase">{nome}</span>
                  {p.href
                    ? <Link href={p.href} className="btn-secondary inline-flex items-center gap-2 text-sm shrink-0" aria-label={`Importar ${nome}`} data-importar={p.entidade}><FileUp className="w-4 h-4" aria-hidden /> Importar</Link>
                    : <ImportarPlanilha entidade={p.entidade} rotulo="Importar" onConcluido={carregar} />}
                </li>
              );
            })}
            {fotos && g.planilhas.some((p) => p.entidade === "equipamentos") && (
              <li className={linha} data-planilha="fotos"><span className="text-sm text-ink">Fotos dos equipamentos</span><ImportarFotosEquipamentos rotulo="Importar" onConcluido={carregar} /></li>
            )}
            {etiquetas && g.planilhas.some((p) => p.entidade === "equipamentos") && (
              <li className={linha} data-planilha="etiquetas"><span className="text-sm text-ink">Etiquetas QR dos equipamentos</span><ImportarEtiquetasEquipamentos rotulo="Importar" onConcluido={carregar} /></li>
            )}
          </ul>
        </section>
      ))}
      {lotes.length > 0 && <ImportacoesLotes lotes={lotes} tabela onDesfeito={carregar} />}
    </div>
  );
}
