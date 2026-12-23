# Varredura dos links e tokens (22/12/2026)

Cada link que abre sem login e cada sessão, com cinco perguntas: vence, cancela, abre outra empresa, sobrevive ao login
bloqueado, e o que fica no aparelho. Base local, duas empresas fictícias. Testes: `links-varredura-pg`, `links-acesso-pg` e
`app-acesso-encerrado`. Nenhum perfil mudou e não há SQL.

"180 dias" conta do último envio, e cada novo envio renova. Logado na empresa, ou no portal do próprio cliente, o
documento abre sempre.

## Situação de cada link

| Link | Vence | Cancela | Outra empresa | Situação |
|---|---|---|---|---|
| Orçamento | 180 dias | Orçamento cancelado | Não abre | Já estava certo |
| Fatura (medição) | 180 dias | Fatura cancelada | Não abre | Já estava certo |
| Relatório da OS e da atividade | 180 dias | Novo link, Cancelar link, OS cancelada | Não abre | **Corrigido** (L1, L2) |
| Confirmação e avaliação do serviço | 180 dias | OS cancelada; responde uma vez | Não abre | **Corrigido** nas fotos (L2) |
| Obra: medição, aditivo, termo, relatório | 180 dias | Cancelado ou obra inativa | Não abre | **Corrigido** (L3, L4) |
| Cotação do fornecedor | 180 dias | Descartada ou pedido cancelado | Não abre | **Corrigido** (L3) |
| Pedido de compra | 180 dias | Pedido cancelado | Não abre | Já estava certo |
| Boleto | Ao pagar, cancelar ou trocar | Idem | Não abre | Não alterado |
| Convite de usuário | 72 horas, uso único | Cancelar, reenviar, bloquear | Não abre | **Corrigido** (L5) |
| Redefinir senha | 60 minutos, uso único | Troca de senha | Não abre | **Corrigido** (L5) |
| Convite e senha do portal | Prazo, uso único | Troca de e-mail ou de senha | Não abre | Já estava certo; empresa desativada no #1377 |
| Etiqueta e QR do equipamento | Não vence (etiqueta colada) | Equipamento inativo ou etiqueta cancelada | Só o que a empresa liberou | Já estava certo |
| Pacote do contador | 7 dias | Revogar o contador | Não abre | Corrigido no #1380 |
| Admissão, documentação, ART | Prazo próprio | Cancelar ou revogar | Não abre | Já estava certo |
| PMOC | Não vence | Despublicar ou inativar | Não abre | Já estava certo |
| Painel de TV | Não vence | Trocar ou desligar o link | Não abre | Já estava certo |
| Anexos e fotos do sistema | Endereço assinado de 5 minutos | Pede sessão e permissão | Não abre | Já estava certo |

## Sessão e login bloqueado

| Caso | Situação |
|---|---|
| Sistema: login bloqueado, colaborador desligado, senha trocada, "Sair" | Cai no pedido seguinte. Já estava certo |
| Portal: contato bloqueado ou senha trocada | Cai no pedido seguinte. Já estava certo |
| App do técnico, com sinal | Não lê nem envia. As cópias ficavam no aparelho. **Corrigido** (L6) |
| App do técnico, sem sinal | Continuava abrindo sem prazo. **Corrigido** (L7): 7 dias sem contato pedem nova entrada |

## Corrigidos

- **L1. Cancelar o link do relatório não bastava.** O link leva ao relatório da OS, e esse endereço não mudava. Agora
  "Novo link" e "Cancelar link" trocam os dois. Como o relatório é um por OS, o link compartilhado da OS também para; os
  links das outras atividades seguem e levam ao endereço novo.
- **L2. Fotos do relatório vencido.** A página já parava; as fotos não. Agora param juntas.
- **L3. Obra e cotação não venciam.** Passam a seguir a regra dos 180 dias, na página, no PDF, nas fotos do diário e nas
  respostas (aprovar, recusar, assinar, cotar). A aprovação e a assinatura contam como envio.
- **L4. Medição da obra cancelada ou de obra inativa.** Mostrava o documento inteiro. A cancelada mostra só "Documento
  cancelado"; a de obra inativa não abre.
- **L5. Convite e nova senha depois de mudar o login.** Trocado o e-mail do login, o que foi ao endereço antigo para.
  Login inativado em Usuários encerra o convite, e reativar pede um novo.
- **L6. App de quem foi bloqueado ou desligado.** No primeiro contato com o servidor, clientes, endereços, conversas e
  atividades saem do aparelho e o app volta à tela de entrar. O que não foi enviado fica guardado e sobe se o acesso
  voltar. Sessão só vencida não apaga nada. A tela de entrar também apaga essas cópias.
- **L7. App sem contato com o servidor** (decisão do Edione, 22/12/2026). Do 5º dia em diante, uma faixa avisa quantos dias
  faltam. Com 7, o app fecha e pede nova entrada. Nada gravado e não enviado se apaga: fila, fotos e checklist do veículo
  ficam no aparelho, a tela mostra quantas gravações estão guardadas e o envio começa sozinho depois da entrada. Com algo
  digitado e ainda não gravado, a tela só fecha depois de gravar. Atrasar o relógio do aparelho não estica o prazo.

## O que muda no dia a dia

- Links de obra e de cotação enviados há mais de 180 dias deixam de abrir para quem não está logado. Enviar de novo
  renova, com o mesmo endereço.
- Medição e aditivo aprovados e termo assinado não têm reenvio: 180 dias depois da aprovação, o cliente abre pelo portal ou
  recebe o PDF.
- Quem passa 7 dias sem abrir o app com sinal (férias, por exemplo) entra de novo com e-mail e senha.
- Trocar o e-mail de quem ainda não criou a senha pede um convite novo.

## Decisões para o Edione

1. **Empresa desativada.** O login cai, mas os links já enviados aos clientes continuam abrindo. Recomendação: manter, para
   o cliente final não perder boleto e documentos.
2. **Medição da obra recusada.** Volta a rascunho e o link mostra o rascunho com "Medição em revisão". Recomendação:
   mostrar só o aviso, sem os valores em edição.
3. **PMOC e painel de TV não vencem.** Recomendação: manter; os dois têm como desligar.

## Prints

`docs/varredura/prints/links/`, base fictícia, em 390 e 1440. O "antes" é o mesmo documento com o link dentro do prazo, que é o que
a página vencida mostrava. Os do app (`app-aviso`, `app-entrada`) mostram o 5º e o 7º dia sem contato.
