import type { Metadata } from "next";
import { assinaturaDaEmpresaAparece } from "@/lib/assinatura/servidor";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { ITENS_CONFIGURACOES, grupoDaUrl, hrefSecaoConfig, itemConfig, podeVerItemConfig } from "@/lib/navegacao/configuracoes";
import { empresaTemModulo, moduloDaPermissao, moduloDaRotaModular, permissaoDeModuloDesligado, rotuloModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { PainelConfiguracoes } from "@/components/config/painel-configuracoes";
import { TelaConfig, temTelaConfig } from "@/components/config/telas";

export const metadata: Metadata = { title: "Configurações" };

/**
 * Configurações: uma página só — 5 grupos com cartões e a busca, e a tela de cada item numa gaveta
 * (?secao=…). A permissão de cada item é conferida aqui antes de montar a tela, e quem não pode
 * abrir nenhum item vai para /sem-permissao.
 */
export default async function ConfiguracoesPage({ searchParams }: { searchParams: Promise<{ aba?: string; secao?: string }> }) {
  const { aba, secao } = await searchParams;
  const session = await exigirSessao();
  const permissoes = session.user.permissoes;
  const role = session.user.role;

  // Os MÓDULOS que a empresa desligou somem daqui também: o cartão (e a gaveta) de um item que
  // pertence a um módulo desligado não aparece — mesma regra do menu, que já some pelo provider.
  const empresaId = session.user.empresaId as string | undefined;
  const desligados = empresaId ? await modulosDesligados(empresaId) : null;
  // Duas portas para o mesmo "não": a rota antiga do item é de um módulo desligado, ou a PERMISSÃO própria
  // do item é (ex.: Comissões → "Desempenho › Gerenciar", Dados fiscais → "Financeiro › Fiscal").
  // O módulo DESLIGADO que fecha o item (null = nenhum)
  const moduloQueFecha = (i: (typeof ITENS_CONFIGURACOES)[number]): string | null => {
    const m = moduloDaRotaModular(i.href.split("#")[0]);
    if (m && desligados && !empresaTemModulo(desligados, m)) return m;
    if (i.modulo && permissaoDeModuloDesligado(desligados, i.modulo, i.acao ?? "visualizar")) return moduloDaPermissao(i.modulo, i.acao ?? "visualizar");
    return null;
  };
  const moduloLigado = (i: (typeof ITENS_CONFIGURACOES)[number]) => moduloQueFecha(i) === null;
  // Plano e faturamento: só com a cobrança ligada e para a empresa que o Frivo ligou (lib/assinatura/ligada)
  const assinaturaAparece = empresaId ? await assinaturaDaEmpresaAparece(empresaId).catch(() => false) : false;
  const visiveis = ITENS_CONFIGURACOES
    .filter((i) => podeVerItemConfig(i, permissoes, role) && moduloLigado(i) && (i.id !== "assinatura" || assinaturaAparece))
    .map((i) => i.id);
  // A página se guarda sozinha (o middleware não exige "Configurações › Visualizar" aqui, para quem
  // tem só a permissão de um item — fiscal, admissão, modelos — chegar ao item dele): sem nenhum
  // cartão para abrir, não há o que fazer nesta tela.
  if (visiveis.length === 0) redirect("/sem-permissao");
  const item = itemConfig(secao);
  const liberado = !!item && visiveis.includes(item.id) && temTelaConfig(item.id);
  // ?aba= também aceita as abas de antes do D12 (operacionais, financeiras, conta)
  const abaInicial = liberado ? item!.aba : grupoDaUrl(aba);
  // QA-53: o perfil libera, mas o módulo está desligado — o aviso diz isso (e leva a Módulos, se puder abrir)
  const moduloDesligado = secao && !liberado && item && podeVerItemConfig(item, permissoes, role) ? moduloQueFecha(item) : null;
  const avisoModulo = moduloDesligado
    ? { nome: rotuloModulo(moduloDesligado), hrefModulos: visiveis.includes("modulos") ? hrefSecaoConfig("modulos") : null }
    : null;

  return (
    <PainelConfiguracoes
      visiveis={visiveis}
      abaInicial={abaInicial}
      secaoAberta={liberado ? item!.id : null}
      secaoNegada={secao && !liberado ? secao : null}
      moduloDesligado={avisoModulo}
    >
      {liberado ? <TelaConfig id={item!.id} /> : null}
    </PainelConfiguracoes>
  );
}
