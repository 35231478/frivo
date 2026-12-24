# Primeira vez no app

Pedido do Edione em 23/12/2026: o dia inteiro do técnico no celular (390), com e sem sinal, como quem nunca viu o app.
Depois, dois técnicos na mesma OS e a preventiva de 45 equipamentos.

## Como foi feito

- Base local de demonstração (empresa Polar), sem produção e sem dado real. O relógio andou em 23/12, das 6h50 às 18h.
- Dois celulares (Ana e Bruno), 390 × 844, com toques de verdade, e o escritório aberto ao lado no computador.
- Nada foi pulado: senha recebida, checklist do veículo, primeiro acesso e só então o Meu dia.
- Em cada passo, quatro perguntas: o toque funciona, nada se perde sem sinal, o escritório vê na hora, o texto diz o que
  fazer.

## Passo a passo

| Passo | Com sinal | Sem sinal | Escritório | O que mudou |
|---|---|---|---|---|
| Entrar e criar a senha | ok | precisa de sinal | — | O aviso não diz mais "sessão expirou" a quem nunca entrou. A senha recebida tem o olho para conferir |
| Checklist do veículo | ok | ok | vê | O item que falta fica marcado, e a tela vai até ele |
| Primeiro acesso | ok | **prendia** | vê | Tela ainda não baixada não segura mais o dia. "Instale o app" diz o caminho. Foto de perfil da câmera é aceita |
| Ver o dia | ok | ok | — | O voltar do celular não repete a mesma tela |
| Ir ao cliente e chegar | ok | **ficava sem "Pausar"** | vê | Chegar sem sinal já começa a OS. A pergunta da chegada diz o cliente, não "Principal" |
| Equipamento pelo QR | ok | ok | — | O código digitado vale sem o "QR-". A tela de erro escaneia de novo |
| Formulário e fotos | ok | ok | vê | Sem sinal, a foto já enviada diz "Enviada" (parecia quebrada) |
| Material | ok | ok | vê | Com um equipamento só, o material já vai para ele |
| Despesa com cupom | ok | ok | vê | — |
| Pausar por falta de peça | ok | ok | vê e recebe aviso | A folha diz o nº da OS, avisa que vale para o colega e explica o sino |
| Retomar | ok | ok | vê | — |
| Concluir e assinar | **assinatura fora da tela** | ok | vê | O botão diz o que falta ("Falta: materiais"). Ao concluir, a tela vai até a assinatura. No conserto, saiu "equipamentos do local sem registro" |
| Passar a OS para outro técnico | **confundia** | ok | faz a troca | Quem estava com a OS aberta vê "OS com outro técnico" e os botões saem, mesmo se tocar logo depois da troca |
| Encerrar sem concluir | ok | **voltava como próxima** | recebe para reagendar | A OS sai do dia na hora e o app não pergunta mais "Chegou em…?" para ela |
| Retorno | **já abria "no local"** | igual | vê | O retorno começa do zero, com o recado da visita anterior |
| Chat | ok | ok | vê e responde | A etiqueta da OS traz o cliente. A resposta do escritório chegou ao celular em 3 segundos |
| Fim do dia | ok | ok | — | Sem mudança: "Nada mais agendado hoje", com o que foi feito e a agenda |

## Dois técnicos na mesma OS, 45 equipamentos

- Os dois celulares trabalharam na mesma preventiva, parte do tempo sem sinal. As 91 gravações feitas sem sinal subiram.
- Ana e Bruno viram a mesma conta: 45 de 45. Nenhuma foto se perdeu e nenhuma sala ficou sem registro.
- Ana concluiu e colheu a assinatura. O celular de Bruno mudou para "Concluída" em até 20 segundos.
- Sem sinal nos dois ao mesmo tempo, um não vê o outro, e a mesma sala pode ser feita duas vezes. As fotos dos dois ficam.

## Os seis defeitos graves

1. **Retorno concluía sem ninguém fazer o serviço.** A visita reagendada herdava o "Cheguei" e o "Não atendido" da
   anterior. O técnico novo abria a OS já com "Concluir atividade".
2. **Encerrar visita travava a OS no celular.** Um técnico pausava, o colega retomava e o primeiro encerrava. A recusa
   segurava todas as gravações seguintes daquela OS. Agora entra com o aviso de que a visita continua aberta.
3. **Os dois técnicos iam para a mesma sala.** O celular não via o trabalho do colega. Agora a lista mostra "Com Bruno", e
   o próximo equipamento pula a sala em que o colega está.
4. **Primeiro dia sem sinal prendia o técnico.** Se o sinal caísse antes de o app terminar de baixar, o primeiro acesso
   não abria e não deixava seguir.
5. **Chegar sem sinal deixava sem "Pausar".** Com o cliente ausente, não havia como registrar a visita perdida.
6. **Ao concluir com a lista grande, a assinatura ficava fora da tela.** O cliente podia sair sem assinar.

## Para o Edione decidir

1. **Técnico trocado enquanto estava sem sinal.** Fotos, respostas e medições dele entram por até 3 dias. Material,
   serviço extra e conclusão, não. Fica assim?
2. **Comissão da OS que trocou de técnico.** Hoje vai inteira para quem concluiu. Dividir com quem começou?
3. **OS em dupla quando um precisa sair para outra OS.** Hoje só pausando a OS para os dois. Criar "Sair desta OS", só
   para quem sai?
4. **Emergência aberta sem serviço.** Sai sem cobrança e sem comissão. Avisar "falta cobrar" no escritório?
5. **Dupla sem sinal.** Os dois começam pela mesma sala. Dividir as salas entre os técnicos já na chegada?

## Anotado para outras telas

- Escritório, OS › atividade: o selo "Pausada" fica por baixo dos ícones do cartão.
- App, OS: "Tirar as fotos" abre o equipamento, não a câmera. Ficou como está.
- Opções "OK" e "NOK" do checklist do veículo vêm do modelo da empresa. Quem nunca viu pode não entender "NOK".

## Não testado

- iPhone e Android de verdade: tudo foi feito em celular simulado.

Prints de antes e depois: `docs/varredura/prints/app-tecnico/equipe-e-retorno/` e
`docs/varredura/prints/app-tecnico/primeira-vez/`.
