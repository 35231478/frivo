# App do colaborador × Field: diferenças, tela por tela

Pedido do Edione em 22/12/2026: comparar o app com o Field, anotar o que está diferente, corrigir o que for simples e
dizer o que ficou.

## De onde vem cada coluna

- **Como é no Field.** Dos prints recebidos, só cinco são do Field, e todos são do **computador**: editar atividade,
  formulários, pergunta com foto, relatório do cliente e a aba Geral da OS. **Nenhum print é do aplicativo do Field no
  celular.** Por isso toda tela traz "falta print" para o celular. Quando a mesma informação aparece no computador, ela
  está descrita com as nossas palavras, sem dado de cliente.
- **Como está no Frivo.** Medido no app de verdade, na base local de demonstração, em 390 × 844 e 360 × 800: ordem,
  nomes, lugar do botão principal, tamanho da letra e da área de toque.
- **Padrão da casa.** `docs/padrao-visual-app-tecnico.md` e `docs/vocabulario.md`. Onde o Field não tem print, a régua
  foi essa.

**Tamanho:** grande = atrapalha o uso ou esconde um botão; média = nome, cor ou ordem diferente do combinado; pequena =
detalhe.

## Tabela

| Tela | Como é no Field | Como está no Frivo | Tamanho | O que fazer |
|---|---|---|---|---|
| Meu dia | falta print | O "+" fixo cobria o "Como chegar" do cartão: 40 dos 52 px de largura em 360 × 800 | Grande | **Corrigido:** a rota passou para a esquerda e fica livre. O "+" ainda encosta na ponta do botão largo: 40 dos 236 px em 360 × 800, nada em 390 × 844 |
| Meu dia | falta print | O "+" encosta no "Retomar" de um cartão parado quando os dois param na mesma altura | Pequena | Fica: tocar no cartão abre a mesma OS, e rolar a tela descobre o botão |
| Meu dia | falta print | Ordem: OS em andamento, paradas, próximas e concluídas. O botão principal fica no cartão, a um toque | Pequena | Fica por decisão (desenho escolhido pelo Edione) |
| OS aberta | Computador: cliente, local e endereço, dados da OS e a atividade, com "Duração estimada". Celular: falta print | A duração aparecia em minutos corridos ("900 min") | Média | **Corrigido:** "15 h", "1 h 30 min" |
| OS aberta | Computador: "Localização" e "Endereço". Celular: falta print | O lugar do cliente aparecia como "Unidade" | Média | **Corrigido:** "Local", como manda o vocabulário |
| OS aberta | Computador: "Descrição da OS" e a observação antes do resto. Celular: falta print | Tipo, cliente e "O que fazer" no alto; o resto fica em "Detalhes da OS" | Pequena | Fica por decisão (poucos toques, pouco texto) |
| OS aberta | falta print | Com 45 equipamentos, a lista começa abaixo da primeira tela (898 px numa tela de 844) | Média | Fica: o botão fixo "Próximo equipamento" leva direto ao que falta. O print do Field decide se a lista sobe |
| OS aberta | falta print | Rodapé com um botão principal só: "Cheguei", "Próximo equipamento" ou "Concluir atividade" | Pequena | Fica por decisão |
| Equipamento | Computador: um cartão por formulário respondido. Celular: falta print | A caixa "Falta:" era vermelha, cor que no app é de erro | Média | **Corrigido:** caixa neutra, como o "Falta para concluir" da OS |
| Equipamento | falta print | "Desvincular desta OS", "Desvincular e apagar", "Continua cadastrado na unidade" | Média | **Corrigido:** "Remover desta OS", "Remover e excluir os registros", "Continua cadastrado no local" |
| Formulário | Computador: perguntas numeradas, asterisco na obrigatória, resposta única em botões, contador no texto. Celular: falta print | Checklist sem número; OK, Atenção e N/A em cada item; "Tudo normal" responde todos num toque | Média | Fica: "Tudo normal" é do Frivo e poupa toques. Numerar as perguntas é da sessão PMOC (modelo e editor) |
| Formulário | Computador: situação, quem respondeu e quando. Celular: falta print | O app mostra quanto falta ("Faltam 18") e, no toque, a lista do que falta | Pequena | Fica por decisão |
| Fotos | Computador: miniaturas com legenda em cada uma e aviso de quantas ainda cabem. Celular: falta print | Fotos separadas em Antes e Depois, sem legenda | Média | Precisa de decisão: legenda por foto é mais digitação para o técnico |
| Fotos | falta print | "Apagar foto", "Apagar áudio" | Pequena | **Corrigido:** "Excluir foto", "Excluir áudio" |
| Assinatura | falta print | Nome de quem recebeu, assinatura com o dedo (ou em tela cheia), nota opcional e "Confirmar" | Pequena | Fica |
| Minha assinatura | falta print | Quadro para assinar e "Salvar assinatura" na mesma tela | Pequena | Fica |
| Resumo (concluir) | Computador: "Descrição da conclusão" com contador, início e conclusão com ajuste. Celular: falta print | "Resumo" já escrito pelo app quando há equipamento, "Horário de término", "Acompanhado por", "Precisa de orçamento" e o botão no fim da folha | Média | Fica: o resumo pronto poupa digitação. O nome "Descrição da conclusão" é uma decisão do Edione |
| Resumo (concluir) | falta print | O "Concluir atividade" fica no fim da folha, 140 px abaixo da tela em 390 × 844 | Média | Precisa de decisão: preso na base, poupa a rolagem; no fim, faz o técnico passar por materiais e acompanhante |
| Resumo (concluir) | falta print | O "Trocar" do motivo sem equipamento tinha 20 px de altura | Média | **Corrigido:** 44 px de área de toque |
| Despesas | falta print | Em "Lançar despesa", o botão "Lançar" nascia 135 px abaixo da tela, em 390 × 844 | Grande | **Corrigido:** o botão e o que falta ficam presos na base da folha |
| Despesas e Pausar | falta print | Uma faixa de 20 px do formulário aparecia embaixo do botão preso na base | Pequena | **Corrigido:** a faixa fica coberta |
| Despesas | falta print | "A empresa te reembolsa." | Pequena | **Corrigido:** "Reembolso pela empresa." |
| Materiais | falta print | Aba própria com "Adicionar material"; ao concluir, "Confirmar o previsto" ou "Não usei material" | Pequena | Fica por decisão (material antes de concluir) |
| Chat | Computador: comentários internos e externos numa aba da OS. Celular: falta print | A OS em andamento tinha ponto marrom; no Meu dia e na Agenda, o mesmo estado é verde | Média | **Corrigido:** verde em andamento e cinza pausada. Vale também na tela Conversas do escritório |
| Chat | falta print | O colaborador fala com o escritório e com a equipe, nunca com o cliente | Pequena | Fica por decisão (o técnico não vê o contato do cliente) |
| Perfil | falta print | "Mais opções" fechado: Despesas, Comissões e Dados de pagamento ficam a mais um toque | Pequena | Fica por decisão. As despesas também estão no "+" do Meu dia |
| Perfil | falta print | Na tela Localização, "o app pergunta se você chegou" | Pequena | **Corrigido:** "o app pergunta pela chegada" |
| Todas | falta print | O telefone era chamado de "aparelho" em cerca de 60 textos; no app, aparelho é o de ar | Média | **Corrigido:** "celular" (as exceções estão no fim) |
| Todas | falta print | Letra de 10 e 11 px em conteúdo: "Sugestão" da situação, quantidade de OS na semana, valores do Perfil, OS no Chat, foto ainda não enviada | Média | **Corrigido:** 12 px |
| Todas | falta print | Letra de 10,5 e 11 px nos rótulos da barra de baixo, nos ícones do topo da OS, nos contadores e na hora das mensagens | Pequena | Fica por decisão (cabe em 360 px sem cortar) |
| Todas | falta print | Área de toque nas demais telas medidas: 44 px ou mais | Nenhuma | Conferido |
| Todas | falta print | No topo da OS, o tipo aparece cortado quando é comprido ("Higieniz… · OS-1285") | Pequena | Fica: o número da OS nunca corta, e o tipo inteiro está no cartão logo abaixo |

