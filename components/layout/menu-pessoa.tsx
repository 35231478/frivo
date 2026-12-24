"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Settings, UserCog } from "lucide-react";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { GavetaConfiguracoes } from "@/components/layout/gaveta-configuracoes";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { secoesAbertas } from "@/lib/navegacao/configuracoes-modulo";

/**
 * O alto à direita, em qualquer tela (como no Conta Azul): o nome da empresa com o link de Configurações embaixo, que
 * abre a gaveta sobre a tela atual; e o nome da pessoa, com o menu dela. Em tela estreita o nome da empresa não cabe e o
 * mesmo link fica no menu da pessoa. Quem não abre nenhuma configuração só vê o perfil. "e plano" só para quem abre Plano
 * e faturamento (`planoAparece`: o administrador da empresa com assinatura). O contador (`contador`) consulta e não
 * configura: as telas de Configurações não abrem para ele (lib/acesso/somente-leitura).
 */
export function MenuPessoa({ nome, email, avatarUrl, empresaNome, planoAparece = false, contador = false }: {
  nome?: string | null; email?: string | null; avatarUrl?: string | null; empresaNome?: string | null; planoAparece?: boolean; contador?: boolean;
}) {
  const [configAberta, setConfigAberta] = useState(false);
  const { permissoes, role } = usePermissoes();
  const { desligados } = useModulos();
  const secoes = useMemo(() => (contador ? [] : secoesAbertas(permissoes, role, new Set(desligados), planoAparece)), [permissoes, role, desligados, planoAparece, contador]);
  const temPlano = secoes.some((s) => s.subgrupos.some((g) => g.itens.some((i) => i.id === "assinatura")));
  const rotulo = temPlano ? "Configurações e plano" : "Configurações";
  return (
    <>
      {secoes.length > 0 && (
        <div className="hidden xl:block text-right pr-3 mr-0.5 border-r border-surface-border" data-empresa-topo>
          <span className="block text-sm font-semibold text-ink leading-tight truncate max-w-[12rem]" title={empresaNome || undefined}>{empresaNome || "Empresa"}</span>
          <button type="button" onClick={() => setConfigAberta(true)} aria-haspopup="dialog" data-acao="configuracoes-topo"
            className="block ml-auto text-xs font-medium text-primary-600 hover:text-primary-700 hover:underline leading-tight whitespace-nowrap">{rotulo}</button>
        </div>
      )}
      <MenuAcoes rotulo="Menu do usuário" largura="min-w-52" dadosGatilho={{ "data-acao": "menu-pessoa" }}
        classeGatilho="flex items-center gap-2.5 rounded-lg px-1.5 py-1 -mx-1.5 -my-1 hover:bg-surface-alt text-left"
        gatilho={<>
          {/* Abaixo de lg (celular e tablet em pé) o nome da tela precisa do lugar: a pessoa vai para dentro do menu */}
          <span className="text-right hidden lg:block">
            <span className="block text-sm font-semibold text-ink leading-tight">{nome}</span>
            <span className="block text-xs text-ink-muted leading-tight">{email}</span>
          </span>
          <AvatarTecnico nome={nome} fotoUrl={avatarUrl} size={36} title="" />
          <ChevronDown className="w-4 h-4 text-ink-muted max-sm:hidden" aria-hidden />
        </>}>
        {(fechar) => <>
          <div className="lg:hidden px-3 py-2 mb-1 border-b border-surface-border" data-pessoa-no-menu>
            <span className="block text-sm font-semibold text-ink leading-tight">{nome}</span>
            <span className="block text-xs text-ink-muted leading-tight">{email}</span>
          </div>
          {secoes.length > 0 && <ItemMenu id="configuracoes" icone={Settings} onClick={() => { fechar(); setConfigAberta(true); }}>{rotulo}</ItemMenu>}
          <ItemMenu id="perfil" icone={UserCog} href="/perfil" onClick={fechar}>Gerenciar perfil</ItemMenu>
        </>}
      </MenuAcoes>
      <GavetaConfiguracoes aberto={configAberta} onFechar={() => setConfigAberta(false)} secoes={secoes} titulo={rotulo} />
    </>
  );
}
