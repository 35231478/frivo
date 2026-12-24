"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BarChart3, Gavel, Calculator, CalendarDays, Check, ChevronDown, ClipboardList, Eye, FileBadge, FileSignature, Building2, FileText, LayoutDashboard, MessageCircle, Package, QrCode, Search, Settings, ShoppingCart, Thermometer, Trophy, Truck, UserPlus, Users, UsersRound, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dica } from "@/components/ui/dica";
import { InputNumero } from "@/components/ui/input-numero";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Drawer } from "@/components/ui/drawer";
import { confirmar } from "@/components/ui/avisos";
import { salvarCadastro, type EditorCadastroProps } from "@/components/cadastros/cadastro-padrao";
import { ACOES_LABEL, PRESETS, ehRestritiva, TIPOS_PERFIL_LABEL, perfilSomenteLeitura, permissoesVazias, podeEntrarNoModulo, type Permissoes, type Acao, type IconeModulo, type ModuloDef } from "@/lib/permissoes";
import { COLUNAS_MATRIZ, especiais, estadoColuna, estadoLinha, filtrarMatriz, guardadasEmModuloDesligado, marcarAcao, marcarColuna, marcarLinha, resumoDoPerfil, secoesVisiveis, type Estado } from "@/lib/perfis/matriz";
import { avisoDaLinha, explicacaoDaAcao, EXPLICACAO_MODULO } from "@/lib/perfis/explicacoes";
import { permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { useModulos } from "@/components/providers/modulos-provider";
import { corDado } from "@/lib/ui/tokens";
import { PERFIL_CONTADOR_PADRAO } from "@/lib/contador/acessos";
import { SemResultado } from "@/components/ui/sem-dado";

/** Ícone de cada módulo (lib/permissoes.ts guarda só o nome: é um arquivo puro, sem a biblioteca). */
const ICONES: Record<IconeModulo, LucideIcon> = {
  ClipboardList, Trophy, Users, Thermometer, CalendarDays, QrCode, Package, ShoppingCart, Calculator, FileText, Wallet, UsersRound, Truck, Settings, BarChart3, LayoutDashboard, FileBadge, UserPlus, FileSignature, MessageCircle, Building2, AlertTriangle, Gavel,
};

const TIPOS = ["ADMINISTRADOR", "SUPERVISOR", "FINANCEIRO", "ADMINISTRATIVO", "CONTADOR", "TECNICO", "AUXILIAR", "PERSONALIZADO"];

// Cor que um registro novo recebe (dado salvo no cadastro; o usuário troca no seletor)
const COR_PADRAO = corDado.roxo;

/** As marcas que LIMITAM (ao contrário das outras, ficam de fora do marcar em massa): o selo da linha */
const LIMITES: Partial<Record<Acao, string>> = { verSoProprios: "Só os próprios", ocultarDadosPessoais: "Sem CPF" };

/** As permissões concedidas ("modulo.acao" marcadas), para comparar matrizes sem ligar para chave ausente x false */
const marcadas = (p: Permissoes) => Object.entries(p ?? {}).flatMap(([m, acoes]) => Object.entries(acoes ?? {}).filter(([, v]) => v === true).map(([a]) => `${m}.${a}`)).sort().join(",");

/**
 * Trocar o tipo carrega o modelo dele por cima da matriz. Perde ajustes quando a matriz atual difere do modelo do tipo
 * atual (alguém mexeu nela) e também do modelo novo (a troca muda alguma coisa).
 */
export function trocaPerdeAjustes(atual: Permissoes, tipoAtual: string, tipoNovo: string): boolean {
  const novo = PRESETS[tipoNovo];
  if (!novo || marcadas(atual) === marcadas(novo)) return false;
  const modeloAtual = PRESETS[tipoAtual];
  return !modeloAtual || marcadas(atual) !== marcadas(modeloAtual);
}

const CAIXA = "w-4 h-4 rounded border-surface-border text-primary-600 accent-primary-600 focus:ring-primary-500 cursor-pointer shrink-0";

/** Caixa de marcar com o estado "parcial" (linha/coluna com algumas marcadas). */
function CaixaTres({ estado, onChange, rotulo, dados }: { estado: Estado; onChange: (v: boolean) => void; rotulo: string; dados?: Record<string, string> }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = estado === "algumas"; }, [estado]);
  return (
    <input ref={ref} type="checkbox" className={CAIXA} checked={estado === "todas"} aria-label={rotulo}
      aria-checked={estado === "algumas" ? "mixed" : estado === "todas"} onChange={() => onChange(estado !== "todas")} {...dados} />
  );
}

