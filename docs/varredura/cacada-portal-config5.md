# Caçada do portal e das configurações, 5ª volta (23/12)

Portal do cliente, página pública do QR, tabelas de preço, encargos e cadastros. Base: master 457f1a9fb.
Prints em `docs/varredura/prints/cacada-portal-config5/` (base de QA, dados fictícios, 1440 e 390).
Cada teste abaixo falha com o código do master e passa com a correção.

| # | O que acontecia | Correção |
|---|---|---|
| PC5-1 | Tabela de preço com "Desconto %": a tela mostrava um preço e o orçamento usava outro, mais antigo | O documento e o reajuste usam o catálogo de hoje, como a tela |
| PC5-2 | O modelo de encargos padrão podia mudar de tipo de contrato e deixava os colaboradores sem encargos | Recusado, com a mesma regra que já impede inativar o padrão |
| PC5-3 | O QR mostrava os atendimentos do cliente anterior do equipamento | Só os do cliente de hoje |
| PC5-4 | O QR anunciava a visita de uma OS cancelada como a próxima manutenção | A visita de OS cancelada fica de fora |
| PC5-5 | Item da tabela com valor fixo em branco saía a R$ 0,00 no orçamento | A tabela não salva e diz qual item está sem valor |
| PC5-7 | WhatsApp do QR com +55 ou com 0 na frente abria um número que não existe | O link usa a mesma regra do resto do sistema |
| PC5-8 | Número maior que o campo do banco dava "Não foi possível salvar", sem dizer onde | O campo mostra "Número alto demais: confira o que foi digitado." |
| PC5-9 | Portal, Documentos listava o relatório de OS cancelada, que abre em "Documento cancelado" | Não entra na lista |
| PC5-10 | Duas primeiras leituras ao mesmo tempo criavam os tipos de problema do portal em dobro | Uma de cada vez, com nova contagem |

## PC5-1: desconto % da tabela de preço

**Como reproduzir:** serviço a R$ 200, tabela com 10% de desconto (R$ 180). Suba o serviço para R$ 300. A tabela mostra R$ 270, e o orçamento novo do cliente saía a R$ 180. A prévia de "Reajustar preços" também partia de R$ 180.

**Por quê:** o valor final era calculado só ao salvar a tabela. A regra automática da tabela (percentual para todo o catálogo) já seguia o preço de hoje; o item com desconto, não.

**Atenção ao publicar:** o orçamento, a OS e a medição **novos** de clientes com desconto % passam a usar o preço de hoje do catálogo. Onde o catálogo subiu depois que a tabela foi salva, o preço sobe. Os documentos já gravados não mudam, nem os itens de valor fixo.

**Teste:** `cacada-portal-config5-pg` › PC5-1.

## PC5-2: modelo de encargos padrão

**Como reproduzir:** Financeiro › Custo de pessoal › Encargos, abra "CLT (padrão)", troque o tipo de contrato para PJ e salve. Quem não escolheu modelo usa o padrão do tipo de contrato; sem outro modelo CLT ativo, o encargo virava zero no custo e no fechamento, sem aviso.

**Teste:** `cacada-portal-config5-pg` › PC5-2.

## PC5-3 e PC5-4: página pública do QR

**Como reproduzir (PC5-3):** equipamento do cliente A com OS concluída; mude o equipamento para um local do cliente B; abra o QR sem entrar. As OS do cliente A apareciam (data, serviço e técnico), e o número ia nos dados da página.

**Como reproduzir (PC5-4):** OS com visita na semana que vem; cancele a OS; abra o QR. A visita continuava como "Próxima manutenção".

A visita de hoje que some depois da hora já está corrigida no #1424 e no #1444.

**Teste:** `cacada-portal-config5-pg` › PC5-3 e PC5-4.

## PC5-5: item da tabela sem valor

**Como reproduzir:** Tabelas de preço, "Selecionar todos" com um serviço sem valor padrão, "Adicionar selecionados", salvar. No orçamento o item saía a R$ 0,00, e o vendedor sem "Alterar preço de tabela" não conseguia corrigir. O zero digitado continua valendo.

**Teste:** `cacada-portal-config5-pg` › PC5-5.

## PC5-7: WhatsApp do QR

**Como reproduzir:** Configurações › QR Code, WhatsApp "+55 11 99999-9999"; no QR, "Falar conosco" abria `wa.me/555511999999999`. Com "011 99999-9999", `wa.me/55011…`. Número sem DDD agora não mostra o botão, porque não abriria conversa. Sem prints: a tela é a mesma, muda o endereço do link.

**Teste:** `cacada-portal-config5-pg` › PC5-7.

## PC5-8: número maior que o campo

**Como reproduzir:** produto novo, leia um código de barras com o cursor em "Estoque mínimo" (7891234567890) e salve. Dava erro 500. Vale para o estoque mínimo, o preço de produtos e serviços, o fator de uso, o comprimento e o valor do metro do kit e o valor fixo da tabela.

**Teste:** `cacada-portal-config5-pg` › PC5-8.

## PC5-9: relatório de OS cancelada

**Como reproduzir:** OS com relatório; cancele a OS; entre no portal como o cliente, em Documentos.

**Teste:** `portal-varredura-documentos-pg` › PC5-9.

## PC5-10: tipos de problema em dobro

**Como reproduzir:** empresa sem nenhum tipo de problema e várias primeiras leituras ao mesmo tempo (portal e Configurações). Com seis leituras, o master criava 52 tipos em vez de 13. Sem prints: depende do instante. Os repetidos que já existem ficam como estão (dá para inativar em Configurações); nada é apagado aqui.

**Teste:** `cacada-portal-config5-pg` › PC5-10.

## Já em outros PRs (não repetido aqui)

- Limite de envios da reclamação do portal por IP do escritório: #1395 e #1444.
- Cor do portal aceita qualquer texto: #1406 e #1444.
- Visita de hoje some do QR depois da hora: #1424 e #1444.

## Registrado, sem correção nesta volta

- Exportação CSV: em Modelos de encargos, "Padrão do tipo" sai "true/false"; em Perfis de acesso, "Tipo" sai com o código em vez do nome.
- "Abrir as regras fiscais" de uma nota **rejeitada** (`lib/nfe/arquivos-nfe.ts`) ainda abre em Naturezas; o das pendências da emissão foi corrigido no #1441.
- Não conferidos: relatórios públicos de obra e de desempenho, a página antiga `/relatorio/[token]`, perfil do portal, editores de usuário, perfil, prazo, kit e conta.
