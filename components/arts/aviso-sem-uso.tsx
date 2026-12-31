"use client";

import { useEffect, useState } from "react";
import { FileWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { numeroArt } from "@/lib/arts/rotulo";
import { chaveDoAlvo, fraseSemUso, NOTA_CREA, type AvisoSemUso } from "@/lib/arts/sem-uso";

/** O que a confirmação de "Encerrar" diz, na ART aberta e no aviso */
export const MSG_ENCERRAR = `${NOTA_CREA} A ART sai dos avisos de vencimento e pode ser reaberta. O contrato deixa de mostrá-la como atual. PMOCs e orçamentos continuam com o número.`;
const MSG_ENCERRAR_ITEM = `${NOTA_CREA} O item sai dos avisos de vencimento e pode ser reaberto. Os outros itens da ART continuam.`;

export type AlvoDaAcao = Pick<AvisoSemUso, "artId" | "itemId" | "numero" | "item">;
/** Encerra, mantém ou reabre a ART (ou o item da múltipla). false: a pessoa desistiu ou não deu certo (a mensagem já saiu) */
export async function acaoNaArt(acao: "encerrar" | "manter" | "reabrir", a: AlvoDaAcao): Promise<boolean> {
  const n = numeroArt(a.numero);
  if (acao === "encerrar" && !(await confirmar({
    titulo: a.itemId ? `Encerrar o item da ART ${n}?` : `Encerrar a ART ${n}?`, mensagem: a.itemId ? `${a.item}. ${MSG_ENCERRAR_ITEM}` : MSG_ENCERRAR, confirmarTexto: "Encerrar", perigo: true,
  }))) return false;
  const url = a.itemId ? `/api/arts/${a.artId}/itens/${a.itemId}` : `/api/arts/${a.artId}`;
  const f = new FormData(); f.set("acao", acao);
  const r = await fetch(url, a.itemId && acao === "encerrar" ? { method: "DELETE" } : { method: "PUT", body: f }).catch(() => null);
  if (!r?.ok) { toast((await r?.json().catch(() => null))?.erro ?? `Não foi possível ${acao}. Tente de novo.`, "erro"); return false; }
  const oque = a.itemId ? "Item" : "ART", o = a.itemId ? "o" : "a";
  toast(acao === "encerrar" ? `${oque} encerrad${o}.` : acao === "reabrir" ? `${oque} reabert${o}.` : `${oque} mantid${o}. O aviso não volta.`);
  return true;
}

const POR_VEZ = 3;
/**
 * O aviso da ART que não cobre mais nenhum plano vigente (decisão do Edione, 30/12): ao publicar, na lista e na ART
 * aberta. O Frivo não encerra sozinho: a pessoa escolhe Encerrar ou Manter, e pode reabrir na hora.
 */
export function AvisoArtSemUso({ avisos, podeEditar, aoMudar, comCliente, abrir }: {
  avisos: AvisoSemUso[]; podeEditar: boolean; aoMudar?: () => void;
  /** Mostra o cliente de cada uma (a lista de todos os clientes) */
  comCliente?: boolean;
  /** O número vira o caminho para a ART */
  abrir?: (artId: string) => void;
}) {
  const [encerradas, setEncerradas] = useState<AvisoSemUso[]>([]);
  const [mantidas, setMantidas] = useState<string[]>([]);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [todas, setTodas] = useState(false);

  // Reaberta por outro caminho (a gaveta, por exemplo), ela volta como aviso
  const chaves = avisos.map(chaveDoAlvo).join();
  useEffect(() => setEncerradas((l) => l.filter((x) => !chaves.split(",").includes(chaveDoAlvo(x)))), [chaves]);

  const feitas = new Set(encerradas.map(chaveDoAlvo));
  const linhas = [...encerradas, ...avisos.filter((a) => !feitas.has(chaveDoAlvo(a)) && !mantidas.includes(chaveDoAlvo(a)))];
  if (!linhas.length) return null;
  const vistas = todas ? linhas : linhas.slice(0, POR_VEZ);

  async function agir(acao: "encerrar" | "manter" | "reabrir", a: AvisoSemUso) {
    const chave = chaveDoAlvo(a);
    setOcupada(chave);
    const ok = await acaoNaArt(acao, a);
    setOcupada(null);
    if (!ok) return;
    if (acao === "encerrar") setEncerradas((l) => [...l, a]);
    if (acao === "reabrir") setEncerradas((l) => l.filter((x) => chaveDoAlvo(x) !== chave));
    if (acao === "manter") setMantidas((l) => [...l, chave]);
    aoMudar?.();
  }

  return (
    <section role="status" aria-label="ART sem plano vigente" className="rounded-xl border border-atencao/20 bg-atencao-claro px-4 py-3 text-sm text-atencao-texto" data-aviso-art-sem-uso>
      <ul className="space-y-2">
        {vistas.map((a, i) => {
          const chave = chaveDoAlvo(a), encerrada = feitas.has(chave);
          const frase = encerrada ? (a.itemId ? `${a.item}, na ART ${numeroArt(a.numero)}: encerrado.` : `ART ${numeroArt(a.numero)} encerrada.`) : fraseSemUso(a);
          return (
            <li key={chave} className={cn("flex-wrap items-center gap-x-3 gap-y-2", i > 0 && !todas ? "hidden sm:flex" : "flex")} data-art-sem-uso={a.numero}>
              <FileWarning className="h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-[12rem] flex-1">
                {abrir ? <button type="button" onClick={() => abrir(a.artId)} className="text-left font-semibold underline">{frase}</button> : <strong>{frase}</strong>}
                {comCliente && a.item !== a.clienteNome && <span className="block text-xs">{a.clienteNome}</span>}
              </span>
              {podeEditar && (
                <span className="flex gap-2">
                  {encerrada
                    ? <Button type="button" size="sm" variant="secondary" loading={ocupada === chave} disabled={!!ocupada} onClick={() => void agir("reabrir", a)} data-reabrir-sem-uso>Reabrir</Button>
                    : <>
                      <Button type="button" size="sm" variant="ghost" disabled={!!ocupada} onClick={() => void agir("manter", a)} data-manter-sem-uso>Manter</Button>
                      <Button type="button" size="sm" variant="secondary" loading={ocupada === chave} disabled={!!ocupada} onClick={() => void agir("encerrar", a)} data-encerrar-sem-uso>Encerrar</Button>
                    </>}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="flex-1">{NOTA_CREA}</span>
        {/* No celular, uma de cada vez: a lista continua à vista */}
        {linhas.length > 1 && <button type="button" onClick={() => setTodas((v) => !v)} className={cn("font-semibold underline", linhas.length <= POR_VEZ && "sm:hidden")} data-ver-todas-sem-uso>{todas ? "Ver menos" : `Ver todas (${linhas.length})`}</button>}
      </div>
    </section>
  );
}