/**
 * Editor de perfil de acesso (CadastroPadrao › perfis-acesso): nome, tipo (carrega um modelo de permissões), cor,
 * descrição e a MATRIZ de permissões — módulos nas linhas, Ver/Criar/Editar/Excluir nas colunas e as ações especiais
 * recolhidas em cada módulo. A tela só mexe nas chaves que a pessoa marca (lib/perfis/matriz); grava pela rota
 * genérica, e as travas contra autopromoção ficam no servidor (lib/cadastros/especificos.ts).
 */
export function EditorPerfil({ item, aberto, onFechar, onSalvo }: EditorCadastroProps) {
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("PERSONALIZADO");
  const [cor, setCor] = useState<string>(COR_PADRAO);
  const [descricao, setDescricao] = useState("");
  const [permissoes, setPermissoes] = useState<Permissoes>(permissoesVazias());
  const [exigirDoisFatores, setExigirDoisFatores] = useState(false);
  const [limiteDesconto, setLimiteDesconto] = useState<number | null>(null);
  const [busca, setBusca] = useState("");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const erros = useErrosDoFormulario();
  const { limparTudo } = erros;
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    limparTudo(); setBusca(""); setAbertos(new Set());
    setNome(item?.nome ?? ""); setTipo(item?.tipo ?? "PERSONALIZADO"); setCor(item?.cor ?? COR_PADRAO); setDescricao(item?.descricao ?? "");
    setPermissoes({ ...permissoesVazias(), ...(item?.permissoes ?? {}) });
    setExigirDoisFatores(item?.exigirDoisFatores === true);
    setLimiteDesconto(item?.limiteDesconto == null ? null : Number(item.limiteDesconto));
  }, [aberto, item]);

  async function aplicarPreset(novo: string) {
    // A matriz ajustada à mão (diferente do modelo do tipo atual) só é trocada pelo modelo novo com confirmação
    if (PRESETS[novo] && trocaPerdeAjustes(permissoes, tipo, novo) && !(await confirmar({
      titulo: "Trocar o tipo do perfil",
      mensagem: `Trocar para "${TIPOS_PERFIL_LABEL[novo] ?? novo}" substitui as permissões ajustadas pelo modelo desse tipo.`,
      confirmarTexto: "Trocar e carregar o modelo", perigo: true,
    }))) return;
    setTipo(novo);
    if (PRESETS[novo]) setPermissoes(JSON.parse(JSON.stringify(PRESETS[novo])));
    // Perfil Contador novo nasce exigindo a verificação em duas etapas (dá para desmarcar); o que já existe fica como está
    if (!item?.id && novo === "CONTADOR") setExigirDoisFatores(PERFIL_CONTADOR_PADRAO.exigirDoisFatores);
  }
  const alternarAberto = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function salvar() {
    if (!erros.validar(nome.trim() ? {} : { nome: "Informe o nome do perfil." })) return;
    setSalvando(true);
    const r = await salvarCadastro("perfis-acesso", item?.id ?? null, { nome, tipo, cor, descricao, permissoes, exigirDoisFatores, limiteDesconto }, item);
    setSalvando(false);
    if (!r.ok) { erros.erroDaApi(r); return; }
    onSalvo(r.item);
  }

  // Loja de Módulos: a permissão de um módulo que a EMPRESA desligou sai da matriz (não há onde usá-la),
  // mas fica guardada no perfil — marcar linha/coluna só mexe no que está na tela, e salvar copia o resto.
  const { desligados } = useModulos();
  const oculta = useMemo(() => {
    const conjunto = new Set(desligados);
    return (modulo: string, acao: Acao) => permissaoDeModuloDesligado(conjunto, modulo, acao);
  }, [desligados]);
  const secoes = useMemo(() => secoesVisiveis(oculta), [oculta]);
  const guardadas = guardadasEmModuloDesligado(permissoes, oculta);

  const grupos = filtrarMatriz(busca, secoes);
  const naTela: ModuloDef[] = grupos.flatMap((g) => g.modulos.map((x) => x.modulo));
  const buscando = busca.trim() !== "";
  // A regra do portão: módulo sem "visualizar" (Admissão digital, Documentos) aparece com qualquer ação
  const visiveis = secoes.flatMap((s) => s.modulos).filter((m) => podeEntrarNoModulo(permissoes, m.id));
  const resumo = resumoDoPerfil(permissoes, secoes);

  const caixaAcao = (m: ModuloDef, acao: Acao, rotulo = ACOES_LABEL[acao]) => (
    <input type="checkbox" className={CAIXA} checked={permissoes[m.id]?.[acao] === true} aria-label={`${m.label}: ${rotulo}`}
      onChange={(e) => setPermissoes((p) => marcarAcao(p, m.id, acao, e.target.checked))} data-permissao={`${m.id}.${acao}`} />
  );

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar} largura="w-full sm:max-w-3xl"
      titulo={item ? `Editar perfil ${item.nome}` : "Novo perfil de acesso"}
      rodape={<>
        <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
        <Button type="button" loading={salvando} onClick={salvar}><Check className="w-4 h-4" /> Salvar</Button>
      </>}
    >
      <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-5">
        <ResumoDeErros />
        {item?.padraoSistema && <p className="text-xs text-ink-muted bg-surface-alt rounded-lg px-3 py-2">Perfil padrão do sistema: pode ser ajustado, mas não inativado.</p>}
        <FormGrid cols={3}>
          <FormField label="Nome do perfil" name="nome" required className="sm:col-span-2"><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Supervisor de manutenção" /></FormField>
          <FormField label="Cor">
            <div className="flex items-center gap-2">
              <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} className="w-10 h-10 rounded border border-surface-border cursor-pointer" aria-label="Cor" />
              <Input value={cor} onChange={(e) => setCor(e.target.value)} className="flex-1 font-mono text-xs" />
            </div>
          </FormField>
        </FormGrid>
        <FormGrid>
          <FormField label="Tipo" dica="Trocar o tipo carrega o modelo de permissões dele, que pode ser ajustado depois.">
            <Select value={tipo} onChange={(e) => aplicarPreset(e.target.value)}>
              {TIPOS.map((t) => <option key={t} value={t}>{TIPOS_PERFIL_LABEL[t]}</option>)}
            </Select>
          </FormField>
          <FormField label="Descrição"><Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Resumo do perfil" /></FormField>
        </FormGrid>

        <FormGrid>
          <FormField label="Limite de desconto (%)" name="limiteDesconto" valor={limiteDesconto}
            dica="Vale no orçamento: soma o desconto e o preço digitado abaixo da tabela. Acima do limite, o orçamento espera quem tem Aprovar desconto. Vazio: sem limite.">
            <InputNumero valor={limiteDesconto} onChange={setLimiteDesconto} placeholder="Sem limite" data-limite-desconto />
          </FormField>
        </FormGrid>

        {/* Acesso e contador, PR 2: o perfil pode exigir o código do celular no login (lib/acesso/dois-fatores-obrigatorio) */}
        <label className="flex items-start gap-2.5 text-sm text-ink cursor-pointer" data-exigir-2fa>
          <input type="checkbox" className={cn(CAIXA, "mt-0.5")} checked={exigirDoisFatores} onChange={(e) => setExigirDoisFatores(e.target.checked)} />
          <span>
            Exigir verificação em duas etapas{" "}
            <Dica rotulo="Sobre exigir a verificação em duas etapas"
              texto="Quem tem este perfil e ainda não ligou o código do celular é levado para ligar antes de usar o sistema. Quem perder o celular: o administrador zera em Configurações › Usuários › Acesso." />
          </span>
        </label>

        {/* Resumo do que o perfil pode */}
        <div className="flex items-start gap-2 bg-surface-alt border border-surface-border rounded-lg px-3 py-2.5" data-resumo-visibilidade data-resumo-permissoes={resumo.permissoes}>
          <Eye className="w-4 h-4 text-ink-subtle mt-0.5 shrink-0" aria-hidden />
          <div className="text-sm text-ink-muted min-w-0">
            <p><span className="text-ink tabular-nums">{resumo.permissoes}</span> {resumo.permissoes === 1 ? "permissão" : "permissões"} em <span className="text-ink tabular-nums">{resumo.modulos.length}</span> {resumo.modulos.length === 1 ? "módulo" : "módulos"}.</p>
            <p>
              Módulos visíveis com este perfil:{" "}
              <span className="text-ink">{visiveis.length > 0 ? visiveis.map((m) => m.label).join(", ") : "apenas o Painel"}</span>.
            </p>
            {guardadas > 0 && (
              <p className="text-xs mt-1" data-guardadas-modulo-desligado={guardadas}>
                {guardadas === 1 ? "1 permissão fica guardada" : `${guardadas} permissões ficam guardadas`} em módulos que a empresa desligou. Religando o módulo, ela{guardadas === 1 ? "" : "s"} volta{guardadas === 1 ? "" : "m"} como estava{guardadas === 1 ? "" : "m"}.
              </p>
            )}
          </div>
        </div>

        {/* Acesso e contador, PR 3: o tipo somente leitura (o Contador) */}
        {perfilSomenteLeitura(tipo) && (
          <p className="flex items-center gap-1.5 text-sm text-ink-muted bg-surface-alt border border-surface-border rounded-lg px-3 py-2.5" data-aviso-perfil-somente-leitura>
            Somente leitura: consulta o financeiro e o fiscal, sem alterar nada.
            <Dica rotulo="Sobre o perfil somente leitura" texto="Marcar mais permissões na matriz não libera nada além do modelo Contador. O servidor recusa qualquer alteração de quem tem este perfil, menos os dados da própria conta." />
          </p>
        )}

        {/* Matriz */}
        <div className="space-y-2" data-matriz-permissoes>
          <div className="relative">
            <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar módulo ou permissão" aria-label="Pesquisar módulo ou permissão" className="pl-9" data-busca-permissao />
          </div>
          <div className="border border-surface-border rounded-card overflow-hidden">
            <table className="w-full text-sm border-collapse table-fixed">
              <colgroup>
                <col />
                {COLUNAS_MATRIZ.map((c) => <col key={c.acao} className="w-11 sm:w-16" />)}
                <col className="w-10 sm:w-24" />
              </colgroup>
              <thead className="bg-surface-alt border-b border-surface-border">
                <tr>
                  <th scope="col" className="text-left px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Módulo</th>
                  {COLUNAS_MATRIZ.map((c) => (
                    <th key={c.acao} scope="col" className="px-1 py-2 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                      <span className="flex flex-col items-center gap-1">
                        {c.rotulo}
                        <CaixaTres estado={estadoColuna(permissoes, c.acao, naTela)} rotulo={`Marcar a coluna ${c.rotulo}${buscando ? " (nos módulos da busca)" : ""}`}
                          onChange={(v) => setPermissoes((p) => marcarColuna(p, c.acao, naTela, v))} dados={{ "data-coluna": c.acao }} />
                      </span>
                    </th>
                  ))}
                  <th scope="col" className="px-1 py-2 text-[10px] font-semibold uppercase tracking-wide text-ink-muted"><span className="hidden sm:inline">Outras <Dica rotulo="Outras permissões" texto="Permissões próprias de cada módulo. A seta da linha mostra quais são." lado="direita" /></span><span className="sr-only sm:hidden">Outras permissões</span></th>
                </tr>
              </thead>
              <tbody>
                {grupos.length === 0 && (
                  <tr><td colSpan={COLUNAS_MATRIZ.length + 2}><SemResultado compacto busca={busca.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} data-busca-vazia /></td></tr>
                )}
                {grupos.map((g) => (
                  <Fragment key={g.secao.id}>
                    <tr className="border-b border-surface-border bg-surface-page/60">
                      <th colSpan={COLUNAS_MATRIZ.length + 2} scope="colgroup" className="text-left px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">{g.secao.label}</th>
                    </tr>
                    {g.modulos.map(({ modulo: m, abrir }) => {
                      const Icone = ICONES[m.icone];
                      const extras = especiais(m);
                      const nExtras = extras.filter((a) => !ehRestritiva(a) && permissoes[m.id]?.[a] === true).length;
                      const limitadora = extras.find((a) => ehRestritiva(a) && permissoes[m.id]?.[a] === true);
                      const aviso = avisoDaLinha(permissoes, m);
                      const expandido = abertos.has(m.id) || (buscando && abrir);
                      return (
                        <Fragment key={m.id}>
                          <tr className="border-b border-surface-border last:border-b-0 hover:bg-surface-alt/40" data-modulo-linha={m.id}>
                            <th scope="row" className="text-left pl-3 pr-1 sm:pr-3 py-2 font-normal">
                              <span className="flex items-center gap-2 min-w-0">
                                <CaixaTres estado={estadoLinha(permissoes, m)} rotulo={`Marcar tudo em ${m.label}`} onChange={(v) => setPermissoes((p) => marcarLinha(p, m, v))} dados={{ "data-linha": m.id }} />
                                <Icone className="w-4 h-4 text-ink-subtle shrink-0 hidden sm:block" aria-hidden />
                                {/* No celular o selo vai embaixo: ao lado, cobria o nome do módulo */}
                                <span className="min-w-0 sm:flex sm:items-center sm:gap-2">
                                <span className="text-[13px] sm:text-sm text-ink break-words">{m.label}{" "}<Dica rotulo={m.label} texto={EXPLICACAO_MODULO[m.id]} lado="esquerda" /></span>
                                {limitadora && <span className="inline-block text-[10px] text-atencao-texto bg-atencao-claro rounded px-1.5 py-0.5 shrink-0" title={explicacaoDaAcao(m.id, limitadora)} data-limitado>{LIMITES[limitadora]}</span>}
                                {aviso && <span className="block text-[11px] leading-snug text-atencao-texto" role="status" data-aviso-linha={m.id}>{aviso}</span>}
                                </span>
                              </span>
                            </th>
                            {COLUNAS_MATRIZ.map((c) => (
                              <td key={c.acao} className="text-center px-1 py-2">
                                {m.acoes.includes(c.acao) ? caixaAcao(m, c.acao) : <span className="text-ink-subtle" aria-label={`${m.label}: não se aplica`}>–</span>}
                              </td>
                            ))}
                            <td className="text-center px-1 py-2">
                              {extras.length > 0 && (
                                <button type="button" onClick={() => alternarAberto(m.id)} aria-expanded={expandido} aria-controls={`especiais-${m.id}`}
                                  aria-label={`${m.label}: outras permissões (${nExtras} de ${extras.filter((a) => !ehRestritiva(a)).length})`}
                                  className={cn("inline-flex items-center gap-0.5 rounded px-1.5 py-1 text-xs tabular-nums hover:bg-surface-alt", nExtras > 0 ? "text-primary-700" : "text-ink-muted")}
                                  data-abrir-especiais={m.id}>
                                  <span className="hidden sm:inline">{nExtras}/{extras.filter((a) => !ehRestritiva(a)).length}</span>
                                  <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", expandido && "rotate-180")} aria-hidden />
                                </button>
                              )}
                            </td>
                          </tr>
                          {extras.length > 0 && (
                            <tr id={`especiais-${m.id}`} hidden={!expandido} className="border-b border-surface-border bg-surface-page/40" data-especiais={m.id}>
                              <td colSpan={COLUNAS_MATRIZ.length + 2} className="px-3 py-2 sm:pl-12">
                                <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
                                  {extras.map((a) => (
                                    <span key={a} className="flex items-center gap-1.5 text-xs text-ink">
                                      <label className="inline-flex items-center gap-2 cursor-pointer" data-acao-restritiva={ehRestritiva(a) ? "" : undefined}>
                                        {caixaAcao(m, a)}
                                        {ACOES_LABEL[a]}
                                      </label>
                                      <Dica rotulo={ACOES_LABEL[a]} texto={explicacaoDaAcao(m.id, a)} />
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      </ErrosDoFormulario>
    </Drawer>
  );
}
