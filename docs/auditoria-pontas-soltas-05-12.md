# Auditoria de pontas soltas do escritório (05/12)

Escopo: escritório web, `app/(dashboard)` e Configurações. Fora do escopo: portal do cliente e app do técnico.
Leva só de correção, sem módulo novo.

## Método

- Demo local com dados fictícios: banco próprio, seed do repositório e mais um registro de cada cadastro com tela de detalhe (equipamento, orçamento, conta a pagar, conta a receber, medição, veículo, equipe, projeto, PMOC, contagem, nota de compra, pedido de compra).
- Build de produção da demo, sessão de administrador da empresa (papel ADMIN, não o dono do Frivo).
- Varredura automática das 144 rotas do escritório em 1366 e 390 px (288 visitas): código de resposta, redirecionamento, tela de erro, falha de API, erro de JavaScript, "Carregando" preso depois de 10 s, estouro de largura e título da página.
- Conferência dos 210 links internos encontrados nessas telas, com a sessão logada.
- Leitura do código por área (Configurações; Financeiro; Operação e comercial; Estoque, compras e equipes; navegação e casca) com os critérios (a) a (i) do pedido. Cada achado com arquivo e linha; os graves conferidos uma segunda vez antes de entrar aqui.
- Perfis restritos (só visualizar, sem um módulo) avaliados pela leitura do código: comparação entre o que a tela mostra e o que a API exige.

### Resultado da varredura automática

- Nenhuma tela quebrada, nenhum erro de JavaScript, nenhum "Carregando" preso e nenhum estouro de largura em 390 px nas 288 visitas.
- Rotas antigas de Configurações, Técnicos, Prazos e Faturas: redirecionamento correto para a tela nova.
- 7 links internos com 404, todos da trilha do topo (N1).
- `/atendimento` com o módulo de WhatsApp desligado: página aberta e lista negada pela API (N12).
- Limite: com poucos dados, a varredura não cobre listas cheias, paginação e totais. Esses pontos vieram da leitura do código.

## Legenda

- Gravidade: **bloqueia** (sem saída, erro, dado perdido, 404, ação sem efeito); **atrapalha** (CRUD incompleto, função não ligada, falta de retorno, botão que a API nega); **acabamento** (nome, texto, ordem, vazio sem caminho, visual).
- Critério: (a) saída; (b) CRUD; (c) botão morto ou negado; (d) função não ligada; (e) erro, carregando, retorno; (f) derivado digitado; (g) vazio sem caminho; (h) lógica e nomes; (i) celular.
- PR: em qual PR desta leva entra a correção. "Decisão" = depende de resposta na lista de decisões de negócio. "Fora" = área de outra sessão.

## Navegação e casca

