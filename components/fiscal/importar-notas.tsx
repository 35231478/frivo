"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileCode2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { lerArquivoXml } from "@/lib/nfse/ler-arquivo-xml";
import { formatarDocumento } from "@/lib/documento";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import type { LinhaImportar } from "@/lib/nfse/importar-server";

const DICA_FORMATOS = "Aceita o Padrão Nacional e o ABRASF, de notas emitidas por esta empresa. Até 50 arquivos por vez, com 3 MB no total.";
const ROTULO = "block text-sm font-medium text-ink mb-1";
const DICA_FATURA = "Aparecem as faturas do cliente ainda sem nota e com o mesmo valor. Vinculada, a fatura recebe o número da nota e não emite outra.";
const NADA_MUDA = "A importação não envia nada à prefeitura e não cria conta a receber.";
const SEM_CONEXAO = "Sem conexão. Tente de novo.";

interface Escolha { marcada: boolean; clienteId: string; medicaoId: string }
type Arquivo = { nome: string; xml: string };
const quantas = (q: number) => (q === 1 ? "1 nota" : `${q} notas`);

/** "Importar" de Notas fiscais, como no Conta Azul: escolher os XML, conferir a lista e gravar */
export function ImportarNotas({ onFechar }: { onFechar: () => void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [linhas, setLinhas] = useState<LinhaImportar[] | null>(null);
  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [arrastando, setArrastando] = useState(false);

  async function enviar(corpo: object) {
    const r = await fetch("/api/fiscal/notas/importar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro ?? "Não foi possível ler os arquivos. Tente de novo.");
    return d;
  }
  /** Lê e confere; `recusas` guarda o motivo do que não entrou na gravação */
  async function conferir(lista: Arquivo[], recusas: Record<string, string> = {}) {
    const d = await enviar({ arquivos: lista }) as { linhas: LinhaImportar[] };
    setArquivos(lista);
    setLinhas(d.linhas.map((l) => ({ ...l, erro: l.erro ?? recusas[l.chave] ?? null })));
    setEscolhas(Object.fromEntries(d.linhas.map((l) => [l.chave, { marcada: !l.erro && !recusas[l.chave], clienteId: l.cliente?.id ?? "", medicaoId: "" }])));
  }
  async function fazer(fn: () => Promise<void>) {
    setErro(""); setOcupado(true);
    try { await fn(); } catch (e) { setErro(e instanceof TypeError ? SEM_CONEXAO : (e as Error).message); } finally { setOcupado(false); if (input.current) input.current.value = ""; }
  }
  const escolher = (fs: FileList | null | undefined) => {
    if (!fs?.length) return;
    const xmls = [...fs].filter((f) => /\.xml$/i.test(f.name));
    if (!xmls.length) { setErro("Escolha arquivos XML de NFS-e."); return; }
    void fazer(async () => conferir(await Promise.all(xmls.map(async (f) => ({ nome: f.name, xml: await lerArquivoXml(f) })))));
  };
  const mudar = (chave: string, m: Partial<Escolha>) => setEscolhas((e) => ({ ...e, [chave]: { ...e[chave], ...m } }));

  const marcadas = (linhas ?? []).filter((l) => !l.erro && escolhas[l.chave]?.marcada);
  const semCliente = marcadas.filter((l) => !escolhas[l.chave].clienteId).length;
  const importar = () => fazer(async () => {
    const d = await enviar({ arquivos, notas: marcadas.map((l) => ({ chave: l.chave, clienteId: escolhas[l.chave].clienteId, medicaoId: escolhas[l.chave].medicaoId || null })) }) as
      { importadas: number; recusadas: { chave: string; motivo: string }[] };
    if (d.importadas) { toast(d.importadas === 1 ? "1 nota importada." : `${d.importadas} notas importadas.`); router.refresh(); }
    if (!d.recusadas.length) { onFechar(); return; }
    await conferir(arquivos, Object.fromEntries(d.recusadas.map((r) => [r.chave, r.motivo])));
    setErro(`${quantas(d.recusadas.length)} sem importar: confira o motivo na lista.`);
  });

  return (
    <Modal aberto onFechar={onFechar} titulo="Importar notas fiscais de serviço" tamanho={linhas ? "grande" : "media"}>
      <div className="space-y-4" data-importar-notas-janela>
        {erro && <div role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-importar>{erro}</div>}
        {!linhas ? (
          <>
            <button type="button" disabled={ocupado} onClick={() => input.current?.click()} data-soltar-xml
              onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
              onDrop={(e) => { e.preventDefault(); setArrastando(false); escolher(e.dataTransfer.files); }}
              className={cn("w-full flex flex-col items-center gap-2 rounded-card border-2 border-dashed px-5 py-8 text-center transition-colors",
                arrastando ? "border-primary-500 bg-primary-50" : "border-surface-border bg-white hover:border-primary-300")}>
              <FileCode2 className="w-7 h-7 text-acento" aria-hidden />
              <span className="font-semibold text-ink">{ocupado ? "Lendo os arquivos…" : "Escolher os XML das notas"}</span>
              <span className="text-sm text-ink-muted">Ou arrastar os arquivos até aqui.</span>
            </button>
            <p className="text-sm text-ink-muted">{NADA_MUDA} <Dica texto={DICA_FORMATOS} rotulo="Formatos aceitos" /></p>
          </>
        ) : (
          <>
            <p className="text-sm text-ink" data-resumo-importar>{quantas(marcadas.length)} de {linhas.length} para importar. <span className="text-ink-muted">{NADA_MUDA}</span></p>
            <ul className="border border-surface-border rounded-xl divide-y divide-surface-border">
              {linhas.map((l) => {
                const e = escolhas[l.chave];
                return (
                  <li key={l.chave} className="p-3 grid gap-x-4 gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]" data-linha-importar={l.chave} data-com-erro={l.erro ? "" : undefined}>
                    <label className="flex items-start gap-3 min-w-0">
                      <input type="checkbox" className="mt-1" checked={!l.erro && e.marcada} disabled={!!l.erro || ocupado} onChange={(ev) => mudar(l.chave, { marcada: ev.target.checked })} />
                      <span className="min-w-0 text-sm">
                        <span className="flex flex-wrap justify-between gap-x-3 font-medium text-ink">
                          <span>{l.numero ? `NFS-e ${l.numero}` : l.arquivo}</span>{l.valor != null && <span className="tabular-nums">{formatarMoeda(l.valor)}</span>}
                        </span>
                        {l.numero && <span className="block text-xs text-ink-muted">{l.emitidaEm ? formatarData(l.emitidaEm) : ""}{l.tomador ? ` · ${l.tomador}` : ""}{l.tomadorDocumento ? ` · ${formatarDocumento(l.tomadorDocumento)}` : ""}</span>}
                        {l.numero && <span className="block text-xs text-ink-subtle truncate">{l.arquivo}</span>}
                      </span>
                    </label>
                    {l.erro ? <p className="text-sm text-atencao-texto lg:self-center" data-motivo-importar>{l.erro}</p> : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="min-w-0">
                          <span className={ROTULO}>Cliente</span>
                          <ClienteCombobox value={e.clienteId} initialLabel={l.cliente?.nome} disabled={ocupado} error={e.marcada && !e.clienteId}
                            onChange={(id) => mudar(l.chave, { clienteId: id, medicaoId: "" })} />
                        </div>
                        <div className="min-w-0">
                          <label className={ROTULO} htmlFor={`fatura-${l.chave}`}>Fatura <Dica texto={DICA_FATURA} rotulo="Sobre a fatura" /></label>
                          {/* As faturas são as do cliente achado pelo CPF/CNPJ da nota: outro cliente, sem fatura para vincular */}
                          <select id={`fatura-${l.chave}`} className="input-base w-full text-sm" value={e.medicaoId} data-fatura-importar
                            disabled={ocupado || !l.faturas.length || e.clienteId !== l.cliente?.id} onChange={(ev) => mudar(l.chave, { medicaoId: ev.target.value })}>
                            <option value="">{l.faturas.length && e.clienteId === l.cliente?.id ? "Não vincular" : "Nenhuma com este valor"}</option>
                            {e.clienteId === l.cliente?.id && l.faturas.map((f) => <option key={f.id} value={f.id}>{f.rotulo}</option>)}
                          </select>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <input ref={input} type="file" multiple accept=".xml,text/xml,application/xml" className="hidden" aria-label="Arquivos XML" onChange={(e) => escolher(e.target.files)} data-input-xml />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onFechar} disabled={ocupado}>Cancelar</Button>
          {linhas && <Button variant="outline" onClick={() => input.current?.click()} disabled={ocupado} data-acao="outros-arquivos">Escolher outros arquivos</Button>}
          {linhas && (
            <Button onClick={() => void importar()} loading={ocupado} disabled={!marcadas.length || semCliente > 0} title={semCliente ? "Escolha o cliente de cada nota marcada." : undefined} data-acao="importar-notas">
              {marcadas.length ? `Importar ${quantas(marcadas.length)}` : "Importar"}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
