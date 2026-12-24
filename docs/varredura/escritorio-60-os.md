# O dia de quem abre e fecha a OS no escritório (24/12/2026)

Base local fictícia, com 60 OS por dia nos últimos três meses (cerca de 6.200 OS). Perfil Atendente. Medido em 1440, com os caminhos novos repetidos em 390.

## Como foi medido

- **Cliques**: contados pelo roteiro automático que fez a tarefa inteira, até gravar. Campo digitado conta à parte.
- **Tempo**: estimado pela mesma conta em todas as linhas: clique, digitação e espera real da tela. Serve para comparar, não é cronômetro com pessoa.
- **Field**: só o que os prints de referência mostram. "–" é o que eles não mostram; nada foi suposto.

## Resultado

| Tarefa | Antes: cliques / campos / tempo | Depois | Field (pelos prints) |
|---|---|---|---|
| Cliente sem cadastro liga e a OS é aberta | 14 / 7 / ~58 s | igual | – |
| OS de emergência | 11 / 3 / ~40 s | igual | – |
| OS de contrato (contrato e local já vêm) | 9 / 3 / ~37 s | igual | – |
| OS de garantia | 12 / 3 / ~36 s | igual | – |
| OS de solicitação | 7 / 3 / ~20 s | **5 / 1 / ~13 s** | – |
| OS de orçamento | 5 / 1 / ~13 s | igual | – |
| Duas visitas na mesma OS | 12 / 4 / ~43 s | igual | – |
| Troca de equipamento | 6 / 0 / ~13 s | igual | – |
| Foto recebida por fora | 9 / 1 / ~24 s | **5 / 1 / ~16 s** | – |
| Formulário corrigido no escritório | 14 / 1 / ~34 s | **11 / 1 / ~28 s** | – |
| Relatório da visita ao cliente, até a janela de envio | 2 / 0 / ~6 s | igual | – |
| Compartilhar a OS, até a janela | 1 / 0 / ~3 s | igual, com o destinatário à vista | 1 |
| Faturar (lançar o serviço, marcar executado, faturar) | 8 / 0 / ~18 s | igual | – |
| Cancelar | 4 / 1 / ~13 s | igual | – |
| Reabrir | 4 / 1 / ~13 s | igual | – |
| Duplicar | 5 / 1 / ~13 s | igual | – |
| Imprimir | 2 / 0 / ~4 s | igual | 2 |
| Cliente errado, corrigir | 12 / 2 / ~32 s (cancelar e duplicar) | **6 / 1 / ~17 s** | cerca de 5, no próprio campo |
| Achar a OS pelo nome do prédio | **não achava** | 1 / 1 / ~6 s | – |

## O que falhou e foi corrigido

| Nº | Defeito | Causa | Correção |
|---|---|---|---|
| EO-01 | O nome do prédio não achava a OS na lista, na busca do topo nem em "Adicionar vínculo" | A pesquisa não olhava o local | Uma regra só de pesquisa, com nome e rua do local; as mais novas primeiro; "Ver tudo" abre a lista |
| EO-02 | OS no cliente errado só se resolvia cancelando e duplicando; OS sem local ficava sem local | "Editar a OS" não oferecia cliente nem local | Cliente e local em "Editar a OS", com aviso do que sai da OS e com as travas abaixo |
| EO-03 | "Compartilhar" enviava o e-mail sem dizer para quem | A tela não mostrava o destinatário | "E-mail para…" acima dos botões, só para quem pode enviar |
| EO-04 | Foto recebida pedia nove cliques | A janela abria vazia antes do arquivo | "Foto do serviço" já abre o seletor de arquivo; sem equipamento, vem "Geral da OS" |
| EO-05 | Aceitar a solicitação pedia dia e hora digitados | Campos sem valor inicial | Vêm o dia de hoje e a hora padrão da empresa, editáveis |
| EO-06 | Formulário de atividade concluída mandava mudar a situação em um campo bloqueado | O texto apontava o caminho antigo | "Reabrir" no próprio aviso, com motivo e histórico |
| EO-07 | "Ver a atividade" parava com o título e os botões da visita atrás do cabeçalho | A rolagem não descontava o cabeçalho fixo | Todos os destinos de rolagem da ficha param abaixo dele |

## Travas da troca de cliente

A troca é recusada, com o motivo na tela, quando a OS já tem ligação com o cliente: visita concluída, equipamento com registro, orçamento, contrato ou PMOC, obra, garantia, conversa com o cliente, ou OS que o próprio cliente abriu. Nesses casos o caminho segue sendo cancelar e duplicar. Os equipamentos do cliente anterior saem da OS, os links já enviados param de valer e a troca fica no histórico.

## Para decidir

**D-51: legenda da foto opcional quando a foto entra pelo escritório.** Hoje é obrigatória e é o único campo que falta digitar. Recomendação: tornar opcional só no escritório e manter obrigatória no aplicativo, porque a legenda sai no relatório do cliente. Nada mudou até a resposta.
