// Réseaux IPv4 de la passerelle : sert à expliquer pourquoi un appareil ne répond pas
// (adresse hors du réseau local, que le routeur envoie vers Internet au lieu de la caméra).
'use strict';
const os = require('os');

const toInt = (ip) => ip.split('.').reduce((a, b) => ((a << 8) | Number(b)) >>> 0, 0);
const fromInt = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');

function localNets() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => { const a = toInt(i.address), m = toInt(i.netmask); return { first: (a & m) >>> 0, last: ((a & m) | (~m >>> 0)) >>> 0 }; });
}

// Phrase d'explication si l'adresse n'appartient à aucun réseau de la passerelle, sinon ''
function outsideLanHint(host) {
  const ip = String(host || '').replace(/^\[|\]$/g, '').replace(/:\d+$/, '');
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || ip.startsWith('127.')) return ''; // ce PC lui-même (simulateurs) : jamais « hors réseau »
  const nets = localNets();
  if (!nets.length) return '';
  const n = toInt(ip);
  if (nets.some((x) => n >= x.first && n <= x.last)) return '';
  const range = nets.map((x) => `${fromInt(x.first)} à ${fromInt(x.last)}`).join(' ou ');
  return `L'adresse ${ip} n'est pas sur le réseau de la passerelle (${range}) : donnez à l'appareil une adresse de ce réseau, ` +
    'ou faites relier les deux réseaux par le routeur.';
}

module.exports = { outsideLanHint, localNets };
