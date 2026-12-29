// What the shop sells, besides the roles that the staff puts on sale with /boutique-gestion.
// The keys are saved in the database: change the names and the prices freely, but not the keys

// Drawn by src/games/blackjack/backs.js. The first one is free and used by default
const CARD_BACKS = [
    { key: 'classic', name: 'Classique', price: 0 },
    { key: 'bamboo', name: 'Bambou', price: 2000 },
    { key: 'sakura', name: 'Cerisier', price: 2000 },
    { key: 'ruby', name: 'Rubis', price: 5000 },
    { key: 'night', name: 'Nuit étoilée', price: 5000 },
    { key: 'gold', name: "Panda d'or", price: 15000 },
];

const COLORS = [
    { key: 'red', name: 'Rouge', hex: '#ff4d5e', price: 2500 },
    { key: 'orange', name: 'Orange', hex: '#ff9432', price: 2500 },
    { key: 'yellow', name: 'Jaune', hex: '#ffd93b', price: 2500 },
    { key: 'green', name: 'Vert', hex: '#3ddc78', price: 2500 },
    { key: 'turquoise', name: 'Turquoise', hex: '#2ed3d0', price: 2500 },
    { key: 'blue', name: 'Bleu', hex: '#4d9bff', price: 2500 },
    { key: 'purple', name: 'Violet', hex: '#b07cff', price: 2500 },
    { key: 'pink', name: 'Rose', hex: '#ff7ac8', price: 2500 },
];

module.exports = { CARD_BACKS, COLORS };
