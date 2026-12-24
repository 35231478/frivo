"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Select } from "@/components/ui/select";
import { Dica } from "@/components/ui/dica";
import {
  AUTONOMIA, DESCRICAO_NIVEL, NIVEIS, ROTULO_NIVEL, TIPOS_AUTONOMIA, motivoDoTeto, tetoDoTipo,
  type MapaAutonomia, type NivelAutonomia, type TipoAutonomia,
} from "@/lib/ia/autonomia";

/**
 * Configurações › Frivo IA: os níveis de autonomia por tipo de ação (Fase 6). Uma linha por ação com um seletor; o nível acima do teto fica desabilitado na lista (o
 * teto vem de lib/ia/autonomia e é conferido de novo no servidor e no banco).
 */
export function NiveisAutonomia({ inicial, semTabela, mudancas = [] }: {
  inicial: MapaAutonomia; semTabela: boolean; mudancas?: { texto: string; detalhe: string }[];
}) {
  const router = useRouter();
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
      if (!r.ok || !j?.niveis) throw new Error(j?.erro ?? "Não foi possível gravar agora. Tente de novo.");
      setNiveis(j.niveis);
      router.refresh();
    } catch (e) {
      setNiveis(antes);
      setErro({ tipo, texto: e instanceof Error ? e.message : "Não foi possível gravar agora. Tente de novo." });
    } finally {
      setGravando(null);
    }
  }

  return (
    <section className="bg-white rounded-card border border-surface-border" aria-label="Níveis de autonomia" data-niveis-autonomia>
      <div className="px-4 pt-4 pb-2 flex items-center gap-1.5">
        <h2 className="text-sm font-semibold text-ink">Níveis de autonomia</h2>
        <Dica rotulo="Sobre os níveis" texto="Cada tipo de ação tem um nível; o que fica cinza na lista passa do teto do tipo. Desligado não aparece; Só mostrar traz o número e a lista; Preparar e confirmar deixa a ação pronta e só grava com o Confirmar; Fazer e avisar deixa a rotina diária fazer e registrar. Dinheiro, nota, boleto e mensagem ao cliente ficam no máximo em Preparar e confirmar. Toda mudança fica no registro do Frivo IA." />
      </div>
      {semTabela && (
        <p className="mx-4 mb-2 rounded-card bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-autonomia-sem-sql>
          Valem os níveis padrão. Para mudar, fale com o suporte do Frivo.
        </p>
      )}
      <ul className="divide-y divide-surface-border border-t border-surface-border">
        {TIPOS_AUTONOMIA.map((tipo) => {
          const teto = tetoDoTipo(tipo);
          const motivo = motivoDoTeto(tipo);
          const idMotivo = `motivo-${tipo}`;
          return (
            <li key={tipo} className="px-4 py-2.5" data-tipo-autonomia={tipo}>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={`nivel-${tipo}`} className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">{AUTONOMIA[tipo].rotulo}</span>
                  <span className="block text-xs text-ink-muted">{AUTONOMIA[tipo].onde}</span>
                </label>
                <Select id={`nivel-${tipo}`} value={String(niveis[tipo])} disabled={semTabela || gravando === tipo}
                  onChange={(e) => mudar(tipo, Number(e.target.value) as NivelAutonomia)} title={motivo ?? undefined}
                  aria-describedby={motivo ? idMotivo : undefined} className="w-auto shrink-0 py-2" data-seletor-nivel>
                  {NIVEIS.map((n) => (
                    <option key={n} value={n} disabled={n > teto} title={DESCRICAO_NIVEL[n]}>
                      {ROTULO_NIVEL[n]}
                    </option>
                  ))}
                </Select>
              </div>
              {motivo && <span id={idMotivo} className="sr-only" data-motivo-teto>{motivo}</span>}
              {erro?.tipo === tipo && <p className="mt-1 text-xs text-atrasado-texto" role="alert">{erro.texto}</p>}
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