## O que ficou e por quê

1. **Texto da Privacidade.** Ainda diz "Posição do aparelho". Esse texto tem versão: mudar uma palavra pede a ciência de
   todos os colaboradores outra vez. Fica para quando o texto mudar por outro motivo.
2. **"Seu usuário não está ligado a um técnico ativo."** A frase também é usada fora do app. Fica para uma troca única.
3. **Notificações e entrada no sistema.** "Neste aparelho" continua nessas telas: elas também abrem no computador.
4. **"Sem sinal" e "sem espaço".** Três frases continuam com "aparelho" porque os mesmos arquivos mudam no
   35231478/frivo#1408. A troca vem depois que ele entrar.
5. **Histórico já gravado.** O registro da chegada pelo GPS continua como está.

## Decisões para o Edione

- **Legenda por foto**, como no Field no computador, ou seguir só com Antes e Depois. Recomendação: seguir como está.
- **"Concluir atividade" preso na base da folha** ou no fim, como hoje. Recomendação: manter no fim, porque a rolagem
  passa pelo que ainda pode faltar.
- **"Resumo" ou "Descrição da conclusão"**, o nome que o Field usa no computador. Recomendação: manter "Resumo", mais
  curto.

## Prints do Field que faltam (aplicativo no celular)

1. Lista do dia, com uma atividade em andamento.
2. OS aberta, do topo até o fim.
3. Equipamento dentro da OS.
4. Formulário aberto, com uma pergunta de foto.
5. Câmera ou envio das fotos.
6. Assinatura do cliente.
7. Conclusão da atividade.
8. Lançamento de despesa.
9. Produtos ou materiais usados.
10. Comentários ou chat.
11. Perfil ou menu.

Com esses prints, a coluna "Como é no Field" é preenchida e a comparação é refeita linha por linha.
