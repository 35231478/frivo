"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import {
  AUTONOMIA, DESCRICAO_NIVEL, NIVEIS, ROTULO_NIVEL, TIPOS_AUTONOMIA, motivoDoTeto, tetoDoTipo,
  type MapaAutonomia, type NivelAutonomia, type TipoAutonomia,
} from "@/lib/ia/autonomia";

const DICA =
  "Cada tipo de ação tem um nível: Desligado não aparece; Só mostrar traz o número e a lista; Preparar e confirmar deixa "
  + "a ação pronta e só grava com o Confirmar; Fazer e avisar deixa a rotina diária fazer e registrar. Dinheiro, nota, "
  + "boleto e mensagem ao cliente ficam no máximo em Preparar e confirmar. Toda mudança fica no registro do Frivo IA.";

/**
 * Configurações › Frivo IA: os níveis de autonomia por tipo de ação (Fase 6). Cada linha mostra só os níveis que o
 * tipo aceita (o teto vem de lib/ia/autonomia e é conferido de novo no servidor e no banco).
 */
export function NiveisAutonomia({ inicial, semTabela, mudancas = [] }: {
  inicial: MapaAutonomia; semTabela: boolean; mudancas?: { texto: string; detalhe: string }[];
}) {
  const [niveis, setNiveis] = useState(inicial);
  const [gravando, setGravando] = useState<TipoAutonomia | null>(null);
  const [erro, setErro] = useState<{ tipo: TipoAutonomia; texto: string } | null>(null);

  async function mudar(tipo: TipoAutonomia, nivel: NivelAutonomia) {
    if (semTabela || gravando || niveis[tipo] === nivel) return;
    const antes = niveis;
    setNiveis({ ...niveis, [tipo]: nivel });
    setGravando(tipo);
    setErro(null);
    try {
      const r = await fetch("/api/ia/autonomia", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ tipo, nivel }) });
      const j = await r.json().catch(() => null) as { niveis?: MapaAutonomia; erro?: string } | null;
      if (!r.ok || !j?.niveis) throw new Error(j?.erro ?? "Não foi possível gravar agora.");
      setNiveis(j.niveis);
    } catch (e) {
      setNiveis(antes);
      setErro({ tipo, texto: e instanceof Error ? e.message : "Não foi possível gravar agora." });
    } finally {
      setGravando(null);
    }
  }

  return (
    <section className="bg-white rounded-card border border-surface-border" aria-label="Níveis de autonomia" data-niveis-autonomia>
      <div className="px-4 pt-4 pb-2 flex items-center gap-1.5">
        <h2 className="text-sm font-semibold text-ink">Níveis de autonomia</h2>
        <Dica texto={DICA} rotulo="Sobre os níveis" />
      </div>
      {semTabela && (
        <p className="mx-4 mb-2 rounded-card bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-autonomia-sem-sql>
          Valem os níveis padrão. A gravação depende do SQL da Fase 6.
        </p>
      )}
      <ul className="divide-y divide-surface-border">
        {TIPOS_AUTONOMIA.map((tipo) => {
          const teto = tetoDoTipo(tipo);
          const motivo = motivoDoTeto(tipo);
          return (
            <li key={tipo} className="px-4 py-3 space-y-2" data-tipo-autonomia={tipo}>
              <div>
                <p className="text-sm font-medium text-ink">{AUTONOMIA[tipo].rotulo}</p>
                <p className="text-xs text-ink-muted">{AUTONOMIA[tipo].onde}</p>
              </div>
              <div role="radiogroup" aria-label={AUTONOMIA[tipo].rotulo} className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {NIVEIS.map((n) => {
                  const acima = n > teto;
                  const marcado = niveis[tipo] === n;
                  return (
                    <button key={n} type="button" role="radio" aria-checked={marcado} disabled={acima || semTabela || gravando === tipo}
                      title={acima ? motivo ?? undefined : DESCRICAO_NIVEL[n]} onClick={() => mudar(tipo, n)} data-nivel={n}
                      className={cn(
                        "min-h-[40px] rounded-card border px-2 text-xs font-semibold touch-target",
                        marcado ? "border-acento bg-acento-claro text-ink" : "border-surface-border bg-white text-ink",
                        acima && "text-ink-muted bg-surface-alt",
                      )}>
                      {ROTULO_NIVEL[n]}
                    </button>
                  );
                })}
              </div>
              {motivo && <p className="text-xs text-ink-muted" data-motivo-teto>{motivo}</p>}
              {erro?.tipo === tipo && <p className="text-xs text-atrasado-texto" role="alert">{erro.texto}</p>}
            </li>
          );
        })}
      </ul>
      {mudancas.length > 0 && (
        <div className="border-t border-surface-border px-4 py-3" data-mudancas-autonomia>
          <p className="text-xs font-semibold text-ink-muted">Últimas mudanças</p>
          <ul className="mt-1 space-y-1">
            {mudancas.map((m, i) => (
              <li key={i} className="text-xs text-ink">
                {m.texto} <span className="text-ink-muted">· {m.detalhe}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
