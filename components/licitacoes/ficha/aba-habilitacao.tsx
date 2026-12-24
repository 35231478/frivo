"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { confirmar } from "@/components/ui/avisos";
import { Campo } from "@/components/licitacoes/form-licitacao";
import { formatarData } from "@/lib/utils";
import { GRUPOS_DOCUMENTO, ROTULO_GRUPO, TIPOS_DOCUMENTO } from "@/lib/documentos-empresa/tipos";
import { LINK_LIGAR_DOCUMENTOS, ROTULO_SITUACAO_EXIGENCIA, acaoDoDocumento, pedeAcao, type SituacaoExigencia } from "@/lib/licitacoes/habilitacao";
import { usePodeGerenciarConfig } from "@/components/config/permissao-config";
import type { ExigenciaDaFicha } from "@/lib/licitacoes/ficha-servidor";
import { Bloco, Origem, type PropsAba } from "@/components/licitacoes/ficha/comum";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const TOM: Record<SituacaoExigencia, TomStatus> = { ATENDIDA: "ok", CONFERIDA: "ok", VENCE_ANTES: "atencao", VENCIDA: "atrasado", FALTA: "atrasado" };
interface ValoresExigencia { id?: string; descricao: string; tipoDocumento: string; grupo: string; documentoId: string }

/**
 * Licitações › ficha › Habilitação: as exigências do edital casadas com os Documentos da empresa (a certidão do tipo,
 * a validade diante da sessão). Sem o módulo de documentos, cada exigência é conferida à mão.
 */
