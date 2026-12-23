// Anomalies de consommation : textes des règles
export const CONSIGNE = {
  puissance: 'À vérifier sur place : filtre, gaz, porte ou fenêtre ouverte, réglage de la consigne.',
  duree: 'À vérifier sur place : équipement oublié ou planning contourné.',
  sansconso: 'À vérifier sur place : ampoule, climatiseur éteint à la télécommande, relais seul.',
  fond: 'À vérifier sur place : un équipement non suivi par un module est peut-être resté allumé.',
  pic: 'Information : aucune action demandée.'
};
// clé, titre, explication, seuils [nom, libellé]
export const REGLES = [
  ['puissance', 'Puissance en hausse', 'Puissance moyenne en marche supérieure à la médiane des 28 jours précédents, 3 jours de suite.', [['pct', 'Hausse minimale (%)']]],
  ['duree', 'Marche plus longue que d\'habitude', 'Durée de marche d\'hier face au même jour de la semaine (4 semaines de référence au moins).', [['pct', 'Écart minimal (%)'], ['minHours', 'Et au moins (heures)']]],
  ['sansconso', 'Allumé sans consommer', 'Relais allumé alors que la puissance est sous le seuil de marche.', [['minutes', 'Depuis (minutes)']]],
  ['fond', 'Charge de fond du site en hausse', 'Plus petite puissance de nuit du compteur principal, sur 3 nuits (14 nuits de référence).', [['pct', 'Hausse minimale (%)'], ['minW', 'Et au moins (W)']]],
  ['pic', 'Puissance maximale record', 'Information seulement : aucun message n\'est envoyé.', []]
];
