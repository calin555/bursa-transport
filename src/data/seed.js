import { addDays } from '../utils';

// Date DEMO: toate anunțurile de aici sunt fictive (contacte inventate), generate relativ la data de azi.
const D = (n) => addDays(n);

const load = (i, o) => ({
  id: `demo-l${i}`, kind: 'load', demo: true, ownerId: 'demo', createdAt: Date.now() - i * 3600e3 * 5,
  price: null, volume: '', pallets: '', notes: '', ...o,
});
const truck = (i, o) => ({
  id: `demo-t${i}`, kind: 'truck', demo: true, ownerId: 'demo', createdAt: Date.now() - i * 3600e3 * 7,
  destCity: '', destCountry: '', volume: '', pallets: '', notes: '', ...o,
});

export function buildSeed() {
  const loads = [
    load(1, { fromCity: 'București', fromCountry: 'RO', toCity: 'Budapesta', toCountry: 'HU', loadDate: D(1), unloadDate: D(3), weight: 22, pallets: 33, vehicleType: 'prelata', price: 950, contactName: 'Andrei Popescu', phone: '+40 700 000 101', notes: 'Marfă paletizată, încărcare cu ramplă.' }),
    load(2, { fromCity: 'Cluj-Napoca', fromCountry: 'RO', toCity: 'Munchen', toCountry: 'DE', loadDate: D(2), unloadDate: D(5), weight: 18, pallets: 26, vehicleType: 'prelata', price: 1350, contactName: 'Mihai Ionescu', phone: '+40 700 000 102', notes: 'Mobilă ambalată. Fără ADR.' }),
    load(3, { fromCity: 'Constanța', fromCountry: 'RO', toCity: 'Sofia', toCountry: 'BG', loadDate: D(1), unloadDate: D(2), weight: 24, vehicleType: 'container', price: 700, contactName: 'Elena Dumitrescu', phone: '+40 700 000 103', notes: 'Container 40 ft din port, necesită șasiu.' }),
    load(4, { fromCity: 'Timișoara', fromCountry: 'RO', toCity: 'Viena', toCountry: 'AT', loadDate: D(3), unloadDate: D(4), weight: 12, pallets: 18, vehicleType: 'frigorific', price: 1100, contactName: 'Radu Marin', phone: '+40 700 000 104', notes: 'Produse lactate, temperatură +2/+6°C.' }),
    load(5, { fromCity: 'Iași', fromCountry: 'RO', toCity: 'Varșovia', toCountry: 'PL', loadDate: D(4), unloadDate: D(6), weight: 20, pallets: 30, vehicleType: 'prelata', price: null, contactName: 'Ioana Stan', phone: '+40 700 000 105', notes: 'Preț negociabil. Frecvență săptămânală.' }),
    load(6, { fromCity: 'Brașov', fromCountry: 'RO', toCity: 'Torino', toCountry: 'IT', loadDate: D(5), unloadDate: D(8), weight: 15, pallets: 22, vehicleType: 'duba', price: 1500, contactName: 'Vlad Georgescu', phone: '+40 700 000 106', notes: 'Piese auto, descărcare lateral.' }),
    load(7, { fromCity: 'Oradea', fromCountry: 'RO', toCity: 'Hamburg', toCountry: 'DE', loadDate: D(2), unloadDate: D(5), weight: 23, pallets: 33, vehicleType: 'prelata', price: 1600, contactName: 'Cristina Toma', phone: '+40 700 000 107' }),
    load(8, { fromCity: 'Craiova', fromCountry: 'RO', toCity: 'Atena', toCountry: 'GR', loadDate: D(6), unloadDate: D(9), weight: 10, pallets: 14, vehicleType: 'duba', price: 1250, contactName: 'George Neagu', phone: '+40 700 000 108', notes: 'Electrocasnice.' }),
    load(9, { fromCity: 'Sibiu', fromCountry: 'RO', toCity: 'Lyon', toCountry: 'FR', loadDate: D(7), unloadDate: D(10), weight: 21, pallets: 32, vehicleType: 'prelata', price: 1900, contactName: 'Alina Radu', phone: '+40 700 000 109' }),
    load(10, { fromCity: 'Galați', fromCountry: 'RO', toCity: 'Ploiești', toCountry: 'RO', loadDate: D(1), unloadDate: D(1), weight: 26, vehicleType: 'basculanta', price: 450, contactName: 'Sorin Barbu', phone: '+40 700 000 110', notes: 'Agregate, 2 curse.' }),
    load(11, { fromCity: 'Pitești', fromCountry: 'RO', toCity: 'Praga', toCountry: 'CZ', loadDate: D(3), unloadDate: D(6), weight: 8, pallets: 12, vehicleType: 'autoutilitara', price: 800, contactName: 'Dan Lupu', phone: '+40 700 000 111', notes: 'Colete, livrare la ușă.' }),
    load(12, { fromCity: 'Arad', fromCountry: 'RO', toCity: 'Milano', toCountry: 'IT', loadDate: D(2), unloadDate: D(4), weight: 19, pallets: 28, vehicleType: 'frigorific', price: 1650, contactName: 'Monica Ene', phone: '+40 700 000 112', notes: 'Fructe și legume, +4°C.' }),
    load(13, { fromCity: 'Ploiești', fromCountry: 'RO', toCity: 'Istanbul', toCountry: 'TR', loadDate: D(4), unloadDate: D(7), weight: 24, vehicleType: 'cisterna', price: 1400, contactName: 'Bogdan Preda', phone: '+40 700 000 113', notes: 'Ulei alimentar, cisternă inox.' }),
    load(14, { fromCity: 'Bacău', fromCountry: 'RO', toCity: 'Bratislava', toCountry: 'SK', loadDate: D(5), unloadDate: D(7), weight: 16, pallets: 24, vehicleType: 'prelata', price: null, contactName: 'Paula Matei', phone: '+40 700 000 114' }),
    load(15, { fromCity: 'Suceava', fromCountry: 'RO', toCity: 'Berlin', toCountry: 'DE', loadDate: D(3), unloadDate: D(6), weight: 22, pallets: 33, vehicleType: 'platforma', price: 1700, contactName: 'Florin Cojocaru', phone: '+40 700 000 115', notes: 'Utilaj industrial, 2 axe, prindere cu chingi.' }),
    load(16, { fromCity: 'Deva', fromCountry: 'RO', toCity: 'Szeged', toCountry: 'HU', loadDate: D(1), unloadDate: D(2), weight: 5, pallets: 8, vehicleType: 'autoutilitara', price: 350, contactName: 'Adriana Pop', phone: '+40 700 000 116' }),
    load(17, { fromCity: 'Rotterdam', fromCountry: 'NL', toCity: 'București', toCountry: 'RO', loadDate: D(6), unloadDate: D(10), weight: 20, vehicleType: 'container', price: 1800, contactName: 'Tudor Vasile', phone: '+40 700 000 117', notes: 'Retur din Olanda.' }),
    load(18, { fromCity: 'Madrid', fromCountry: 'ES', toCity: 'Cluj-Napoca', toCountry: 'RO', loadDate: D(8), unloadDate: D(12), weight: 18, pallets: 26, vehicleType: 'frigorific', price: 2400, contactName: 'Camelia Rusu', phone: '+40 700 000 118' }),
    load(19, { fromCity: 'Satu Mare', fromCountry: 'RO', toCity: 'Cracovia', toCountry: 'PL', loadDate: D(4), unloadDate: D(5), weight: 14, pallets: 20, vehicleType: 'duba', price: 750, contactName: 'Lucian Dobre', phone: '+40 700 000 119' }),
    load(20, { fromCity: 'Giurgiu', fromCountry: 'RO', toCity: 'Salonic', toCountry: 'GR', loadDate: D(2), unloadDate: D(4), weight: 22, pallets: 32, vehicleType: 'prelata', price: 900, contactName: 'Nicoleta Sima', phone: '+40 700 000 120', notes: 'Materiale de construcții.' }),
  ];

  const trucks = [
    truck(1, { locCity: 'București', locCountry: 'RO', destCity: 'Germania', destCountry: 'DE', availDate: D(1), vehicleType: 'prelata', capacity: 24, pallets: 33, contactName: 'Transport Ardeal SRL', phone: '+40 700 000 201', notes: 'Disponibil imediat, 2 șoferi.' }),
    truck(2, { locCity: 'Cluj-Napoca', locCountry: 'RO', destCity: 'Italia', destCountry: 'IT', availDate: D(2), vehicleType: 'frigorific', capacity: 22, pallets: 33, contactName: 'Marius Cristea', phone: '+40 700 000 202', notes: 'Frigo Thermo King, ATP valabil.' }),
    truck(3, { locCity: 'Timișoara', locCountry: 'RO', destCity: 'Austria', destCountry: 'AT', availDate: D(3), vehicleType: 'duba', capacity: 3, pallets: 8, contactName: 'Dacian Tudor', phone: '+40 700 000 203' }),
    truck(4, { locCity: 'Budapesta', locCountry: 'HU', destCity: 'București', destCountry: 'RO', availDate: D(2), vehicleType: 'prelata', capacity: 24, pallets: 33, contactName: 'Szabo Laszlo', phone: '+36 70 000 0204', notes: 'Retur gol spre România.' }),
    truck(5, { locCity: 'Constanța', locCountry: 'RO', destCity: '', destCountry: '', availDate: D(1), vehicleType: 'container', capacity: 28, contactName: 'Port Trans SRL', phone: '+40 700 000 205', notes: 'Șasiu 40 ft, orice destinație în România.' }),
    truck(6, { locCity: 'Iași', locCountry: 'RO', destCity: 'Polonia', destCountry: 'PL', availDate: D(4), vehicleType: 'prelata', capacity: 24, pallets: 33, contactName: 'Ștefan Hanganu', phone: '+40 700 000 206' }),
    truck(7, { locCity: 'Munchen', locCountry: 'DE', destCity: 'România', destCountry: 'RO', availDate: D(3), vehicleType: 'platforma', capacity: 25, contactName: 'Karl Weber', phone: '+49 151 0000 0207', notes: 'Platformă extensibilă, transport agabaritic.' }),
    truck(8, { locCity: 'Brașov', locCountry: 'RO', destCity: 'Franța', destCountry: 'FR', availDate: D(5), vehicleType: 'autoutilitara', capacity: 1.2, pallets: 4, contactName: 'Raluca Dinu', phone: '+40 700 000 208', notes: 'Colete, transport rapid.' }),
    truck(9, { locCity: 'Craiova', locCountry: 'RO', destCity: 'Bulgaria', destCountry: 'BG', availDate: D(2), vehicleType: 'basculanta', capacity: 20, contactName: 'Nelu Constantin', phone: '+40 700 000 209' }),
    truck(10, { locCity: 'Viena', locCountry: 'AT', destCity: 'Timișoara', destCountry: 'RO', availDate: D(4), vehicleType: 'frigorific', capacity: 20, pallets: 33, contactName: 'Anton Gruber', phone: '+43 660 000 0210' }),
    truck(11, { locCity: 'Ploiești', locCountry: 'RO', destCity: 'Turcia', destCountry: 'TR', availDate: D(6), vehicleType: 'cisterna', capacity: 25, contactName: 'Petrol Trans SRL', phone: '+40 700 000 211', notes: 'Cisternă alimentară, spălată.' }),
    truck(12, { locCity: 'Oradea', locCountry: 'RO', destCity: 'Olanda', destCountry: 'NL', availDate: D(7), vehicleType: 'duba', capacity: 12, pallets: 18, contactName: 'Cosmin Bota', phone: '+40 700 000 212' }),
  ];
  return [...loads, ...trucks];
}