export function AbaHabilitacao({ f, podeEditar, acao }: PropsAba) {
  const [form, setForm] = useState<ValoresExigencia | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const ok = f.exigencias.filter((e) => !pedeAcao(e.situacao)).length;
  const grupos = GRUPOS_DOCUMENTO.map((g) => ({ g, itens: f.exigencias.filter((e) => e.grupo === g) })).filter((x) => x.itens.length);

  async function salvar() {
    if (!form) return;
    const { id, ...dados } = form;
    setOcupado("form"); setErros({});
    const r = await acao(id ? { acao: "exigencia.editar", alvoId: id, ...dados } : { acao: "exigencia.criar", ...dados }, id ? "Exigência salva." : "Exigência incluída.", { campos: setErros });
    setOcupado(null);
    if (r) setForm(null);
  }
  async function excluir(e: ExigenciaDaFicha) {
    if (!(await confirmar({ titulo: "Excluir exigência", mensagem: `Excluir "${e.descricao.slice(0, 80)}"?`, confirmarTexto: "Excluir", perigo: true }))) return;
    await acao({ acao: "exigencia.excluir", alvoId: e.id }, "Exigência excluída.");
  }
  async function conferir(e: ExigenciaDaFicha, conferida: boolean) {
    setOcupado(e.id); await acao({ acao: "exigencia.conferir", alvoId: e.id, conferida }, null); setOcupado(null);
  }
  const podeLigar = usePodeGerenciarConfig();
  const docsDoTipo = (tipo: string) => f.documentos.filter((d) => !tipo || d.tipo === tipo);

  return (
    <div className="space-y-4" data-aba-habilitacao>
      <Bloco titulo={f.exigencias.length ? `Exigências (${ok} de ${f.exigencias.length} em dia)` : "Exigências"} dado="exigencias"
        acoes={podeEditar ? <Button size="sm" onClick={() => { setErros({}); setForm({ descricao: "", tipoDocumento: "", grupo: "", documentoId: "" }); }} data-nova-exigencia><Plus className="w-4 h-4" aria-hidden /> Nova exigência</Button> : null}>
        {!f.veDocumentos && (
          <p className="text-xs text-ink-muted" data-sem-documentos>
            Sem o módulo Documentos da empresa, cada exigência é conferida à mão.
            {podeLigar && <> <Link href={LINK_LIGAR_DOCUMENTOS} className="text-acento hover:underline" data-ligar-documentos>Ligar o módulo</Link></>}
          </p>
        )}
        {f.veDocumentos && <p className="text-xs text-ink-muted">Certidões em <Link href="/documentos-empresa" className="text-acento hover:underline">Documentos da empresa</Link>.</p>}
        {!f.exigencias.length && <PrimeiraVez compacto frase="Nenhuma exigência cadastrada." texto="Inclua à mão ou aceite as lidas do edital." data-sem-exigencias />}
        {grupos.map(({ g, itens }) => (
          <div key={g} className="space-y-1" data-grupo={g}>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{ROTULO_GRUPO[g]}</h3>
            <ul className="divide-y divide-surface-border rounded-md border border-surface-border">
              {itens.map((e) => (
                <li key={e.id} className="flex flex-col gap-2 p-2.5 sm:flex-row sm:items-start" data-exigencia={e.id} data-situacao={e.situacao}>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm text-ink">{e.descricao}</p>
                    {e.documento && (
                      <p className="text-xs text-ink-muted" data-exigencia-documento>
                        {e.documento.nome}{e.documento.validoAte ? ` · válido até ${formatarData(e.documento.validoAte)}` : ""}
                      </p>
                    )}
                    <Origem pagina={e.pagina} trecho={e.trecho} licitacaoId={f.licitacao.id} />
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusPill tom={TOM[e.situacao]} tamanho="sm" data-situacao-exigencia={e.situacao}>{ROTULO_SITUACAO_EXIGENCIA[e.situacao]}</StatusPill>
                    {f.veDocumentos && (() => {
                      const a = acaoDoDocumento(e);
                      return a ? <Link href={a.href} className="text-xs font-medium text-acento hover:underline" data-acao-documento={a.rotulo.toLowerCase()}>{a.rotulo}</Link> : null;
                    })()}
                    {podeEditar && (
                      <label className="inline-flex items-center gap-1 text-xs text-ink-muted">
                        <input type="checkbox" checked={!!e.conferidaEm} disabled={ocupado === e.id} onChange={(ev) => void conferir(e, ev.target.checked)} data-conferir={e.id} />
                        Conferida
                      </label>
                    )}
                    {podeEditar && (
                      <MenuAcoes rotulo="Ações da exigência">
                        {(fechar) => (
                          <>
                            <ItemMenu id="editar" icone={Pencil} onClick={() => { fechar(); setErros({}); setForm({ id: e.id, descricao: e.descricao, tipoDocumento: e.tipoDocumento ?? "", grupo: e.grupo, documentoId: e.documentoId ?? "" }); }}>Editar</ItemMenu>
                            <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluir(e); }}>Excluir</ItemMenu>
                          </>
                        )}
                      </MenuAcoes>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Bloco>

      <Modal aberto={!!form} onFechar={() => setForm(null)} titulo={form?.id ? "Editar exigência" : "Nova exigência"} tamanho="md">
        {form && (
          <form className="space-y-3" data-form-exigencia onSubmit={(ev) => { ev.preventDefault(); void salvar(); }}>
            <Campo rotulo="Exigência" erro={erros.descricao}>
              <Input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} maxLength={1000} data-campo-exigencia />
            </Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Documento que atende" erro={erros.tipoDocumento}>
                <Select value={form.tipoDocumento} onChange={(e) => setForm({ ...form, tipoDocumento: e.target.value, documentoId: "" })} placeholder="Nenhum (atestado, declaração)">
                  {TIPOS_DOCUMENTO.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                </Select>
              </Campo>
              {!form.tipoDocumento && (
                <Campo rotulo="Grupo" erro={erros.grupo}>
                  <Select value={form.grupo} onChange={(e) => setForm({ ...form, grupo: e.target.value })} placeholder="Outros">
                    {GRUPOS_DOCUMENTO.map((g) => <option key={g} value={g}>{ROTULO_GRUPO[g]}</option>)}
                  </Select>
                </Campo>
              )}
              {f.veDocumentos && form.tipoDocumento && (
                <Campo rotulo="Qual documento" erro={erros.documentoId}>
                  <Select value={form.documentoId} onChange={(e) => setForm({ ...form, documentoId: e.target.value })} placeholder="O mais recente do tipo">
                    {docsDoTipo(form.tipoDocumento).map((d) => <option key={d.id} value={d.id}>{d.nome}{d.validoAte ? ` (até ${formatarData(d.validoAte)})` : ""}</option>)}
                  </Select>
                </Campo>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setForm(null)} disabled={ocupado === "form"}>Cancelar</Button>
              <Button type="submit" size="sm" loading={ocupado === "form"} data-salvar-exigencia>Salvar</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