| Nº | Tela | Rota | Problema | Crit. | Gravidade | Correção proposta | PR |
|---|---|---|---|---|---|---|---|
| N1 | Trilha do topo | /compras/pedidos, /colaboradores/[id]/editar, /veiculos/[id]/editar, /equipes/[id]/editar, /desempenho/colaborador/[id], /ordens/[id]/atividades/[atividadeId]/executar | Link em todo segmento do meio, inclusive sem página: /compras, /colaboradores/&lt;id&gt;, /veiculos/&lt;id&gt;, /equipes/&lt;id&gt;, /desempenho/colaborador, /ordens/&lt;id&gt;/atividades. Sete links com 404 na varredura (`components/layout/header.tsx:134`, `:255`) | a | bloqueia | Segmento sem página como texto simples, a partir da lista real de páginas | 1 |
| N2 | Cadastro de equipamento por foto | /equipamentos/novo/foto | "Ver e imprimir o QR Code" para `/equipamentos/<id>?aba=qrcode`, aba inexistente na ficha: abertura em "Dados", sem QR (`components/equipamentos/cadastro-por-foto.tsx:585`) | a | bloqueia | Destino `/equipamentos/<id>/editar?aba=qrcode`, o mesmo do resto do sistema | 1 |
| N3 | Menu lateral, Financeiro | /financeiro/contas-receber, /financeiro/fluxo-caixa | Itens visíveis com só "Financeiro, visualizar"; páginas com exigência de `contasReceber` e `fluxoCaixa`; clique e queda em sem-permissão (`components/layout/sidebar.tsx:144`, `:152`) | c | atrapalha | Item com a mesma ação exigida pela página | 2 |
| N4 | Painel financeiro | /financeiro | Cartões "A receber", "Recebido", "Vencido" com link para Contas a receber mesmo sem `contasReceber` (`app/(dashboard)/financeiro/page.tsx:26`) | c | atrapalha | Cartão sem link quando faltar a permissão | 2 |
| N5 | Seletor Operacional/Financeiro | qualquer | Seletor visível para quem tem Compras sem Financeiro; clique em "Financeiro" para `/financeiro`, barrado pelo portão (`sidebar.tsx:362`) | c | atrapalha | Destino no primeiro item visível daquela vista | 2 |
| N6 | Sino, avisos de NFS-e | /financeiro/medicoes/[id] | Aviso para quem tem `fiscal`, destino com exigência de `medicoes` (`components/layout/header.tsx:318`, `:397`) | c | atrapalha | Aviso de quem só tem fiscal com destino em Notas fiscais | 2 |
| N7 | Busca do cabeçalho | todas | Campo "Pesquisar..." sem nenhuma ação: Enter sem efeito (`header.tsx:269`) | c | atrapalha | Ver decisão D1 | Decisão |
| N8 | Painel inicial | /dashboard | Indicadores para a lista sem o filtro do número: Vencidos, Próximos 7 dias, Faturado no mês, Garantia vencendo, Em manutenção, Documentos vencendo, Revisões chegando (`components/dashboard/blocos.tsx:182`, `:200`, `:261`) | d | atrapalha | Link com o filtro que a lista já aceita | 2 |
| N9 | Painel financeiro | /financeiro | Cartão "Saldo previsto" com link para a própria página (`financeiro/page.tsx:36`) | a | acabamento | Cartão sem link | 3 |
| N10 | Exclusões sem confirmação | /ordens/[id] (item do orçamento da OS), /pmoc/[id], /ordens/[id]/atividades/.../executar, /clientes/[id]/editar (logo), /perfil (revogar aparelho) | Exclusão imediata no clique, sem confirmação (`components/os/os-orcamento.tsx:157`, `components/pmoc/pmoc-editor.tsx:643`, `components/os/atividade-equipamentos.tsx:80`, `components/forms/logo-upload.tsx:49`, `components/push/notificacoes-aparelho.tsx:83`) | b | atrapalha | Confirmação padrão da casa antes de excluir | 2 |
| N11 | Camadas próprias sem Esc | /contratos/[id] (mudar status), prévia de anexo (cliente, local, contrato), leitor de código na contagem | Camadas fora do componente base, sem Esc; prévia de PDF com largura fixa de 800 px (`components/contratos/status-contrato.tsx:126`, `components/forms/anexos-manager.tsx:154`, `anexos-local.tsx:118`, `contrato-documentos.tsx:137`, `components/estoque/contagem/leitor-codigo.tsx:55`) | a, i | acabamento | Esc nas camadas e largura fluida na prévia | 3 |
| N12 | Atendimento | /atendimento | Com o módulo de WhatsApp desligado: página aberta e lista com 403 da API (varredura) | e | acabamento | Aviso de módulo desligado na página. Área do WhatsApp: só registro | Fora |

## Configurações

