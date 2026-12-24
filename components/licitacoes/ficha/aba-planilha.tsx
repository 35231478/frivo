"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/components/ui/modal";
import { Dica } from "@/components/ui/dica";
import { StatusPill } from "@/components/ui/status-pill";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { confirmar } from "@/components/ui/avisos";
import { Campo } from "@/components/licitacoes/form-licitacao";
import { formatarMoeda } from "@/lib/utils";
import { CAMPOS_BDI, ROTULO_BDI, bdiDe, calcularBdi, type Bdi } from "@/lib/licitacoes/planilha";
import type { ItemDaFicha } from "@/lib/licitacoes/ficha-servidor";
import { Bloco, Dado, Origem, dinheiro, num, pct, soNumero, type PropsAba } from "@/components/licitacoes/ficha/comum";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { numeroDigitado } from "@/lib/forms/erros";

interface ValoresItem { id?: string; lote: string; numero: string; descricao: string; unidade: string; quantidade: string; custoUnitario: string; precoReferencia: string }
const itemVazio = (): ValoresItem => ({ lote: "", numero: "", descricao: "", unidade: "", quantidade: "1", custoUnitario: "", precoReferencia: "" });
const valoresDo = (i: ItemDaFicha): ValoresItem => ({
  id: i.id, lote: i.lote ?? "", numero: i.numero ?? "", descricao: i.descricao, unidade: i.unidade ?? "", quantidade: num(i.quantidade, 3),
  custoUnitario: dinheiro(i.custoUnitario, 4), precoReferencia: dinheiro(i.precoReferencia, 4),
});

function FormItem({ inicial, onSalvar, onCancelar }: { inicial: ValoresItem; onSalvar: (v: ValoresItem, campos: (c: Record<string, string>) => void) => Promise<boolean>; onCancelar: () => void }) {
  const [v, setV] = useState(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const set = (k: keyof ValoresItem, x: string) => setV({ ...v, [k]: x });
  return (
    <form className="space-y-3" data-form-item onSubmit={async (e) => { e.preventDefault(); setOcupado(true); setErros({}); await onSalvar(v, setErros); setOcupado(false); }}>
      <div className="grid gap-3 sm:grid-cols-4">
        <Campo rotulo="Lote" erro={erros.lote}><Input value={v.lote} onChange={(e) => set("lote", e.target.value)} maxLength={40} placeholder="Opcional" /></Campo>
        <Campo rotulo="Item" erro={erros.numero}><Input value={v.numero} onChange={(e) => set("numero", e.target.value)} maxLength={40} placeholder="Opcional" /></Campo>
        <Campo rotulo="Unidade" erro={erros.unidade}><Input value={v.unidade} onChange={(e) => set("unidade", e.target.value)} maxLength={20} placeholder="un, m², mês" /></Campo>
        <Campo rotulo="Quantidade" erro={erros.quantidade}><Input value={v.quantidade} onChange={(e) => set("quantidade", soNumero(e.target.value))} inputMode="decimal" data-campo-quantidade /></Campo>
        <Campo rotulo="Descrição" erro={erros.descricao} className="sm:col-span-4">
          <Textarea value={v.descricao} onChange={(e) => set("descricao", e.target.value)} rows={3} maxLength={2000} data-campo-descricao />
        </Campo>
        <Campo rotulo="Custo unitário" erro={erros.custoUnitario} className="sm:col-span-2">
          <Input value={v.custoUnitario} onChange={(e) => set("custoUnitario", soNumero(e.target.value))} inputMode="decimal" placeholder="0,00" data-campo-custo />
        </Campo>
        <Campo rotulo="Referência do órgão" erro={erros.precoReferencia} className="sm:col-span-2">
          <Input value={v.precoReferencia} onChange={(e) => set("precoReferencia", soNumero(e.target.value))} inputMode="decimal" placeholder="Opcional" />
        </Campo>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancelar} disabled={ocupado}>Cancelar</Button>
        <Button type="submit" size="sm" loading={ocupado} data-salvar-item>Salvar</Button>
      </div>
    </form>
  );
}

/**
 * Licitações › ficha › Planilha: as linhas (custo e referência do órgão), o BDI pela fórmula do TCU, o preço de cada
 * linha (custo com o BDI), o total da proposta e o piso (o BDI sem lucro), e os dados da proposta para imprimir.
 */
