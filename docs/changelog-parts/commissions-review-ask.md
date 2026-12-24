## Les Commandes demandent un avis à la livraison

*Pour Curiosa 0.63.0 ou plus. Modules touchés : Commandes 1.3.0, Avis 1.8.0.*

### Nouveautés
- Réglage « Demander un avis à la livraison » (sous « Plus d'options », coupé par défaut) : l'e-mail de livraison ajoute le lien « Laisser un avis » du module Avis.
- Un seul message : le même e-mail d'état, avec l'accord déjà donné par la personne et la limite d'e-mails par adresse. Jamais deux liens pour une même commande, même si son état change plusieurs fois.
- La fiche de la commande indique « Avis · Demandé le … » une fois l'e-mail envoyé.
- Sans le module Avis, rien ne change : l'e-mail d'état part comme avant.

### Pour les développeurs
- Nouveau service en lecture seule `testimonials.invite` (méthode `link`) ; besoin facultatif côté Commandes ; champ `reviewAskedAt` de la commande, posé seulement après un envoi réussi.