| Nº | Tela | Rota | Problema | Crit. | Gravidade | Correção proposta | PR |
|---|---|---|---|---|---|---|---|
| C1 | Usuários | /configuracoes?secao=usuarios | Cartão visível com só "Configurações, visualizar"; lista com exigência de "gerenciar"; gaveta só com "Sem permissão" e um "Tentar de novo" sem saída (`lib/navegacao/configuracoes.ts:148`, `lib/cadastros/registro.ts:556`) | a, c | bloqueia | Cartão com a mesma exigência da lista (gerenciar). Ver decisão D2 | 1 |
| C2 | E-mail transacional | secao=email | Falha na leitura da configuração engolida: formulário com os padrões (tudo desligado) e "Salvar" por cima da configuração real (`components/config/email-config-client.tsx:58`) | e | bloqueia | Mensagem de erro, "Tentar de novo" e formulário fora do ar até a leitura dar certo | 1 |
| C3 | Checklist do tipo de equipamento | secao=tipos-equipamento | Falha na leitura vira checklist vazio, editável e salvável por cima do real (`components/cadastros/editores/checklist-tipo.tsx:70`) | e | bloqueia | Mensagem de erro, "Tentar de novo" e salvar bloqueado | 1 |
| C4 | Banco Inter, Modelos de e-mail, Formulários | secao=banco-inter, email-templates, formularios | Falha na leitura vira "não configurado" ou "nenhum cadastrado" (`inter-config-client.tsx:51`, `email-templates-client.tsx:45`, `telas/formularios.tsx:72`) | e | atrapalha | Estado de erro separado do vazio | 2 |
| C5 | Motivos de pausa | secao=motivos-pausa | Motivo novo com "O técnico escreve o motivo" já em Sim; padrão do cadastro em Não (`components/cadastros/cadastro-padrao.tsx:108`, `registro.ts:849`) | d | atrapalha | Formulário novo com o padrão do cadastro | 2 |
| C6 | Checklists de veículo | /configuracoes/checklists-veiculo | Modelo recém criado fora da escolha do "Checklist obrigatório no app" até recarregar (`components/config/checklist-templates-client.tsx:117`) | d | atrapalha | Atualização da página depois de criar, inativar ou reativar | 2 |
| C7 | Tipos de equipamento, aba Formulários | secao=tipos-equipamento | Vínculo removido sem confirmação; falha silenciosa; título "Excluir formulário" para um desvínculo (`editor-tipo-equipamento.tsx:190`, `:250`) | b, e | atrapalha | Confirmação, mensagem de erro e título "Remover vínculo" | 2 |
| C8 | Comissões, teto mensal | secao=comissoes | Exclusão sem confirmação e sem tratamento de falha de rede; teto sem edição (`components/config/comissoes-client.tsx:177`, `:394`) | b, e | atrapalha | Confirmação e mensagem de erro | 2 |
| C9 | E-mail transacional | secao=email | "Testar configuração" ao lado dos campos, mas teste da configuração já gravada (`email-config-client.tsx:110`, `lib/email.ts:121`) | h | atrapalha | Aviso "salve antes de testar" junto ao botão | 3 |
| C10 | Perfis de acesso | secao=perfis | Troca do "Tipo" com substituição da matriz inteira, sem pergunta (`editor-perfil.tsx:67`) | h | atrapalha | Confirmação quando a matriz atual difere do modelo | 3 |
| C11 | Perfis de acesso | secao=perfis | "Duplicar" sem retorno e sem trava: clique duplo, duas cópias (`perfis-acesso.tsx:122`) | e | acabamento | Aviso de sucesso e botão travado durante a gravação | 3 |
| C12 | Modelos de e-mail | secao=email-templates | Dois nomes para a mesma tela: "Templates de e-mail" no título da gaveta, "Modelos de e-mail" no cabeçalho (`lib/navegacao/configuracoes.ts:180`) | h | acabamento | "Modelos de e-mail" nos dois | 3 |
| C13 | Modelos de e-mail | secao=email-templates | Na gaveta, volta para E-mail transacional escondida (`painel-configuracoes.tsx:164`) | a | acabamento | Link de volta para E-mail transacional | 3 |
| C14 | Banco Inter | secao=banco-inter | "Copiar" da URL do webhook sem retorno (`inter-config-client.tsx:217`) | e | acabamento | Aviso "URL copiada." | 3 |
| C15 | Categorias de produto | secao=categorias-produto | Texto "define como o produto entra na cobrança", mas cobrança pelo campo Uso do produto; categoria só sugere (`lib/navegacao/configuracoes.ts:84`, `lib/estoque/categoria.ts:54`) | h | atrapalha | Ver decisão D3 | Decisão |
| C16 | Tabelas de preço | secao=tabelas-preco | Campo "Tipo" obrigatório e sem efeito em nenhuma regra (`registro.ts:598`) | d | acabamento | Ver decisão D4 | Decisão |
| C17 | QR Code | secao=qr-code | WhatsApp e site digitados de novo, sem os dados da empresa; com WhatsApp vazio, botão sumido da página pública (`qr-config-client.tsx:67`) | f | acabamento | Ver decisão D5 | Decisão |
| C18 | Portal do cliente | secao=portal | "Salvar" visível sem permissão e sem retorno no 403; duas listas na mesma gaveta com os mesmos parâmetros de URL (`portal-config-client.tsx:82`, `telas/portal.tsx:19`) | c, d | bloqueia | Área do portal: só registro | Fora |
| C19 | WhatsApp | secao=whatsapp | Falha na leitura vira "sem conta" (`whatsapp-config-client.tsx:52`, `whatsapp-modelos.tsx:35`) | e | atrapalha | Área do WhatsApp: só registro | Fora |

