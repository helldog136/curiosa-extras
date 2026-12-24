## Statut du live annonce le prochain stream hors direct

*Pour Curiosa 0.63.0 ou plus. Modules touchés : Statut du live 1.7.0, Planning des streams 2.13.0.*

### Nouveautés
- Hors direct, la bannière annonce votre prochain stream : « Prochain stream : jeudi 24 décembre à 20:00 UTC+1 · Zelda », avec un lien vers le planning.
- Seulement un stream à venir, non annulé, dans les 30 prochains jours. Rien si le planning est vide ou si le module Planning des streams n'est pas installé.
- Réglage « Annoncer le prochain stream hors direct » (activé par défaut) : coupé, rien ne change.
- L'heure est celle du fuseau du planning, avec son nom ; la langue est celle de la personne qui visite.

### Pour les développeurs
- Nouveau service en lecture seule `planning.next` (méthode `next`), titre et premier jeu seulement ; besoin facultatif `planning.next` côté Statut du live ; réponse gardée 60 secondes, 2,5 secondes d'attente au plus.
