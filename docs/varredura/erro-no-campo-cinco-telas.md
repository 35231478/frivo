# Erro no campo: as cinco telas que faltavam

**Defeito:** Checklists de veículo, modelo de checklist do tipo de equipamento, Reajustar preços, Admissão e Régua de cobrança mostravam o
que falta numa faixa única, um problema por vez, sem marcar o campo.

**Correção:** o padrão dos outros formulários. O que falta aparece de uma vez, com a mensagem embaixo do campo e o foco no primeiro.

**Admissão, defeito a mais:** experiência ou prorrogação acima de 90 dias era gravada como 90, e o documento sem nome sumia da lista, os dois
com o aviso de salvo. Agora os dois acusam no campo, sem gravar.

A confirmação de desfazer o reajuste continua com a faixa: não tem campo para preencher.

Testes: `erro-no-campo-cinco-telas-ui`, `padronizacao-leva3-ui`, `d10-checklist-modelos-ui`, `regua-cobranca-ui` e `regua-whatsapp-ui`. Sem SQL.