## Financeiro

| Nº | Tela | Rota | Problema | Crit. | Gravidade | Correção proposta | PR |
|---|---|---|---|---|---|---|---|
| F1 | Editar conta a pagar recorrente | /financeiro/contas-pagar/[id]/editar | Alcance "Esta e as próximas": só valor e vencimento aplicados; descrição, fornecedor, categoria, centro de custo, boleto e observação descartados com "atualizada" na tela (`app/api/contas-pagar/[id]/route.ts:47`) | d | bloqueia | Demais campos gravados na conta atual, status recalculado | 1 |
| F2 | Despesas de campo | /financeiro/despesas-campo | Erro da API como lista vazia; queda de rede com carregando eterno; modais de aprovar, recusar e antecipar presos em falha (`components/financeiro/despesas-campo-view.tsx:87`, `:385`, `:403`) | e | bloqueia | Mensagem de erro, "Tentar de novo" e botões destravados | 1 |
| F3 | Contas a receber | /financeiro/contas-receber | Vencimento adiado em conta atrasada sem volta para "A receber": linha "A vencer", conta ainda em "Vencidos" e no painel (`app/api/contas-receber/[id]/route.ts:140`, `lib/financeiro/lote-server.ts:100`) | d | atrapalha | Status recalculado com o novo vencimento, como em contas a pagar | 2 |
| F4 | Contas a pagar, histórico | ⋮ Histórico | Falha na busca como "Nenhum pagamento registrado" (`conta-pagar-acoes.tsx:222`) | e | atrapalha | Mensagem de erro | 2 |
| F5 | Contas a pagar, pagamento | ⋮ Registrar pagamento | Comprovante gravado e nunca mostrado (`conta-pagar-acoes.tsx:163`, `:228`) | d | atrapalha | Link do comprovante em cada pagamento do histórico | 2 |
| F6 | Contas a pagar, repetir lançamento | ⋮ Repetir | Dia sugerido da regra com um dia a menos no Brasil (vencimento em UTC lido no fuso do navegador) (`recorrencia-da-conta.tsx:26`) | d, f | atrapalha | Leitura do dia civil do vencimento | 2 |
| F7 | Contas a receber, boleto | ⋮ Boleto | Boleto pelo saldo, mensagem de WhatsApp e e-mail com o valor cheio (`conta-receber-acoes.tsx:812`, `:850`) | d | atrapalha | Mensagem com o mesmo valor do boleto | 2 |
| F8 | Painel financeiro | /financeiro | "Recebido este mês" pela data do recebimento, lista do link pelo vencimento; "Contas a pagar vencidas" sem as pagas em parte vencidas, que a lista inclui (`lib/financeiro/financeiro-server.ts:790`, `:793`) | d | atrapalha | Mesma regra no cartão e na lista | 2 |
| F9 | Fluxo de caixa | /financeiro/fluxo-caixa | Total da semana pelo valor cheio, cartões com desconto de perda e renegociação: números diferentes (`fluxo-caixa/page.tsx:201`) | d | atrapalha | Mesma regra dos cartões | 2 |
| F10 | Notas fiscais | /financeiro/notas-fiscais | Cartão "Em aberto" do período sem nota; link para medições de todo o período, inclusive com nota (`notas-central.tsx:103`) | d | acabamento | Link com o mesmo recorte | 2 |
| F11 | Contas a receber, detalhes | gaveta Ver detalhes | Link da NFS-e sem período e sem canceladas: nota de outro mês fora da lista (`conta-receber-detalhes.tsx:289`) | a | atrapalha | Link com todo o período e canceladas | 2 |
| F12 | Fluxo de caixa | /financeiro/fluxo-caixa | Ajuda com "data em que o dinheiro se mexeu", tela por vencimento e só a receber (`fluxo-caixa/page.tsx:19`, `:42`) | d | atrapalha | Ver decisão D6 | Decisão |
| F13 | Medição | /financeiro/medicoes/[id] | "Registrar pagamento" antes da aprovação: medição paga sem conta a receber (`medicao-acoes.tsx:175`, `aprovar-medicao-server.ts:43`) | d | bloqueia | Ver decisão D7 | Decisão |
| F14 | Medição | /financeiro/medicoes/[id] | "Copiar link" de rascunho com envio para aprovação e só "Link copiado." na tela (`medicao-acoes.tsx:132`) | h | atrapalha | Ver decisão D8 | Decisão |
| F15 | Medição | /financeiro/medicoes/[id] | Exclusão de rascunho pronta na API e ausente na tela (`app/api/medicoes/[id]/route.ts:131`) | b | atrapalha | Ver decisão D9 | Decisão |
| F16 | Contas a pagar | /financeiro/contas-pagar/[id] | Pagamento sem estorno; pagamento acima do saldo aceito; promessa de estorno no lote (`pagamentos/route.ts:32`, `acoes-lote.tsx:149`) | b, d | atrapalha | Ver decisões D10 e D11 | Decisão |
| F17 | Contas a pagar, lote | Ações em lote, Cancelar | Motivo exigido na tela e descartado no servidor (`lote-server.ts:150`) | d | acabamento | Ver decisão D12 | Decisão |
| F18 | Custo de pessoal | /financeiro/custo-pessoal | "Fechar mês" só no mês corrente; mês anterior sem fechamento pela tela (`custo-pessoal/page.tsx:35`) | h | atrapalha | Ver decisão D13 | Decisão |
| F19 | Medição, textos | /financeiro/medicoes/[id], /financeiro/medicoes/nova | "Contas voltam a previsto" no cancelamento da medição manual, que cancela as contas; "desconto entra depois, na ficha" num formulário com desconto (`medicao-acoes.tsx:196`, `medicao-form.tsx:66`) | h | acabamento | Textos fiéis ao comportamento | 3 |
| F20 | Contas a receber, nomes | /financeiro/contas-receber | "Nova receita", "Nova cobrança" e "Cobrança" para a mesma coisa; "Pago", "Recebido" e "Recebidos" para o mesmo status (`contas-receber-view.tsx:177`, `nova/page.tsx:20`, `financeiro-status.ts:42`) | h | acabamento | Um nome por coisa | 3 |
| F21 | Contas a pagar, ficha | /financeiro/contas-pagar/[id] | Aviso "cole na edição da conta" em conta paga ou cancelada, sem edição possível (`contas-pagar/[id]/page.tsx:163`) | a | acabamento | Aviso só em conta aberta | 3 |

