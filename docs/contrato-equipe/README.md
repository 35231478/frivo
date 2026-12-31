# Equipe de cada contrato

## Quem executa a preventiva

A ordem é: o item do cronograma, depois o plano, depois o contrato. O campo em branco herda o de baixo e mostra de onde vem ("Do contrato: Equipe X"), sem copiar o valor. Trocar a equipe do contrato vale para as próximas OS geradas.

- **Contrato:** campo "Equipe da preventiva", com uma equipe ou um colaborador. Opcional.
- **Tipo de OS:** opção "Usar a equipe do contrato". No padrão, fica ligada nos tipos usados em cronograma ativo e desligada nos outros. A corretiva continua livre.
- **OS:** a gerada, a aberta à mão e a solicitação aceita vêm com a equipe, as pessoas e o veículo. Tudo pode ser trocado.
- **Contrato sem equipe:** funciona como antes.
- **Duplicar o contrato** leva a equipe, se ela estiver ativa. **Renovar o plano** segue o contrato.
- **Equipe inativada depois:** a OS nasce sem técnico, e o contrato continua editável.

Banco: `prisma/sql/2027-07-22_contrato_equipe_preventiva.sql` (só colunas e índices novos), antes do deploy.

## Telas

Dados de demonstração, em 1440 e 390: `prints/`.

| Tela | 1440 | 390 |
| --- | --- | --- |
| Formulário do contrato | [abrir](prints/contrato-formulario-1440.webp) | [abrir](prints/contrato-formulario-390.webp) |
| Ficha do contrato | [abrir](prints/contrato-ficha-1440.webp) | [abrir](prints/contrato-ficha-390.webp) |
| Plano de manutenção | [abrir](prints/plano-1440.webp) | [abrir](prints/plano-390.webp) |
| Nova OS | [abrir](prints/nova-os-1440.webp) | [abrir](prints/nova-os-390.webp) |
| Aceite da solicitação | [abrir](prints/aceite-1440.webp) | [abrir](prints/aceite-390.webp) |
| Tipo de OS | [abrir](prints/tipo-de-os-1440.webp) | [abrir](prints/tipo-de-os-390.webp) |