export function AbaPlanilha({ f, podeEditar, acao }: PropsAba) {
  const l = f.licitacao;
  const [form, setForm] = useState<ValoresItem | null>(null);
  const [bdi, setBdi] = useState<Record<string, string>>(() => Object.fromEntries(CAMPOS_BDI.map((c) => [c, num(f.bdi[c], 2)])));
  const [errosBdi, setErrosBdi] = useState<Record<string, string>>({});
  const [proposta, setProposta] = useState({ validadeDias: String(f.proposta.validadeDias), prazo: f.proposta.prazo ?? "", condicoes: f.proposta.condicoes ?? "" });
  const [errosProposta, setErrosProposta] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const t = f.totais;

  // O BDI digitado, já calculado (o mesmo cálculo do servidor)
  const bdiDigitado = useMemo(() => {
    const b = bdiDe(Object.fromEntries(CAMPOS_BDI.map((c) => [c, numeroDigitado(bdi[c] || "0") ?? NaN]))) as Bdi;
    return calcularBdi(b);
  }, [bdi]);

  async function salvarItem(v: ValoresItem, campos: (c: Record<string, string>) => void) {
    const { id, ...dados } = v;
    const r = await acao(id ? { acao: "item.editar", alvoId: id, ...dados } : { acao: "item.criar", ...dados }, id ? "Linha salva." : "Linha incluída.", { campos });
    if (r) setForm(null);
    return !!r;
  }
  async function excluirItem(i: ItemDaFicha) {
    if (!(await confirmar({ titulo: "Excluir linha", mensagem: `Excluir "${i.descricao.slice(0, 80)}" da planilha?`, confirmarTexto: "Excluir", perigo: true }))) return;
    await acao({ acao: "item.excluir", alvoId: i.id }, "Linha excluída.");
  }
  async function com(chave: string, fazer: () => Promise<unknown>) { setOcupado(chave); await fazer(); setOcupado(null); }

  const temLote = f.itens.some((i) => i.lote || i.numero);
  const acoesDaLinha = (i: ItemDaFicha) => (
    <MenuAcoes rotulo={`Ações da linha ${i.numero ?? ""}`.trim()}>
      {(fechar) => (
        <>
          <ItemMenu id="editar" icone={Pencil} onClick={() => { fechar(); setForm(valoresDo(i)); }}>Editar</ItemMenu>
          <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluirItem(i); }}>Excluir</ItemMenu>
        </>
      )}
    </MenuAcoes>
  );

  return (
    <div className="space-y-4" data-aba-planilha>
      <Bloco titulo="Planilha de custos" dado="planilha"
        acoes={podeEditar ? <Button size="sm" onClick={() => setForm(itemVazio())} data-nova-linha><Plus className="w-4 h-4" aria-hidden /> Nova linha</Button> : null}>
        {!f.itens.length
          ? <PrimeiraVez compacto frase="Nenhum item cadastrado." texto="Inclua à mão ou aceite os itens lidos do edital." data-sem-itens />
          : (
            <>
            <ul className="divide-y divide-surface-border sm:hidden" data-cartoes-itens>
              {f.itens.map((i) => (
                <li key={i.id} className="py-3 text-sm" data-item-cartao={i.id}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      {temLote && <p className="text-xs text-ink-muted">{[i.lote && `L${i.lote}`, i.numero].filter(Boolean).join(" · ")}</p>}
                      <p className="text-ink line-clamp-3">{i.descricao}</p>
                      <Origem pagina={i.pagina} trecho={null} licitacaoId={l.id} />
                    </div>
                    {podeEditar && acoesDaLinha(i)}
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                    <Dado rotulo="Qtd.">{num(i.quantidade, 3)} {i.unidade ?? ""}</Dado>
                    <Dado rotulo="Custo">{i.custoUnitario != null ? formatarMoeda(i.custoUnitario) : <StatusPill tom="atencao" tamanho="sm">Sem custo</StatusPill>}</Dado>
                    <Dado rotulo="Preço">{i.preco != null ? formatarMoeda(i.preco) : "—"}</Dado>
                    <Dado rotulo="Total">{i.total != null ? formatarMoeda(i.total) : "—"}</Dado>
                    <Dado rotulo="Referência">
                      {i.precoReferencia != null ? <span className={i.acimaDaReferencia ? "text-atrasado-texto font-medium" : ""}>{formatarMoeda(i.precoReferencia)}</span> : "—"}
                    </Dado>
                  </dl>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto -mx-4 px-4 sm:block">
              <table className="w-full min-w-[46rem] text-sm" data-tabela-itens>
                <thead>
                  <tr className="border-b border-surface-border text-left text-xs text-ink-muted">
                    {temLote && <th className="py-2 pr-2 font-medium">Item</th>}
                    <th className="py-2 pr-2 font-medium">Descrição</th>
                    <th className="py-2 pr-2 text-right font-medium">Qtd.</th>
                    <th className="py-2 pr-2 text-right font-medium">Custo</th>
                    <th className="py-2 pr-2 text-right font-medium">Preço</th>
                    <th className="py-2 pr-2 text-right font-medium">Total</th>
                    <th className="py-2 pr-2 text-right font-medium">Referência</th>
                    {podeEditar && <th className="w-8" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {f.itens.map((i) => (
                    <tr key={i.id} className="align-top" data-item={i.id}>
                      {temLote && <td className="py-2 pr-2 whitespace-nowrap text-xs text-ink-muted">{[i.lote && `L${i.lote}`, i.numero].filter(Boolean).join(" · ")}</td>}
                      <td className="py-2 pr-2">
                        <span className="block text-ink line-clamp-3">{i.descricao}</span>
                        <Origem pagina={i.pagina} trecho={null} licitacaoId={l.id} />
                      </td>
                      <td className="py-2 pr-2 text-right whitespace-nowrap">{num(i.quantidade, 3)} {i.unidade ?? ""}</td>
                      <td className="py-2 pr-2 text-right whitespace-nowrap">
                        {i.custoUnitario != null ? formatarMoeda(i.custoUnitario) : <StatusPill tom="atencao" tamanho="sm" data-sem-custo>Sem custo</StatusPill>}
                      </td>
                      <td className="py-2 pr-2 text-right whitespace-nowrap font-medium">{i.preco != null ? formatarMoeda(i.preco) : "—"}</td>
                      <td className="py-2 pr-2 text-right whitespace-nowrap">{i.total != null ? formatarMoeda(i.total) : "—"}</td>
                      <td className="py-2 pr-2 text-right whitespace-nowrap">
                        {i.precoReferencia != null
                          ? <span className={i.acimaDaReferencia ? "text-atrasado-texto font-medium" : ""} data-acima={i.acimaDaReferencia || undefined}>{formatarMoeda(i.precoReferencia)}</span>
                          : "—"}
                      </td>
                      {podeEditar && (
                        <td className="py-1">{acoesDaLinha(i)}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        {f.itens.length > 0 && (
          <>
            <dl className="grid grid-cols-2 gap-3 border-t border-surface-border pt-3 sm:grid-cols-5" data-totais>
              <Dado rotulo="Custo" dado="custo">{formatarMoeda(t.custo)}</Dado>
              <Dado rotulo={`Proposta (BDI ${pct(t.bdi)})`} dado="proposta">{formatarMoeda(t.proposta)}</Dado>
              <div data-dado="piso">
                <dt className="flex items-center gap-1 text-xs text-ink-muted">Piso <Dica texto="O total com o BDI sem lucro. Lance abaixo do piso dá prejuízo." rotulo="Sobre o piso" /></dt>
                <dd className="text-sm font-medium text-ink">{formatarMoeda(t.piso)}</dd>
              </div>
              <Dado rotulo="Referência do órgão" dado="referencia">{t.referencia != null ? formatarMoeda(t.referencia) : "—"}</Dado>
              <Dado rotulo="Desconto sobre a referência" dado="desconto">{t.descontoSobreReferencia != null ? pct(t.descontoSobreReferencia) : "—"}</Dado>
            </dl>
            {t.semCusto > 0 && <p className="text-xs text-atencao-texto" role="alert" data-aviso-sem-custo>{t.semCusto} {t.semCusto === 1 ? "linha sem custo" : "linhas sem custo"}: a proposta ainda não fecha.</p>}
            {t.acimaDaReferencia > 0 && <p className="text-xs text-atrasado-texto" role="alert" data-aviso-referencia>{t.acimaDaReferencia} {t.acimaDaReferencia === 1 ? "linha acima" : "linhas acima"} da referência do órgão: risco de desclassificação.</p>}
          </>
        )}
      </Bloco>

      <Bloco titulo="BDI" dado="bdi"
        acoes={<span className="text-sm text-ink-muted">BDI <strong className="text-ink" data-bdi-calculado>{bdiDigitado == null ? "—" : pct(bdiDigitado)}</strong>
          <Dica texto="Fórmula do TCU: ((1+AC+S+R+G)(1+DF)(1+L))/(1−I) − 1, com I a soma dos tributos." rotulo="Sobre o BDI" /></span>}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {CAMPOS_BDI.map((c) => (
            <Campo key={c} rotulo={`${ROTULO_BDI[c]} (%)`} erro={errosBdi[c]}>
              <Input value={bdi[c]} onChange={(e) => setBdi({ ...bdi, [c]: soNumero(e.target.value) })} inputMode="decimal" disabled={!podeEditar} data-campo-bdi={c} />
            </Campo>
          ))}
        </div>
        {podeEditar && (
          <div className="flex justify-end">
            <Button size="sm" variant="secondary" loading={ocupado === "bdi"} data-salvar-bdi
              onClick={() => void com("bdi", async () => { setErrosBdi({}); await acao({ acao: "bdi", ...bdi }, "BDI salvo.", { campos: setErrosBdi }); })}>
              Salvar BDI
            </Button>
          </div>
        )}
      </Bloco>

      <Bloco titulo="Proposta" dado="proposta"
        acoes={(
          <>
            {f.itens.length > 0 && !t.semCusto && (
              <a href={`/licitacoes/${l.id}/proposta`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-page" data-imprimir-proposta>
                <Printer className="w-4 h-4" aria-hidden /> Imprimir
              </a>
            )}
            {podeEditar && f.itens.length > 0 && !t.semCusto && (
              <Button size="sm" variant="outline" loading={ocupado === "usar"} data-usar-total
                onClick={() => void com("usar", () => acao({ acao: "proposta.usarTotal" }, "Total da planilha gravado como nossa proposta."))}>
                Usar como nossa proposta
              </Button>
            )}
          </>
        )}>
        <p className="text-xs text-ink-muted" data-nossa-proposta>Nossa proposta no cartão: {l.valorProposta != null ? formatarMoeda(l.valorProposta) : "não informada"}</p>
        <div className="grid gap-3 sm:grid-cols-4">
          <Campo rotulo="Validade (dias)" erro={errosProposta.validadeDias}>
            <Input value={proposta.validadeDias} onChange={(e) => setProposta({ ...proposta, validadeDias: e.target.value.replace(/\D/g, "") })} inputMode="numeric" disabled={!podeEditar} />
          </Campo>
          <Campo rotulo="Prazo de execução ou entrega" erro={errosProposta.prazo} className="sm:col-span-3">
            <Input value={proposta.prazo} onChange={(e) => setProposta({ ...proposta, prazo: e.target.value })} maxLength={200} placeholder="Opcional" disabled={!podeEditar} />
          </Campo>
          <Campo rotulo="Condições" erro={errosProposta.condicoes} className="sm:col-span-4">
            <Textarea value={proposta.condicoes} onChange={(e) => setProposta({ ...proposta, condicoes: e.target.value })} rows={3} maxLength={2000} placeholder="Opcional" disabled={!podeEditar} />
          </Campo>
        </div>
        {podeEditar && (
          <div className="flex justify-end">
            <Button size="sm" variant="secondary" loading={ocupado === "proposta"} data-salvar-proposta
              onClick={() => void com("proposta", async () => { setErrosProposta({}); await acao({ acao: "proposta", ...proposta }, "Proposta salva.", { campos: setErrosProposta }); })}>
              Salvar proposta
            </Button>
          </div>
        )}
      </Bloco>

      <Modal aberto={!!form} onFechar={() => setForm(null)} titulo={form?.id ? "Editar linha" : "Nova linha"} tamanho="lg">
        {form && <FormItem inicial={form} onSalvar={salvarItem} onCancelar={() => setForm(null)} />}
      </Modal>
    </div>
  );
}