## Operação e comercial

| Nº | Tela | Rota | Problema | Crit. | Gravidade | Correção proposta | PR |
|---|---|---|---|---|---|---|---|
| O1 | Etapas com prazo | /ordens/etapas | Sem o escopo "Ver só os próprios": número e cliente de OS de outros à vista, clique com 404 (`app/(dashboard)/ordens/etapas/page.tsx:34`) | c | atrapalha | Mesmo filtro da lista de OS | 2 |
| O2 | OS, etapas com prazo | /ordens/[id] | "Avançar etapa" e "Cancelar etapas" sem mensagem em falha (`components/os/os-prazos.tsx:51`, `:63`) | e | atrapalha | Mensagem de erro, como no "adicionar" | 2 |
| O3 | Orçamento, detalhe | /orcamentos/[id] | Enviar, WhatsApp, Copiar link, Editar, Cliente recusou e Voltar para rascunho para quem só visualiza; API com 403 (`orcamentos/[id]/page.tsx:81`) | c | atrapalha | Botões só com "Orçamentos, editar" | 2 |
| O4 | Orçamento, editar | /orcamentos/[id]/editar | Página sem conferência de "editar": formulário inteiro e 403 só no salvar (`orcamentos/[id]/editar/page.tsx:20`) | c | atrapalha | Volta para o detalhe sem a permissão, como em /orcamentos/novo | 2 |
| O5 | Proposta aprovada | /orcamentos/[id] | "Converter em Contrato" sem conferência de "Contratos, criar" e do módulo Contratos; API com recusa (`converter-contrato.tsx:57`) | c | atrapalha | Botão só com permissão e módulo | 2 |
| O6 | Ficha do cliente, Atendimento | /clientes/[id]?aba=atendimento | "Nova OS" sem "OS, criar"; 403 como "Nenhuma ordem de serviço"; corte em 100 OS sem aviso (`components/forms/atendimento-cliente.tsx:49`, `:78`, `app/api/ordens/route.ts:81`) | c, d, e | atrapalha | Botão com permissão, mensagem de erro e aviso de corte | 2 |
| O7 | Contratos, lista | /contratos | Contrato cancelado ou suspenso com fim passado contado como "Vencido" (`contratos/page.tsx:60`) | d | atrapalha | Ver decisão D14 | Decisão |
| O8 | Contrato, formulário | /contratos/novo, /contratos/[id]/editar | Renovação automática, alertas de vencimento, aviso de renovação ao cliente e "RT e ART no PDF da OS": opções gravadas e sem nenhuma rotina (`components/forms/contrato-form.tsx:988`, `:1048`) | d | atrapalha | Ver decisão D15 | Decisão |
| O9 | Nova OS, novo equipamento | /ordens/nova, /equipamentos/novo | Perfil sem "Clientes, visualizar": seletor de cliente vazio, sem mensagem, OS impossível (`app/api/clientes/route.ts:55`) | c, e | bloqueia | Ver decisão D16 | Decisão |
| O10 | Equipamento, Abrir OS | /equipamentos/[id] | OS aberta do equipamento sem o equipamento marcado; nova escolha do mesmo equipamento (`equipamento-perfil.tsx:112`) | f | atrapalha | Ver decisão D17 | Decisão |
| O11 | Equipamento, salvar | /equipamentos/novo, /equipamentos/[id]/editar | Sempre de volta à lista: quem veio do PMOC perde o plano, quem veio da ficha não volta a ela (`equipamento-form.tsx:314`) | h | atrapalha | Volta para a origem | 3 |
| O12 | ARTs | /arts | Falha na leitura como "Nenhuma ART por aqui" (`components/arts/arts-tela.tsx:44`) | e | acabamento | Estado de erro separado do vazio | 2 |
| O13 | Orçamentos, ajuda | /orcamentos | "Aprovado vira OS ou contrato pelas ações da linha", conversão só no detalhe (`orcamentos/page.tsx:33`) | h | acabamento | Texto fiel | 3 |
| O14 | Cliente, edição | /clientes/[id]/editar | Aba Atendimento sem as conversas de WhatsApp que a ficha mostra (`clientes/[id]/editar/page.tsx:21`) | h | acabamento | Mesmos dados da ficha | 3 |

