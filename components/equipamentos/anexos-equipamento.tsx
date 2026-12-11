"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, ImageOff } from "lucide-react";
import { formatarData } from "@/lib/utils";

interface Foto { id: string; legenda: string | null; momento: string | null; em: string; mini: string; grande: string; os: { id: string; numero: string } }
interface Anexo { id: string; nome: string; tipo: string; tamanho: number; legenda: string | null; em: string; href: string; os: { id: string; numero: string } }
interface Dados { cadastro: string[]; fotos: Foto[]; anexos: Anexo[]; semPermissaoOs: boolean }

const MOMENTO: Record<string, string> = { ANTES: "Antes", DURANTE: "Durante", DEPOIS: "Depois" };
const tamanho = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * A aba Anexos do equipamento (como no Field), só leitura e dos registros reais: as fotos do cadastro, as fotos dos
 * atendimentos (com a OS de cada uma) e os arquivos anexados às OS dele. Busca uma vez, quando a aba abre. Para trocar
 * as fotos do cadastro, Editar; as dos atendimentos vêm do app do colaborador.
 */
export function AnexosEquipamento({ equipamentoId, ativo }: { equipamentoId: string; ativo: boolean }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!ativo || dados) return;
    let vivo = true;
    setErro(false);
    fetch(`/api/equipamentos/${equipamentoId}/anexos`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((j: Partial<Dados>) => { if (vivo) setDados({ cadastro: j.cadastro ?? [], fotos: j.fotos ?? [], anexos: j.anexos ?? [], semPermissaoOs: !!j.semPermissaoOs }); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [ativo, dados, equipamentoId, tentativa]);

  if (erro) return (
    <p className="text-sm text-perigo-texto" data-anexos-erro>Não foi possível carregar os anexos. <button type="button" className="underline" onClick={() => setTentativa((t) => t + 1)}>Tentar de novo</button></p>
  );
  if (!dados) return <p className="text-sm text-ink-muted">Carregando os anexos…</p>;
  const vazio = !dados.cadastro.length && !dados.fotos.length && !dados.anexos.length;
  return (
    <div className="space-y-6" data-anexos-equipamento>
      {vazio && (
        <div className="rounded-card border border-dashed border-surface-border bg-white p-6 text-center text-sm text-ink-muted" data-anexos-vazio>
          <ImageOff className="w-6 h-6 mx-auto mb-2 text-ink-subtle" aria-hidden />
          Nenhum anexo ainda. As fotos do cadastro entram pelo Editar; as dos atendimentos, pelo app do colaborador.
        </div>
      )}
      {dados.cadastro.length > 0 && (
        <section data-anexos-cadastro>
          <h3 className="text-sm font-semibold text-ink mb-2">Fotos do cadastro ({dados.cadastro.length})</h3>
          <ul className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {dados.cadastro.map((src, i) => (
              <li key={i}>
                <a href={src} target="_blank" rel="noreferrer" className="block aspect-square rounded-lg overflow-hidden border border-surface-border bg-surface-alt">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Foto ${i + 1} do cadastro`} className="w-full h-full object-cover" loading="lazy" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dados.fotos.length > 0 && (
        <section data-anexos-fotos>
          <h3 className="text-sm font-semibold text-ink mb-2">Fotos dos atendimentos ({dados.fotos.length})</h3>
          <ul className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {dados.fotos.map((f) => (
              <li key={f.id} className="min-w-0">
                <a href={f.grande} target="_blank" rel="noreferrer" className="block aspect-square rounded-lg overflow-hidden border border-surface-border bg-surface-alt" title={f.legenda ?? undefined}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.mini} alt={f.legenda ?? `Foto da OS ${f.os.numero}`} className="w-full h-full object-cover" loading="lazy" />
                </a>
                <p className="mt-1 text-xs text-ink-muted truncate">
                  <Link href={`/ordens/${f.os.id}`} className="text-primary-600 hover:underline">OS {f.os.numero}</Link>
                  {" · "}{formatarData(f.em)}{f.momento && MOMENTO[f.momento] ? ` · ${MOMENTO[f.momento]}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dados.anexos.length > 0 && (
        <section data-anexos-arquivos>
          <h3 className="text-sm font-semibold text-ink mb-2">Arquivos das OS ({dados.anexos.length})</h3>
          <ul className="divide-y divide-surface-border rounded-card border border-surface-border bg-white">
            {dados.anexos.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-4 py-2.5">
                <FileText className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden />
                <a href={a.href} target="_blank" rel="noreferrer" className="text-sm text-ink hover:text-primary-600 truncate min-w-0 flex-1">{a.legenda || a.nome}</a>
                <span className="text-xs text-ink-muted shrink-0">{tamanho(a.tamanho)}</span>
                <Link href={`/ordens/${a.os.id}`} className="text-xs text-primary-600 hover:underline shrink-0">OS {a.os.numero}</Link>
                <span className="text-xs text-ink-muted tabular-nums shrink-0">{formatarData(a.em)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dados.semPermissaoOs && <p className="text-xs text-ink-muted">Os arquivos das OS aparecem para quem pode ver as OS.</p>}
    </div>
  );
}
