"use client";

import { Trash2 } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import type { DocumentoDaFila, OpcaoDeModelo } from "@/lib/admissao/fila";

/** Configurações › Admissão digital: os modelos que a pessoa assina depois do contrato, por cargo, obrigatórios ou voluntários */
export function DocumentosDoContrato({ fila, modelos, cargos, onMudar }: {
  fila: DocumentoDaFila[]; modelos: OpcaoDeModelo[]; cargos: { id: string; nome: string }[]; onMudar: (fila: DocumentoDaFila[]) => void;
}) {
  const mudar = (id: string, m: Partial<DocumentoDaFila>) => onMudar(fila.map((d) => (d.modeloId === id ? { ...d, ...m } : d)));
  const livres = modelos.filter((m) => !fila.some((d) => d.modeloId === m.id));

  return (
    <div className="space-y-3" data-documentos-do-contrato>
      <h4 className="text-sm font-semibold text-ink flex items-center gap-1.5">
        Documentos junto com o contrato
        <Dica rotulo="Documentos junto com o contrato" texto="Depois do contrato, o mesmo link mostra estes modelos para assinar um a um. Sem os obrigatórios assinados, a admissão não é concluída. O voluntário pode ser recusado, com registro." />
      </h4>
      <ul className="divide-y divide-surface-linha border border-surface-border rounded-lg">
        {fila.length === 0 && <li className="px-3 py-2.5 text-sm text-ink-muted" data-fila-vazia>Só o contrato.</li>}
        {fila.map((d) => {
          const nome = modelos.find((m) => m.id === d.modeloId)?.nome ?? "Modelo indisponível";
          return (
            <li key={d.modeloId} className="px-3 py-2.5 space-y-2" data-fila-config={d.modeloId}>
              <FormField label={nome} name={`fila-${d.modeloId}`} rotuloOculto className="gap-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="flex-1 basis-[calc(100%-3rem)] sm:basis-40 min-w-0 text-sm text-ink break-words">{nome}</span>
                  <div className="order-2 w-44">
                    <Select aria-label={`Cargos de ${nome}`} value={d.cargoIds ? "alguns" : "todos"} data-fila-cargos={d.modeloId}
                      onChange={(e) => mudar(d.modeloId, { cargoIds: e.target.value === "todos" ? null : [] })}>
                      <option value="todos">Todos os cargos</option>
                      <option value="alguns">Escolher cargos</option>
                    </Select>
                  </div>
                  <label className="inline-flex items-center gap-1.5 order-2 text-xs text-ink-muted shrink-0 cursor-pointer">
                    <input type="checkbox" checked={d.obrigatorio} onChange={(e) => mudar(d.modeloId, { obrigatorio: e.target.checked })}
                      className="accent-primary-600 w-4 h-4" data-fila-obrigatorio={d.modeloId} />
                    Obrigatório
                  </label>
                  <button type="button" onClick={() => onMudar(fila.filter((x) => x.modeloId !== d.modeloId))} aria-label={`Remover ${nome}`} data-fila-remover={d.modeloId}
                    className="order-1 sm:order-3 p-1.5 rounded text-ink-muted hover:text-atrasado shrink-0">
                    <Trash2 className="w-4 h-4" aria-hidden />
                  </button>
                </div>
              </FormField>
              {d.cargoIds && (
                <div className="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label={`Cargos de ${nome}`}>
                  {cargos.length === 0 && <span className="text-xs text-ink-muted">Nenhum cargo cadastrado.</span>}
                  {cargos.map((c) => (
                    <label key={c.id} className="inline-flex items-center gap-1.5 text-sm text-ink cursor-pointer">
                      <input type="checkbox" className="accent-primary-600 w-4 h-4" checked={d.cargoIds!.includes(c.id)} data-fila-cargo={`${d.modeloId}:${c.id}`}
                        onChange={(e) => mudar(d.modeloId, { cargoIds: e.target.checked ? [...d.cargoIds!, c.id] : d.cargoIds!.filter((x) => x !== c.id) })} />
                      {c.nome}
                    </label>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Select aria-label="Adicionar documento" value="" disabled={!livres.length} data-fila-adicionar
        onChange={(e) => { if (e.target.value) onMudar([...fila, { modeloId: e.target.value, cargoIds: null, obrigatorio: true }]); }}>
        <option value="">{livres.length ? "Adicionar documento…" : "Nenhum outro modelo de documento"}</option>
        {livres.map((m) => <option key={m.id} value={m.id} disabled={!!m.motivo}>{m.motivo ? `${m.nome} (${m.motivo})` : m.nome}</option>)}
      </Select>
    </div>
  );
}