## Estoque, compras e equipes

| Nº | Tela | Rota | Problema | Crit. | Gravidade | Correção proposta | PR |
|---|---|---|---|---|---|---|---|
| E1 | Veículo, manutenções | /veiculos/[id]/editar | Manutenção com próxima revisão gravada no veículo; formulário com a revisão antiga; "Salvar" por cima (`app/api/veiculos/[id]/manutencoes/route.ts:36`, `components/forms/veiculo-form.tsx:189`) | d | bloqueia | Formulário atualizado com a próxima revisão da manutenção | 1 |
| E2 | Pedido de compra | /compras/pedidos/novo, /compras/pedidos/[id] | Sugestão de 1.500 unidades gravada como 1,5; "1.250,00" vira valor vazio sem aviso (`components/compras/editor-pedido.tsx:131`, `:148`, `:158`) | d | bloqueia | Leitura numérica única com milhar e vírgula; valor inválido recusado com mensagem | 1 |
| E3 | Compras dentro da OS e do orçamento | /ordens/[id], /orcamentos/[id] | "Solicitar compra" para quem só visualiza, 403 no envio; erro da lista como "Nenhum pedido de compra" (`components/compras/compras-secao.tsx:41`, `:64`) | c, e | atrapalha | Botão com a permissão da API e estado de erro | 2 |
| E4 | Colaboradores e equipes, busca | /colaboradores, /equipes | Sugestão da busca direto para a edição, com exigência de "gerenciar"; quem só visualiza cai em sem-permissão (`lib/listas/sugestoes.ts:76`, `:104`) | c | atrapalha | Sem "gerenciar", sugestão só como filtro | 2 |
| E5 | Veículo, responsável e equipe | /veiculos/[id]/editar | Links para cadastros com exigência de "Equipes, gerenciar" sem conferência (`veiculo-form.tsx:219`, `:236`) | c | atrapalha | Link só com a permissão | 2 |
| E6 | Separar e devolver material | /estoque/separacao/[osId], /estoque/devolucao/[osId] | Número da OS com link para a OS, sem conferência de "OS, visualizar"; almoxarife em sem-permissão (`separacao-os.tsx:107`, `devolucao-os.tsx:90`) | c | atrapalha | Texto simples sem a permissão | 2 |
| E7 | Admissões | /admissoes | Lista cortada em 200, contador e páginas só sobre essas (`app/(dashboard)/admissoes/page.tsx:64`) | d | atrapalha | Contagem e paginação no servidor. Ver decisão D18 | 2 |
| E8 | Veículo, manutenções | /veiculos/[id]/editar | Manutenção sem edição, só registro e exclusão (`veiculo-form.tsx:575`) | b | atrapalha | Edição da manutenção | 2 |
| E9 | Pedido de compra, nomes | /compras/pedidos | "Concluída", "Cancelada" e "Pedido já cancelada." para pedido (`lib/compras/pedido.ts:20`, `app/api/pedidos-compra/[id]/cancelar/route.ts:23`) | h | acabamento | "Concluído", "Cancelado" | 3 |
| E10 | Pedido de compra, ajuda | /compras/pedidos/[id] | Ciclo "Solicitado, Cotando, Comprado e Concluído" na ajuda; ciclo real Solicitado, Em cotação, Parcial, Concluído (`compras/pedidos/[id]/page.tsx:14`) | h | acabamento | Texto com o ciclo atual | 3 |
| E11 | Nota de compra | /estoque/notas/[id] | Financeiro desligado: "0 contas a pagar" e cartão de contas zerado na tela (`estoque/notas/[id]/page.tsx:241`, `:290`) | h | acabamento | Frase e cartão só com o Financeiro ligado | 3 |
| E12 | Equipes | /equipes, /equipes/[id]/editar | Volta da edição de equipe para Colaboradores, não para a lista de origem (`components/forms/equipe-form.tsx:117`) | h | acabamento | Volta para a origem. Ver decisão D19 | 3 |
| E13 | Estoque vazio, checklist de veículo sem modelo | /estoque, /veiculos/checklist | Vazio sem caminho: "Os produtos vêm do cadastro em Configurações" sem link; "Nenhum modelo ativo" sem link (`estoque/page.tsx:119`, `checklist-preenchimento.tsx:104`) | g | acabamento | Link para o cadastro, com permissão | 3 |
| E14 | Novo envio de documentação | /documentacao-equipe/novo | Equipes inativas na escolha, sem marca (`documentacao-equipe/novo/page.tsx:32`) | d | acabamento | Só equipes ativas | 3 |
| E15 | Pedido de compra | /compras/pedidos/[id] | Pedido sem conclusão manual: só a NF conclui; compra de balcão sem NF sem fechamento | b | atrapalha | Ver decisão D20 | Decisão |

