import { portaoBarra, type Permissoes } from "@/lib/permissoes";
import { itemConfig, podeVerItemConfig, secoesVisiveis } from "@/lib/navegacao/configuracoes";
import { decisaoSomenteLeitura } from "@/lib/acesso/somente-leitura";

/**
 * A pessoa abre esta tela? As mesmas regras do middleware (o portão do módulo e o somente leitura do contador), para o
 * link de uma área não levar quem não a tem a /sem-permissao. O que a própria página confere continua com ela.
 */
export function abreTela(href: string, u: { permissoes?: Permissoes | null; role?: string; somenteLeitura?: boolean }): boolean {
  const caminho = href.split(/[?#]/)[0];
  if (portaoBarra(caminho, u.permissoes, u.role) || decisaoSomenteLeitura(caminho, "GET", u)) return false;
  if (caminho !== "/configuracoes") return true;
  // Configurações abre item a item: o cartão pedido (`secao`) ou, sem ele, algum que a pessoa veja
  const item = itemConfig(/[?&]secao=([\w-]+)/.exec(href)?.[1]);
  return item ? podeVerItemConfig(item, u.permissoes, u.role) : secoesVisiveis(u.permissoes, u.role).length > 0;
}
