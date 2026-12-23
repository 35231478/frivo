# Auditoria de padrão Field, lote 6: app do técnico

Fluxos: agenda do dia, abrir a atividade, deslocamento, chegada, formulário, fotos, materiais, assinatura, concluir,
pausa, não atendido, despesa, chat e sem sinal.

**Base da comparação:** sem prints do app do Field. A pedido, foram contados só os toques do Frivo, para comparar
depois. Contagem feita no navegador em 390, com a técnica de teste "completa" do banco local (`tests/robo/seed-tecnico.ts`)
e o GPS no endereço da OS. O guia de primeiro acesso ficou desligado na empresa de teste: aparece uma vez só, com
8 passos.

**Combinado com a sessão do app (#1370):** este lote não toca nos arquivos daquele PR. Os achados nesses arquivos
foram mandados para aquela sessão e estão abaixo, em "Para decidir".

## Toques por fluxo (Frivo)

| Fluxo | Toques | Digitação | Observação |
|---|---|---|---|
| Checklist do veículo (só quem a empresa obriga) | 5 | - | Um "OK" por item e Enviar; "Hoje não vou usar o veículo" pula |
| Agenda do dia | 0 | - | O app abre no dia; a OS em andamento e a próxima no alto |
| Abrir a atividade | 1 | - | O cartão da OS |
| Deslocamento | 1 | - | A caminho |
| Chegada | 1 | - | Cheguei; com um equipamento só, já abre o equipamento. Longe do endereço: +1 (confirmar) |
| Foto de antes | 3 | - | Antes, disparar, Pronto; várias fotos: +1 por foto |
| Começar o serviço | 1 | - | Iniciar atendimento (ou Iniciar limpeza) |
| Checklist do equipamento (11 itens) | 1 | - | Tudo normal marca os 11 e abre a câmera das fotos pedidas |
| Fotos pedidas no checklist | 1 por foto | - | A câmera segue sozinha de uma para a outra |
| Medições | 1 por campo | o número | 6 campos neste tipo de OS |
| Foto de depois | 3 | - | Depois, disparar, Pronto |
| Sair do equipamento | 1 | - | Próximo equipamento ou Voltar para a atividade |
| Materiais | 4 | o nome | Materiais, Adicionar material, escolher, Adicionar |
| Concluir | 2 | - | Concluir atividade, Concluir atividade; o resumo vem escrito; +1 quando sobra equipamento do local sem registro |
| Assinatura do cliente | 3 | o nome | Cliente assina agora, assinar, Confirmar; com o acompanhante confirmado, o nome vem preenchido |
| Pausa | 4 | - | Mais, Pausar atividade, motivo, Pausar |
| Não atendido (equipamento) | 4 | **antes, o motivo; agora, nada** | ⋯, Não atendido, motivo, Marcar |
| Despesa | 7 | o valor | Mais, Lançar despesa, tipo, valor, forma de pagamento, foto do cupom, Lançar |
| Chat do escritório | 2 | a mensagem | Chat no alto da OS (a conversa já vem com a OS), Enviar |
| Sem sinal | igual | - | Os mesmos toques; o alto mostra "Sem sinal" e quantos esperam envio |

Atendimento completo de uma corretiva com 1 equipamento, da agenda à assinatura: 25 toques (6 deles nos campos de medição), mais os 6 números e o nome de quem assina.

## O que mudou

- **Não atendido:** os motivos comuns num toque, como na pausa: Cliente ausente, Sem acesso ao equipamento,
  Equipamento não localizado, Falta de peça/material, Cliente pediu para não fazer. O motivo continua obrigatório e o
  técnico ainda pode escrever ou ditar outro. Os toques ficam iguais e a digitação some. Antes, era preciso escrever o
  motivo no celular.
- **Despesa:** a explicação "A empresa te reembolsa." tratava o técnico por "te". Agora diz "Reembolso pela empresa."

## Pontos fortes, mantidos

- "Tudo normal" marca o checklist inteiro num toque e já abre a câmera das fotos que os itens pedem.
- A chegada com um equipamento só abre direto o equipamento.
- O resumo da conclusão vem escrito pelos registros.
- Sem sinal, nada muda para o técnico: tudo fica no aparelho e vai quando a rede volta.

## Para decidir (mandado para a sessão do app)

| Achado | Onde | Ganho | Por que não mudei |
|---|---|---|---|
| "Iniciar atendimento" depois da foto de antes poderia começar sozinho no Pronto da câmera | Equipamento | 1 toque por equipamento (45 numa OS de 45) | O passo foi decidido no teste de campo (A1, QA-01) e marca a hora do início |
| "Concluir com menos equipamentos?" aparece numa corretiva de 1 equipamento quando o local tem outros | Concluir | 1 toque | Pedido do Edione em 19/12 (OS-4479); arquivo do #1370 |
| O nome na assinatura vem vazio se o técnico não tocou em Confirmar no "Acompanhado por" | Assinatura | a digitação do nome | Hoje só o nome confirmado preenche: decidir se a sugestão também preenche |
| A última medição só conta depois de sair do campo ("Falta 1" continua) | Equipamento | clareza | Grava ao sair do campo; mudar exige cuidado com a fila do aparelho |
| A busca de material abre vazia | Materiais | 1 a 2 toques e a digitação | Poderia mostrar antes o estoque do veículo |

## Prints (Frivo, 390)

Ficam em `docs/os-field/prints/auditoria/`. Nenhum print do Field entra aqui.

| Print | O que mostra |
|---|---|
| `f1-app-nao-atendido-390-antes-depois.png` | O Não atendido: antes, só o campo; depois, os motivos num toque |
| `f2-app-atendimento-390.png` | Meu dia, a OS, o checklist do equipamento, o concluir e a assinatura |
| `f3-app-pausa-despesa-chat-sem-sinal-390.png` | Pausa, despesa (com a explicação nova), chat e a OS sem sinal |

## Testes

- `tests/unit/auditoria-field-lote6.test.ts`: os motivos do Não atendido preenchem o campo e vão na marcação; a explicação
  da despesa sem "te" nem "você".
- `tests/unit/tecnico-etapas-equipamento-ui.test.ts`: o Não atendido digitado continua igual.