## Decisões de negócio para o Edione

Pontos sem decisão minha. Cada um com a pergunta e as opções; correção só depois da resposta.

| Nº | Assunto | Pergunta | Opções |
|---|---|---|---|
| D1 | Busca do cabeçalho (N7) | Busca global no topo: existência e alcance | (a) busca de verdade: clientes, OS, equipamentos, orçamentos; (b) campo retirado |
| D2 | Usuários (C1) | Lista de usuários para quem só visualiza as Configurações | (a) só para quem gerencia, como hoje na API; (b) lista só de leitura, sem e-mail e telefone |
| D3 | Categorias de produto (C15) | Papel da categoria na cobrança, já decidida pelo Uso do produto | (a) categoria só para agrupar, campo de comportamento fora; (b) só sugestão, opcional e com outro nome; (c) categoria de volta como regra da cobrança |
| D4 | Tabelas de preço (C16) | Função do "Tipo" da tabela (Padrão, Contrato, Personalizada) | (a) campo fora; (b) regra própria para cada tipo |
| D5 | QR Code (C17) | WhatsApp e site do QR a partir dos dados da empresa | (a) dados da empresa como padrão; (b) campos próprios, com aviso de botão ausente |
| D6 | Fluxo de caixa (F12) | Natureza da tela | (a) caixa realizado: entradas e saídas pela data do dinheiro, com contas a pagar; (b) previsão por vencimento, só a receber, com ajuda corrigida; (c) as duas, em abas |
| D7 | Medição (F13) | Pagamento antes da aprovação do cliente | (a) só depois da aprovação; (b) pagamento como aprovação, com geração da conta a receber |
| D8 | Medição (F14) | Cópia do link de um rascunho como envio para aprovação | (a) sim, com aviso; (b) não, cópia sem mudança de status |
| D9 | Medição (F15) | Rascunho errado: exclusão ou cancelamento | (a) exclusão enquanto sem conta e sem nota; (b) só cancelamento, com histórico |
| D10 | Contas a pagar (F16) | Estorno de pagamento: existência e permissão | (a) estorno com motivo, permissão de Fluxo de caixa; (b) só gerente; (c) sem estorno, ajuste por lançamento |
| D11 | Contas a pagar (F16) | Pagamento acima do saldo | (a) bloqueio; (b) aceite como juros ou multa, com aumento do total; (c) aceite como crédito com o fornecedor |
| D12 | Contas a pagar (F17) | Motivo do cancelamento guardado | (a) campo novo, pedido no individual e no lote; (b) motivo fora do lote de contas a pagar |
| D13 | Custo de pessoal (F18) | Meses com fechamento permitido | (a) qualquer mês passado ou o atual; (b) só o anterior; (c) só o atual, como hoje |
| D14 | Contratos (O7) | Fim da vigência: destino do contrato e status contados como "Vencido" | (a) encerramento automático ou renovação, se marcada; (b) contrato ativo, só na contagem de vencidos; e para a contagem: só Ativo e Em renovação, ou também Suspenso |
| D15 | Contrato (O8) | Renovação automática, alertas e "RT e ART no PDF": funcionamento de verdade | (a) rotina diária e relatório com a opção; (b) campos fora até existirem; (c) campos com aviso "ainda sem efeito" |
| D16 | Permissões (O9) | Escolha do cliente na OS e no equipamento sem "Clientes, visualizar" | (a) lista básica de clientes (nome e documento) para quem cria OS ou equipamento; (b) exigência de "Clientes, visualizar", com aviso na tela |
| D17 | Equipamento (O10) | Vínculo da OS aberta a partir do equipamento | (a) equipamento principal da OS; (b) equipamento atendido; (c) só citado na descrição, como hoje |
| D18 | Admissões (E7) | Admitidas e canceladas na fila do RH | (a) paginação de tudo; (b) concluídas fora por padrão, com filtro; (c) arquivamento depois de N dias |
| D19 | Equipes (E12) | Lugar oficial das equipes: gaveta em Colaboradores ou /equipes | (a) tudo na gaveta, /equipes como redirecionamento; (b) /equipes de volta ao menu, gaveta só para montar; (c) os dois |
| D20 | Pedido de compra (E15) | Fechamento de compra de balcão sem NF | (a) só pela NF, como hoje; (b) "Concluir sem NF" com motivo no histórico; (c) volta do passo manual "Comprado" |
| D21 | Contrato | Criação de contrato já encerrado ou cancelado | (a) permitida, para contratos antigos; (b) criação só Ativo ou Suspenso; (c) Cancelado na criação só com "Contratos, excluir" |
| D22 | Veículo | Quilometragem da manutenção na quilometragem atual do veículo | (a) atualização quando maior; (b) pergunta na hora; (c) campos separados, como hoje |
| D23 | Usuários | Troca do e-mail de login | (a) imutável, como hoje; (b) troca com novo convite e fim da sessão |
| D24 | Gavetas de edição | Pergunta antes de fechar com alteração não salva (hoje só tabela de preço, produto e serviço) | (a) todas as gavetas de edição; (b) só as de texto longo e matriz; (c) como hoje |
| D25 | Termos de referência | Cartão em Comercial só para a proposta de contrato antiga | (a) cartão mantido; (b) cartão escondido até a proposta nova; (c) cartão dentro de Contratos |
| D26 | Seletor Operacional/Financeiro (N5) | Mundo "Financeiro" para quem só tem Compras | (a) sim, com entrada em Pedidos de compra; (b) não, Pedidos de compra só no Operacional |
| D27 | Fichas de colaborador e equipe | Leitura para quem só visualiza Equipes | (a) fichas fechadas, como hoje; (b) modo leitura sem CPF, documentos e pagamento |

## Plano dos PRs

- **PR 1, bloqueia:** N1, N2, C1, C2, C3, F1, F2, E1, E2.
- **PR 2, CRUD incompleto e função não ligada:** N3 a N6, N8, N10, C4 a C8, F3 a F11, O1 a O6, O12, E3 a E8.
- **PR 3, lógica e consistência:** N9, N11, C9 a C14, F19 a F21, O11, O13, O14, E9 a E14.
- **Fora desta leva:** N12, C18, C19 (áreas de outras sessões) e tudo que depende de decisão (D1 a D27).
