// Textes du panneau illustré. Ils s'affichent avant toute connexion : explications générales, jamais une donnée d'un site ou d'un client.
export const CONTENUS = {
  client: {
    icone: 'home', profil: 'Espace client', pastille: 'Espace client', logo: '/img/logo-160.png', surtitre: 'Espaces connectés', titre: ['Tous vos espaces,', 'à portée de main.'],
    intro: 'Pilotez les équipements de votre maison ou de votre entreprise, où que vous soyez.',
    fiches: [
      ['home', 'Domotique', 'Regroupez les équipements par pièce et activez vos scènes en un geste.', 'Retrouvez les éclairages, la climatisation et les prises, avec leurs horaires de marche et d’arrêt.'],
      ['power', 'Énergie', 'Suivez la consommation du site et le crédit de votre compteur Woyofal.', 'Comparez les périodes, consultez les mesures du compteur général et téléchargez vos rapports.'],
      ['shield', 'Sécurité', 'Consultez vos alertes et vérifiez l’état des accès depuis un seul espace.', 'Les permissions de votre compte déterminent les sites accessibles et les commandes autorisées.']
    ]
  },
  console: {
    icone: 'shield', profil: 'Super Admin', pastille: 'Super Admin · SaaS', logo: '/logo.png', surtitre: 'Administration SaaS', titre: ['Votre plateforme,', 'une seule console.'],
    intro: 'Supervisez les sites clients, gérez les abonnements et suivez les paiements.',
    fiches: [
      ['server', 'Supervision', 'Surveillez la disponibilité des sites et identifiez les passerelles hors ligne.', 'Retrouvez les passerelles de chaque client et consultez les tickets à traiter depuis la console.'],
      ['wallet', 'Facturation', 'Retrouvez les abonnements, les échéances et les règlements en FCFA.', 'Distinguez les factures à venir des impayés et ouvrez la fiche du client concerné.'],
      ['shield', 'Accès sécurisé', 'Une seconde vérification suit la saisie du mot de passe quand elle est activée sur le compte.', 'Le code à six chiffres vient de votre application d’authentification. Un code de secours peut le remplacer une fois.']
    ]
  }
};
